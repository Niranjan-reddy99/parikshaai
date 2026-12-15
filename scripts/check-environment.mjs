import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const mode = process.argv[2];
if (!['staging', 'production'].includes(mode)) {
  console.error('Usage: node scripts/check-environment.mjs <staging|production>');
  process.exit(2);
}

const required = {
  frontend: [
    'VITE_API_URL', 'VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY',
    'VITE_FIREBASE_API_KEY', 'VITE_FIREBASE_PROJECT_ID', 'VITE_FIREBASE_APP_ID',
  ],
  backend: [
    'APP_ENV', 'SUPABASE_URL', 'SUPABASE_SERVICE_KEY',
    'FIREBASE_PROJECT_ID', 'ADMIN_API_KEY',
  ],
};

function parseEnv(path) {
  if (!existsSync(path)) return null;
  return Object.fromEntries(readFileSync(path, 'utf8')
    .split(/\r?\n/)
    .filter(line => line && !line.trimStart().startsWith('#') && line.includes('='))
    .map(line => {
      const index = line.indexOf('=');
      return [line.slice(0, index).trim(), line.slice(index + 1).trim()];
    }));
}

function invalid(value) {
  return !value || /replace-with|your-(staging|production)|example\.com/i.test(value);
}

const fileForMode = mode === 'production' ? '.env.production.local' : '.env.staging.local';
const targets = [['frontend', resolve(fileForMode)], ['backend', resolve(fileForMode)]];
let valid = true;
console.log(`Checking ${mode} environment files (values are never displayed):`);
for (const [kind, path] of targets) {
  const env = parseEnv(path);
  if (!env) {
    console.log(`✗ ${kind}: missing ${path}`);
    valid = false;
    continue;
  }
  const missing = required[kind].filter(key => invalid(env[key]));
  const wrongMode = kind === 'backend' && env.APP_ENV !== mode;
  if (missing.length || wrongMode) {
    console.log(`✗ ${kind}: ${missing.length ? `missing ${missing.join(', ')}` : ''}${missing.length && wrongMode ? '; ' : ''}${wrongMode ? `APP_ENV must be ${mode}` : ''}`);
    valid = false;
  } else {
    console.log(`✓ ${kind}: required values are present`);
  }
}

process.exitCode = valid ? 0 : 1;
