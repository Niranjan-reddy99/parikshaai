"""
Wiring smoke test — guards against the exact bug classes hit while splitting
main.py into routers/*.py: a router failing to import, a route silently not
getting registered, or two routers claiming the same path.

Deliberately does NOT hit any route that touches Supabase/Firebase — those
belong in per-router tests with a mocked client. This only proves the app
assembles correctly end to end.
"""
from collections import Counter

from fastapi import FastAPI
from fastapi.testclient import TestClient

import main


def test_app_is_a_fastapi_instance():
    assert isinstance(main.app, FastAPI)


def test_no_duplicate_route_paths_registered():
    # (path, method) pairs must be unique — a duplicate means two routers
    # (or a router + main.py) both claim the same endpoint.
    seen = Counter(
        (route.path, method)
        for route in main.app.routes
        if hasattr(route, "methods")
        for method in route.methods
    )
    duplicates = {key: count for key, count in seen.items() if count > 1}
    assert duplicates == {}


def test_admin_routes_present_when_app_role_is_both():
    # conftest.py sets APP_ROLE=both so admin routes stay registered.
    admin_paths = [r.path for r in main.app.routes if getattr(r, "path", "").startswith("/admin")]
    assert "/admin/me" in admin_paths
    assert "/admin/metrics" in admin_paths


def test_public_and_engagement_routes_present():
    paths = {r.path for r in main.app.routes}
    assert "/feedback" in paths
    assert "/exam-sessions" in paths


def test_livez_returns_ok_without_touching_the_database():
    client = TestClient(main.app)
    resp = client.get("/livez")
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "ok"
    assert resp.headers["cache-control"] == "no-store"


def test_health_aliases_livez():
    client = TestClient(main.app)
    resp = client.get("/health")
    assert resp.status_code == 200
    assert resp.json()["status"] == "ok"


def test_thread_pool_startup_handler_registered_once():
    handlers = [handler for handler in main.app.router.on_startup if handler.__name__ == "_startup_raise_thread_limit"]
    assert len(handlers) == 1


def test_invalid_thread_pool_override_does_not_break_startup(monkeypatch):
    import asyncio
    for value in ("invalid", "0", "-1"):
        monkeypatch.setenv("SYNC_THREAD_POOL_SIZE", value)
        asyncio.run(main._startup_raise_thread_limit())


def test_every_registered_admin_endpoint_requires_admin_verification():
    import auth
    from fastapi.routing import APIRoute

    def guarded(dependant):
        return dependant.call is auth.verify_admin or any(guarded(item) for item in dependant.dependencies)

    routes = [route for route in main.app.routes if isinstance(route, APIRoute) and route.path.startswith('/admin/')]
    assert routes
    assert [route.path for route in routes if not guarded(route.dependant)] == []
