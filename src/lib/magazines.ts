import { API_BASE, apiFetch, readApiError } from './api';
import { runWithAbort } from './requestAbort';

export const MAGAZINES_ENABLED = import.meta.env.VITE_MAGAZINES_ENABLED === 'true';
export interface Magazine {
  slug: string; title: string; description: string; issue_month: string;
  page_count: number; sample_pages: number;
}
export interface MagazineAccess { code: string; count: number; required: number; unlocked: boolean }
const INVITE_KEY = 'magazine-invitation-v1';
export const MAGAZINE_RETURN_KEY = 'magazine-return-v1';
const UUID = /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i;

export function captureMagazineInvite(search: string) {
  const params = new URLSearchParams(search);
  const code = params.get('invite');
  if (!code || !UUID.test(code)) return;
  try {
    if (!pendingMagazineInvite()) localStorage.setItem(INVITE_KEY, JSON.stringify({ code, expires: Date.now() + 7*86400_000 }));
  } catch { /* Storage may be disabled. The sample remains usable. */ }
}
export function pendingMagazineInvite(): string | null {
  try {
    const value = JSON.parse(localStorage.getItem(INVITE_KEY) || 'null');
    if (value && UUID.test(value.code) && value.expires > Date.now()) return value.code;
    localStorage.removeItem(INVITE_KEY);
  } catch { /* no persistent attribution */ }
  return null;
}
export function clearMagazineInvite() { try { localStorage.removeItem(INVITE_KEY); } catch { /* optional storage */ } }
export function readerHref(slug: string) { return `/magazines?issue=${encodeURIComponent(slug)}`; }
export function saveMagazineReturn(slug: string) {
  try { sessionStorage.setItem(MAGAZINE_RETURN_KEY, readerHref(slug)); } catch { /* optional storage */ }
}
export function takeMagazineReturn(): string | null {
  try {
    const value = sessionStorage.getItem(MAGAZINE_RETURN_KEY);
    sessionStorage.removeItem(MAGAZINE_RETURN_KEY);
    return value && /^\/magazines\?issue=[a-z0-9-]{3,80}$/.test(value) ? value : null;
  } catch { return null; }
}

// One deadline covers session restoration, network and body consumption.
export async function magazineRequest<T>(path: string, init: RequestInit = {}, kind: 'json' | 'blob' | 'text' = 'json'): Promise<T> {
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (init.signal?.aborted) controller.abort();
  init.signal?.addEventListener('abort', abort, { once: true });
  const timer = window.setTimeout(abort, 20000);
  const method = (init.method || 'GET').toUpperCase();
  try {
    // The catalogue and samples are public. A slow auth refresh must not hold
    // them behind session restoration; full pages and referrals still need it.
    const publicRead = method === 'GET' && (
      path === '/magazines' || /^\/magazines\/[a-z0-9-]+\/sample\/[1-9]\d*(?:\?text=true)?$/.test(path)
    );
    let response!: Response;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        response = await apiFetch(`${API_BASE}${path}`, { ...init, signal: controller.signal, cache: 'no-store' }, {
          auth: publicRead ? 'none' : 'session',
        });
        if (method !== 'GET' || attempt > 0 || ![502, 503, 504].includes(response.status)) break;
        // Release the failed body before one bounded retry. Never replay claims,
        // retry permission errors, or extend the original 20-second deadline.
        void response.body?.cancel().catch(() => {});
      } catch (error) {
        if (method !== 'GET' || attempt > 0 || controller.signal.aborted || !(error instanceof TypeError)) throw error;
      }
      await new Promise<void>((resolve, reject) => {
        const cancelled = () => { window.clearTimeout(delay); reject(controller.signal.reason); };
        const delay = window.setTimeout(() => { controller.signal.removeEventListener('abort', cancelled); resolve(); }, 600);
        controller.signal.addEventListener('abort', cancelled, { once: true });
        if (controller.signal.aborted) cancelled();
      });
    }
    if (!response.ok) throw new Error(await runWithAbort(() => readApiError(response, 'Could not load the magazine.'), controller.signal));
    return await runWithAbort(() => response[kind]() as Promise<T>, controller.signal);
  } catch (error) {
    if (controller.signal.aborted && !init.signal?.aborted) throw new Error('The request took too long. Please retry.');
    throw error;
  } finally {
    window.clearTimeout(timer);
    init.signal?.removeEventListener('abort', abort);
  }
}
