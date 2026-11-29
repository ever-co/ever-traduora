import { MigrationInterface, QueryRunner } from 'typeorm';
import { config } from '../config';
import { DbType } from '../utils/database-type-helper';

/**
 * SQLite: puts back the index on `translation`'s modification date (1795046400000-ever-platform), which the monthly count
 * of changed translations reads. 1785664547143-restore-translation-foreign-keys rebuilds the table and creates only the
 * indexes of the initial migration, so on a database that had run 1795046400000 before it (every install upgraded from a
 * release with the anonymous statistics) the index is gone. A fresh database runs the rebuild first and keeps the index:
 * then this does nothing. PostgreSQL and MySQL do not rebuild the table.
 */
export class restoreTranslationModifiedIndex1795566000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    if (config.db.default.type === DbType.BETTER_SQLITE3) {
      await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_translation_date_modified" ON "translation" ("date_modified")`);
    }
  }

  public async down(): Promise<void> {
    // The index belongs to 1795046400000-ever-platform, whose down drops it
  }
}
