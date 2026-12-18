import { API_BASE, apiFetch } from './api';

/**
 * Daily current affairs: one shared copy of each edition, so the page opens at
 * once. The home page fetches the latest edition in the background
 * (prefetchCaEdition), the page reads it from here, and the latest edition is
 * also kept in localStorage so a returning student sees the last one instantly
 * while the fresh copy loads.
 */

export const CA_FRESH_MS = 2 * 60 * 1000;
const STORE_KEY = 'pyq_ca_edition_v1';
const EMPTY = { date: null, items: [], mcqs: [], dates: [], next_at: '' };

interface Entry {
  at: number;
  data: unknown;
}

const memory = new Map<string, Entry>();
const inflight = new Map<string, Promise<unknown>>();

function keyFor(date: string | null, preview: boolean): string {
  return `${preview ? 'p' : 's'}:${date ?? 'latest'}`;
}

function readStored(key: string): Entry | null {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (!raw) return null;
    const value = JSON.parse(raw) as { key?: string; at?: number; data?: unknown };
    if (value?.key !== key || typeof value.at !== 'number' || !value.data) return null;
    return { at: value.at, data: value.data };
  } catch {
    return null;
  }
}

function writeStored(key: string, entry: Entry): void {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify({ key, ...entry }));
  } catch { /* storage full or blocked: the in-memory copy still works */ }
}

/** The edition already on this device, if any; `fresh` says whether to skip a new fetch. */
export function peekCaEdition(date: string | null, preview: boolean): { data: unknown; fresh: boolean } | null {
  const key = keyFor(date, preview);
  const hit = memory.get(key) ?? (date ? null : readStored(key));
  if (!hit) return null;
  return { data: hit.data, fresh: Date.now() - hit.at < CA_FRESH_MS };
}

/** Fetches an edition (the latest when date is null); concurrent calls share one request. */
export function fetchCaEdition(date: string | null, preview: boolean): Promise<unknown> {
  const key = keyFor(date, preview);
  const running = inflight.get(key);
  if (running) return running;
  const params = new URLSearchParams();
  if (date) params.set('date', date);
  if (preview) params.set('preview', '1');
  const request = apiFetch(`${API_BASE}/ca/edition?${params.toString()}`)
    .then(async res => {
      if (res.status === 404) return EMPTY;
      if (!res.ok) throw new Error(String(res.status));
      return (await res.json()) as unknown;
    })
    .then(data => {
      const entry = { at: Date.now(), data };
      memory.set(key, entry);
      if (!date) writeStored(key, entry);
      return data;
    })
    .finally(() => { inflight.delete(key); });
  inflight.set(key, request);
  return request;
}

/** Warm the page code and the latest edition while the student is on the home page. */
export function prefetchCaEdition(preview: boolean): void {
  const hit = peekCaEdition(null, preview);
  if (hit?.fresh) return;
  void fetchCaEdition(null, preview).catch(() => { /* the page fetches again when opened */ });
  void import('../views/CurrentAffairsView').catch(() => { /* loaded on open instead */ });
}

const STATUS_KEY = 'pyq_ca_status_v1';

function istDay(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
}

/**
 * The home card's last known status for this account, so the card shows as the
 * home page opens instead of after the status request. "today" is today's real
 * date, so an old copy never calls yesterday's edition "Today".
 */
export function readCachedCaStatus<T extends { today?: string }>(uid: string): T | null {
  try {
    const value = JSON.parse(localStorage.getItem(STATUS_KEY) || 'null') as { uid?: string; data?: T } | null;
    if (!value || value.uid !== uid || !value.data || typeof value.data !== 'object') return null;
    return { ...value.data, today: istDay() };
  } catch {
    return null;
  }
}

export function writeCachedCaStatus(uid: string, data: unknown): void {
  try {
    if (data) localStorage.setItem(STATUS_KEY, JSON.stringify({ uid, data }));
    else localStorage.removeItem(STATUS_KEY);
  } catch { /* storage blocked */ }
}

/**
 * Whether the menu shows the Current Affairs link. `undefined` means the status
 * is not known yet (first visit on this device): show it, since the page loads
 * its own edition. `null` (signed out) or a status without an edition hides it.
 */
export function showCaLink(status: { latest?: string | null } | null | undefined): boolean {
  if (status === undefined) return true;
  return Boolean(status?.latest);
}

/** Forget cached editions (after an admin hides or shows a card). */
export function clearCaEditionCache(): void {
  memory.clear();
  try { localStorage.removeItem(STORE_KEY); } catch { /* storage blocked */ }
}
