import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

const getSessionMock = vi.fn();
vi.mock('../supabase', () => ({
  supabase: { auth: { getSession: getSessionMock } },
}));

beforeEach(() => {
  vi.resetModules();
  getSessionMock.mockReset();
  getSessionMock.mockResolvedValue({ data: { session: null } });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function stubLocation(overrides: Partial<Location>) {
  vi.stubGlobal('location', { ...window.location, ...overrides });
}

describe('readApiError', () => {
  it('extracts a detail field from a JSON error body', async () => {
    const { readApiError } = await import('./api');
    const res = new Response(JSON.stringify({ detail: 'Question not found' }), { status: 404 });
    expect(await readApiError(res, 'Failed to load')).toBe('Failed to load (404: Question not found)');
  });

  it('falls back to message or error fields', async () => {
    const { readApiError } = await import('./api');
    const res1 = new Response(JSON.stringify({ message: 'bad input' }), { status: 400 });
    expect(await readApiError(res1, 'Failed')).toBe('Failed (400: bad input)');
    const res2 = new Response(JSON.stringify({ error: 'nope' }), { status: 400 });
    expect(await readApiError(res2, 'Failed')).toBe('Failed (400: nope)');
  });

  it('falls back to raw text when the body is not JSON', async () => {
    const { readApiError } = await import('./api');
    const res = new Response('Internal Server Error', { status: 500 });
    expect(await readApiError(res, 'Failed')).toBe('Failed (500: Internal Server Error)');
  });

  it('falls back to just the status code when there is no body at all', async () => {
    const { readApiError } = await import('./api');
    const res = new Response('', { status: 503 });
    expect(await readApiError(res, 'Failed')).toBe('Failed (503)');
  });
});

describe('API_BASE resolution', () => {
  // .env.test sets VITE_API_URL so other tests (and real CI/dev configs)
  // get a deterministic API_BASE without depending on jsdom's default
  // location — but that env var sits ahead of hostname detection in
  // API_BASE's own precedence chain, so it must be cleared here to actually
  // exercise the hostname-detection branches below.
  beforeEach(() => {
    vi.stubEnv('VITE_API_URL', '');
  });

  it('uses the production API on a known production hostname', async () => {
    stubLocation({ hostname: 'parikshagpt.in', protocol: 'https:' } as Location);
    const { API_BASE } = await import('./api');
    expect(API_BASE).toBe('https://api.parikshagpt.in');
  });

  it('defaults to the local backend for browser dev on localhost', async () => {
    stubLocation({ hostname: 'localhost', protocol: 'http:' } as Location);
    const { API_BASE } = await import('./api');
    expect(API_BASE).toBe('http://localhost:8000');
  });

  it('prefers the VITE_API_URL env var when set, trimming a trailing slash', async () => {
    vi.stubEnv('VITE_API_URL', 'https://staging.example.com/');
    stubLocation({ hostname: 'localhost', protocol: 'http:' } as Location);
    const { API_BASE } = await import('./api');
    expect(API_BASE).toBe('https://staging.example.com');
    vi.unstubAllEnvs();
  });
});

describe('apiFetch', () => {
  it('attaches a Bearer token from the current Supabase session', async () => {
    getSessionMock.mockResolvedValue({ data: { session: { access_token: 'tok123' } } });
    const fetchMock = vi.fn().mockResolvedValue(new Response('ok'));
    vi.stubGlobal('fetch', fetchMock);
    stubLocation({ hostname: 'example.com', protocol: 'https:', port: '' } as Location);

    const { apiFetch } = await import('./api');
    await apiFetch('https://api.example.com/questions');

    const [, init] = fetchMock.mock.calls[0];
    expect((init.headers as Headers).get('Authorization')).toBe('Bearer tok123');
  });

  it('does not override an explicitly provided Authorization header', async () => {
    getSessionMock.mockResolvedValue({ data: { session: { access_token: 'tok123' } } });
    const fetchMock = vi.fn().mockResolvedValue(new Response('ok'));
    vi.stubGlobal('fetch', fetchMock);
    stubLocation({ hostname: 'example.com', protocol: 'https:', port: '' } as Location);

    const { apiFetch } = await import('./api');
    await apiFetch('https://api.example.com/questions', { headers: { Authorization: 'Bearer explicit' } });

    const [, init] = fetchMock.mock.calls[0];
    expect((init.headers as Headers).get('Authorization')).toBe('Bearer explicit');
  });

  it('rewrites a localhost:8000 request to /api/... when the frontend itself is on localhost', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('ok'));
    vi.stubGlobal('fetch', fetchMock);
    stubLocation({ hostname: 'localhost', protocol: 'http:', port: '5173' } as Location);

    const { apiFetch } = await import('./api');
    await apiFetch('http://localhost:8000/questions?limit=5');

    expect(fetchMock).toHaveBeenCalledWith('/api/questions?limit=5', expect.anything());
  });

  it('falls back to the direct URL when the proxied request fails', async () => {
    const fetchMock = vi.fn()
      .mockRejectedValueOnce(new Error('proxy down'))
      .mockResolvedValueOnce(new Response('ok'));
    vi.stubGlobal('fetch', fetchMock);
    stubLocation({ hostname: 'localhost', protocol: 'http:', port: '5173' } as Location);

    const { apiFetch } = await import('./api');
    const res = await apiFetch('http://localhost:8000/questions');

    expect(fetchMock).toHaveBeenNthCalledWith(1, '/api/questions', expect.anything());
    expect(fetchMock).toHaveBeenNthCalledWith(2, 'http://localhost:8000/questions', expect.anything());
    expect(await res.text()).toBe('ok');
  });

  it('retries against 127.0.0.1 when a direct localhost:8000 request fails entirely', async () => {
    const fetchMock = vi.fn()
      .mockRejectedValueOnce(new Error('connection refused'))
      .mockResolvedValueOnce(new Response('ok'));
    vi.stubGlobal('fetch', fetchMock);
    // Frontend not on localhost, so no proxy rewrite is attempted — this
    // exercises the final localhost -> 127.0.0.1 retry branch directly.
    stubLocation({ hostname: 'example.com', protocol: 'https:', port: '' } as Location);

    const { apiFetch } = await import('./api');
    await apiFetch('http://localhost:8000/questions');

    expect(fetchMock).toHaveBeenNthCalledWith(1, 'http://localhost:8000/questions', expect.anything());
    expect(fetchMock).toHaveBeenNthCalledWith(2, 'http://127.0.0.1:8000/questions', expect.anything());
  });
});

