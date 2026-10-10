"""Guard Render startup against a slow or unavailable database."""
import subprocess
import sys
import textwrap
from pathlib import Path


def test_uvicorn_opens_port_while_job_cleanup_is_blocked():
    # An actual Uvicorn process must serve liveness while startup DB queries
    # are stalled. No credentials or external database are used.
    script = textwrap.dedent('''
        import socket
        import sys
        import threading
        import time
        import urllib.request
        from types import SimpleNamespace

        sys.path.insert(0, 'tests')
        import conftest  # Repository-provided test-only configuration.
        import config

        blocked = threading.Event()
        release = threading.Event()
        class SlowDatabase:
            def table(self, name):
                return self
            def __getattr__(self, name):
                return lambda *args, **kwargs: self
            def execute(self):
                blocked.set()
                release.wait(20)
                return SimpleNamespace(data=[])

        config.supabase = SlowDatabase()
        import main
        import uvicorn

        sock = socket.socket()
        sock.bind(('127.0.0.1', 0))
        port = sock.getsockname()[1]
        server = uvicorn.Server(uvicorn.Config(main.app, log_level='error'))
        worker = threading.Thread(target=server.run, kwargs={'sockets': [sock]}, daemon=True)
        worker.start()
        try:
            assert blocked.wait(3), 'Job cleanup was not attempted'
            deadline = time.monotonic() + 5
            while True:
                try:
                    with urllib.request.urlopen(f'http://127.0.0.1:{port}/livez', timeout=0.5) as response:
                        assert response.status == 200
                        assert b'"status":"ok"' in response.read()
                    break
                except (OSError, TimeoutError):
                    if time.monotonic() >= deadline:
                        raise AssertionError('Uvicorn did not serve liveness while DB was blocked')
                    time.sleep(0.05)
        finally:
            release.set()
            server.should_exit = True
            worker.join(5)
    ''')
    result = subprocess.run(
        [sys.executable, '-c', script],
        cwd=Path(__file__).resolve().parents[1],
        capture_output=True,
        text=True,
        timeout=15,
    )
    assert result.returncode == 0, result.stdout + result.stderr
