import { ArgumentsHost, Catch, ExceptionFilter } from '@nestjs/common';
import {
  AccessUndeclaredException,
  AccountException,
  AuthProviderException,
  EverPlatformException,
  FormatCannotHoldTermsException,
  MalformedImportException,
  OrganizationException,
  PlanLimitException,
  PublishedPasswordException,
} from '../errors';
import { isTransientDatabaseError } from '../utils/database-locks';

@Catch()
export class CustomExceptionFilter implements ExceptionFilter {
  catch(exception: any, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse();

    if (exception instanceof AuthProviderException) {
      // Sign-in flow outcomes keep their status and code; the details may hold a sealed sign-up or connect record
      response.setHeader('Cache-Control', 'no-store');
      response.status(exception.getStatus()).json({
        error: {
          code: exception.code,
          message: exception.message,
          ...(exception.details ? { details: exception.details } : {}),
        },
      });
    } else if (
      exception instanceof EverPlatformException ||
      exception instanceof OrganizationException ||
      exception instanceof AccountException ||
      exception instanceof AccessUndeclaredException
    ) {
      // Answers of the optional Ever Platform routes, of the organizations and about the caller's account keep their
      // status and code
      response.status(exception.getStatus()).json({
        error: {
          code: exception.code,
          message: exception.message,
        },
      });
    } else if (exception instanceof PlanLimitException) {
      // A plan limit of the organization: what it allows, what is used, and the plan, for the upgrade message
      response.status(402).json({
        error: {
          code: exception.code,
          message: exception.message,
          resource: exception.resource,
          limit: exception.limit,
          // Only for a caller who may read the organization's usage (owner, admin)
          ...(exception.used === undefined ? {} : { used: exception.used, plan: exception.plan }),
        },
      });
    } else if (exception instanceof FormatCannotHoldTermsException || exception instanceof MalformedImportException) {
      // The message names the terms the export format cannot hold, or the part of an import file the parser cannot read.
      // Checked before the database errors below: some of them are recognized by their message, which a term name could repeat.
      response.status(400).json({
        error: {
          code: 'BadRequest',
          message: exception.message,
        },
      });
    } else if (
      // Re-map forbidden to not found (TypeORM 0.3 names the error 'EntityNotFoundError', older versions 'EntityNotFound')
      exception.name === 'EntityNotFoundError' ||
      exception.name === 'EntityNotFound' ||
      exception.status === 404 ||
      exception.status === 403
    ) {
      response.status(404).json({
        error: {
          code: 'NotFound',
          message: 'The requested resource could not be found',
        },
      });
    } else if (this.isInvalidUuidError(exception)) {
      // PostgreSQL UUID syntax errors should be treated as "not found"
      response.status(404).json({
        error: {
          code: 'NotFound',
          message: 'The requested resource could not be found',
        },
      });
    } else if (this.isUniqueConstraintViolation(exception)) {
      response.status(409).json({
        error: {
          code: 'AlreadyExists',
          message: 'This resource already exists',
        },
      });
    } else if (isTransientDatabaseError(exception)) {
      // A deadlock or lock timeout with another request: nothing was changed, and the same request can be sent again
      response.setHeader('Retry-After', '1');
      response.status(503).json({
        error: {
          code: 'Busy',
          message: 'The request conflicted with another change, please try again',
        },
      });
    } else if (this.isSqliteError(exception)) {
      // SQLite generic errors - log for debugging and return internal error
      console.error('SQLite Error Details:', {
        name: exception.name,
        code: exception.code,
        message: exception.message,
        stack: exception.stack,
        sql: exception.sql,
        parameters: exception.parameters,
      });
      response.status(500).json({
        error: {
          code: 'Internal',
          message: 'An internal error occurred',
        },
      });
    } else if (exception.status === 401) {
      response.status(401).json({
        error: {
          code: 'Unauthorized',
          message: 'You are not authorized to access this resource',
        },
      });
    } else if (exception instanceof PublishedPasswordException) {
      response.status(400).json({
        error: {
          code: 'PublishedPassword',
          message: 'This password is publicly known, please choose a different one',
        },
      });
    } else if (exception.status === 400 || exception.code === 'ER_DATA_TOO_LONG') {
      response.status(400).json({
        error: {
          code: 'BadRequest',
          message: 'Your request seems to be invalid or malformed',
        },
      });
    } else if (exception.status === 429) {
      response.status(429).json({
        error: {
          code: 'TooManyRequests',
          message: 'You are sending too many requests, please try again later',
        },
      });
    } else if (exception.status === 422) {
      response.status(422).json({
        error: {
          code: 'UnprocessableEntity',
          message: 'We understood the request, but are unable to process it',
        },
      });
    } else if (exception.status === 402) {
      response.status(402).json({
        error: {
          code: 'PaymentRequired',
          message: 'You seem to have reached your plan limit',
        },
      });
    } else if (exception.status === 413) {
      response.status(413).json({
        error: {
          code: 'PayloadTooLarge',
          message: 'Payload too large',
        },
      });
    } else {
      console.error(exception);
      response.status(500).json({
        error: {
          code: 'Internal',
          // tslint:disable-next-line:quotemark
          message: "Something wen't wrong, that's all we know",
        },
      });
    }
  }
  private isUniqueConstraintViolation(exception: any): boolean {
    return (
      exception.status === 409 ||
      (exception.name === 'QueryFailedError' && exception.code === 'ER_DUP_ENTRY') || // MySQL
      (exception.name === 'QueryFailedError' && exception.code === '23505') || // PostgreSQL unique constraint violation
      (exception.name === 'SqliteError' && exception.code === 'SQLITE_CONSTRAINT_UNIQUE') || // SQLite unique constraint
      (exception.name === 'QueryFailedError' && exception.code === 'SQLITE_CONSTRAINT_UNIQUE') || // SQLite via TypeORM
      (exception.errno === 19 && exception.code === 'SQLITE_CONSTRAINT') || // SQLite constraint error
      (exception.message && exception.message.includes('UNIQUE constraint failed')) // SQLite unique constraint message
    );
  }

  private isInvalidUuidError(exception: any): boolean {
    return (
      exception.name === 'QueryFailedError' &&
      exception.code === '22P02' && // PostgreSQL invalid input syntax error
      exception.message &&
      exception.message.includes('invalid input syntax for type uuid')
    );
  }

  private isSqliteError(exception: any): boolean {
    return exception.name === 'SqliteError' && exception.code === 'SQLITE_ERROR';
  }
}
