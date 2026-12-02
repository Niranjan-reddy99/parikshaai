import { useEffect, useState } from 'react';
import { localDateStr } from './stats';

// Confetti on literally every app open would wear out fast for an app people
// use daily — so this fires at most once per calendar day per user, the
// first time their Home view lands in a session, not on every navigation.
// `enabled` keeps it for returning students only: a brand-new student who has
// not answered anything yet has nothing to celebrate, and the confetti would
// land on top of the first-run exam picker.
/** Set when another screen (e.g. a finished session) already celebrated today. */
export const CELEBRATED_TODAY_SESSION_KEY = 'pyq_celebrated_today';

export function markCelebratedToday() {
  try { sessionStorage.setItem(CELEBRATED_TODAY_SESSION_KEY, localDateStr()); } catch { /* storage blocked */ }
}

export function useDailyOpenCelebration(userId: string | undefined, enabled = true): boolean {
  const [shouldCelebrate, setShouldCelebrate] = useState(false);

  useEffect(() => {
    if (!userId || !enabled) return;
    try {
      const key = `pyq_last_celebrated_${userId}`;
      const today = localDateStr();
      if (localStorage.getItem(key) !== today) {
        localStorage.setItem(key, today);
        // One celebration a day is enough: skip if a session summary already had one.
        if (sessionStorage.getItem(CELEBRATED_TODAY_SESSION_KEY) !== today) setShouldCelebrate(true);
      }
    } catch {
      // ignore storage failures — just skip the celebration
    }
  }, [userId, enabled]);

  return shouldCelebrate;
}
