import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// installSecureConsole() patches console methods in place and guards against
// double-install with a module-level `installed` flag — so each test needs a
// truly fresh module instance (vi.resetModules() + a fresh dynamic import)
// to observe the patching behavior in isolation, and its own console method
// spies since installSecureConsole captures whatever console.log etc. are
// bound to at install time as the "original" it forwards to.

let originalLog: ReturnType<typeof vi.fn<(...args: any[]) => void>>;

beforeEach(() => {
  vi.resetModules();
  originalLog = vi.fn<(...args: any[]) => void>();
  console.log = originalLog;
});

afterEach(() => {
  vi.restoreAllMocks();
});

async function installFresh() {
  const { installSecureConsole } = await import('./secureConsole');
  installSecureConsole();
}

describe('installSecureConsole redaction', () => {
  it('redacts a JWT-shaped string anywhere in a log message', async () => {
    await installFresh();
    const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dQw4w9WgXcQ_abc123-DEF';
    console.log('token was', jwt);
    expect(originalLog).toHaveBeenCalledWith('token was', '[redacted.jwt]');
  });

  it('redacts a Bearer token', async () => {
    await installFresh();
    console.log('Authorization: Bearer abc.def-ghi_123');
    expect(originalLog).toHaveBeenCalledWith('Authorization: Bearer [redacted]');
  });

  it('redacts sensitive fields inside a JSON string', async () => {
    await installFresh();
    console.log('{"access_token":"secret123","other":"fine"}');
    expect(originalLog).toHaveBeenCalledWith('{"access_token":"[redacted]","other":"fine"}');
  });

  it('redacts values of sensitive object keys, case-insensitively, recursively', async () => {
    await installFresh();
    console.log({ user: { password: 'hunter2', PROFILE: { api_key: 'xyz' } }, name: 'ok' });
    expect(originalLog).toHaveBeenCalledWith({
      user: { password: '[redacted]', PROFILE: { api_key: '[redacted]' } },
      name: 'ok',
    });
  });

  it('redacts sensitive keys inside arrays', async () => {
    await installFresh();
    console.log([{ token: 'abc' }, { name: 'ok' }]);
    expect(originalLog).toHaveBeenCalledWith([{ token: '[redacted]' }, { name: 'ok' }]);
  });

  it('redacts an Error message and stack without losing the error shape', async () => {
    await installFresh();
    const err = new Error('failed with Bearer abc123token');
    console.log(err);
    const loggedArg = originalLog.mock.calls[0][0];
    expect(loggedArg).toBeInstanceOf(Error);
    expect(loggedArg.message).toBe('failed with Bearer [redacted]');
  });

  it('handles circular references without crashing', async () => {
    await installFresh();
    const obj: any = { name: 'ok' };
    obj.self = obj;
    expect(() => console.log(obj)).not.toThrow();
    expect(originalLog).toHaveBeenCalledWith({ name: 'ok', self: '[circular]' });
  });

  it('leaves non-sensitive values untouched', async () => {
    await installFresh();
    console.log('just a normal message', 42, { subject: 'Polity', count: 3 });
    expect(originalLog).toHaveBeenCalledWith('just a normal message', 42, { subject: 'Polity', count: 3 });
  });

  it('does not install twice — a second call is a no-op', async () => {
    const { installSecureConsole } = await import('./secureConsole');
    installSecureConsole();
    const patchedLog = console.log;
    installSecureConsole();
    expect(console.log).toBe(patchedLog);
  });
});
