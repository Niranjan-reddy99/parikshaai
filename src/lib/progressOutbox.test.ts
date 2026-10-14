import { beforeEach, describe, expect, it, vi } from 'vitest';
import { queueProgress, pendingProgress, flushProgress, progressAcknowledged, type ProgressWrite } from './progressOutbox';
const write = (id: string): ProgressWrite => ({ id, kind: 'attempt', payload: { client_attempt_id: id, question_id: 'q1' } });
beforeEach(() => { localStorage.clear(); });
describe('durable progress writes', () => {
  it('keeps a failed save for a later retry and reuses its identity', async () => {
    queueProgress('a', write('stable-id'));
    await flushProgress('a', async () => { throw new Error('offline'); });
    expect(pendingProgress('a')[0].payload.client_attempt_id).toBe('stable-id');
    const send = vi.fn(async () => true);
    expect(await flushProgress('a', send)).toBe(0);
    expect(send).toHaveBeenCalledWith(write('stable-id'));
  });
  it('does not treat a deferred 200 response as a confirmed save', () => {
    expect(progressAcknowledged(write('1'), { status: 'deferred', attemptId: null })).toBe(false);
    expect(progressAcknowledged(write('1'), { status: 'recorded', attemptId: 'db-id' })).toBe(true);
    const batch: ProgressWrite = { id: 'batch', kind: 'attempts', payload: { attempts: [{}, {}] } };
    expect(progressAcknowledged(batch, { inserted: 0 })).toBe(false);
    expect(progressAcknowledged(batch, { inserted: 2 })).toBe(true);
  });
  it('isolates accounts and deduplicates retries', async () => {
    queueProgress('a', write('1')); queueProgress('a', write('1'));
    queueProgress('b', write('2'));
    await flushProgress('a', async () => true);
    expect(pendingProgress('a')).toEqual([]);
    expect(pendingProgress('b')).toEqual([write('2')]);
  });
  it('coalesces simultaneous retries and preserves answers added in flight', async () => {
    queueProgress('a', write('1'));
    let resolve!: (value: boolean) => void;
    const send = vi.fn(() => new Promise<boolean>(done => { resolve = done; }));
    const first = flushProgress('a', send);
    const second = flushProgress('a', send);
    queueProgress('a', write('2'));
    resolve(true);
    expect(await first).toBe(1); expect(await second).toBe(1);
    expect(send).toHaveBeenCalledTimes(1);
    expect(pendingProgress('a')).toEqual([write('2')]);
  });
  it('a deferred individual write does not prevent later valid writes syncing', async () => {
    queueProgress('a', write('bad')); queueProgress('a', write('good'));
    await flushProgress('a', async value => value.id === 'good');
    expect(pendingProgress('a')).toEqual([write('bad')]);
  });
  it('bounds each retry batch and does not erase unreadable stored data', async () => {
    for (let i = 0; i < 25; i++) queueProgress('a', write(String(i)));
    const send = vi.fn(async () => true);
    expect(await flushProgress('a', send)).toBe(5); expect(send).toHaveBeenCalledTimes(20);
    localStorage.setItem('pyq_progress_outbox_v1_b', 'broken');
    expect(() => queueProgress('b', write('new'))).toThrow();
    expect(localStorage.getItem('pyq_progress_outbox_v1_b')).toBe('broken');
  });
});
