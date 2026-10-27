import { API_BASE } from './api';
import { progressAcknowledged, type ProgressWrite } from './progressOutbox';
import { runWithAbort } from './requestAbort';

/** One deadline covers token refresh, transport and acknowledgment. Failed writes stay queued. */
export async function sendProgressWrite(write: ProgressWrite, context: {
  owner: string;
  getToken: (owner: string) => Promise<string | null>;
  getActiveOwner: () => string | undefined;
}): Promise<boolean> {
  const { owner, getToken, getActiveOwner } = context;
  if (getActiveOwner() !== owner || !navigator.onLine) throw new Error('Progress sync paused');
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 15000);
  try {
    const token = await runWithAbort(() => getToken(owner), controller.signal);
    if (!token || getActiveOwner() !== owner) throw new Error('Progress account changed');
    const path = write.kind === 'attempt' ? '/attempt' : '/attempts/bulk';
    const res = await runWithAbort(() => fetch(`${API_BASE}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(write.payload),
      signal: controller.signal,
    }), controller.signal);
    if (res.status >= 500 || [401, 403, 429].includes(res.status)) throw new Error('Progress sync unavailable');
    return res.ok && progressAcknowledged(write, await runWithAbort(() => res.json(), controller.signal));
  } finally {
    window.clearTimeout(timeout);
  }
}
