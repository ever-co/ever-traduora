import { errorToMessage } from './api-error';

describe('errorToMessage', () => {
  const planLimit = (body: object) => ({ status: 402, error: { error: { code: 'plan_limit_reached', ...body } } });

  it("says what the organization's plan allows on a plan limit, for every action", () => {
    expect(errorToMessage(planLimit({ resource: 'seats', limit: 15, used: 15, plan: 'starter' }), 'InviteProjectUser')).toBe(
      'Your plan allows 15 members. Upgrade to add more.',
    );
    expect(errorToMessage(planLimit({ resource: 'strings', limit: 10000, used: 10000, plan: 'starter' }), 'ImportLocale')).toBe(
      'Your plan allows 10,000 strings. Upgrade to add more.',
    );
    expect(errorToMessage(planLimit({ resource: 'strings' }))).toBe('Your plan has no room for more strings. Upgrade to add more.');
  });

  it('keeps the message of a project plan (single-tenant install)', () => {
    expect(errorToMessage({ status: 402, error: { error: { code: 'PaymentRequired' } } })).toContain('current project plan');
  });

  describe('an import the API refuses (400)', () => {
    const badRequest = (message?: unknown) => ({ status: 400, error: { error: { code: 'BadRequest', message } } });

    it('shows the message of the API, which names what to fix in the file', () => {
      const message = 'The term "long.key.xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx…" is longer than 255 characters';
      expect(errorToMessage(badRequest(message), 'ImportLocale')).toBe(message);
    });

    it('keeps the general text when the API sends no message', () => {
      for (const message of [undefined, '', '  ', 42]) {
        expect(errorToMessage(badRequest(message), 'ImportLocale'))
          .withContext(`message ${JSON.stringify(message)}`)
          .toContain('either malformed or not the right format');
      }
    });

    it('keeps the general text of a 400 of another action', () => {
      expect(errorToMessage(badRequest('Your request seems to be invalid or malformed'), 'UpdateTerm')).toBe(
        'Bad request, please check your values and try again.',
      );
    });
  });
});
