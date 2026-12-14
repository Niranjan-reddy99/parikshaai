/* The free Premium day: 24 hours of Premium, once per account and once per phone
   number, after the student has answered 10 questions and checked their mobile number
   with an SMS code. The server decides (POST /user/trial/start); these helpers only
   read its answers and word the end time for students.

   need_phone          everything else is fine; check a phone number, then call again
   phone_used          that number already had a free day (another number can be tried)
   phone_check_failed  the SMS check did not go through; send a new code */

export type FreeDayResult =
  | { ok: true; endsAt: string }
  | { ok: false; code: 'need_answers'; answered: number; needed: number }
  | {
      ok: false;
      code: 'used' | 'already_premium' | 'need_phone' | 'phone_used' | 'phone_check_failed' | 'signin' | 'error';
    };

const PLAIN_REFUSALS = new Set(['used', 'already_premium', 'need_phone', 'phone_used']);

/* Turns the server's reply into a FreeDayResult. */
export function readFreeDayReply(status: number, body: unknown): FreeDayResult {
  const data = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  if (status >= 200 && status < 300 && typeof data.ends_at === 'string') {
    return { ok: true, endsAt: data.ends_at };
  }
  if (status === 401 || status === 403) return { ok: false, code: 'signin' };
  const detail = (data.detail && typeof data.detail === 'object' ? data.detail : {}) as Record<string, unknown>;
  if (status === 409) {
    if (detail.code === 'need_answers') {
      const answered = Number(detail.answered);
      const needed = Number(detail.needed);
      return {
        ok: false,
        code: 'need_answers',
        answered: Number.isFinite(answered) && answered > 0 ? answered : 0,
        needed: Number.isFinite(needed) && needed > 0 ? needed : 10,
      };
    }
    if (typeof detail.code === 'string' && PLAIN_REFUSALS.has(detail.code)) {
      return { ok: false, code: detail.code as 'used' | 'already_premium' | 'need_phone' | 'phone_used' };
    }
  }
  if (status === 400 && detail.code === 'phone_check_failed') return { ok: false, code: 'phone_check_failed' };
  return { ok: false, code: 'error' };
}

function clock(date: Date): string {
  const hours = date.getHours();
  const hour = hours % 12 || 12;
  return `${hour}:${String(date.getMinutes()).padStart(2, '0')} ${hours < 12 ? 'AM' : 'PM'}`;
}

function dayKey(date: Date): string {
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

/* "7:40 PM today", "7:40 PM tomorrow" or "7:40 PM, 18 Dec", in the device's time zone. */
export function freeDayEndLabel(endsAt: string, now: Date = new Date()): string {
  const end = new Date(endsAt);
  if (Number.isNaN(end.getTime())) return 'tomorrow';
  const tomorrow = new Date(now);
  tomorrow.setDate(now.getDate() + 1);
  if (dayKey(end) === dayKey(now)) return `${clock(end)} today`;
  if (dayKey(end) === dayKey(tomorrow)) return `${clock(end)} tomorrow`;
  return `${clock(end)}, ${end.getDate()} ${end.toLocaleString('en-IN', { month: 'short' })}`;
}
