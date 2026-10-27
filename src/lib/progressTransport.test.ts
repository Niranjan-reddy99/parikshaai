import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sendProgressWrite } from './progressTransport';
import { flushProgress, pendingProgress, queueProgress, type ProgressWrite } from './progressOutbox';
vi.mock('./api', () => ({ API_BASE: 'https://api.example.test' }));
const write: ProgressWrite = { id: 'stable-attempt', kind: 'attempt', payload: { client_attempt_id: 'stable-attempt', question_id: 'q1' } };
const context = () => ({ owner: 'learner-a', getActiveOwner: () => 'learner-a', getToken: vi.fn(async () => 'token-a') });
beforeEach(() => { localStorage.clear(); vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('progress transport recovery', () => {
  it('keeps an answer queued after a stuck token refresh and permits the next retry', async () => {
    let resolveToken!: (token: string) => void;
    const auth = context(); auth.getToken = vi.fn(() => new Promise(resolve => { resolveToken = resolve; }));
    const transport = vi.fn(); vi.stubGlobal('fetch', transport);
    queueProgress('learner-a', write);
    const first = flushProgress('learner-a', item => sendProgressWrite(item, auth));
    await vi.advanceTimersByTimeAsync(15000);
    expect(await first).toBe(1);
    expect(pendingProgress('learner-a')).toEqual([write]);
    resolveToken('late-token'); await Promise.resolve();
    expect(transport).not.toHaveBeenCalled();
    transport.mockResolvedValue(new Response(JSON.stringify({ status: 'recorded', attemptId: 'db-1' })));
    expect(await flushProgress('learner-a', item => sendProgressWrite(item, context()))).toBe(0);
    expect(transport).toHaveBeenCalledTimes(1);
    expect(JSON.parse(transport.mock.calls[0][1].body).client_attempt_id).toBe('stable-attempt');
  });
  it('aborts a stalled network save without removing the pending answer', async () => {
    const transport = vi.fn<typeof fetch>(() => new Promise<Response>(() => {})); vi.stubGlobal('fetch', transport);
    queueProgress('learner-a', write);
    const pending = flushProgress('learner-a', item => sendProgressWrite(item, context()));
    await vi.advanceTimersByTimeAsync(15000);
    expect(await pending).toBe(1);
    expect(transport.mock.calls[0][1]?.signal?.aborted).toBe(true);
    expect(pendingProgress('learner-a')).toEqual([write]);
  });
  it('does not send an answer after the active account changes during token lookup', async () => {
    let resolveToken!: (token: string) => void;
    let active = 'learner-a';
    const auth = { ...context(), getActiveOwner: () => active, getToken: () => new Promise<string>(resolve => { resolveToken = resolve; }) };
    const transport = vi.fn(); vi.stubGlobal('fetch', transport);
    queueProgress('learner-a', write);
    const pending = flushProgress('learner-a', item => sendProgressWrite(item, auth));
    active = 'learner-b'; resolveToken('token-a');
    expect(await pending).toBe(1);
    expect(transport).not.toHaveBeenCalled();
    expect(pendingProgress('learner-a')).toEqual([write]);
  });
  it('retains the answer when the response body never completes', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, json: () => new Promise(() => {}) })));
    queueProgress('learner-a', write);
    const pending = flushProgress('learner-a', item => sendProgressWrite(item, context()));
    await vi.advanceTimersByTimeAsync(15000);
    expect(await pending).toBe(1);
    expect(pendingProgress('learner-a')).toEqual([write]);
  });
});
