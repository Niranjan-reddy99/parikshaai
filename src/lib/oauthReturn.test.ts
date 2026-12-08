import { describe, expect, it } from 'vitest';
import { readOAuthError, stripOAuthError } from './oauthReturn';

describe('sign-in return address', () => {
  const failed = 'https://parikshagpt.in/?error=invalid_request&error_code=bad_oauth_state&error_description=OAuth+state+not+found+or+expired#';

  it('reads the error code', () => {
    expect(readOAuthError(new URL(failed).search)).toBe('bad_oauth_state');
    expect(readOAuthError('?error=access_denied&error_description=User+cancelled')).toBe('access_denied');
    expect(readOAuthError('')).toBeNull();
    expect(readOAuthError('?error=not-from-sign-in')).toBeNull();
  });

  it('removes only the sign-in error from the address', () => {
    expect(stripOAuthError(failed)).toBe('/');
    expect(stripOAuthError('https://parikshagpt.in/sprint?ref=wa&error=x&error_code=y#top')).toBe('/sprint?ref=wa#top');
  });
});
