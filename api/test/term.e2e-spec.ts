import { Connection } from 'typeorm';
import './util';

import { INestApplication } from '@nestjs/common';
import * as request from 'supertest';
import { createAndMigrateApp, signupTestUser, TestingUser, createTestProject, TestingProject } from './util';

describe('TermController (e2e)', () => {
  let app: INestApplication;
  let testingUser: TestingUser;
  let anotherUser: TestingUser;
  let testProject: TestingProject;

  beforeEach(async () => {
    app = await createAndMigrateApp();
    testingUser = await signupTestUser(app);
    anotherUser = await signupTestUser(app, 'another-user@test.com');

    testProject = await createTestProject(app, testingUser);
  });

  it('/api/v1/projects/:projectId/terms (POST) should create terms for project', async () => {
    await request(app.getHttpServer())
      .post(`/api/v1/projects/${testProject.id}/terms`)
      .set('Authorization', `Bearer ${testingUser.accessToken}`)
      .send({
        value: 'term.one',
      })
      .expect(201)
      .expect(res => {
        expect(res.body.data).toHaveExactProperties(['id', 'value', 'context', 'labels', 'date']);
        expect(res.body.data.labels).toEqual([]);
      });
  });

  it('/api/v1/projects/:projectId/terms (POST) should create terms with context for project', async () => {
    await request(app.getHttpServer())
      .post(`/api/v1/projects/${testProject.id}/terms`)
      .set('Authorization', `Bearer ${testingUser.accessToken}`)
      .send({
        value: 'term.one',
        context: 'Context one',
      })
      .expect(201)
      .expect(res => {
        expect(res.body.data).toHaveExactProperties(['id', 'value', 'context', 'labels', 'date']);
        expect(res.body.data.context).toEqual('Context one');
        expect(res.body.data.labels).toEqual([]);
      });
  });

  it('/api/v1/projects/:projectId/terms (GET) should find terms for project', async () => {
    await request(app.getHttpServer())
      .post(`/api/v1/projects/${testProject.id}/terms`)
      .set('Authorization', `Bearer ${testingUser.accessToken}`)
      .send({
        value: 'term.one',
      })
      .expect(201);

    await request(app.getHttpServer())
      .get(`/api/v1/projects/${testProject.id}/terms`)
      .set('Authorization', `Bearer ${testingUser.accessToken}`)
      .expect(200)
      .expect(res => {
        expect(res.body.data).toHaveLength(1);
        expect(res.body.data[0]).toHaveExactProperties(['id', 'value', 'context', 'labels', 'date']);
      });
  });

  it('/api/v1/projects/:projectId/terms (GET) should return terms in lexical order', async () => {
    const input = ['app.login', 'should be last', 'app.logout', '2 goes second', 'app.exit', 'menu.start', 'a term', '1 goes first'];
    const expected = ['1 goes first', '2 goes second', 'a term', 'app.exit', 'app.login', 'app.logout', 'menu.start', 'should be last'];

    for (const term of input) {
      await request(app.getHttpServer())
        .post(`/api/v1/projects/${testProject.id}/terms`)
        .set('Authorization', `Bearer ${testingUser.accessToken}`)
        .send({
          value: term,
        })
        .expect(201);
    }

    await request(app.getHttpServer())
      .get(`/api/v1/projects/${testProject.id}/terms`)
      .set('Authorization', `Bearer ${testingUser.accessToken}`)
      .expect(200)
      .expect(res => {
        expect(res.body.data).toHaveLength(expected.length);
        expect(res.body.data.map(t => t.value)).toEqual(expected);
      });
  });

  it('/api/v1/projects/:projectId/terms/filter-by-label (GET) should return the terms with the label, each with all of its labels', async () => {
    const createLabel = async (value: string) => {
      const res = await request(app.getHttpServer())
        .post(`/api/v1/projects/${testProject.id}/labels`)
        .set('Authorization', `Bearer ${testingUser.accessToken}`)
        .send({ value, color: '#202020' })
        .expect(201);
      return res.body.data.id as string;
    };
    const createTerm = async (value: string) => {
      const res = await request(app.getHttpServer())
        .post(`/api/v1/projects/${testProject.id}/terms`)
        .set('Authorization', `Bearer ${testingUser.accessToken}`)
        .send({ value })
        .expect(201);
      return res.body.data.id as string;
    };
    const labelTerm = async (labelId: string, termId: string) => {
      await request(app.getHttpServer())
        .post(`/api/v1/projects/${testProject.id}/labels/${labelId}/terms/${termId}`)
        .set('Authorization', `Bearer ${testingUser.accessToken}`)
        .expect(201);
    };

    const labelA = await createLabel('label-a');
    const labelB = await createLabel('label-b');
    const both = await createTerm('term.both');
    const onlyB = await createTerm('term.only-b');
    await createTerm('term.unlabelled');
    await labelTerm(labelA, both);
    await labelTerm(labelB, both);
    await labelTerm(labelB, onlyB);

    await request(app.getHttpServer())
      .get(`/api/v1/projects/${testProject.id}/terms/filter-by-label`)
      .query({ labelId: labelA })
      .set('Authorization', `Bearer ${testingUser.accessToken}`)
      .expect(200)
      .expect(res => {
        expect(res.body.data).toHaveLength(1);
        expect(res.body.data[0]).toHaveExactProperties(['id', 'value', 'context', 'labels', 'date']);
        expect(res.body.data[0].id).toEqual(both);
        expect(res.body.data[0].labels).toHaveLength(2);
        expect(res.body.data[0].labels.map(l => l.id)).toEqual(expect.arrayContaining([labelA, labelB]));
      });

    await request(app.getHttpServer())
      .get(`/api/v1/projects/${testProject.id}/terms/filter-by-label`)
      .query({ labelId: labelB })
      .set('Authorization', `Bearer ${testingUser.accessToken}`)
      .expect(200)
      .expect(res => {
        expect(res.body.data.map(t => t.value)).toEqual(['term.both', 'term.only-b']);
        expect(res.body.data[0].labels).toHaveLength(2);
        expect(res.body.data[0].labels.map(l => l.id)).toEqual(expect.arrayContaining([labelA, labelB]));
        expect(res.body.data[1].labels.map(l => l.id)).toEqual([labelB]);
      });
  });

  it('/api/v1/projects/:projectId/terms/filter-by-label (GET) should refuse a repeated or nested labelId with 400', async () => {
    const label = await request(app.getHttpServer())
      .post(`/api/v1/projects/${testProject.id}/labels`)
      .set('Authorization', `Bearer ${testingUser.accessToken}`)
      .send({ value: 'label-a', color: '#202020' })
      .expect(201);
    const labelId = label.body.data.id as string;
    const filter = (query: string) =>
      request(app.getHttpServer())
        .get(`/api/v1/projects/${testProject.id}/terms/filter-by-label${query}`)
        .set('Authorization', `Bearer ${testingUser.accessToken}`);

    // The extended query parser gives a repeated or bracketed labelId as an array, a keyed one as an object
    for (const query of [`?labelId=${labelId}&labelId=${labelId}`, '?labelId=a&labelId=b', `?labelId[]=${labelId}`, '?labelId[x]=a']) {
      await filter(query).expect(400);
    }
    for (const query of ['', '?labelId=']) {
      await filter(query)
        .expect(200)
        .expect(res => expect(res.body).toEqual({ data: [], message: 'No label provided for filtering' }));
    }
    await filter(`?labelId=${labelId}`)
      .expect(200)
      .expect(res => expect(res.body).toEqual({ data: [] }));
  });

  it('/api/v1/projects/:projectId/terms/:termId (PATCH) should update term by id', async () => {
    let termId: string;

    await request(app.getHttpServer())
      .post(`/api/v1/projects/${testProject.id}/terms`)
      .set('Authorization', `Bearer ${testingUser.accessToken}`)
      .send({
        value: 'term.one',
        context: 'Context one',
      })
      .expect(201)
      .expect(res => {
        termId = res.body.data.id;
      });

    await request(app.getHttpServer())
      .patch(`/api/v1/projects/${testProject.id}/terms/${termId}`)
      .set('Authorization', `Bearer ${testingUser.accessToken}`)
      .send({
        value: 'term.two',
        context: 'Context two',
      })
      .expect(200)
      .expect(res => {
        expect(res.body.data).toHaveExactProperties(['id', 'value', 'context', 'labels', 'date']);
        expect(res.body.data.id).toEqual(termId);
        expect(res.body.data.value).toEqual('term.two');
        expect(res.body.data.context).toEqual('Context two');
      });
  });

  it('/api/v1/projects/:projectId/terms/:termId (PATCH) should accept terms with utf-8 encoding', async () => {
    let termId: string;

    await request(app.getHttpServer())
      .post(`/api/v1/projects/${testProject.id}/terms`)
      .set('Authorization', `Bearer ${testingUser.accessToken}`)
      .send({
        value: 'term.one',
      })
      .expect(201)
      .expect(res => {
        termId = res.body.data.id;
      });

    await request(app.getHttpServer())
      .patch(`/api/v1/projects/${testProject.id}/terms/${termId}`)
      .set('Authorization', `Bearer ${testingUser.accessToken}`)
      .send({
        value: 'term.two őúüöá 😀👍🍉你好',
        context: 'Context őúüöá 😀👍🍉你好',
      })
      .expect(200)
      .expect(res => {
        expect(res.body.data).toHaveExactProperties(['id', 'value', 'context', 'labels', 'date']);
        expect(res.body.data.id).toEqual(termId);
        expect(res.body.data.value).toEqual('term.two őúüöá 😀👍🍉你好');
        expect(res.body.data.context).toEqual('Context őúüöá 😀👍🍉你好');
      });
  });

  it('/api/v1/projects/:projectId/terms/:termId (DELETE) should delete term by id', async () => {
    let termId: string;

    await request(app.getHttpServer())
      .post(`/api/v1/projects/${testProject.id}/terms`)
      .set('Authorization', `Bearer ${testingUser.accessToken}`)
      .send({
        value: 'term.one',
      })
      .expect(201)
      .expect(res => {
        termId = res.body.data.id;
      });

    await request(app.getHttpServer())
      .delete(`/api/v1/projects/${testProject.id}/terms/${termId}`)
      .set('Authorization', `Bearer ${testingUser.accessToken}`)
      .expect(204);

    await request(app.getHttpServer())
      .get(`/api/v1/projects/${testProject.id}/terms`)
      .set('Authorization', `Bearer ${testingUser.accessToken}`)
      .expect(200)
      .expect(res => {
        expect(res.body.data).toHaveLength(0);
      });
  });

  const countTranslationsForTerm = async (termId: string): Promise<number> => {
    const row = await app
      .get(Connection)
      .createQueryBuilder()
      .select('COUNT(*)', 'count')
      .from('translation', 'translation')
      .where('translation.term_id = :termId', { termId })
      .getRawOne();
    return Number(row.count);
  };

  const createTranslatedTerm = async (): Promise<string> => {
    let termId = '';

    await request(app.getHttpServer())
      .post(`/api/v1/projects/${testProject.id}/terms`)
      .set('Authorization', `Bearer ${testingUser.accessToken}`)
      .send({
        value: 'term.one',
      })
      .expect(201)
      .expect(res => {
        termId = res.body.data.id;
      });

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
        value: 'eins',
      })
      .expect(200);

    return termId;
  };

  it('/api/v1/projects/:projectId/terms/:termId (DELETE) should also delete related translations', async () => {
    const termId = await createTranslatedTerm();
    expect(await countTranslationsForTerm(termId)).toEqual(1);

    await request(app.getHttpServer())
      .delete(`/api/v1/projects/${testProject.id}/terms/${termId}`)
      .set('Authorization', `Bearer ${testingUser.accessToken}`)
      .expect(204);

    expect(await countTranslationsForTerm(termId)).toEqual(0);
  });

  it('/api/v1/projects/:projectId/translations/:localeCode (DELETE) should also delete related translations', async () => {
    const termId = await createTranslatedTerm();
    expect(await countTranslationsForTerm(termId)).toEqual(1);

    await request(app.getHttpServer())
      .delete(`/api/v1/projects/${testProject.id}/translations/de_DE`)
      .set('Authorization', `Bearer ${testingUser.accessToken}`)
      .expect(204);

    expect(await countTranslationsForTerm(termId)).toEqual(0);
  });

  it('/api/v1/projects/:projectId/terms should not access terms resource if not authenticated', async () => {
    let termId: string;

    await request(app.getHttpServer())
      .post(`/api/v1/projects/${testProject.id}/terms`)
      .set('Authorization', `Bearer ${testingUser.accessToken}`)
      .send({
        value: 'term.one',
      })
      .expect(201)
      .expect(res => {
        termId = res.body.data.id;
      });

    await request(app.getHttpServer()).post(`/api/v1/projects/${testProject.id}/terms`).expect(401);

    await request(app.getHttpServer()).get(`/api/v1/projects/${testProject.id}/terms/`).expect(401);

    await request(app.getHttpServer()).patch(`/api/v1/projects/${testProject.id}/terms/${termId}`).expect(401);

    await request(app.getHttpServer()).delete(`/api/v1/projects/${testProject.id}/terms/${termId}`).expect(401);
  });

  it('/api/v1/projects/:projectId/terms should not access terms resource if not authorized', async () => {
    let termId: string;

    await request(app.getHttpServer())
      .post(`/api/v1/projects/${testProject.id}/terms`)
      .set('Authorization', `Bearer ${testingUser.accessToken}`)
      .send({
        value: 'term.one',
      })
      .expect(201)
      .expect(res => {
        termId = res.body.data.id;
      });

    await request(app.getHttpServer())
      .post(`/api/v1/projects/${testProject.id}/terms`)
      .set('Authorization', `Bearer ${anotherUser.accessToken}`)
      .send({
        value: 'should not persist',
      })
      .expect(404);

    await request(app.getHttpServer())
      .get(`/api/v1/projects/${testProject.id}/terms`)
      .set('Authorization', `Bearer ${anotherUser.accessToken}`)
      .expect(404);

    await request(app.getHttpServer())
      .patch(`/api/v1/projects/${testProject.id}/terms/${termId}`)
      .set('Authorization', `Bearer ${anotherUser.accessToken}`)
      .send({
        value: 'should not persist',
      })
      .expect(404);

    await request(app.getHttpServer())
      .delete(`/api/v1/projects/${testProject.id}/terms/${termId}`)
      .set('Authorization', `Bearer ${anotherUser.accessToken}`)
      .expect(404);
  });

  afterEach(async () => {
    await app.get(Connection).close();
    await app.close();
  });
});
