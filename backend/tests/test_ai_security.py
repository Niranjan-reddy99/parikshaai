"""Security regression tests for paid AI routes and configuration."""
import time

import pytest
from fastapi import HTTPException

from auth import get_current_user, verify_admin
from routers import ai_layer


def _route(path: str, method: str):
    return next(
        route
        for route in ai_layer.router.routes
        if route.path == path and method in route.methods
    )


def _dependency_calls(path: str, method: str):
    return {dependency.call for dependency in _route(path, method).dependant.dependencies}


@pytest.mark.parametrize(
    ("path", "method"),
    [
        ("/ai/tutor", "POST"),
        ("/ai/search", "POST"),
        ("/ai/grounded-tutor", "POST"),
        ("/ai/ask", "POST"),
    ],
)
def test_paid_ai_routes_require_authenticated_user(path, method):
    assert get_current_user in _dependency_calls(path, method)


@pytest.mark.parametrize(
    ("path", "method"),
    [
        ("/ai/status", "GET"),
        ("/ai/telemetry-stats", "GET"),
        ("/ai/telemetry-reset", "POST"),
    ],
)
def test_internal_ai_routes_require_admin(path, method):
    assert verify_admin in _dependency_calls(path, method)


def test_force_premium_never_allows_anonymous_access(monkeypatch):
    monkeypatch.setenv("APP_ENV", "development")
    monkeypatch.setenv("FORCE_PREMIUM", "true")
    with pytest.raises(HTTPException) as exc_info:
        ai_layer._verify_premium_access(None, {})
    assert exc_info.value.status_code == 401


def test_ai_rate_limit_blocks_after_minute_cap(monkeypatch):
    uid = f"ai-security-{time.time_ns()}"
    monkeypatch.setattr(ai_layer, "_AI_MINUTE_LIMIT", 2)
    monkeypatch.setattr(ai_layer, "_AI_DAY_LIMIT", 10)
    ai_layer._check_ai_rate_limit(uid)
    ai_layer._check_ai_rate_limit(uid)
    with pytest.raises(HTTPException) as exc_info:
        ai_layer._check_ai_rate_limit(uid)
    assert exc_info.value.status_code == 429
    assert exc_info.value.headers == {"Retry-After": "60"}


def test_retrieval_configuration_has_no_silent_defaults(monkeypatch):
    monkeypatch.delenv("GOOGLE_CLOUD_PROJECT", raising=False)
    monkeypatch.delenv("GOOGLE_CLOUD_PROJECT_ID", raising=False)
    monkeypatch.setattr(ai_layer, "PROJECT_ID", None)
    with pytest.raises(HTTPException) as exc_info:
        ai_layer._require_retrieval_configuration()
    assert exc_info.value.status_code == 503


def test_negation_is_preserved_in_retrieval_query():
    result = ai_layer.ContextResolver.resolve_context(
        "Which statement is not correct about Article 32?"
    )
    assert "not" in result.retrieval_query.lower().split()
