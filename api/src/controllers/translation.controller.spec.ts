import { BadRequestException, NotFoundException } from '@nestjs/common';
import { ProjectClient } from '../entity/project-client.entity';
import { ProjectLocale } from '../entity/project-locale.entity';
import { Term } from '../entity/term.entity';
import { TranslationHistory } from '../entity/translation-history.entity';
import { Translation } from '../entity/translation.entity';
import { User } from '../entity/user.entity';
import { DbType, isDbType } from '../utils/database-type-helper';
import TranslationController, { DEFAULT_HISTORY_LIMIT, MAX_HISTORY_LIMIT, parseHistoryLimit } from './translation.controller';

describe('parseHistoryLimit', () => {
  it('uses the default when absent or not a whole number', () => {
    for (const raw of [undefined, null, '', 'abc', '1.5', '-3', '1e3', ['5'], {}]) {
      expect(parseHistoryLimit(raw)).toBe(DEFAULT_HISTORY_LIMIT);
    }
  });

  it('keeps values inside the bounds', () => {
    expect(parseHistoryLimit('1')).toBe(1);
    expect(parseHistoryLimit('20')).toBe(20);
    expect(parseHistoryLimit(String(MAX_HISTORY_LIMIT))).toBe(MAX_HISTORY_LIMIT);
  });

  it('clamps values outside the bounds', () => {
    expect(parseHistoryLimit('0')).toBe(1);
    expect(parseHistoryLimit('101')).toBe(MAX_HISTORY_LIMIT);
    expect(parseHistoryLimit('99999999999999999999999')).toBe(DEFAULT_HISTORY_LIMIT);
  });
});

