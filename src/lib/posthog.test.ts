import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

const initMock = vi.fn();
const identifyMock = vi.fn();
const resetMock = vi.fn();
const captureMock = vi.fn();
const captureExceptionMock = vi.fn();

vi.mock('posthog-js', () => ({
  default: { init: initMock, identify: identifyMock, reset: resetMock, capture: captureMock, captureException: captureExceptionMock },
}));

beforeEach(() => {
  vi.resetModules();
  initMock.mockReset();
  identifyMock.mockReset();
  resetMock.mockReset();
  captureMock.mockReset();
  captureExceptionMock.mockReset();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('posthog helpers without a configured key', () => {
  // .env.test sets VITE_POSTHOG_KEY="" — every helper should be a no-op so
  // an unconfigured environment never sends analytics traffic.
  it('initPostHog does not call posthog.init', async () => {
    const { initPostHog } = await import('./posthog');
    initPostHog();
    expect(initMock).not.toHaveBeenCalled();
  });

  it('phIdentify does not call posthog.identify', async () => {
    const { phIdentify, phReady } = await import('./posthog');
    phIdentify('uid1', {});
    await phReady();
    expect(identifyMock).not.toHaveBeenCalled();
  });

  it('phReset does not call posthog.reset', async () => {
    const { phReset, phReady } = await import('./posthog');
    phReset();
    await phReady();
    expect(resetMock).not.toHaveBeenCalled();
  });

  it('phCapture does not call posthog.capture', async () => {
    const { phCapture, phReady } = await import('./posthog');
    phCapture('some_event');
    await phReady();
    expect(captureMock).not.toHaveBeenCalled();
  });
});

describe('posthog helpers with a configured key', () => {
  beforeEach(() => {
    vi.stubEnv('VITE_POSTHOG_KEY', 'test-key');
  });

  it('phIdentify forwards uid and normalized props', async () => {
    const { phIdentify, phReady } = await import('./posthog');
    phIdentify('uid1', { email: 'a@b.com', name: 'A', isPremium: true });
    await phReady();
    expect(identifyMock).toHaveBeenCalledWith('uid1', { email: 'a@b.com', name: 'A', is_premium: true });
  });

  it('phIdentify defaults isPremium to false when not provided', async () => {
    const { phIdentify, phReady } = await import('./posthog');
    phIdentify('uid1', {});
    await phReady();
    expect(identifyMock).toHaveBeenCalledWith('uid1', { email: undefined, name: undefined, is_premium: false });
  });

  it('phReset calls posthog.reset', async () => {
    const { phReset, phReady } = await import('./posthog');
    phReset();
    await phReady();
    expect(resetMock).toHaveBeenCalled();
  });

  it('phCapture forwards event name and props', async () => {
    const { phCapture, phReady } = await import('./posthog');
    phCapture('question_answered', { correct: true });
    await phReady();
    expect(captureMock).toHaveBeenCalledWith('question_answered', { correct: true });
  });

  it('initPostHog does not init in DEV mode even with a key configured', async () => {
    // import.meta.env.DEV is true by default in the Vitest environment —
    // initPostHog explicitly skips init() in dev regardless of key.
    const { initPostHog } = await import('./posthog');
    initPostHog();
    expect(initMock).not.toHaveBeenCalled();
  });

  it('phCaptureException forwards the error', async () => {
    const { phCaptureException, phReady } = await import('./posthog');
    const err = new Error('boom');
    phCaptureException(err, { componentStack: 'x' });
    await phReady();
    expect(captureExceptionMock).toHaveBeenCalledWith(err, { componentStack: 'x' });
  });
});
