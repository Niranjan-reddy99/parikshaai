import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';

const legacy = ['.env', '.env.local', 'backend/.env', 'backend/.env.staging'];
const targets = ['.env.development.local', '.env.staging.local', '.env.production.local'];

function read(path) {
  if (!existsSync(path)) return {};
  return Object.fromEntries(readFileSync(path, 'utf8').split(/\r?\n/)
    .filter(line => /^[A-Za-z_][A-Za-z0-9_]*=/.test(line))
    .map(line => { const i = line.indexOf('='); return [line.slice(0, i), line.slice(i + 1)]; }));
}
function write(path, values, environment) {
  if (existsSync(path)) throw new Error(`${path} already exists; refusing to overwrite it.`);
  delete values.VITE_ADMIN_KEY;
  values.APP_ENV ??= environment;
  const body = [`# ${environment} only — never commit this file.`, ...Object.entries(values).map(([key, value]) => `${key}=${value}`), ''].join('\n');
  writeFileSync(path, body, { mode: 0o600 });
}

const dev = read('.env');
const production = { ...read('.env.local'), ...read('backend/.env') };
const staging = read('backend/.env.staging');
if (!Object.keys(dev).length && !Object.keys(production).length && !Object.keys(staging).length) {
  throw new Error('No legacy environment files were found.');
}
write('.env.development.local', dev, 'development');
write('.env.staging.local', staging, 'staging');
write('.env.production.local', production, 'production');
for (const path of legacy) if (existsSync(path)) renameSync(path, `${path}.migrated`);
console.log('Migrated legacy environment files without printing secret values.');
