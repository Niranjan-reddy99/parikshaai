import { describe, expect, it } from 'vitest';
import {
  PhoneCheckFailure,
  maskIndianMobile,
  normalizeIndianMobile,
  phoneCheckProblemOf,
  phoneCheckProblemText,
} from './phoneCheck';

describe('normalizeIndianMobile', () => {
  it.each([
    ['9876543210', '9876543210'],
    ['98765 43210', '9876543210'],
    ['+91 98765-43210', '9876543210'],
    ['919876543210', '9876543210'],
    ['09876543210', '9876543210'],
    ['6000000000', '6000000000'],
  ])('reads %s as %s', (input, digits) => {
    expect(normalizeIndianMobile(input)).toBe(digits);
  });

  it.each(['', '12345', '5876543210', '98765432101', '+1 555 010 0000', 'ninenine'])('refuses %s', (input) => {
    expect(normalizeIndianMobile(input)).toBeNull();
  });
});

describe('maskIndianMobile', () => {
  it('shows only the first two and last two digits', () => {
    expect(maskIndianMobile('9876543210')).toBe('+91 98xxxxxx10');
  });
});

describe('phoneCheckProblemOf', () => {
  it.each([
    ['auth/invalid-phone-number', 'invalid_number'],
    ['auth/too-many-requests', 'too_many'],
    ['auth/quota-exceeded', 'too_many'],
    ['auth/invalid-verification-code', 'wrong_code'],
    ['auth/code-expired', 'code_expired'],
    ['auth/captcha-check-failed', 'blocked'],
    ['auth/operation-not-allowed', 'not_ready'],
    ['auth/billing-not-enabled', 'not_ready'],
    ['auth/network-request-failed', 'network'],
    ['auth/something-new', 'unknown'],
  ])('maps %s to %s', (code, problem) => {
    expect(phoneCheckProblemOf({ code })).toBe(problem);
  });

  it('keeps a problem it raised itself', () => {
    expect(phoneCheckProblemOf(new PhoneCheckFailure('wrong_code'))).toBe('wrong_code');
    expect(phoneCheckProblemOf(null)).toBe('unknown');
  });

  it('words every problem for students', () => {
    for (const problem of ['invalid_number', 'too_many', 'wrong_code', 'code_expired', 'blocked', 'not_ready', 'network', 'unknown'] as const) {
      expect(phoneCheckProblemText(problem).length).toBeGreaterThan(10);
    }
  });
});
