import { Connection } from 'typeorm';
import { INestApplication } from '@nestjs/common';
import { getRepositoryToken } from '@nestjs/typeorm';
import * as request from 'supertest';
import { ProjectLocale } from '../src/entity/project-locale.entity';
import { Term } from '../src/entity/term.entity';
import './util';
import { createAndMigrateApp, createTestProject, signupTestUser, TestingProject, TestingUser } from './util';

describe('TranslationController (e2e)', () => {
  let app: INestApplication;
  let testingUser: TestingUser;
  let anotherUser: TestingUser;
  let testProject: TestingProject;
  let termId: string;

  beforeEach(async () => {
    app = await createAndMigrateApp();
    testingUser = await signupTestUser(app);
    anotherUser = await signupTestUser(app, 'another-user@test.com');
    testProject = await createTestProject(app, testingUser);

    {
      const res = await request(app.getHttpServer())
        .post(`/api/v1/projects/${testProject.id}/terms`)
        .set('Authorization', `Bearer ${testingUser.accessToken}`)
        .send({
          value: 'term.one',
        });
      termId = res.body.data.id;
    }
  });

  it('/api/v1/projects/:projectId/translations (POST) should create project locale', async () => {
    await request(app.getHttpServer())
      .post(`/api/v1/projects/${testProject.id}/translations`)
      .set('Authorization', `Bearer ${testingUser.accessToken}`)
      .send({
        code: 'de_DE',
      })
      .expect(201)
      .expect(res => {
        expect(res.body.data).toHaveExactProperties(['id', 'locale', 'date']);
        expect(res.body.data.locale).toHaveExactProperties(['code', 'region', 'language']);
      });

    await request(app.getHttpServer())
      .post(`/api/v1/projects/${testProject.id}/translations`)
      .set('Authorization', `Bearer ${testingUser.accessToken}`)
      .send({
        code: 'fr',
      })
      .expect(201)
      .expect(res => {
        expect(res.body.data).toHaveExactProperties(['id', 'locale', 'date']);
        expect(res.body.data.locale).toHaveExactProperties(['code', 'region', 'language']);
      });
  });

  it('/api/v1/projects/:projectId/translations (POST) should fail if locale already exists for project', async () => {
    await request(app.getHttpServer())
      .post(`/api/v1/projects/${testProject.id}/translations`)
      .set('Authorization', `Bearer ${testingUser.accessToken}`)
      .send({
        code: 'de_DE',
      })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/projects/${testProject.id}/translations`)
      .set('Authorization', `Bearer ${testingUser.accessToken}`)
      .send({
        code: 'de_DE',
      })
      .expect(409);
  });

  it('/api/v1/projects/:projectId/translations (POST) should not create project locale if missing/invalid data or locale not known', async () => {
    await request(app.getHttpServer())
      .post(`/api/v1/projects/${testProject.id}/translations`)
      .set('Authorization', `Bearer ${testingUser.accessToken}`)
      .expect(400);

    await request(app.getHttpServer())
      .post(`/api/v1/projects/${testProject.id}/translations`)
      .set('Authorization', `Bearer ${testingUser.accessToken}`)
      .send({
        code: 'dd_DD',
      })
      .expect(404);
  });

  it('/api/v1/projects/:projectId/translations (GET) should find project locales', async () => {
    await request(app.getHttpServer())
      .post(`/api/v1/projects/${testProject.id}/translations`)
      .set('Authorization', `Bearer ${testingUser.accessToken}`)
      .send({
        code: 'de_DE',
      })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/projects/${testProject.id}/translations`)
      .set('Authorization', `Bearer ${testingUser.accessToken}`)
      .send({
        code: 'fr',
      })
      .expect(201);

    await request(app.getHttpServer())
      .get(`/api/v1/projects/${testProject.id}/translations`)
      .set('Authorization', `Bearer ${testingUser.accessToken}`)
      .expect(200)
      .expect(res => {
        expect(res.body.data).toHaveLength(2);

        expect(res.body.data[0]).toHaveExactProperties(['id', 'locale', 'date']);

        expect(res.body.data[0]).toHaveProperty('locale.code');
        expect(res.body.data[0].locale.code).toEqual('de_DE');
        expect(res.body.data[1].locale.code).toEqual('fr');
      });
  });

  it('/api/v1/projects/:projectId/translations/:localeCode (PATCH) should update translation for existing terms', async () => {
    await request(app.getHttpServer())
      .post(`/api/v1/projects/${testProject.id}/translations`)
      .set('Authorization', `Bearer ${testingUser.accessToken}`)
      .send({
        code: 'de_DE',
      })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/projects/${testProject.id}/translations`)
      .set('Authorization', `Bearer ${testingUser.accessToken}`)
      .send({
        code: 'fr',
      })
      .expect(201);

    await request(app.getHttpServer())
      .patch(`/api/v1/projects/${testProject.id}/translations/de_DE`)
      .set('Authorization', `Bearer ${testingUser.accessToken}`)
      .send({
        termId,
        value: 'eins',
      })
      .expect(200)
      .expect(res => {
        expect(res.body.data).toHaveExactProperties(['termId', 'value', 'labels', 'date']);
      });

    await request(app.getHttpServer())
      .patch(`/api/v1/projects/${testProject.id}/translations/fr`)
      .set('Authorization', `Bearer ${testingUser.accessToken}`)
      .send({
        termId,
        value: 'un',
      })
      .expect(200)
      .expect(res => {
        expect(res.body.data).toHaveExactProperties(['termId', 'value', 'labels', 'date']);
      });
  });

  it('/api/v1/projects/:projectId/translations/:localeCode (PATCH) should accept translations with utf-8 characters', async () => {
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
        termId,
        value: 'őúüöá',
      })
      .expect(200)
      .expect(res => {
        expect(res.body.data).toHaveExactProperties(['termId', 'value', 'labels', 'date']);
        expect(res.body.data.value).toEqual('őúüöá');
      });

    await request(app.getHttpServer())
      .patch(`/api/v1/projects/${testProject.id}/translations/de_DE`)
      .set('Authorization', `Bearer ${testingUser.accessToken}`)
      .send({
        termId,
        value: 'őúüöá 😀👍🍉你好',
      })
      .expect(200)
      .expect(res => {
        expect(res.body.data).toHaveExactProperties(['termId', 'value', 'labels', 'date']);
        expect(res.body.data.value).toEqual('őúüöá 😀👍🍉你好');
      });
  });

  it('/api/v1/projects/:projectId/translations/:localeCode (PATCH) should fail to update translation if term or locale not exists', async () => {
    await request(app.getHttpServer())
      .post(`/api/v1/projects/${testProject.id}/translations`)
      .set('Authorization', `Bearer ${testingUser.accessToken}`)
      .send({
        code: 'de_DE',
      })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/projects/${testProject.id}/translations`)
      .set('Authorization', `Bearer ${testingUser.accessToken}`)
      .send({
        code: 'fr',
      })
      .expect(201);

    await request(app.getHttpServer())
      .patch(`/api/v1/projects/${testProject.id.slice(0, 16)}/translations/de_DE`)
      .set('Authorization', `Bearer ${testingUser.accessToken}`)
      .send({
        termId,
        value: 'eins',
      })
      .expect(404);

    await request(app.getHttpServer())
      .patch(`/api/v1/projects/${testProject.id}/translations/fr`)
      .set('Authorization', `Bearer ${testingUser.accessToken}`)
      .send({
        termId: termId.slice(0, 16),
        value: 'un',
      })
      .expect(404);
  });

  it('/api/v1/projects/:projectId/translations/:localeCode (GET) should find project translation for locale', async () => {
    await request(app.getHttpServer())
      .post(`/api/v1/projects/${testProject.id}/translations`)
      .set('Authorization', `Bearer ${testingUser.accessToken}`)
      .send({
        code: 'de_DE',
      })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/projects/${testProject.id}/translations`)
      .set('Authorization', `Bearer ${testingUser.accessToken}`)
      .send({
        code: 'fr',
      })
      .expect(201);

    await request(app.getHttpServer())
      .patch(`/api/v1/projects/${testProject.id}/translations/de_DE`)
      .set('Authorization', `Bearer ${testingUser.accessToken}`)
      .send({
        termId,
        value: 'eins',
      })
      .expect(200);

    await request(app.getHttpServer())
      .patch(`/api/v1/projects/${testProject.id}/translations/fr`)
      .set('Authorization', `Bearer ${testingUser.accessToken}`)
      .send({
        termId,
        value: 'un',
      })
      .expect(200);

    await request(app.getHttpServer())
      .get(`/api/v1/projects/${testProject.id}/translations/de_DE`)
      .set('Authorization', `Bearer ${testingUser.accessToken}`)
      .expect(200)
      .expect(res => {
        expect(res.body.data).toHaveLength(1);
        expect(res.body.data[0]).toHaveExactProperties(['termId', 'value', 'labels', 'date']);
        expect(res.body.data[0].termId).toEqual(termId);
        expect(res.body.data[0].value).toEqual('eins');
      });

    await request(app.getHttpServer())
      .get(`/api/v1/projects/${testProject.id}/translations/fr`)
      .set('Authorization', `Bearer ${testingUser.accessToken}`)
      .expect(200)
      .expect(res => {
        expect(res.body.data).toHaveLength(1);
        expect(res.body.data[0]).toHaveExactProperties(['termId', 'value', 'labels', 'date']);
        expect(res.body.data[0].termId).toEqual(termId);
        expect(res.body.data[0].value).toEqual('un');
      });
  });

  it('/api/v1/projects/:projectId/translations/:localeCode (DELETE) should delete project locale', async () => {
    await request(app.getHttpServer())
      .post(`/api/v1/projects/${testProject.id}/translations`)
      .set('Authorization', `Bearer ${testingUser.accessToken}`)
      .send({
        code: 'de_DE',
      })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/projects/${testProject.id}/translations`)
      .set('Authorization', `Bearer ${testingUser.accessToken}`)
      .send({
        code: 'fr',
      })
      .expect(201);

    await request(app.getHttpServer())
      .delete(`/api/v1/projects/${testProject.id}/translations/de_DE`)
      .set('Authorization', `Bearer ${testingUser.accessToken}`)
      .expect(204);

    await request(app.getHttpServer())
      .get(`/api/v1/projects/${testProject.id}/translations/de_DE`)
      .set('Authorization', `Bearer ${testingUser.accessToken}`)
      .expect(404);

    await request(app.getHttpServer())
      .get(`/api/v1/projects/${testProject.id}/translations/fr`)
      .set('Authorization', `Bearer ${testingUser.accessToken}`)
      .expect(200);
  });

  it('/api/v1/projects/:projectId/translations should not access translations resource if not authenticated', async () => {
    await request(app.getHttpServer())
      .post(`/api/v1/projects/${testProject.id}/translations`)
      .set('Authorization', `Bearer ${testingUser.accessToken}`)
      .send({
        code: 'de_DE',
      })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/projects/${testProject.id}/translations`)
      .set('Authorization', `Bearer ${testingUser.accessToken}`)
      .send({
        code: 'fr',
      })
      .expect(201);

    await request(app.getHttpServer()).post(`/api/v1/projects/${testProject.id}/translations`).expect(401);

    await request(app.getHttpServer()).get(`/api/v1/projects/${testProject.id}/translations`).expect(401);

    await request(app.getHttpServer()).get(`/api/v1/projects/${testProject.id}/translations/de_DE`).expect(401);

    await request(app.getHttpServer()).patch(`/api/v1/projects/${testProject.id}/translations/de_DE`).expect(401);

    await request(app.getHttpServer()).delete(`/api/v1/projects/${testProject.id}/translations/de_DE`).expect(401);
  });

  it('/api/v1/projects/:projectId/translations should not access translations resource if not authorized', async () => {
    await request(app.getHttpServer())
      .post(`/api/v1/projects/${testProject.id}/translations`)
      .set('Authorization', `Bearer ${testingUser.accessToken}`)
      .send({
        code: 'de_DE',
      })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/projects/${testProject.id}/translations`)
      .set('Authorization', `Bearer ${testingUser.accessToken}`)
      .send({
        code: 'fr',
      })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/projects/${testProject.id}/translations`)
      .set('Authorization', `Bearer ${anotherUser.accessToken}`)
      .send({
        code: 'bad',
      })
      .expect(404);

    await request(app.getHttpServer())
      .get(`/api/v1/projects/${testProject.id}/translations`)
      .set('Authorization', `Bearer ${anotherUser.accessToken}`)
      .expect(404);

    await request(app.getHttpServer())
      .get(`/api/v1/projects/${testProject.id}/translations/de_DE`)
      .set('Authorization', `Bearer ${anotherUser.accessToken}`)
      .expect(404);

    await request(app.getHttpServer())
      .patch(`/api/v1/projects/${testProject.id}/translations/de_DE`)
      .set('Authorization', `Bearer ${anotherUser.accessToken}`)
      .send({
        termId,
        value: 'should not persist',
      })
      .expect(404);

    await request(app.getHttpServer())
      .delete(`/api/v1/projects/${testProject.id}/translations/de_DE`)
      .set('Authorization', `Bearer ${anotherUser.accessToken}`)
      .expect(404);
  });

  describe('/api/v1/projects/:projectId/translations/:localeCode (PATCH) errors', () => {
    const update = (localeCode: string, id: string = termId) =>
      request(app.getHttpServer())
        .patch(`/api/v1/projects/${testProject.id}/translations/${localeCode}`)
        .set('Authorization', `Bearer ${testingUser.accessToken}`)
        .send({ termId: id, value: 'Hallo' });

    beforeEach(async () => {
      await request(app.getHttpServer())
        .post(`/api/v1/projects/${testProject.id}/translations`)
        .set('Authorization', `Bearer ${testingUser.accessToken}`)
        .send({ code: 'de_DE' })
        .expect(201);
    });

    afterEach(() => {
      jest.restoreAllMocks();
    });

    it('should answer 404 for a locale the project does not have', async () => {
      await update('fr').expect(404);
    });

    it('should answer 404 for a term the project does not have', async () => {
      await update('de_DE', '00000000-0000-4000-8000-000000000000').expect(404);
    });

    it('should still update an existing term and locale', async () => {
      await update('de_DE')
        .expect(200)
        .expect(res => expect(res.body.data.value).toBe('Hallo'));
    });

    it('should answer 500, not 404, when reading the locale fails', async () => {
      jest.spyOn(app.get(getRepositoryToken(ProjectLocale)), 'findOne').mockRejectedValue(new Error('database is down'));
      await update('de_DE').expect(500);
    });

    it('should answer 500, not 404, when reading the term fails', async () => {
      jest.spyOn(app.get(getRepositoryToken(Term)), 'findOne').mockRejectedValue(new Error('database is down'));
      await update('de_DE').expect(500);
    });

    it('should answer 503 with Retry-After, not 404, when reading the term meets a deadlock', async () => {
      const deadlock = Object.assign(new Error('Deadlock found when trying to get lock'), { code: 'ER_LOCK_DEADLOCK' });
      jest.spyOn(app.get(getRepositoryToken(Term)), 'findOne').mockRejectedValue(deadlock);
      await update('de_DE').expect(503).expect('Retry-After', '1');
    });

    it('should answer 400, not 500, for a term id that is not a string', async () => {
      await request(app.getHttpServer())
        .patch(`/api/v1/projects/${testProject.id}/translations/de_DE`)
        .set('Authorization', `Bearer ${testingUser.accessToken}`)
        .send({ termId: { id: termId }, value: 'Hallo' })
        .expect(400);
    });
  });

  afterEach(async () => {
    await app.get(Connection).close();
    await app.close();
  });
});
