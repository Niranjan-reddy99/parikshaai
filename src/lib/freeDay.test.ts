import { describe, expect, it } from 'vitest';
import { freeDayEndLabel, readFreeDayReply } from './freeDay';

describe('readFreeDayReply', () => {
  it('reads a started free day', () => {
    expect(readFreeDayReply(200, { plan: 'trial', ends_at: '2026-12-15T14:10:00+00:00' }))
      .toEqual({ ok: true, endsAt: '2026-12-15T14:10:00+00:00' });
  });

  it('reads how many answers are still needed', () => {
    expect(readFreeDayReply(409, { detail: { code: 'need_answers', answered: 4, needed: 10 } }))
      .toEqual({ ok: false, code: 'need_answers', answered: 4, needed: 10 });
    expect(readFreeDayReply(409, { detail: { code: 'need_answers' } }))
      .toEqual({ ok: false, code: 'need_answers', answered: 0, needed: 10 });
  });

  it('reads used, already premium and sign-in answers', () => {
    expect(readFreeDayReply(409, { detail: { code: 'used' } })).toEqual({ ok: false, code: 'used' });
    expect(readFreeDayReply(409, { detail: { code: 'already_premium' } })).toEqual({ ok: false, code: 'already_premium' });
    expect(readFreeDayReply(401, null)).toEqual({ ok: false, code: 'signin' });
  });

  it('reads the phone check answers', () => {
    expect(readFreeDayReply(409, { detail: { code: 'need_phone' } })).toEqual({ ok: false, code: 'need_phone' });
    expect(readFreeDayReply(409, { detail: { code: 'phone_used' } })).toEqual({ ok: false, code: 'phone_used' });
    expect(readFreeDayReply(400, { detail: { code: 'phone_check_failed' } })).toEqual({ ok: false, code: 'phone_check_failed' });
    expect(readFreeDayReply(400, { detail: 'Missing firebase_uid' })).toEqual({ ok: false, code: 'error' });
  });

  it('treats anything else as an error, never as started', () => {
    expect(readFreeDayReply(200, { plan: 'trial' })).toEqual({ ok: false, code: 'error' });
    expect(readFreeDayReply(500, { detail: 'boom' })).toEqual({ ok: false, code: 'error' });
    expect(readFreeDayReply(409, { detail: { code: 'something_new' } })).toEqual({ ok: false, code: 'error' });
  });
});

describe('freeDayEndLabel', () => {
  const now = new Date(2026, 11, 14, 19, 40);

  it('says today, tomorrow or the date', () => {
    expect(freeDayEndLabel(new Date(2026, 11, 14, 23, 5).toISOString(), now)).toBe('11:05 PM today');
    expect(freeDayEndLabel(new Date(2026, 11, 15, 19, 40).toISOString(), now)).toBe('7:40 PM tomorrow');
    expect(freeDayEndLabel(new Date(2026, 11, 18, 9, 0).toISOString(), now)).toBe('9:00 AM, 18 Dec');
  });

  it('copes with a bad time', () => {
    expect(freeDayEndLabel('not a time', now)).toBe('tomorrow');
  });
});
