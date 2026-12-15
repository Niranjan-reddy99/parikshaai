import { beforeEach, describe, expect, it } from 'vitest';
import { shouldSendSignedIn } from './AuthContext';

describe('user_signed_in is counted once per tab', () => {
  beforeEach(() => sessionStorage.clear());

  it('sends the first time and not for repeats of the same sign-in', () => {
    expect(shouldSendSignedIn('student-1')).toBe(true);
    expect(shouldSendSignedIn('student-1')).toBe(false);
    expect(shouldSendSignedIn('student-1')).toBe(false);
  });

  it('sends again for a different account', () => {
    expect(shouldSendSignedIn('student-1')).toBe(true);
    expect(shouldSendSignedIn('student-2')).toBe(true);
  });
});
