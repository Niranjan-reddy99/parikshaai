/* Real student reviews: when to ask, and the calls to the backend (routers/reviews.py).
   Screens call askForReview() at a good moment; <ReviewPrompt> (mounted once in App)
   decides whether to actually show itself. Nothing here ever invents a review. */
import { API_BASE } from './api';

export type ReviewTrigger = 'good_score' | 'mock_done' | 'streak' | 'profile';

export const REVIEW_EVENT = 'pg:review-moment';
const ASK_GAP_DAYS = 14;
const MAX_ASKS = 3;
const DAY_MS = 86_400_000;

export interface ReviewMoment { trigger: ReviewTrigger; force?: boolean }

interface AskState { done?: boolean; asks?: number; last?: number }

const key = (uid: string) => `pg_review_state_${uid}`;

export function readAskState(uid: string): AskState {
  try { return JSON.parse(localStorage.getItem(key(uid)) || '{}') as AskState; } catch { return {}; }
}

export function writeAskState(uid: string, next: AskState) {
  try { localStorage.setItem(key(uid), JSON.stringify(next)); } catch { /* private mode: we just ask again later */ }
}

/** True when a moment may show the prompt: not reviewed yet, at most 3 asks, 14 days apart. */
export function mayAsk(uid: string, now = Date.now()): boolean {
  const s = readAskState(uid);
  if (s.done) return false;
  if ((s.asks ?? 0) >= MAX_ASKS) return false;
  return !s.last || now - s.last >= ASK_GAP_DAYS * DAY_MS;
}

export function noteAsked(uid: string, now = Date.now()) {
  const s = readAskState(uid);
  writeAskState(uid, { ...s, asks: (s.asks ?? 0) + 1, last: now });
}

export function noteDone(uid: string) {
  writeAskState(uid, { ...readAskState(uid), done: true });
}

/** Call at a good moment (a good score, a finished mock, a streak). Cheap; safe to call often. */
export function askForReview(trigger: ReviewTrigger, force = false) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<ReviewMoment>(REVIEW_EVENT, { detail: { trigger, force } }));
}

export interface ReviewInput {
  rating: number;
  body: string;
  consent_public: boolean;
  display_name?: string;
  exam?: string;
  trigger: ReviewTrigger;
}

async function call<T>(path: string, token: string | null, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(init?.headers || {}) },
  });
  if (!res.ok) throw new Error(String(res.status));
  return (await res.json()) as T;
}

export const submitReview = (token: string | null, input: ReviewInput) =>
  call<{ ok: boolean; consent_public: boolean }>('/reviews', token, { method: 'POST', body: JSON.stringify(input) });

export const fetchMyReview = (token: string | null) =>
  call<{ submitted: boolean; rating: number | null }>('/reviews/mine', token);

export interface PublicReview { id: number; display_name: string; exam: string | null; rating: number; body: string }

export const fetchPublicReviews = () => call<{ reviews: PublicReview[] }>('/reviews/public', null);

export interface AdminReview extends PublicReview {
  consent_public: boolean;
  status: 'pending' | 'approved' | 'rejected';
  trigger: string | null;
  created_at: string;
  updated_at: string;
}

export const fetchAdminReviews = (token: string | null, status: AdminReview['status']) =>
  call<{ reviews: AdminReview[] }>(`/reviews/admin?status=${status}`, token);

export const moderateReview = (token: string | null, id: number, status: 'approved' | 'rejected') =>
  call<{ ok: boolean }>(`/reviews/admin/${id}`, token, { method: 'POST', body: JSON.stringify({ status }) });
