import { Connection } from 'typeorm';
import { INestApplication } from '@nestjs/common';
import * as request from 'supertest';
import { androidXmlParser } from '../src/formatters/android-xml';
import { jsonFlatExporter } from '../src/formatters/jsonflat';
import { Term } from '../src/entity/term.entity';
import { DbType, isDbType } from '../src/utils/database-type-helper';
import './util';
import { createAndMigrateApp, createTestProject, signupTestUser, TestingProject, TestingUser } from './util';

describe('ImportController (e2e)', () => {
  let app: INestApplication;
  let testingUser: TestingUser;
  let anotherUser: TestingUser;
  let testProject: TestingProject;

  let termOneId: string;
  let termTwoId: string;
  let jsonFlat100: string;
  let jsonFlatWithNewTerms: string;
  let norwayTranslations: string;

  beforeEach(async () => {
    app = await createAndMigrateApp();
    testingUser = await signupTestUser(app);
    anotherUser = await signupTestUser(app, 'another-user@test.com');
    testProject = await createTestProject(app, testingUser);

    jsonFlat100 = (await jsonFlatExporter({
      translations: new Array(100).fill(0).map((_, index) => ({ term: `term.${index}`, translation: `some ${index}` })),
    })) as string;

    jsonFlatWithNewTerms = (await jsonFlatExporter({
      translations: [
        {
          term: 'term.one',
          translation: 'eins?',
        },
        {
          term: 'term.three',
          translation: 'drei ⛄ 😀👍 🍉你好',
        },
      ],
    })) as string;

    norwayTranslations = (await jsonFlatExporter({
      translations: [
        {
          term: 'term.one',
          translation: 'some one',
        },
        {
          term: 'term.two',
          translation: 'some two',
        },
      ],
    })) as string;

    // Pre-existing Terms
    {
      let res = await request(app.getHttpServer())
        .post(`/api/v1/projects/${testProject.id}/terms`)
        .set('Authorization', `Bearer ${testingUser.accessToken}`)
        .send({
          value: 'term.one',
        });

      termOneId = res.body.data.id;

      res = await request(app.getHttpServer())
        .post(`/api/v1/projects/${testProject.id}/terms`)
        .set('Authorization', `Bearer ${testingUser.accessToken}`)
        .send({
          value: 'term.two',
        });

      termTwoId = res.body.data.id;
    }

    // Locales

    {
      await request(app.getHttpServer())
        .post(`/api/v1/projects/${testProject.id}/translations`)
        .set('Authorization', `Bearer ${testingUser.accessToken}`)
        .send({
          code: 'de_DE',
        })
        .expect(201);

      await request(app.getHttpServer())
        .patch(`/api/v1/projects/${testProject.id}/translations/de_DE`)
        .set('Authorization', `Bearer ${testingUser.accessToken}`)
        .send({
          termId: termOneId,
          value: 'eins',
        })
        .expect(200);

      await request(app.getHttpServer())
        .patch(`/api/v1/projects/${testProject.id}/translations/de_DE`)
        .set('Authorization', `Bearer ${testingUser.accessToken}`)
        .send({
          termId: termTwoId,
          value: 'zwei',
        })
        .expect(200);

      await request(app.getHttpServer())
        .post(`/api/v1/projects/${testProject.id}/translations`)
        .set('Authorization', `Bearer ${testingUser.accessToken}`)
        .send({
          code: 'fr',
        })
        .expect(201);

      await request(app.getHttpServer())
        .patch(`/api/v1/projects/${testProject.id}/translations/fr`)
        .set('Authorization', `Bearer ${testingUser.accessToken}`)
        .send({
          termId: termOneId,
          value: 'un',
        })
        .expect(200);

      await request(app.getHttpServer())
        .patch(`/api/v1/projects/${testProject.id}/translations/fr`)
        .set('Authorization', `Bearer ${testingUser.accessToken}`)
        .send({
          termId: termTwoId,
          value: 'deux',
        })
        .expect(200);
    }
  });

  it('/api/v1/projects/:projectId/imports (POST) should automatically create locale for project', async () => {
    await request(app.getHttpServer())
      .post(`/api/v1/projects/${testProject.id}/imports?locale=nb_NO&format=jsonflat`)
      .set('Authorization', `Bearer ${testingUser.accessToken}`)
      .attach('file', Buffer.from(norwayTranslations), 'file')
      .expect(200)
      .expect({
        data: {
          terms: {
            added: 0,
            skipped: 2,
          },
          translations: {
            upserted: 2,
          },
        },
      });

    await request(app.getHttpServer())
      .get(`/api/v1/projects/${testProject.id}/translations/nb_NO`)
      .set('Authorization', `Bearer ${testingUser.accessToken}`)
      .expect(200)
      .expect(res => {
        expect(res.body.data).toHaveLength(2);
        // Remove date fields for comparison
        res.body.data.forEach(x => delete x.date);
        expect(res.body.data).toContainEqual({
          termId: termOneId,
          value: 'some one',
          labels: [],
        });
        expect(res.body.data).toContainEqual({
          termId: termTwoId,
          value: 'some two',
          labels: [],
        });
      });

    // Ensure did not affect other locales

    await request(app.getHttpServer())
      .get(`/api/v1/projects/${testProject.id}/translations/de_DE`)
      .set('Authorization', `Bearer ${testingUser.accessToken}`)
      .expect(200)
      .expect(res => {
        expect(res.body.data).toHaveLength(2);
        // Remove date fields for comparison
        res.body.data.forEach(x => delete x.date);
        expect(res.body.data).toContainEqual({
          termId: termOneId,
          value: 'eins',
          labels: [],
        });
        expect(res.body.data).toContainEqual({
          termId: termTwoId,
          value: 'zwei',
          labels: [],
        });
      });

    await request(app.getHttpServer())
      .get(`/api/v1/projects/${testProject.id}/translations/fr`)
      .set('Authorization', `Bearer ${testingUser.accessToken}`)
      .expect(200)
      .expect(res => {
        expect(res.body.data).toHaveLength(2);
        // Remove date fields for comparison
        res.body.data.forEach(x => delete x.date);
        expect(res.body.data).toContainEqual({
          termId: termOneId,
          value: 'un',
          labels: [],
        });
        expect(res.body.data).toContainEqual({
          termId: termTwoId,
          value: 'deux',
          labels: [],
        });
      });

    await request(app.getHttpServer())
      .get(`/api/v1/projects/${testProject.id}/terms`)
      .set('Authorization', `Bearer ${testingUser.accessToken}`)
      .expect(200)
      .expect(res => {
        expect(res.body.data).toHaveLength(2);
        const termValues = res.body.data.map(t => t.value);
        expect(termValues).toContainEqual('term.one');
        expect(termValues).toContainEqual('term.two');
      });

    await request(app.getHttpServer())
      .get(`/api/v1/projects/${testProject.id}/translations`)
      .set('Authorization', `Bearer ${testingUser.accessToken}`)
      .expect(200)
      .expect(res => {
        expect(res.body.data).toHaveLength(3);
        const localeCodes = res.body.data.map(t => t.locale.code);
        expect(localeCodes).toContainEqual('de_DE');
        expect(localeCodes).toContainEqual('fr');
        expect(localeCodes).toContainEqual('nb_NO');
      });
  });

  it('/api/v1/projects/:projectId/imports (POST) should replace/add translations if locale already exists', async () => {
    await request(app.getHttpServer())
      .post(`/api/v1/projects/${testProject.id}/imports?locale=de_DE&format=jsonflat`)
      .set('Authorization', `Bearer ${testingUser.accessToken}`)
      .attach('file', Buffer.from(jsonFlatWithNewTerms), 'file')
      .expect(200)
      .expect({
        data: {
          terms: {
            added: 1,
            skipped: 1,
          },
          translations: {
            upserted: 2,
          },
        },
      });

    await request(app.getHttpServer())
      .get(`/api/v1/projects/${testProject.id}/translations/de_DE`)
      .set('Authorization', `Bearer ${testingUser.accessToken}`)
      .expect(200)
      .expect(res => {
        expect(res.body.data).toHaveLength(3);
        // Remove date fields for comparison
        res.body.data.forEach(x => delete x.date);
        expect(res.body.data).toContainEqual({
          termId: termOneId,
          value: 'eins?',
          labels: [],
        });
        expect(res.body.data).toContainEqual({
          termId: termTwoId,
          value: 'zwei',
          labels: [],
        });
        const termValues = res.body.data.map(t => t.value);
        expect(termValues).toContainEqual('drei ⛄ 😀👍 🍉你好');
      });

    await request(app.getHttpServer())
      .get(`/api/v1/projects/${testProject.id}/translations/fr`)
      .set('Authorization', `Bearer ${testingUser.accessToken}`)
      .expect(200)
      .expect(res => {
        expect(res.body.data).toHaveLength(2);
        // Remove date fields for comparison
        res.body.data.forEach(x => delete x.date);
        expect(res.body.data).toContainEqual({
          termId: termOneId,
          value: 'un',
          labels: [],
        });
        expect(res.body.data).toContainEqual({
          termId: termTwoId,
          value: 'deux',
          labels: [],
        });
      });
    await request(app.getHttpServer())
      .get(`/api/v1/projects/${testProject.id}/terms`)
      .set('Authorization', `Bearer ${testingUser.accessToken}`)
      .expect(200)
      .expect(res => {
        expect(res.body.data).toHaveLength(3);
        const termValues = res.body.data.map(t => t.value);
        expect(termValues).toContainEqual('term.one');
        expect(termValues).toContainEqual('term.two');
        expect(termValues).toContainEqual('term.three');
      });

    await request(app.getHttpServer())
      .get(`/api/v1/projects/${testProject.id}/translations`)
      .set('Authorization', `Bearer ${testingUser.accessToken}`)
      .expect(200)
      .expect(res => {
        expect(res.body.data).toHaveLength(2);
        const localeCodes = res.body.data.map(t => t.locale.code);
        expect(localeCodes).toContainEqual('de_DE');
        expect(localeCodes).toContainEqual('fr');
      });
  });

  describe('overwrite option', () => {
    let termEmptyId: string;
    let termMissingId: string;
    let mixedFile: string;

    const importMixed = (query: string) =>
      request(app.getHttpServer())
        .post(`/api/v1/projects/${testProject.id}/imports?locale=de_DE&format=jsonflat${query}`)
        .set('Authorization', `Bearer ${testingUser.accessToken}`)
        .attach('file', Buffer.from(mixedFile), 'file');

    const germanValues = async () => {
      const res = await request(app.getHttpServer())
        .get(`/api/v1/projects/${testProject.id}/translations/de_DE`)
        .set('Authorization', `Bearer ${testingUser.accessToken}`)
        .expect(200);
      return new Map<string, string>(res.body.data.map(t => [t.termId, t.value]));
    };

    const historyOf = async (termId: string) => {
      const res = await request(app.getHttpServer())
        .get(`/api/v1/projects/${testProject.id}/translations/de_DE/history?termId=${termId}`)
        .set('Authorization', `Bearer ${testingUser.accessToken}`)
        .expect(200);
      return res.body.data.map(entry => [entry.revision, entry.previousValue, entry.value]);
    };

    beforeEach(async () => {
      // term.empty has an empty translation in de_DE, term.missing none; term.one and term.two are filled
      termEmptyId = (
        await request(app.getHttpServer())
          .post(`/api/v1/projects/${testProject.id}/terms`)
          .set('Authorization', `Bearer ${testingUser.accessToken}`)
          .send({ value: 'term.empty' })
          .expect(201)
      ).body.data.id;
      await request(app.getHttpServer())
        .patch(`/api/v1/projects/${testProject.id}/translations/de_DE`)
        .set('Authorization', `Bearer ${testingUser.accessToken}`)
        .send({ termId: termEmptyId, value: '' })
        .expect(200);
      termMissingId = (
        await request(app.getHttpServer())
          .post(`/api/v1/projects/${testProject.id}/terms`)
          .set('Authorization', `Bearer ${testingUser.accessToken}`)
          .send({ value: 'term.missing' })
          .expect(201)
      ).body.data.id;

      mixedFile = (await jsonFlatExporter({
        translations: [
          { term: 'term.one', translation: 'EINS' },
          { term: 'term.two', translation: 'ZWEI' },
          { term: 'term.empty', translation: 'leer' },
          { term: 'term.missing', translation: 'fehlt' },
          { term: 'term.new', translation: 'neu' },
        ],
      })) as string;
    });

    it('keeps filled translations and fills the empty, missing and new ones when overwrite is false', async () => {
      await importMixed('&overwrite=false')
        .expect(200)
        .expect({
          data: {
            terms: { added: 1, skipped: 4 },
            translations: { upserted: 3 },
          },
        });

      const values = await germanValues();
      expect(values.get(termOneId)).toBe('eins');
      expect(values.get(termTwoId)).toBe('zwei');
      expect(values.get(termEmptyId)).toBe('leer');
      expect(values.get(termMissingId)).toBe('fehlt');
      expect([...values.values()]).toContain('neu');
      expect(values.size).toBe(5);

      // The kept translations got no history entry; the filled ones got their first
      expect(await historyOf(termOneId)).toEqual([[1, '', 'eins']]);
      expect(await historyOf(termTwoId)).toEqual([[1, '', 'zwei']]);
      expect(await historyOf(termMissingId)).toEqual([[1, '', 'fehlt']]);
    });

    it('replaces filled translations when overwrite is absent or true', async () => {
      await importMixed('')
        .expect(200)
        .expect({
          data: {
            terms: { added: 1, skipped: 4 },
            translations: { upserted: 5 },
          },
        });

      let values = await germanValues();
      expect(values.get(termOneId)).toBe('EINS');
      expect(values.get(termTwoId)).toBe('ZWEI');
      expect(values.get(termEmptyId)).toBe('leer');
      expect(values.get(termMissingId)).toBe('fehlt');
      expect(await historyOf(termOneId)).toHaveLength(2);

      // Back to the stored values, then the same file with an explicit true
      await request(app.getHttpServer())
        .patch(`/api/v1/projects/${testProject.id}/translations/de_DE`)
        .set('Authorization', `Bearer ${testingUser.accessToken}`)
        .send({ termId: termOneId, value: 'eins' })
        .expect(200);

      await importMixed('&overwrite=true').expect(200);
      values = await germanValues();
      expect(values.get(termOneId)).toBe('EINS');
    });

    it('refuses an overwrite value that is not true or false, and imports nothing', async () => {
      await importMixed('&overwrite=maybe').expect(400);

      const values = await germanValues();
      expect(values.get(termOneId)).toBe('eins');
      expect(values.size).toBe(4);
    });

    describe('labels set on a single translation', () => {
      const germanLabels = async () => {
        const res = await request(app.getHttpServer())
          .get(`/api/v1/projects/${testProject.id}/translations/de_DE`)
          .set('Authorization', `Bearer ${testingUser.accessToken}`)
          .expect(200);
        return new Map<string, string[]>(res.body.data.map(t => [t.termId, t.labels.map(label => label.value).sort()]));
      };

      beforeEach(async () => {
        const createLabel = async (value: string): Promise<string> =>
          (
            await request(app.getHttpServer())
              .post(`/api/v1/projects/${testProject.id}/labels`)
              .set('Authorization', `Bearer ${testingUser.accessToken}`)
              .send({ value, color: '#202020' })
              .expect(201)
          ).body.data.id;
        const todoId = await createLabel('todo');
        const needsReviewId = await createLabel('needs-review');

        // todo is a label of the term term.one, and so of its translations; needs-review is a label of the German
        // translations of term.one (filled) and term.empty (empty) only, not of their terms
        await request(app.getHttpServer())
          .post(`/api/v1/projects/${testProject.id}/labels/${todoId}/terms/${termOneId}`)
          .set('Authorization', `Bearer ${testingUser.accessToken}`)
          .expect(201);
        for (const termId of [termOneId, termEmptyId]) {
          await request(app.getHttpServer())
            .post(`/api/v1/projects/${testProject.id}/labels/${needsReviewId}/terms/${termId}/translations/de_DE`)
            .set('Authorization', `Bearer ${testingUser.accessToken}`)
            .expect(201);
        }

        const labels = await germanLabels();
        expect(labels.get(termOneId)).toEqual(['needs-review', 'todo']);
        expect(labels.get(termEmptyId)).toEqual(['needs-review']);
      });

      it('keeps them when an import replaces the translations', async () => {
        await importMixed('').expect(200);

        const values = await germanValues();
        expect(values.get(termOneId)).toBe('EINS');
        expect(values.get(termEmptyId)).toBe('leer');

        const labels = await germanLabels();
        expect(labels.get(termOneId)).toEqual(['needs-review', 'todo']);
        expect(labels.get(termEmptyId)).toEqual(['needs-review']);
        expect(labels.get(termTwoId)).toEqual([]);
        expect(labels.get(termMissingId)).toEqual([]);
      });

      it('keeps them when an import with overwrite=false fills an empty translation', async () => {
        await importMixed('&overwrite=false').expect(200);

        const values = await germanValues();
        expect(values.get(termOneId)).toBe('eins');
        expect(values.get(termEmptyId)).toBe('leer');

        const labels = await germanLabels();
        expect(labels.get(termEmptyId)).toEqual(['needs-review']);
        expect(labels.get(termOneId)).toEqual(['needs-review', 'todo']);
      });
    });
  });

  it('/api/v1/projects/:projectId/imports (POST) should fail import if would exceed plan limits', async () => {
    await request(app.getHttpServer())
      .post(`/api/v1/projects/${testProject.id}/imports?locale=es_MX&format=jsonflat`)
      .set('Authorization', `Bearer ${testingUser.accessToken}`)
      .attach('file', Buffer.from(jsonFlat100), 'file')
      .expect(402);

    await request(app.getHttpServer())
      .get(`/api/v1/projects/${testProject.id}/translations/de_DE`)
      .set('Authorization', `Bearer ${testingUser.accessToken}`)
      .expect(200)
      .expect(res => {
        expect(res.body.data).toHaveLength(2);
        // Remove date fields for comparison
        res.body.data.forEach(x => delete x.date);
        expect(res.body.data).toContainEqual({
          termId: termOneId,
          value: 'eins',
          labels: [],
        });
        expect(res.body.data).toContainEqual({
          termId: termTwoId,
          value: 'zwei',
          labels: [],
        });
      });

    await request(app.getHttpServer())
      .get(`/api/v1/projects/${testProject.id}/translations/fr`)
      .set('Authorization', `Bearer ${testingUser.accessToken}`)
      .expect(200)
      .expect(res => {
        expect(res.body.data).toHaveLength(2);
        // Remove date fields for comparison
        res.body.data.forEach(x => delete x.date);
        expect(res.body.data).toContainEqual({
          termId: termOneId,
          value: 'un',
          labels: [],
        });
        expect(res.body.data).toContainEqual({
          termId: termTwoId,
          value: 'deux',
          labels: [],
        });
      });

    await request(app.getHttpServer())
      .get(`/api/v1/projects/${testProject.id}/terms`)
      .set('Authorization', `Bearer ${testingUser.accessToken}`)
      .expect(200)
      .expect(res => {
        expect(res.body.data).toHaveLength(2);
        const termValues = res.body.data.map(t => t.value);
        expect(termValues).toContainEqual('term.one');
        expect(termValues).toContainEqual('term.two');
      });

    await request(app.getHttpServer())
      .get(`/api/v1/projects/${testProject.id}/translations`)
      .set('Authorization', `Bearer ${testingUser.accessToken}`)
      .expect(200)
      .expect(res => {
        expect(res.body.data).toHaveLength(2);
        const localeCodes = res.body.data.map(t => t.locale.code);
        expect(localeCodes).toContainEqual('de_DE');
        expect(localeCodes).toContainEqual('fr');
      });
  });

  it('/api/v1/projects/:projectId/imports (POST) should import CSV files with trailing empty columns', async () => {
    const csvWithTrailingColumns = 'term.csv.one,first translation,,,\nterm.csv.two,second translation,,,\n';

    await request(app.getHttpServer())
      .post(`/api/v1/projects/${testProject.id}/imports?locale=en&format=csv`)
      .set('Authorization', `Bearer ${testingUser.accessToken}`)
      .attach('file', Buffer.from(csvWithTrailingColumns), 'file')
      .expect(200)
      .expect(res => {
        expect(res.body.data.terms.added).toEqual(2);
        expect(res.body.data.translations.upserted).toEqual(2);
      });
  });

  it('/api/v1/projects/:projectId/imports (POST) should reject malformed CSV files with a bad request error', async () => {
    const csvWithUnquotedDelimiter = 'term.csv.one,an unquoted, comma\n';

    await request(app.getHttpServer())
      .post(`/api/v1/projects/${testProject.id}/imports?locale=en&format=csv`)
      .set('Authorization', `Bearer ${testingUser.accessToken}`)
      .attach('file', Buffer.from(csvWithUnquotedDelimiter), 'file')
      .expect(400)
      .expect(res => {
        expect(res.body.error.code).toEqual('BadRequest');
        // The client gets the parser's guidance, which names the line to fix
        expect(res.body.error.message).toContain('Line 1 has content after the translation column. Values containing commas must be quoted.');
      });
  });

  describe('a term longer than 255 characters', () => {
    // The term column holds 255 characters: Postgres and MySQL refuse a longer value, and the term routes refuse it too
    const termsOfProject = async () => {
      const res = await request(app.getHttpServer())
        .get(`/api/v1/projects/${testProject.id}/terms`)
        .set('Authorization', `Bearer ${testingUser.accessToken}`)
        .expect(200);
      return res.body.data.map(term => term.value).sort();
    };

    it('refuses the whole import with a 400 that names the term, and imports nothing', async () => {
      const longTerm = 'long.key.' + 'x'.repeat(247);
      expect(longTerm).toHaveLength(256);
      const file = JSON.stringify({ 'term.ok': 'fine', [longTerm]: 'too long' });

      await request(app.getHttpServer())
        .post(`/api/v1/projects/${testProject.id}/imports?locale=de_DE&format=jsonflat`)
        .set('Authorization', `Bearer ${testingUser.accessToken}`)
        .attach('file', Buffer.from(file), 'file')
        .expect(400)
        .expect(res => {
          expect(res.body.error.code).toEqual('BadRequest');
          expect(res.body.error.message).toContain('255');
          // Named by its start, cut so the message stays short
          expect(res.body.error.message).toContain(longTerm.slice(0, 40));
          expect(res.body.error.message).not.toContain(longTerm);
        });

      expect(await termsOfProject()).toEqual(['term.one', 'term.two']);
    });

    it('imports a term of exactly 255 characters, counted as code points', async () => {
      const longTerm = 'long.key.' + 'x'.repeat(246);
      expect(longTerm).toHaveLength(255);
      // 255 characters, 510 UTF-16 code units
      const emojiTerm = 'emoji.' + '😀'.repeat(249);
      expect([...emojiTerm]).toHaveLength(255);
      const file = JSON.stringify({ [longTerm]: 'lang', [emojiTerm]: 'smile' });

      await request(app.getHttpServer())
        .post(`/api/v1/projects/${testProject.id}/imports?locale=de_DE&format=jsonflat`)
        .set('Authorization', `Bearer ${testingUser.accessToken}`)
        .attach('file', Buffer.from(file), 'file')
        .expect(200)
        .expect(res => {
          expect(res.body.data.terms.added).toEqual(2);
        });

      expect(await termsOfProject()).toEqual([emojiTerm, longTerm, 'term.one', 'term.two'].sort());
    });

    it('refuses a gettext PO file whose source sentence (the msgid) is longer than 255 characters', async () => {
      const sentence = 'In gettext the source sentence is the key of an entry, so a long sentence makes a long key. '.repeat(3).slice(0, 256);
      expect(sentence).toHaveLength(256);
      const poWith = (msgid: string) =>
        [
          'msgid ""',
          'msgstr ""',
          '"Content-Type: text/plain; charset=UTF-8\\n"',
          '',
          'msgid "Save"',
          'msgstr "Speichern"',
          '',
          `msgid "${msgid}"`,
          'msgstr "Dieser Satz ist der Schlüssel"',
          '',
        ].join('\n');

      await request(app.getHttpServer())
        .post(`/api/v1/projects/${testProject.id}/imports?locale=de_DE&format=po`)
        .set('Authorization', `Bearer ${testingUser.accessToken}`)
        .attach('file', Buffer.from(poWith(sentence)), 'file')
        .expect(400)
        .expect(res => {
          expect(res.body.error.code).toEqual('BadRequest');
          expect(res.body.error.message).toContain('255');
          expect(res.body.error.message).toContain(sentence.slice(0, 40));
        });

      expect(await termsOfProject()).toEqual(['term.one', 'term.two']);

      // One character shorter, the same file imports
      await request(app.getHttpServer())
        .post(`/api/v1/projects/${testProject.id}/imports?locale=de_DE&format=po`)
        .set('Authorization', `Bearer ${testingUser.accessToken}`)
        .attach('file', Buffer.from(poWith(sentence.slice(0, 255))), 'file')
        .expect(200)
        .expect(res => {
          expect(res.body.data.terms.added).toEqual(2);
        });

      expect(await termsOfProject()).toEqual(['Save', sentence.slice(0, 255), 'term.one', 'term.two'].sort());
    });

    // SQLite does not limit the column: an import before the check stored such a term, and its translations stay importable
    (isDbType(DbType.BETTER_SQLITE3) ? it : it.skip)('imports the translation of a longer term that is stored already (SQLite)', async () => {
      const storedTerm = 'stored.key.' + 'x'.repeat(290);
      await app
        .get(Connection)
        .getRepository(Term)
        .save({ value: storedTerm, project: { id: testProject.id } });
      const newTerm = 'new.key.' + 'y'.repeat(290);

      await request(app.getHttpServer())
        .post(`/api/v1/projects/${testProject.id}/imports?locale=de_DE&format=jsonflat`)
        .set('Authorization', `Bearer ${testingUser.accessToken}`)
        .attach('file', Buffer.from(JSON.stringify({ [storedTerm]: 'lang', 'term.ok': 'fine' })), 'file')
        .expect(200)
        .expect(res => {
          expect(res.body.data.terms.added).toEqual(1);
          expect(res.body.data.translations.upserted).toEqual(2);
        });

      // A longer term the import would add is still refused, and named
      await request(app.getHttpServer())
        .post(`/api/v1/projects/${testProject.id}/imports?locale=de_DE&format=jsonflat`)
        .set('Authorization', `Bearer ${testingUser.accessToken}`)
        .attach('file', Buffer.from(JSON.stringify({ [storedTerm]: 'lang', [newTerm]: 'neu' })), 'file')
        .expect(400)
        .expect(res => {
          expect(res.body.error.message).toContain(newTerm.slice(0, 40));
        });

      expect(await termsOfProject()).toEqual([storedTerm, 'term.ok', 'term.one', 'term.two']);
    });
  });

  describe('a translation larger than 65,535 bytes', () => {
    // On MySQL a translation and its history are TEXT columns, which hold 65,535 bytes of UTF-8. The import refuses a larger
    // value on every database, so a file imports the same way on each of them
    const maxBytes = 65535;

    const importInto = (localeCode: string, file: string, query = '') =>
      request(app.getHttpServer())
        .post(`/api/v1/projects/${testProject.id}/imports?locale=${localeCode}&format=jsonflat${query}`)
        .set('Authorization', `Bearer ${testingUser.accessToken}`)
        .attach('file', Buffer.from(file), 'file');

    const termsOfProject = async () => {
      const res = await request(app.getHttpServer())
        .get(`/api/v1/projects/${testProject.id}/terms`)
        .set('Authorization', `Bearer ${testingUser.accessToken}`)
        .expect(200);
      return res.body.data.map(term => term.value).sort();
    };

    const localesOfProject = async () => {
      const res = await request(app.getHttpServer())
        .get(`/api/v1/projects/${testProject.id}/translations`)
        .set('Authorization', `Bearer ${testingUser.accessToken}`)
        .expect(200);
      return res.body.data.map(projectLocale => projectLocale.locale.code).sort();
    };

    const germanValues = async () => {
      const res = await request(app.getHttpServer())
        .get(`/api/v1/projects/${testProject.id}/translations/de_DE`)
        .set('Authorization', `Bearer ${testingUser.accessToken}`)
        .expect(200);
      return new Map<string, string>(res.body.data.map(t => [t.termId, t.value]));
    };

    const germanHistoryOf = async (termId: string) => {
      const res = await request(app.getHttpServer())
        .get(`/api/v1/projects/${testProject.id}/translations/de_DE/history?termId=${termId}`)
        .set('Authorization', `Bearer ${testingUser.accessToken}`)
        .expect(200);
      return res.body.data.map(entry => [entry.revision, entry.previousValue, entry.value]);
    };

    it('refuses the whole import with a 400 that names the term, and imports nothing', async () => {
      const longKey = 'legal.license.the.full.text.of.the.license.of.this.app';
      const value = 'x'.repeat(maxBytes + 1);
      const file = JSON.stringify({ 'term.one': 'EINS', 'term.new': 'neu', [longKey]: value });

      // Into a locale of the project, and into one the import would add
      for (const localeCode of ['de_DE', 'nb_NO']) {
        await importInto(localeCode, file)
          .expect(400)
          .expect(res => {
            expect(res.body.error.code).toEqual('BadRequest');
            expect(res.body.error.message).toContain('65535 bytes');
            // Named by its start, cut so the message stays short
            expect(res.body.error.message).toContain(longKey.slice(0, 40));
            expect(res.body.error.message).not.toContain(longKey);
          });
      }

      expect(await termsOfProject()).toEqual(['term.one', 'term.two']);
      expect(await localesOfProject()).toEqual(['de_DE', 'fr']);
      const values = await germanValues();
      expect(values.get(termOneId)).toBe('eins');
      expect(values.size).toBe(2);
      expect(await germanHistoryOf(termOneId)).toEqual([[1, '', 'eins']]);
    });

    it('counts the size in UTF-8 bytes: 20,000 emoji (80,000 bytes) are refused', async () => {
      const emoji = '😀'.repeat(20000);
      expect([...emoji]).toHaveLength(20000);
      expect(Buffer.byteLength(emoji, 'utf8')).toBe(80000);

      await importInto('de_DE', JSON.stringify({ 'term.smile': emoji }))
        .expect(400)
        .expect(res => {
          expect(res.body.error.code).toEqual('BadRequest');
          expect(res.body.error.message).toContain('"term.smile"');
        });

      expect(await termsOfProject()).toEqual(['term.one', 'term.two']);
    });

    it('imports a translation of exactly 65,535 bytes', async () => {
      // 16,383 emoji of 4 bytes, and 3 letters
      const emojiValue = '😀'.repeat(16383) + 'end';
      expect(Buffer.byteLength(emojiValue, 'utf8')).toBe(maxBytes);
      const letterValue = 'x'.repeat(maxBytes);

      await importInto('de_DE', JSON.stringify({ 'term.one': emojiValue, 'term.big': letterValue }))
        .expect(200)
        .expect(res => {
          expect(res.body.data.terms.added).toEqual(1);
          expect(res.body.data.translations.upserted).toEqual(2);
        });

      const values = await germanValues();
      expect(values.get(termOneId)).toBe(emojiValue);
      expect([...values.values()]).toContain(letterValue);
      expect(await germanHistoryOf(termOneId)).toEqual([
        [2, 'eins', emojiValue],
        [1, '', 'eins'],
      ]);
    });

    it('skips a larger translation of a filled term when overwrite is false, and imports the rest', async () => {
      const file = JSON.stringify({ 'term.one': 'x'.repeat(70000), 'term.new': 'neu' });

      await importInto('de_DE', file, '&overwrite=false')
        .expect(200)
        .expect({
          data: {
            terms: { added: 1, skipped: 1 },
            translations: { upserted: 1 },
          },
        });

      const values = await germanValues();
      expect(values.get(termOneId)).toBe('eins');
      expect([...values.values()]).toContain('neu');

      // Without the option the import would write that value, and is refused
      await importInto('de_DE', file)
        .expect(400)
        .expect(res => {
          expect(res.body.error.message).toContain('"term.one"');
        });
      expect((await germanValues()).get(termOneId)).toBe('eins');
    });
  });

  it('/api/v1/projects/:projectId/imports (POST) should not count an existing locale again when importing new terms into it', async () => {
    const project = await createTestProject(app, testingUser);
    const sixtyTerms = (await jsonFlatExporter({
      translations: new Array(60).fill(0).map((_, index) => ({ term: `sixty.${index}`, translation: `value ${index}` })),
    })) as string;

    await request(app.getHttpServer())
      .post(`/api/v1/projects/${project.id}/translations`)
      .set('Authorization', `Bearer ${testingUser.accessToken}`)
      .send({ code: 'de_DE' })
      .expect(201);

    // One locale and 60 strings in total, within the limit of 100
    await request(app.getHttpServer())
      .post(`/api/v1/projects/${project.id}/imports?locale=de_DE&format=jsonflat`)
      .set('Authorization', `Bearer ${testingUser.accessToken}`)
      .attach('file', Buffer.from(sixtyTerms), 'file')
      .expect(200)
      .expect({
        data: {
          terms: { added: 60, skipped: 0 },
          translations: { upserted: 60 },
        },
      });
  });

  it('/api/v1/projects/:projectId/imports (POST) should count a locale created by the import once', async () => {
    const project = await createTestProject(app, testingUser);
    const fortyTerms = (await jsonFlatExporter({
      translations: new Array(40).fill(0).map((_, index) => ({ term: `forty.${index}`, translation: `value ${index}` })),
    })) as string;

    await request(app.getHttpServer())
      .post(`/api/v1/projects/${project.id}/imports?locale=de_DE&format=jsonflat`)
      .set('Authorization', `Bearer ${testingUser.accessToken}`)
      .attach('file', Buffer.from(fortyTerms), 'file')
      .expect(200);

    // The same 40 terms into a new locale: two locales and 40 terms are 80 strings, within the limit of 100
    await request(app.getHttpServer())
      .post(`/api/v1/projects/${project.id}/imports?locale=fr&format=jsonflat`)
      .set('Authorization', `Bearer ${testingUser.accessToken}`)
      .attach('file', Buffer.from(fortyTerms), 'file')
      .expect(200)
      .expect({
        data: {
          terms: { added: 0, skipped: 40 },
          translations: { upserted: 40 },
        },
      });
  });

  it('/api/v1/projects/:projectId/imports (POST) should refuse an import that goes one string over the plan limit', async () => {
    const project = await createTestProject(app, testingUser);
    const hundredTerms = (await jsonFlatExporter({
      translations: new Array(100).fill(0).map((_, index) => ({ term: `hundred.${index}`, translation: `value ${index}` })),
    })) as string;
    const oneMoreTerm = (await jsonFlatExporter({ translations: [{ term: 'one.more', translation: 'value' }] })) as string;

    await request(app.getHttpServer())
      .post(`/api/v1/projects/${project.id}/translations`)
      .set('Authorization', `Bearer ${testingUser.accessToken}`)
      .send({ code: 'de_DE' })
      .expect(201);

    // One locale and 100 terms are exactly the limit of 100
    await request(app.getHttpServer())
      .post(`/api/v1/projects/${project.id}/imports?locale=de_DE&format=jsonflat`)
      .set('Authorization', `Bearer ${testingUser.accessToken}`)
      .attach('file', Buffer.from(hundredTerms), 'file')
      .expect(200);

    // One more term would make 101 strings
    await request(app.getHttpServer())
      .post(`/api/v1/projects/${project.id}/imports?locale=de_DE&format=jsonflat`)
      .set('Authorization', `Bearer ${testingUser.accessToken}`)
      .attach('file', Buffer.from(oneMoreTerm), 'file')
      .expect(402);

    await request(app.getHttpServer())
      .get(`/api/v1/projects/${project.id}/terms`)
      .set('Authorization', `Bearer ${testingUser.accessToken}`)
      .expect(200)
      .expect(res => {
        expect(res.body.data).toHaveLength(100);
      });
  });

  it('/api/v1/projects/:projectId/imports (POST) should count the locale an import creates against the plan limit', async () => {
    const project = await createTestProject(app, testingUser);
    const fortyTerms = (await jsonFlatExporter({
      translations: new Array(40).fill(0).map((_, index) => ({ term: `forty.${index}`, translation: `value ${index}` })),
    })) as string;
    const elevenNewTerms = (await jsonFlatExporter({
      translations: new Array(11).fill(0).map((_, index) => ({ term: `eleven.${index}`, translation: `value ${index}` })),
    })) as string;

    await request(app.getHttpServer())
      .post(`/api/v1/projects/${project.id}/imports?locale=de_DE&format=jsonflat`)
      .set('Authorization', `Bearer ${testingUser.accessToken}`)
      .attach('file', Buffer.from(fortyTerms), 'file')
      .expect(200);

    // A new locale and 11 new terms: two locales and 51 terms are 102 strings, over the limit of 100
    await request(app.getHttpServer())
      .post(`/api/v1/projects/${project.id}/imports?locale=fr&format=jsonflat`)
      .set('Authorization', `Bearer ${testingUser.accessToken}`)
      .attach('file', Buffer.from(elevenNewTerms), 'file')
      .expect(402);

    // The refused import kept nothing: no fr locale and still 40 terms
    await request(app.getHttpServer())
      .get(`/api/v1/projects/${project.id}/translations`)
      .set('Authorization', `Bearer ${testingUser.accessToken}`)
      .expect(200)
      .expect(res => {
        expect(res.body.data.map(t => t.locale.code)).toEqual(['de_DE']);
      });

    await request(app.getHttpServer())
      .get(`/api/v1/projects/${project.id}/terms`)
      .set('Authorization', `Bearer ${testingUser.accessToken}`)
      .expect(200)
      .expect(res => {
        expect(res.body.data).toHaveLength(40);
      });
  });

  it('/api/v1/projects/:projectId/imports (POST) should import the units of every XLIFF group without an id', async () => {
    const xliff = `<?xml version="1.0" encoding="UTF-8" ?>
      <xliff version="1.2" xmlns="urn:oasis:names:tc:xliff:document:1.2">
        <file source-language="en" target-language="de" datatype="plaintext" original="ng2.template">
          <body>
            <group resname="g1">
              <trans-unit id="group.a">
                <source>Open</source>
                <target>Öffnen</target>
              </trans-unit>
            </group>
            <group resname="g2">
              <trans-unit id="group.b">
                <source>Close</source>
                <target>Schließen</target>
              </trans-unit>
            </group>
          </body>
        </file>
      </xliff>`;

    await request(app.getHttpServer())
      .post(`/api/v1/projects/${testProject.id}/imports?locale=de_DE&format=xliff12`)
      .set('Authorization', `Bearer ${testingUser.accessToken}`)
      .attach('file', Buffer.from(xliff), 'file')
      .expect(200)
      .expect({
        data: {
          terms: { added: 2, skipped: 0 },
          translations: { upserted: 2 },
        },
      });

    const terms = await request(app.getHttpServer())
      .get(`/api/v1/projects/${testProject.id}/terms`)
      .set('Authorization', `Bearer ${testingUser.accessToken}`)
      .expect(200);
    const termIds = new Map<string, string>(terms.body.data.map(term => [term.value, term.id]));
    expect(termIds.has('group.a')).toBe(true);
    expect(termIds.has('group.b')).toBe(true);

    await request(app.getHttpServer())
      .get(`/api/v1/projects/${testProject.id}/translations/de_DE`)
      .set('Authorization', `Bearer ${testingUser.accessToken}`)
      .expect(200)
      .expect(res => {
        const values = res.body.data.map(translation => ({ termId: translation.termId, value: translation.value }));
        expect(values).toContainEqual({ termId: termIds.get('group.a'), value: 'Öffnen' });
        expect(values).toContainEqual({ termId: termIds.get('group.b'), value: 'Schließen' });
      });
  });

  it('/api/v1/projects/:projectId/imports (POST) should keep the entities in the attributes of an Android XML inline tag', async () => {
    const value = 'Go <a href="?a=1&amp;b=2" title="&amp;lt;b&amp;gt;">here</a>';
    const xml = `<?xml version="1.0" encoding="utf-8"?><resources><string name="link">${value}</string></resources>`;

    await request(app.getHttpServer())
      .post(`/api/v1/projects/${testProject.id}/imports?locale=de_DE&format=androidxml`)
      .set('Authorization', `Bearer ${testingUser.accessToken}`)
      .attach('file', Buffer.from(xml), 'file')
      .expect(200)
      .expect({
        data: {
          terms: { added: 1, skipped: 0 },
          translations: { upserted: 1 },
        },
      });

    const terms = await request(app.getHttpServer())
      .get(`/api/v1/projects/${testProject.id}/terms`)
      .set('Authorization', `Bearer ${testingUser.accessToken}`)
      .expect(200);
    const termId = terms.body.data.find(term => term.value === 'link').id;

    await request(app.getHttpServer())
      .get(`/api/v1/projects/${testProject.id}/translations/de_DE`)
      .set('Authorization', `Bearer ${testingUser.accessToken}`)
      .expect(200)
      .expect(res => {
        expect(res.body.data.map(translation => ({ termId: translation.termId, value: translation.value }))).toContainEqual({ termId, value });
      });

    // The exported file reads back as the value that was imported
    const exported = await request(app.getHttpServer())
      .get(`/api/v1/projects/${testProject.id}/exports?locale=de_DE&format=androidxml&untranslated=false`)
      .set('Authorization', `Bearer ${testingUser.accessToken}`)
      .expect(200);
    const parsed = await androidXmlParser(Buffer.from(exported.body).toString('utf-8'));
    expect(parsed.translations.find(t => t.term === 'link')).toEqual({ term: 'link', translation: value });
  });

  it('/api/v1/projects/:projectId/imports (POST) should not import if params are missing or invalid', async () => {
    // Missing payload
    await request(app.getHttpServer())
      .post(`/api/v1/projects/${testProject.id}/imports?locale=de_DE&format=xliff12`)
      .set('Authorization', `Bearer ${testingUser.accessToken}`)
      .expect(400);

    // Missing locale
    await request(app.getHttpServer())
      .post(`/api/v1/projects/${testProject.id}/imports?format=xliff12`)
      .set('Authorization', `Bearer ${testingUser.accessToken}`)
      .attach('file', Buffer.from('<xml />'), 'file')
      .expect(400);

    // Unknown locale
    await request(app.getHttpServer())
      .post(`/api/v1/projects/${testProject.id}/imports?locale=de_MX&format=xliff12`)
      .set('Authorization', `Bearer ${testingUser.accessToken}`)
      .attach('file', Buffer.from('<xml />'), 'file')
      .expect(404);
  });

  it('/api/v1/projects/:projectId/imports should not access imports resource if not authenticated', async () => {
    await request(app.getHttpServer()).post(`/api/v1/projects/${testProject.id}/imports`).attach('file', Buffer.from('<xml />'), 'file').expect(401);
  });

  it('/api/v1/projects/:projectId/imports should not access imports resource if not authorized', async () => {
    await request(app.getHttpServer())
      .post(`/api/v1/projects/${testProject.id}/imports?locale=de_DE&format=xliff12`)
      .set('Authorization', `Bearer ${anotherUser.accessToken}`)
      .attach('file', Buffer.from('<xml />'), 'file')
      .expect(404);
  });

  afterEach(async () => {
    await app.get(Connection).close();
    await app.close();
  });
});
