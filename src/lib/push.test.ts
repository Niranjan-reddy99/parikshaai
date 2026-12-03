import { describe, expect, it } from 'vitest';
import { isReminderWorker } from './push';

const reg = (scope: string, scriptURL?: string) =>
  ({ scope, active: scriptURL ? { scriptURL } : null, installing: null, waiting: null }) as unknown as ServiceWorkerRegistration;

describe('isReminderWorker', () => {
  it('keeps the reminders worker', () => {
    expect(isReminderWorker(reg('https://parikshagpt.in/reminders/', 'https://parikshagpt.in/push-sw.js'))).toBe(true);
    expect(isReminderWorker(reg('https://parikshagpt.in/reminders/'))).toBe(true);
  });

  it('lets the app clean up old caching workers', () => {
    expect(isReminderWorker(reg('https://parikshagpt.in/', 'https://parikshagpt.in/sw.js'))).toBe(false);
  });
});
