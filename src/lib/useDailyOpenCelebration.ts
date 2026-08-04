import { useEffect, useState } from 'react';
import { localDateStr } from './stats';

// Confetti on literally every app open would wear out fast for an app people
// use daily — so this fires at most once per calendar day per user, the
// first time their Home view lands in a session, not on every navigation.
export function useDailyOpenCelebration(userId: string | undefined): boolean {
  const [shouldCelebrate, setShouldCelebrate] = useState(false);

  useEffect(() => {
    if (!userId) return;
    try {
      const key = `pyq_last_celebrated_${userId}`;
      const today = localDateStr();
      if (localStorage.getItem(key) !== today) {
        localStorage.setItem(key, today);
        setShouldCelebrate(true);
      }
    } catch {
      // ignore storage failures — just skip the celebration
    }
  }, [userId]);

  return shouldCelebrate;
}
