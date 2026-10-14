/** Durable per-account retries for attempts; requests never move between accounts. */
export type ProgressWrite = {
  id: string;
  kind: 'attempt' | 'attempts';
  payload: Record<string, unknown>;
};
const key = (uid: string) => `pyq_progress_outbox_v1_${uid}`;
const running = new Map<string, Promise<number>>();

export function pendingProgress(uid: string): ProgressWrite[] {
  const raw = localStorage.getItem(key(uid));
  if (!raw) return [];
  const entries: unknown = JSON.parse(raw);
  if (!Array.isArray(entries) || entries.some(e => !e || typeof e.id !== 'string' ||
    !['attempt', 'attempts'].includes(e.kind) || !e.payload || typeof e.payload !== 'object')) {
    throw new Error('Pending progress is unreadable');
  }
  return entries;
}
function save(uid: string, entries: ProgressWrite[]) {
  if (!entries.length) localStorage.removeItem(key(uid));
  else localStorage.setItem(key(uid), JSON.stringify(entries));
}
export function queueProgress(uid: string, write: ProgressWrite) {
  if (!uid) throw new Error('Sign in before saving progress');
  const entries = pendingProgress(uid);
  if (entries.some(e => e.id === write.id)) return;
  const next = [...entries, write];
  const text = JSON.stringify(next);
  if (next.length > 2000 || new Blob([text]).size > 2 * 1024 * 1024) {
    throw new Error('Pending progress storage is full');
  }
  localStorage.setItem(key(uid), text);
}
export function flushProgress(uid: string, send: (write: ProgressWrite) => Promise<boolean>): Promise<number> {
  const existing = running.get(uid);
  if (existing) return existing;
  const task = (async () => {
    for (const write of pendingProgress(uid).slice(0, 20)) {
      try {
        if (!await send(write)) continue;
      } catch { break; }
      // Read again: a new answer may have been queued during this request.
      save(uid, pendingProgress(uid).filter(e => e.id !== write.id));
    }
    return pendingProgress(uid).length;
  })();
  running.set(uid, task);
  void task.finally(() => running.delete(uid)).catch(() => {});
  return task;
}
export function progressAcknowledged(write: ProgressWrite, body: any): boolean {
  if (write.kind === 'attempt') return body?.status === 'recorded' && typeof body.attemptId === 'string';
  const attempts = write.payload.attempts;
  return Array.isArray(attempts) && body?.inserted === attempts.length;
}