describe('TranslationController translation history', () => {
  const user = Object.assign(new User(), { id: 'user-1', name: 'Ada' });
  const client = Object.assign(new ProjectClient(), { id: 'client-1' });

  // Lets other pending work run, so that edits that are not serialized would interleave in these tests
  const yieldToOthers = () => new Promise(resolve => setImmediate(resolve));

  function setup(initial: string | null) {
    const state = {
      stored: initial === null ? null : { value: initial },
      history: [] as any[],
      deleted: [] as any[],
      termLabels: [] as any[],
      addedLabelIds: [] as string[],
    };

    const manager: any = {
      transaction: jest.fn(async (work: (em: any) => Promise<any>) => work(manager)),
      findOne: jest.fn(async (entity: any, options: any) => {
        await yieldToOthers();
        if (entity === Translation) {
          return state.stored ? { ...state.stored } : null;
        }
        // The locale and the term, read again in the transaction: present unless the test deleted them
        if (entity === ProjectLocale || entity === Term) {
          return state.deleted.includes(entity) ? null : { id: options.where.id };
        }
        expect(entity).toBe(TranslationHistory);
        expect(options.order).toEqual({ revision: 'DESC' });
        return state.history.length ? { ...state.history[state.history.length - 1] } : null;
      }),
      findOneOrFail: jest.fn(async (entity: any, options: any) => {
        await yieldToOthers();
        // The term with its labels, read in the transaction that adds the translation
        if (entity === Term) {
          return { id: options.where.id, labels: state.termLabels };
        }
        return { ...state.stored, labels: [] };
      }),
      create: jest.fn((entity: any, data: any) => ({ __entity: entity, ...data })),
      save: jest.fn(async (record: any) => {
        await yieldToOthers();
        if (record.__entity === TranslationHistory) {
          state.history.push(record);
        } else {
          state.stored = { value: record.value };
        }
      }),
      update: jest.fn(async (entity: any, where: any, changes: any) => {
        await yieldToOthers();
        state.stored = { value: changes.value };
      }),
      // A new translation is inserted, then its labels are added
      insert: jest.fn(async (entity: any, data: any) => {
        await yieldToOthers();
        expect(entity).toBe(Translation);
        state.stored = { value: data.value };
      }),
      createQueryBuilder: jest.fn(() => ({
        relation: (entity: any, property: string) => ({
          of: () => ({
            add: async (ids: string[]) => {
              expect([entity, property]).toEqual([Translation, 'labels']);
              state.addedLabelIds.push(...ids);
            },
          }),
        }),
      })),
    };

    const translationRepo = { manager };
    const projectLocaleRepo = {
      findOne: jest.fn().mockResolvedValue({ id: 'locale-1' }),
    };
    const termRepo = { findOne: jest.fn().mockResolvedValue({ id: 'term-1', labels: [] }) };
    const historyRepo = { find: jest.fn().mockResolvedValue([]) };
    const auth = {
      getRequestUserOrClient: jest.fn(req => req.user),
      authorizeProjectAction: jest.fn().mockResolvedValue({ project: { id: 'project-1' } }),
    };
    const controller = new TranslationController(
      auth as any,
      translationRepo as any,
      projectLocaleRepo as any,
      termRepo as any,
      null as any,
      historyRepo as any,
    );
    return { controller, historyRepo, projectLocaleRepo, termRepo, manager, state };
  }

  describe('update', () => {
    it('records the previous value, the new value, the user and the change number', async () => {
      const { controller, state } = setup('Hallo');

      const result = await controller.update({ user }, 'project-1', 'de', { termId: 'term-1', value: 'Hallo Welt' });

      expect(result.data.value).toBe('Hallo Welt');
      expect(state.history).toEqual([
        {
          __entity: TranslationHistory,
          termId: 'term-1',
          projectLocaleId: 'locale-1',
          revision: 1,
          previousValue: 'Hallo',
          value: 'Hallo Welt',
          user,
          // On SQLite the app's clock gives the time, in milliseconds: the column's default keeps whole seconds
          ...(isDbType(DbType.BETTER_SQLITE3) ? { date: { created: expect.any(Date), modified: expect.any(Date) } } : {}),
        },
      ]);
    });

    it('numbers the changes of a translation one after the other', async () => {
      const { controller, state } = setup('a');

      await controller.update({ user }, 'project-1', 'de', { termId: 'term-1', value: 'b' });
      await controller.update({ user }, 'project-1', 'de', { termId: 'term-1', value: 'c' });

      expect(state.history.map(h => [h.revision, h.previousValue, h.value])).toEqual([
        [1, 'a', 'b'],
        [2, 'b', 'c'],
      ]);
    });

    it('records an empty previous value for a first translation', async () => {
      const { controller, state } = setup(null);

      await controller.update({ user }, 'project-1', 'de', { termId: 'term-1', value: 'Hallo' });

      expect(state.stored).toEqual({ value: 'Hallo' });
      expect(state.history).toEqual([expect.objectContaining({ revision: 1, previousValue: '', value: 'Hallo' })]);
    });

    it('copies to a new translation the labels of its term as read in the transaction, after it locked the term', async () => {
      const { controller, manager, state } = setup(null);
      // The term had no label when the request read it, and got one before the transaction locked it
      state.termLabels = [{ id: 'label-1' }];

      await controller.update({ user }, 'project-1', 'de', { termId: 'term-1', value: 'Hallo' });

      expect(state.addedLabelIds).toEqual(['label-1']);
      const termLocked = manager.findOne.mock.calls.findIndex(([entity]) => entity === Term);
      const labelsRead = manager.findOneOrFail.mock.calls.findIndex(([entity]) => entity === Term);
      expect(manager.findOne.mock.invocationCallOrder[termLocked]).toBeLessThan(manager.findOneOrFail.mock.invocationCallOrder[labelsRead]);
    });

    it('keeps a translation that another API instance added meanwhile: the value is saved over it, never the row', async () => {
      const { controller, manager, state } = setup(null);
      // The other instance (a label that adds the translation) commits once this one found no translation
      manager.insert.mockImplementationOnce(async () => {
        state.stored = { value: '' };
        throw Object.assign(new Error('duplicate key value violates unique constraint'), { code: '23505' });
      });

      const result = await controller.update({ user }, 'project-1', 'de', { termId: 'term-1', value: 'Hallo' });

      expect(result.data.value).toBe('Hallo');
      expect(manager.update).toHaveBeenCalledWith(Translation, { termId: 'term-1', projectLocaleId: 'locale-1' }, { value: 'Hallo' });
      expect(manager.save.mock.calls.filter(([record]) => record.__entity === Translation)).toEqual([]);
      expect(state.history).toEqual([expect.objectContaining({ revision: 1, previousValue: '', value: 'Hallo' })]);
    });

    it('records no user for a change made with an API client', async () => {
      const { controller, state } = setup('a');

      await controller.update({ user: client }, 'project-1', 'de', { termId: 'term-1', value: 'b' });

      expect(state.history).toEqual([expect.objectContaining({ user: null })]);
    });

    it('records nothing and writes nothing when the value did not change', async () => {
      const { controller, state, manager } = setup('same');

      await controller.update({ user }, 'project-1', 'de', { termId: 'term-1', value: 'same' });

      expect(state.history).toEqual([]);
      expect(manager.update).not.toHaveBeenCalled();
    });

    it('keeps overlapping edits in order, each recording the value it really replaced', async () => {
      const { controller, state } = setup('A');

      // One editor saves B while another saves A: whichever goes second must see the other's value as the previous one
      await Promise.all([
        controller.update({ user }, 'project-1', 'de', { termId: 'term-1', value: 'B' }),
        controller.update({ user }, 'project-1', 'de', { termId: 'term-1', value: 'A' }),
      ]);

      expect(state.history.map(h => [h.revision, h.previousValue, h.value])).toEqual([
        [1, 'A', 'B'],
        [2, 'B', 'A'],
      ]);
      expect(state.stored).toEqual({ value: 'A' });
    });

    it('keeps many overlapping edits as an unbroken chain', async () => {
      const { controller, state } = setup('v0');

      await Promise.all([1, 2, 3, 4, 5].map(n => controller.update({ user }, 'project-1', 'de', { termId: 'term-1', value: `v${n}` })));

      expect(state.history.map(h => h.revision)).toEqual([1, 2, 3, 4, 5]);
      state.history.forEach((entry, index) => {
        expect(entry.previousValue).toBe(`v${index}`);
        expect(entry.value).toBe(`v${index + 1}`);
      });
    });

    it('fails the edit as a whole when the history cannot be written, and later edits still go through', async () => {
      const { controller, manager, state } = setup('a');
      manager.save.mockImplementationOnce(async () => {
        throw new Error('no such table');
      });

      await expect(controller.update({ user }, 'project-1', 'de', { termId: 'term-1', value: 'b' })).rejects.toThrow('no such table');

      state.stored = { value: 'a' };
      await controller.update({ user }, 'project-1', 'de', { termId: 'term-1', value: 'c' });
      expect(state.stored).toEqual({ value: 'c' });
      expect(state.history).toEqual([expect.objectContaining({ previousValue: 'a', value: 'c' })]);
    });

    it('saves the value and its history in one transaction on every database, SQLite included', async () => {
      const { controller, manager } = setup('a');

      await controller.update({ user }, 'project-1', 'de', { termId: 'term-1', value: 'b' });

      expect(manager.transaction).toHaveBeenCalledTimes(1);
    });

    it('is not found for an unknown locale or term', async () => {
      const { controller, projectLocaleRepo, termRepo } = setup('a');
      projectLocaleRepo.findOne.mockResolvedValueOnce(null);
      await expect(controller.update({ user }, 'project-1', 'xx', { termId: 'term-1', value: 'b' })).rejects.toThrow('project locale not found');

      termRepo.findOne.mockResolvedValueOnce(null);
      await expect(controller.update({ user }, 'project-1', 'de', { termId: 'nope', value: 'b' })).rejects.toThrow('project term not found');
    });

    it('lets a database error while reading the locale or the term through, not a not-found', async () => {
      const { controller, projectLocaleRepo, termRepo } = setup('a');
      const failure = new Error('deadlock detected');
      projectLocaleRepo.findOne.mockRejectedValueOnce(failure);
      await expect(controller.update({ user }, 'project-1', 'de', { termId: 'term-1', value: 'b' })).rejects.toBe(failure);

      termRepo.findOne.mockRejectedValueOnce(failure);
      await expect(controller.update({ user }, 'project-1', 'de', { termId: 'term-1', value: 'b' })).rejects.toBe(failure);
    });

    it('is not found, and writes nothing, when the locale or the term is deleted before the edit runs', async () => {
      for (const [entity, message] of [
        [ProjectLocale, 'project locale not found'],
        [Term, 'project term not found'],
      ] as const) {
        const { controller, manager, state } = setup('a');
        state.deleted.push(entity);

        await expect(controller.update({ user }, 'project-1', 'de', { termId: 'term-1', value: 'b' })).rejects.toThrow(message);

        expect(manager.update).not.toHaveBeenCalled();
        expect(manager.save).not.toHaveBeenCalled();
        expect(state.history).toEqual([]);
      }
    });
  });

  describe('findOne', () => {
    function setupList() {
      const date = new Date('2026-01-02T03:04:05Z');
      const translationRepo = {
        find: jest.fn().mockResolvedValue([
          { term: { id: 'term-1' }, value: 'Hallo', labels: [{ id: 'label-1' }], date },
          { term: null, value: 'orphan', labels: [], date },
        ]),
      };
      const projectLocaleRepo = { findOne: jest.fn().mockResolvedValue({ id: 'locale-1' }) };
      const auth = {
        getRequestUserOrClient: jest.fn(req => req.user),
        authorizeProjectAction: jest.fn().mockResolvedValue({ project: { id: 'project-1' } }),
      };
      const controller = new TranslationController(
        auth as any,
        translationRepo as any,
        projectLocaleRepo as any,
        null as any,
        null as any,
        null as any,
      );
      return { controller, translationRepo, projectLocaleRepo, date };
    }

    it('lists the translations of the locale, leaving out those without a term', async () => {
      const { controller, translationRepo, date } = setupList();

      const result = await controller.findOne({ user }, 'project-1', 'de');

      expect(result.data).toEqual([{ termId: 'term-1', value: 'Hallo', labels: [{ id: 'label-1' }], date }]);
      expect(translationRepo.find).toHaveBeenCalledWith(expect.objectContaining({ where: { projectLocale: { id: 'locale-1' } } }));
    });

    it('is not found for a locale the project does not have', async () => {
      const { controller, projectLocaleRepo, translationRepo } = setupList();
      projectLocaleRepo.findOne.mockResolvedValue(null);

      await expect(controller.findOne({ user }, 'project-1', 'xx')).rejects.toBeInstanceOf(NotFoundException);
      expect(translationRepo.find).not.toHaveBeenCalled();
    });

    it('keeps a database failure as it is, instead of answering that the locale was not found', async () => {
      const { controller, translationRepo, projectLocaleRepo } = setupList();
      const deadlock = Object.assign(new Error('Deadlock found when trying to get lock'), { code: 'ER_LOCK_DEADLOCK' });

      translationRepo.find.mockRejectedValueOnce(deadlock);
      await expect(controller.findOne({ user }, 'project-1', 'de')).rejects.toBe(deadlock);

      projectLocaleRepo.findOne.mockRejectedValueOnce(deadlock);
      await expect(controller.findOne({ user }, 'project-1', 'de')).rejects.toBe(deadlock);
    });
  });

  describe('history', () => {
    it('returns the entries with the name of the user and no email', async () => {
      const { controller, historyRepo } = setup(null);
      const created = new Date('2026-01-02T03:04:05Z');
      historyRepo.find.mockResolvedValue([
        {
          id: 'h2',
          termId: 'term-1',
          revision: 2,
          previousValue: 'a',
          value: 'b',
          user: { id: 'user-1', name: 'Ada', email: 'ada@example.com' },
          date: { created },
        },
        { id: 'h1', termId: 'term-1', revision: 1, previousValue: '', value: 'a', user: null, date: { created } },
      ]);

      const result = await controller.history({ user }, 'project-1', 'de', 'term-1');

      expect(result.data).toEqual([
        { id: 'h2', termId: 'term-1', revision: 2, previousValue: 'a', value: 'b', user: { id: 'user-1', name: 'Ada' }, date: created },
        { id: 'h1', termId: 'term-1', revision: 1, previousValue: '', value: 'a', user: undefined, date: created },
      ]);
    });

    it('orders by change number, newest first, and bounds the number returned', async () => {
      const { controller, historyRepo } = setup(null);

      await controller.history({ user }, 'project-1', 'de', 'term-1', '100000');

      expect(historyRepo.find).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { termId: 'term-1', projectLocaleId: 'locale-1' },
          order: { revision: 'DESC' },
          take: MAX_HISTORY_LIMIT,
        }),
      );
    });

    it('requires a term', async () => {
      const { controller } = setup(null);

      await expect(controller.history({ user }, 'project-1', 'de', '')).rejects.toBeInstanceOf(BadRequestException);
      await expect(controller.history({ user }, 'project-1', 'de', undefined as any)).rejects.toBeInstanceOf(BadRequestException);
    });

    it('is not found for a locale the project does not have', async () => {
      const { controller, projectLocaleRepo } = setup(null);
      projectLocaleRepo.findOne.mockResolvedValue(null);

      await expect(controller.history({ user }, 'project-1', 'xx', 'term-1')).rejects.toBeInstanceOf(NotFoundException);
    });
  });
});
