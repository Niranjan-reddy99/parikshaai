"""Regression tests for the 2026-12-07 security audit.

* AI debug endpoints (/ai/status, /ai/search, /ai/telemetry-*) are admin-only.
* /ai/tutor no longer crashes: it checks who is calling like /ai/grounded-tutor.
* With APP_ROLE=public, every /admin route is removed, including ones defined
  late in main.py.
"""
import os
import subprocess
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

import main

BACKEND_DIR = Path(__file__).resolve().parent.parent


@pytest.fixture()
def client(monkeypatch):
    monkeypatch.delenv("FORCE_PREMIUM", raising=False)
    return TestClient(main.app, raise_server_exceptions=False)


@pytest.mark.parametrize(
    "method,path,body",
    [
        ("get", "/ai/status", None),
        ("get", "/ai/telemetry-stats", None),
        ("post", "/ai/telemetry-reset", None),
        ("post", "/ai/search", {"query": "article 21"}),
    ],
)
def test_ai_debug_endpoints_need_admin(client, method, path, body):
    call = getattr(client, method)
    response = call(path, json=body) if body is not None else call(path)
    assert response.status_code in (401, 403), response.text


def test_ai_tutor_asks_for_sign_in_instead_of_crashing(client):
    response = client.post("/ai/tutor", json={"prompt": "What is Article 21?"})
    assert response.status_code == 401
    assert "sign in" in response.json()["detail"].lower()


def test_public_role_strips_every_admin_route():
    script = (
        "import main\n"
        "paths = [getattr(r, 'path', '') for r in main.app.router.routes]\n"
        "left = [p for p in paths if p.startswith('/admin')]\n"
        "print('LEFT', left)\n"
        "assert not left, left\n"
        "assert '/questions' in paths\n"
    )
    env = {**os.environ, "APP_ROLE": "public"}
    result = subprocess.run(
        [sys.executable, "-c", script],
        cwd=BACKEND_DIR,
        env=env,
        capture_output=True,
        text=True,
        timeout=120,
    )
    assert result.returncode == 0, result.stdout + result.stderr
