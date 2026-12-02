import { useCallback, useEffect, useState } from 'react';
import { API_BASE, apiFetch, studentErrorMessage } from './api';

/**
 * Daily 10: one fixed set of practice questions per student per Indian calendar
 * day, the same on every device (served and stored by the backend, see
 * backend/routers/daily.py). Up to three questions come back from recent mistakes.
 */
export interface DailyTenQuestion {
  id: string;
  is_revision?: boolean;
  [key: string]: unknown;
}

export interface DailyTenResponse {
  date: string;
  commission: string;
  size: number;
  questions: DailyTenQuestion[];
  answered_ids: string[];
  completed: boolean;
  streak: number;
}

export interface DailyTenCompletion {
  completed: boolean;
  remaining: number;
  streak: number;
}

export async function fetchDailyTen(commission: string): Promise<DailyTenResponse> {
  const params = new URLSearchParams({ commission });
  const res = await apiFetch(`${API_BASE}/daily/today?${params}`);
  if (!res.ok) throw new Error(studentErrorMessage(res.status, "today's questions"));
  return (await res.json()) as DailyTenResponse;
}

export async function completeDailyTen(): Promise<DailyTenCompletion> {
  const res = await apiFetch(`${API_BASE}/daily/complete`, { method: 'POST' });
  if (!res.ok) throw new Error(studentErrorMessage(res.status, "today's questions"));
  return (await res.json()) as DailyTenCompletion;
}

export interface DailyTenSummary {
  answered: number;
  size: number;
  remaining: number;
  completed: boolean;
  streak: number;
}

export function summariseDailyTen(data: DailyTenResponse | null): DailyTenSummary | null {
  if (!data) return null;
  const size = data.size || data.questions.length;
  const answered = Math.min(data.answered_ids.length, size);
  return {
    answered,
    size,
    remaining: Math.max(size - answered, 0),
    completed: data.completed || (size > 0 && answered >= size),
    streak: data.streak || 0,
  };
}

/** Loads today's set for the home screens. `null` data with no error means still loading. */
export function useDailyTen(commission: string | null | undefined, enabled = true) {
  const [data, setData] = useState<DailyTenResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    if (!enabled || !commission) return;
    let cancelled = false;
    setError(null);
    fetchDailyTen(commission)
      .then((result) => { if (!cancelled) setData(result); })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Could not load today\'s questions.');
      });
    return () => { cancelled = true; };
  }, [commission, enabled, nonce]);

  const reload = useCallback(() => setNonce((n) => n + 1), []);
  return { data, summary: summariseDailyTen(data), error, reload };
}
