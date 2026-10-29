"""Start the private staging admin UI and API together using the active Python.

Run with your existing backend virtual environment's Python. No dependency
installation, branch switching or environment-file modifications are performed.
"""
import argparse
import os
from pathlib import Path
import re
import signal
import socket
import subprocess
import sys
import time

from dotenv import dotenv_values

ROOT = Path(__file__).resolve().parents[1]
STAGING_PROJECT = 'ozjmwotmmkaaervuyqry'


def load_staging_environment(env_file: Path, project_ref: str):
    if not env_file.is_file():
        raise ValueError(f'Staging settings file is missing: {env_file}')
    values = {key: value for key, value in dotenv_values(env_file).items() if value is not None}
    required = ['SUPABASE_URL', 'SUPABASE_SERVICE_KEY', 'ADMIN_API_KEY', 'FIREBASE_PROJECT_ID']
    missing = [key for key in required if not values.get(key)]
    if missing:
        raise ValueError('Missing staging settings: ' + ', '.join(missing))
    if not re.fullmatch(r'[a-z0-9]{20}', project_ref):
        raise ValueError('Invalid staging project reference.')
    expected = f'https://{project_ref}.supabase.co'
    if values['SUPABASE_URL'].rstrip('/') != expected:
        raise ValueError('Staging project mismatch. Refusing to start against a different database.')
    if any(value.startswith('encrypted:') for value in values.values()):
        raise ValueError('This staging file is encrypted. Load it using your existing secrets manager first.')
    origins = {origin.strip() for origin in values.get('CORS_ORIGINS', '').split(',') if origin.strip()}
    origins.update({'http://127.0.0.1:4001', 'http://localhost:4001'})
    return {
        **os.environ, **values,
        'APP_ENV': 'staging', 'APP_ROLE': 'admin', 'PORT': '8000',
        'MAX_REQUEST_MB': '105',  # Allow the 100 MB local PDF plus multipart fields.
        'MAGAZINES_ENABLED': 'true', 'VITE_MAGAZINES_ENABLED': 'true',
        'VITE_ADMIN_API_URL': 'http://127.0.0.1:8000',
        'CORS_ORIGINS': ','.join(sorted(origins)),
    }


def check_ports():
    for port in (8000, 4001):
        try:
            with socket.create_connection(('127.0.0.1', port), timeout=0.3):
                raise ValueError(f'Port {port} is already in use. Stop that old admin server with Ctrl+C, then rerun this command.')
        except (ConnectionRefusedError, TimeoutError, OSError):
            pass


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--env-file', type=Path, default=ROOT / '.env.staging.local')
    parser.add_argument('--project-ref', default=STAGING_PROJECT)
    args = parser.parse_args()
    try:
        environment = load_staging_environment(args.env_file, args.project_ref)
        if not (ROOT / 'node_modules').is_dir():
            raise ValueError('Run npm ci in this checkout first, then rerun this command.')
        check_ports()
    except ValueError as error:
        print(str(error), file=sys.stderr)
        return 1
    children = []
    try:
        children.append(subprocess.Popen([
            sys.executable, '-m', 'uvicorn', 'main:app', '--host', '127.0.0.1',
            '--port', '8000', '--reload',
        ], cwd=ROOT / 'backend', env=environment, start_new_session=True))
        children.append(subprocess.Popen([
            'npm', 'run', 'dev:admin', '--', '--mode', 'staging', '--strictPort',
        ], cwd=ROOT, env=environment, start_new_session=True))
        print('Private staging admin: http://127.0.0.1:4001', flush=True)
        print('Backend: http://127.0.0.1:8000 — keep this terminal open; Ctrl+C stops both.', flush=True)
        while all(child.poll() is None for child in children):
            time.sleep(0.3)
        print('One admin server stopped. Check the error above.', file=sys.stderr)
        return 1
    except KeyboardInterrupt:
        return 0
    finally:
        for child in children:
            try:
                os.killpg(child.pid, signal.SIGTERM)
            except ProcessLookupError:
                pass
        for child in children:
            try:
                child.wait(timeout=5)
            except subprocess.TimeoutExpired:
                try:
                    os.killpg(child.pid, signal.SIGKILL)
                except ProcessLookupError:
                    pass


if __name__ == '__main__':
    raise SystemExit(main())
