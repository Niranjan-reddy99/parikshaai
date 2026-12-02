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

const CACHE_PREFIX = 'pyq_daily_ten_cache';

function indianDateStr(d = new Date()): string {
  // en-CA formats as YYYY-MM-DD; the set changes at Indian midnight.
  return d.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}

function readCache(userId: string, commission: string): DailyTenResponse | null {
  try {
    const raw = localStorage.getItem(`${CACHE_PREFIX}:${userId}:${commission}`);
    if (!raw) return null;
    const cached = JSON.parse(raw) as DailyTenResponse;
    return cached.date === indianDateStr() && cached.commission === commission ? cached : null;
  } catch {
    return null;
  }
}

function writeCache(userId: string, data: DailyTenResponse) {
  try { localStorage.setItem(`${CACHE_PREFIX}:${userId}:${data.commission}`, JSON.stringify(data)); } catch { /* storage full or blocked */ }
}

/**
 * Loads today's set for the home screens. Today's last known set is shown at once
 * from this device's cache (so a refresh does not flash another card) and then
 * refreshed from the server. `loading` is true only when nothing is known yet.
 */
export function useDailyTen(userId: string, commission: string | null | undefined, enabled = true) {
  const [data, setData] = useState<DailyTenResponse | null>(() => (enabled && commission && userId ? readCache(userId, commission) : null));
  const [error, setError] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    if (!enabled || !commission || !userId) return;
    let cancelled = false;
    setError(null);
    const cached = readCache(userId, commission);
    setData((current) => (current && current.commission === commission ? current : cached));
    fetchDailyTen(commission)
      .then((result) => {
        if (cancelled) return;
        writeCache(userId, result);
        setData(result);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Could not load today\'s questions.');
      });
    return () => { cancelled = true; };
  }, [userId, commission, enabled, nonce]);

  const reload = useCallback(() => setNonce((n) => n + 1), []);
  const usable = data && commission && data.commission === commission ? data : null;
  return {
    data: usable,
    summary: summariseDailyTen(usable),
    error: usable ? null : error,
    loading: Boolean(enabled && !usable && !error),
    reload,
  };
}
