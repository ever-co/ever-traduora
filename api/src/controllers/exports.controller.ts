import { BadRequestException, Controller, Get, HttpStatus, NotFoundException, Param, Query, Req, Res } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Request, Response } from 'express';
import { Repository, SelectQueryBuilder } from 'typeorm';
import { ProjectAction } from '../domain/actions';
import { IntermediateTranslationFormat } from '../domain/formatters';
import { ExportQuery, ImportExportFormat } from '../domain/http';
import { ProjectLocale } from '../entity/project-locale.entity';
import { Label } from '../entity/label.entity';
import { Term } from '../entity/term.entity';
import { csvExporter } from '../formatters/csv';
import { jsonFlatExporter } from '../formatters/jsonflat';
import { jsonNestedExporter } from '../formatters/jsonnested';
import { propertiesExporter } from '../formatters/properties';
import { xliffExporter } from '../formatters/xliff';
import { yamlFlatExporter } from '../formatters/yaml-flat';
import { yamlNestedExporter } from '../formatters/yaml-nested';
import AuthorizationService from '../services/authorization.service';
import { gettextExporter } from '../formatters/gettext';
import { stringsExporter } from '../formatters/strings';
import { phpExporter } from '../formatters/php';
import { ApiOAuth2, ApiTags, ApiOperation, ApiProduces, ApiResponse } from '@nestjs/swagger';
import { androidXmlExporter } from '../formatters/android-xml';
import { resXExporter } from '../formatters/resx';
import { ArbReservedTermError, arbExporter } from '../formatters/arb';
import { NestedKeyConflictError } from '../formatters/nested-key-conflict';
import { FormatCannotHoldTermsException } from '../errors';
import { resolveColumnName } from '../utils/alias-helper';
import { mergeWithFallback } from '../utils/fallback-merge';
import { getLexicalOrderClause } from '../utils/database-type-helper';
import { computeEtag, ifNoneMatchMatches } from '../utils/conditional-get';
import { Access } from '../access/access.decorator';

@Controller('api/v1/projects/:projectId/exports')
export class ExportsController {
  constructor(
    private auth: AuthorizationService,
    @InjectRepository(Term) private termRepo: Repository<Term>,
    @InjectRepository(ProjectLocale)
    private projectLocaleRepo: Repository<ProjectLocale>,
    @InjectRepository(Label) private labelRepo: Repository<Label>,
  ) {}

