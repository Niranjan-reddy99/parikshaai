"""
Shared pytest fixtures for the backend test suite.

Sets CI placeholder credentials before any backend module is imported.
config.py hard-fails at import time if SUPABASE_URL / SUPABASE_SERVICE_KEY /
FIREBASE_PROJECT_ID are missing, and auth.py hard-fails if ADMIN_API_KEY is
missing. The values below are inert placeholders (same ones used for the
main.py-split import verification): create_client() and
firebase_admin.initialize_app() don't make network calls at construction
time, so no real credentials are needed just to import the app.
"""
import os
import sys
from pathlib import Path

import pytest

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

os.environ.setdefault("SUPABASE_URL", "https://ci-placeholder.supabase.co")
os.environ.setdefault(
    "SUPABASE_SERVICE_KEY",
    "eyJhbGciOiAiSFMyNTYiLCAidHlwIjogIkpXVCJ9."
    "eyJyb2xlIjogInNlcnZpY2Vfcm9sZSIsICJpc3MiOiAic3VwYWJhc2UtY2ktcGxhY2Vob2xkZXIifQ."
    "placeholder-signature",
)
os.environ.setdefault("FIREBASE_PROJECT_ID", "ci-placeholder-project")
os.environ.setdefault("ADMIN_API_KEY", "ci-placeholder-admin-key")
os.environ.setdefault("ADMIN_EMAILS", "admin@example.com")
os.environ.setdefault("GOOGLE_CLOUD_PROJECT", "ci-placeholder-gcp-project")
os.environ.setdefault("GOOGLE_CLOUD_LOCATION", "us-central1")
# Keep /admin/* routes registered so the wiring test + admin-router tests can hit them.
os.environ.setdefault("APP_ROLE", "both")


class ExecuteResult:
    """Stand-in for a supabase-py APIResponse — the only two attributes route
    code actually reads off a query result."""

    def __init__(self, data=None, count=None):
        self.data = data
        self.count = count


class _FakeChain:
    """A query-builder link that returns itself for every filter/method call
    (.select/.eq/.or_/.order/.limit/.maybe_single/... — whatever the route
    calls), so tests don't need to replicate the exact chain shape/depth.
    Only `.execute()` is terminal."""

    def __init__(self, client):
        self._client = client

    def __getattr__(self, _name):
        def _chain(*_args, **_kwargs):
            return self
        return _chain

    def execute(self):
        return self._client._pop_result()


class FakeSupabaseClient:
    """Drop-in for `config.supabase` in route tests.

    Queue exactly one result (or Exception) per `.execute()` call the route
    under test will make, in the order it makes them:

        fake_db.queue(ExecuteResult(data=[{"id": "abc"}]))
        fake_db.queue(ExecuteResult(data=[]), RuntimeError("db down"))

    Calling `.execute()` past the end of the queue raises AssertionError
    rather than returning an empty result — a route calling `.execute()`
    more times than the test expected is a test bug worth surfacing loudly,
    not a silently-wrong mock.
    """

    def __init__(self):
        self._queue: list = []

    def queue(self, *results) -> None:
        self._queue.extend(results)

    def table(self, _name=None):
        return _FakeChain(self)

    def rpc(self, _name=None, _params=None):
        return _FakeChain(self)

    def _pop_result(self):
        if not self._queue:
            raise AssertionError(
                "FakeSupabaseClient.execute() called with no queued result — "
                "the route made more .execute() calls than the test queued for."
            )
        item = self._queue.pop(0)
        if isinstance(item, Exception):
            raise item
        return item


@pytest.fixture
def fake_db():
    return FakeSupabaseClient()
