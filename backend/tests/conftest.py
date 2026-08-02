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
from unittest.mock import MagicMock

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


@pytest.fixture
def fake_supabase():
    """Stand-in for the Supabase client's fluent query builder.

    Every chained attribute/call on a MagicMock returns the same child mock
    regardless of the arguments passed to it, which mirrors supabase-py's
    builder shape closely enough to configure per-test, e.g.:

        fake_supabase.table.return_value.select.return_value.eq.return_value \\
            .execute.return_value.data = [{"id": 1}]
    """
    return MagicMock(name="fake_supabase")
