"""
Shared pytest fixtures for the backend test suite.

Overrides inherited service credentials with inert CI placeholders before any backend module is imported.
config.py hard-fails at import time if SUPABASE_URL / SUPABASE_SERVICE_KEY /
FIREBASE_PROJECT_ID are missing, and auth.py hard-fails if ADMIN_API_KEY is
missing. The values below are inert placeholders (same ones used for the
main.py-split import verification): create_client() and
firebase_admin.initialize_app() don't make network calls at construction
time, so no real credentials are needed just to import the app.
"""
import os
import sys
import threading
from pathlib import Path

import pytest

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

def _set_test_env(name: str, value: str) -> None:
    # Tests must never inherit real staging/production service credentials.
    # Per-test monkeypatch overrides remain available after this bootstrap.
    os.environ[name] = value


_set_test_env("SUPABASE_URL", "https://ci-placeholder.supabase.co")
_set_test_env(
    "SUPABASE_SERVICE_KEY",
    "eyJhbGciOiAiSFMyNTYiLCAidHlwIjogIkpXVCJ9."
    "eyJyb2xlIjogInNlcnZpY2Vfcm9sZSIsICJpc3MiOiAic3VwYWJhc2UtY2ktcGxhY2Vob2xkZXIifQ."
    "placeholder-signature",
)
_set_test_env("FIREBASE_PROJECT_ID", "ci-placeholder-project")
_set_test_env("ADMIN_API_KEY", "ci-placeholder-admin-key")
_set_test_env("ADMIN_EMAILS", "admin@example.com")
_set_test_env("GOOGLE_CLOUD_PROJECT", "ci-placeholder-gcp-project")
_set_test_env("GOOGLE_CLOUD_LOCATION", "us-central1")
# Isolate R2 just like Supabase: no test may inherit a live object-store credential.
_set_test_env("R2_ACCOUNT_ID", "0" * 32)
_set_test_env("R2_BOOKLET_BUCKET", "ci-private-booklets")
_set_test_env("R2_ACCESS_KEY_ID", "inert-r2-access")
_set_test_env("R2_SECRET_ACCESS_KEY", "inert-r2-secret")
# Keep /admin/* routes registered so the wiring test + admin-router tests can hit them.
_set_test_env("APP_ROLE", "both")


@pytest.fixture(autouse=True)
def isolate_public_feed_cache():
    # Each fake database starts independently; retain caching within each test.
    module = sys.modules.get("routers.current_affairs")
    if module is not None:
        module._feed_cache.clear()
    yield
    if module is not None:
        module._feed_cache.clear()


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
    Only `.execute()` is terminal.

    Handles both call-style chaining (`.eq("a", "b")`) and bare-attribute
    chaining (`.not_.is_("col", "null")` — supabase-py's `.not_` is a
    property, not a method) by being both attribute-accessible and callable,
    always returning itself either way.
    """

    def __init__(self, client, table_name=None):
        self._client = client
        self._table_name = table_name

    def __getattr__(self, _name):
        return self

    def __call__(self, *_args, **_kwargs):
        return self

    def execute(self):
        return self._client._pop_result(self._table_name)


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

    Some routes fire multiple `.execute()` calls concurrently (dispatched to
    a thread pool via `asyncio.gather`), where call order between tables
    isn't guaranteed. For those, use `queue_for(table_name, ...)` instead —
    it's matched by table name rather than by FIFO position, and is
    thread-safe since the concurrent calls really do land from different
    threads.
    """

    def __init__(self):
        self._queue: list = []
        self._table_queues: dict[str, list] = {}
        self._lock = threading.Lock()

    def queue(self, *results) -> None:
        self._queue.extend(results)

    def queue_for(self, table_name: str, *results) -> None:
        self._table_queues.setdefault(table_name, []).extend(results)

    def table(self, name=None):
        return _FakeChain(self, table_name=name)

    def rpc(self, _name=None, _params=None):
        return _FakeChain(self)

    def _pop_result(self, table_name=None):
        with self._lock:
            if table_name and self._table_queues.get(table_name):
                item = self._table_queues[table_name].pop(0)
            elif self._queue:
                item = self._queue.pop(0)
            else:
                raise AssertionError(
                    "FakeSupabaseClient.execute() called with no queued result "
                    f"(table={table_name!r}) — the route made more .execute() "
                    "calls than the test queued for."
                )
        if isinstance(item, Exception):
            raise item
        return item


@pytest.fixture
def fake_db():
    return FakeSupabaseClient()
