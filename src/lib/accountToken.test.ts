import { expect, it } from 'vitest';
import { accountApiToken } from './accountToken';
it('does not let a queued write from account A use the new account B token', () => {
  const session = { user: { id: 'b' }, access_token: 'b-token' };
  expect(accountApiToken(session, 'a')).toBeNull();
  expect(accountApiToken(session, 'b')).toBe('b-token');
  expect(accountApiToken(null, 'a')).toBeNull();
});
it('preserves existing token callers without an explicit account', () => {
  expect(accountApiToken({ user: { id: 'a' }, access_token: 'a-token' })).toBe('a-token');
});