describe('staging API isolation', () => {
  beforeEach(() => vi.stubEnv('VITE_API_URL', ''));
  afterEach(() => vi.unstubAllEnvs());

  it.each(['parikshagpt-staging.web.app', 'parikshagpt-staging.firebaseapp.com', 'parikshagpt-staging--onboarding-abc123.web.app'])('defaults %s to the staging backend', async (hostname) => {
    stubLocation({ hostname, protocol: 'https:' } as Location);
    const { API_BASE } = await import('./api');
    expect(API_BASE).toBe('https://parikshagpt-backend-staging.onrender.com');
  });

  it('keeps localhost on the local API when Capacitor is loaded in a web browser', async () => {
    vi.stubGlobal('Capacitor', { isNativePlatform: () => false });
    stubLocation({ hostname: 'localhost', protocol: 'http:' } as Location);
    const { API_BASE } = await import('./api');
    expect(API_BASE).toBe('http://localhost:8000');
  });

  it('keeps the production API fallback for the actual native runtime', async () => {
    vi.stubGlobal('Capacitor', { isNativePlatform: () => true });
    stubLocation({ hostname: 'localhost', protocol: 'http:' } as Location);
    const { API_BASE } = await import('./api');
    expect(API_BASE).toBe('https://api.parikshagpt.in');
  });
});

describe('request cancellation', () => {
  it('releases a request when cancellation happens during token lookup', async () => {
    let resolveSession!: (session: any) => void;
    getSessionMock.mockImplementation(() => new Promise(resolve => { resolveSession = resolve; }));
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const { apiFetch } = await import('./api');
    const controller = new AbortController();
    const pending = apiFetch('https://api.example.test/meta/catalog', { signal: controller.signal });
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    resolveSession({ data: { session: { access_token: 'late-token' } } });
    await Promise.resolve();
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('does not start auth or transport for an already cancelled request', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const { apiFetch } = await import('./api');
    const controller = new AbortController(); controller.abort();
    await expect(apiFetch('https://api.example.test/questions', { signal: controller.signal })).rejects.toMatchObject({ name: 'AbortError' });
    expect(getSessionMock).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('does not retry cancelled local requests through another address', async () => {
    const controller = new AbortController();
    const fetchMock = vi.fn(async () => { controller.abort(); throw controller.signal.reason; });
    vi.stubGlobal('fetch', fetchMock);
    stubLocation({ hostname: 'localhost', port: '5173', protocol: 'http:' } as Location);
    const { apiFetch } = await import('./api');
    await expect(apiFetch('http://localhost:8000/questions', { signal: controller.signal })).rejects.toMatchObject({ name: 'AbortError' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
