import { useEffect, useState } from 'react';
import { MAGAZINES_ENABLED, magazineRequest, type Magazine } from '../lib/magazines';

/** Published metadata only. Never delays the existing study-note catalogue. */
export function usePublishedMagazines(active = true) {
  const [magazines, setMagazines] = useState<Magazine[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(MAGAZINES_ENABLED && active);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!MAGAZINES_ENABLED || !active) { setLoading(false); return; }
    const controller = new AbortController();
    setError('');
    setLoading(true);
    magazineRequest<{ items: Magazine[] }>('/magazines', { signal: controller.signal }).then(data => {
      if (!Array.isArray(data.items)) throw new Error('Invalid magazine catalogue');
      if (!controller.signal.aborted) setMagazines(data.items);
    }).catch(() => {
      if (!controller.signal.aborted) setError('Magazines could not be loaded. Your other study notes are still available.');
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [active, attempt]);
  return { magazines, error, loading, retry: () => setAttempt(value => value + 1) };
}
