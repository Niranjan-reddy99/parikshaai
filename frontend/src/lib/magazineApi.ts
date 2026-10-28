import { API_BASE, adminHeaders } from './adminApi';
import { runWithAbort } from '../../../src/lib/requestAbort';

export function supportsLocalPdf(base: string): boolean {
  try {
    const url = new URL(base);
    return ['http:', 'https:'].includes(url.protocol) && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  } catch { return false; }
}

export async function magazineAdminRequest(path: string, init: RequestInit = {}, timeout = 120000) {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeout);
  try {
    const headers = await runWithAbort(() => adminHeaders(), controller.signal);
    const response = await runWithAbort(() => fetch(`${API_BASE}${path}`, {
      ...init, headers: { ...headers, ...init.headers }, signal: controller.signal,
    }), controller.signal);
    const text = await runWithAbort(() => response.text(), controller.signal);
    let body: { detail?: string; items?: unknown[]; page_count?: number } = {};
    try { body = JSON.parse(text); } catch { /* Some proxy errors contain HTML. */ }
    if (!response.ok) {
      if (response.status === 404 && (!body.detail || body.detail === 'Not Found'))
        throw new Error('Magazine admin routes are unavailable. Start the updated private backend, then refresh issues.');
      throw new Error(typeof body.detail === 'string' ? body.detail : `Magazine operation failed (${response.status}).`);
    }
    return body;
  } catch (error) {
    if (controller.signal.aborted) throw new Error('This operation took too long. Refresh issues to check whether the draft was saved before trying again.');
    if (error instanceof TypeError) throw new Error(`Cannot connect to the private admin backend at ${API_BASE}. Start the staging admin backend, then click Refresh issues.`);
    throw error;
  } finally { window.clearTimeout(timer); }
}
