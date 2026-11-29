import { INestApplication } from '@nestjs/common';
import * as request from 'supertest';
import { DataSource } from 'typeorm';
import { DbType, isDbType } from '../src/utils/database-type-helper';
import { createAndMigrateApp, createTestProject, signupTestUser, TestingProject, TestingUser } from './util';

/** The migrations an install upgraded from a release with the anonymous statistics runs after 1795046400000-ever-platform */
const REBUILD_AND_AFTER = [1785664547143, 1795566000000];

/**
 * SQLite: the rebuild of `translation` that restores its foreign keys (1785664547143) runs on an upgraded install after
 * 1795046400000-ever-platform created the index on its modification date. The upgrade must keep that index, the
 * translations and their labels.
 */
describe('Upgrade of the translation table (e2e)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let user: TestingUser;
  let project: TestingProject;
  let termId: string;

  const auth = () => ({ Authorization: `Bearer ${user.accessToken}` });
  const indexNames = async (): Promise<string[]> => (await dataSource.query(`PRAGMA index_list("translation")`)).map(index => index.name).sort();

  beforeEach(async () => {
    app = await createAndMigrateApp();
    dataSource = app.get(DataSource);
    user = await signupTestUser(app);
    project = await createTestProject(app, user);

    const label = await request(app.getHttpServer())
      .post(`/api/v1/projects/${project.id}/labels`)
      .set(auth())
      .send({ value: 'todo', color: '#202020' })
      .expect(201);
    const term = await request(app.getHttpServer()).post(`/api/v1/projects/${project.id}/terms`).set(auth()).send({ value: 'term.one' }).expect(201);
    termId = term.body.data.id;
    await request(app.getHttpServer()).post(`/api/v1/projects/${project.id}/translations`).set(auth()).send({ code: 'de_DE' }).expect(201);
    await request(app.getHttpServer())
      .patch(`/api/v1/projects/${project.id}/translations/de_DE`)
      .set(auth())
      .send({ termId, value: 'eins' })
      .expect(200);
    await request(app.getHttpServer())
      .post(`/api/v1/projects/${project.id}/labels/${label.body.data.id}/terms/${termId}/translations/de_DE`)
      .set(auth())
      .expect(201);
  });

  afterEach(async () => {
    await app.close();
  });

  (isDbType(DbType.BETTER_SQLITE3) ? it : it.skip)('keeps the index on the modification date, the translations and their labels', async () => {
    expect(await indexNames()).toContain('IDX_translation_date_modified');

    // The database of an upgraded install: the rebuild and what follows it have not run yet
    await dataSource.query(`DELETE FROM "migrations" WHERE "timestamp" IN (${REBUILD_AND_AFTER.join(', ')})`);
    await dataSource.runMigrations();

    expect(await indexNames()).toEqual(
      expect.arrayContaining(['IDX_translation_date_modified', 'IDX_translation_project_locale_id', 'IDX_translation_term_id']),
    );
    const foreignKeys = await dataSource.query(`PRAGMA foreign_key_list("translation")`);
    expect(foreignKeys.map(key => [key.table, key.on_delete]).sort()).toEqual([
      ['project_locale', 'CASCADE'],
      ['term', 'CASCADE'],
    ]);
    expect(await dataSource.query(`PRAGMA foreign_key_check`)).toEqual([]);

    await request(app.getHttpServer())
      .get(`/api/v1/projects/${project.id}/translations/de_DE`)
      .set(auth())
      .expect(200)
      .expect(res => {
        expect(res.body.data).toHaveLength(1);
        expect(res.body.data[0].termId).toEqual(termId);
        expect(res.body.data[0].value).toEqual('eins');
        expect(res.body.data[0].labels.map(label => label.value)).toEqual(['todo']);
      });
  });
});
