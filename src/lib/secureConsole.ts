const SENSITIVE_KEY_PATTERN =
  /^(access_token|id_token|refresh_token|authorization|token|api_key|apikey|password|secret)$/i;

const JWT_PATTERN = /\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g;
const BEARER_PATTERN = /\bBearer\s+[A-Za-z0-9._~+/=-]+\b/gi;
const JSON_TOKEN_FIELD_PATTERN =
  /("(?:access_token|id_token|refresh_token|authorization|token|api_key|apikey|password|secret)"\s*:\s*")([^"]+)(")/gi;

let installed = false;

function redactString(value: string): string {
  return value
    .replace(JSON_TOKEN_FIELD_PATTERN, '$1[redacted]$3')
    .replace(BEARER_PATTERN, 'Bearer [redacted]')
    .replace(JWT_PATTERN, '[redacted.jwt]');
}

function redactValue(value: unknown, seen = new WeakSet<object>()): unknown {
  if (typeof value === 'string') return redactString(value);
  if (!value || typeof value !== 'object') return value;

  if (value instanceof Error) {
    const copy = new Error(redactString(value.message));
    copy.name = value.name;
    copy.stack = value.stack ? redactString(value.stack) : value.stack;
    return copy;
  }

  if (seen.has(value)) return '[circular]';
  seen.add(value);

  if (Array.isArray(value)) {
    return value.map((item) => redactValue(item, seen));
  }

  const source = value as Record<string, unknown>;
  const copy: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(source)) {
    copy[key] = SENSITIVE_KEY_PATTERN.test(key) ? '[redacted]' : redactValue(entry, seen);
  }
  return copy;
}

export function installSecureConsole() {
  if (installed || typeof window === 'undefined') return;
  installed = true;

  const methods: Array<'log' | 'info' | 'warn' | 'error'> = ['log', 'info', 'warn', 'error'];
  for (const method of methods) {
    const original = console[method].bind(console);
    console[method] = (...args: unknown[]) => {
      original(...args.map((arg) => redactValue(arg)));
    };
  }

  if (import.meta.env.PROD) {
    console.debug = () => {};
  }
}