  @Access('project:ExportTranslation')
  @Get()
  @ApiTags('Exports')
  @ApiOAuth2([])
  @ApiOperation({ summary: `Export all translated terms for a project's locale` })
  @ApiProduces('application/octet-stream')
  @ApiResponse({ status: HttpStatus.OK, description: 'File exported; the ETag header identifies this content' })
  @ApiResponse({ status: HttpStatus.NOT_MODIFIED, description: 'The If-None-Match header matches the current export, so no body is sent' })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description:
      'Bad request (e.g. translatedOnly together with untranslated=true), or the format cannot hold some terms of the project: the error message then names them',
  })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'Project, locale or label (labelId) not found' })
  @ApiResponse({ status: HttpStatus.UNAUTHORIZED, description: 'Unauthorized' })
  async export(@Req() req: Request, @Res() res: Response, @Param('projectId') projectId: string, @Query() query: ExportQuery) {
    const user = this.auth.getRequestUserOrClient(req);
    const membership = await this.auth.authorizeProjectAction(user, projectId, ProjectAction.ExportTranslation);

    if (!query.locale) {
      throw new BadRequestException('locale is a required param');
    }

    if (query.translatedOnly && query.untranslated) {
      // The two filters keep opposite sets of terms: the export would always be empty
      throw new BadRequestException('translatedOnly cannot be combined with untranslated=true');
    }

    // Ensure locale is requested project locale
    const projectLocale = await this.projectLocaleRepo.findOne({
      where: {
        project: {
          id: membership.project.id,
        },
        locale: {
          code: query.locale,
        },
      },
    });

    if (!projectLocale) {
      throw new NotFoundException('unknown locale code');
    }

    if (query.labelId) {
      // A label of another project is as unknown as a deleted one
      const label = await this.labelRepo.findOne({ where: { id: query.labelId, project: { id: membership.project.id } } });
      if (!label) {
        throw new NotFoundException('unknown label');
      }
    }

    const queryBuilder = this.termRepo
      .createQueryBuilder('term')
      .leftJoinAndSelect('term.translations', 'translation', `translation.${resolveColumnName('projectLocaleId')} = :projectLocaleId`, {
        projectLocaleId: projectLocale.id,
      })
      .where(`term.${resolveColumnName('projectId')} = :projectId`, { projectId });

    this.filterByLabel(queryBuilder, query.labelId);

    queryBuilder.orderBy(getLexicalOrderClause('term.value'), 'ASC');

    if (query.untranslated) {
      // A term without a row in this locale joins as NULL (e.g. a term created by an import of another locale)
      queryBuilder.andWhere("(translation.value = '' OR translation.value IS NULL)");
    }

    const termsWithTranslations = await queryBuilder.getMany();

    const termsWithTranslationsMapped = termsWithTranslations.map(t => ({
      term: t.value,
      translation: t.translations.length === 1 ? t.translations[0].value : '',
    }));

    const data: IntermediateTranslationFormat = {
      iso: query.locale,
      translations: termsWithTranslationsMapped,
    };

    // Serialized once, at the end: with a fallback locale of the project, the merged list is what the file holds
    let exported = data;

    if (query.fallbackLocale) {
      const fallbackProjectLocale = await this.projectLocaleRepo.findOne({
        where: {
          project: {
            id: membership.project.id,
          },
          locale: {
            code: query.fallbackLocale,
          },
        },
      });

      if (fallbackProjectLocale) {
        const fallbackQueryBuilder = this.termRepo
          .createQueryBuilder('term')
          .leftJoinAndSelect('term.translations', 'translation', `translation.${resolveColumnName('projectLocaleId')} = :projectLocaleId`, {
            projectLocaleId: fallbackProjectLocale.id,
          })
          .where(`term.${resolveColumnName('projectId')} = :projectId`, { projectId });

        // The fallback must not bring back the terms the label left out
        this.filterByLabel(fallbackQueryBuilder, query.labelId);

        fallbackQueryBuilder.orderBy(getLexicalOrderClause('term.value'), 'ASC');

        const fallbackTermsWithTranslations = await fallbackQueryBuilder.getMany();

        let fallbackTermsWithTranslationsMapped = fallbackTermsWithTranslations.map(t => ({
          term: t.value,
          translation: t.translations.length === 1 ? t.translations[0].value : '',
        }));

        if (query.untranslated) {
          // The fallback query loads every term of the project: keep only those the locale has not translated
          const untranslatedTerms = new Set(data.translations.map(t => t.term));
          fallbackTermsWithTranslationsMapped = fallbackTermsWithTranslationsMapped.filter(t => untranslatedTerms.has(t.term));
        }

        // An empty translation of the locale must not hide the fallback's value
        const translated = data.translations.filter(t => t.translation !== '');

        exported = {
          iso: query.locale,
          translations: mergeWithFallback(fallbackTermsWithTranslationsMapped, translated),
        };
      }
    }

    if (query.translatedOnly) {
      // Applied last, so a value the fallback locale brought in is kept and only what is still empty is left out
      exported = { iso: exported.iso, translations: exported.translations.filter(t => t.translation !== '') };
    }

    const serialized = await this.dump(query.format, exported);

    // The export is the file that apps and CI jobs poll for. A validator lets them skip the download
    // when nothing changed. The request was authorized above, so a 304 only goes to a permitted caller.
    const etag = computeEtag(serialized);
    res.setHeader('ETag', etag);
    res.setHeader('Cache-Control', 'private, no-cache');
    // With TR_CORS_ENABLED, a script on another origin can read the tag only when it is exposed
    res.setHeader('Access-Control-Expose-Headers', 'ETag');

    if (ifNoneMatchMatches(req.headers['if-none-match'], etag)) {
      res.status(HttpStatus.NOT_MODIFIED);
      res.end();
      return;
    }

    res.status(HttpStatus.OK);
    res.contentType('application/octet-stream');
    res.send(serialized);
  }

  /** Keeps the terms that carry the label. A join of its own, so the filter does not depend on what else is selected */
  private filterByLabel(queryBuilder: SelectQueryBuilder<Term>, labelId: string | undefined): void {
    if (labelId) {
      queryBuilder.innerJoin('term.labels', 'filterLabel', 'filterLabel.id = :labelId', { labelId });
    }
  }

  private async dump(format: ImportExportFormat, data: IntermediateTranslationFormat): Promise<string | Buffer> {
    switch (format) {
      case 'androidxml':
        return await androidXmlExporter(data);
      case 'csv':
        return await csvExporter(data);
      case 'xliff12':
        return await xliffExporter({ version: '1.2' })(data);
      case 'jsonflat':
        return await jsonFlatExporter(data);
      case 'jsonnested':
        try {
          return await jsonNestedExporter(data);
        } catch (err) {
          if (err instanceof NestedKeyConflictError) {
            throw new FormatCannotHoldTermsException(err.message);
          }
          throw err;
        }
      case 'yamlflat':
        return await yamlFlatExporter(data);
      case 'yamlnested':
        try {
          return await yamlNestedExporter(data);
        } catch (err) {
          if (err instanceof NestedKeyConflictError) {
            throw new FormatCannotHoldTermsException(err.message);
          }
          throw err;
        }
      case 'properties':
        return await propertiesExporter(data);
      case 'po':
        return await gettextExporter(data);
      case 'strings':
        return await stringsExporter(data);
      case 'php':
        try {
          return await phpExporter(data);
        } catch (err) {
          if (err instanceof NestedKeyConflictError) {
            throw new FormatCannotHoldTermsException(err.message);
          }
          throw err;
        }
      case 'resx':
        return await resXExporter(data);
      case 'arb':
        try {
          return await arbExporter(data);
        } catch (err) {
          if (err instanceof ArbReservedTermError) {
            throw new FormatCannotHoldTermsException(err.message);
          }
          throw err;
        }
      default:
        throw new Error('Export format not implemented');
    }
  }
}
