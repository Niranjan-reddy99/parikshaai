"""Current-affairs feed integration with database and local fallback boundaries."""
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from routers import current_affairs as routes
from tests.conftest import ExecuteResult


@pytest.fixture
def client():
    app = FastAPI()
    app.include_router(routes.router)
    return TestClient(app)


def test_feed_returns_database_items(client, monkeypatch, fake_db):
    fake_db.queue(ExecuteResult(data=[{"id": "published", "title": "Published article", "linked_question_ids": []}]))
    monkeypatch.setattr(routes, "supabase", fake_db)
    response = client.get("/current-affairs")
    assert response.status_code == 200
    assert response.json()["items"][0]["id"] == "published"


def test_database_failure_does_not_publish_local_cache(client, monkeypatch, fake_db):
    fake_db.queue(RuntimeError("database unavailable"))
    monkeypatch.setattr(routes, "supabase", fake_db)
    monkeypatch.setattr(routes, "_get_local_cached_items", lambda: [{"id": "local-only", "is_active": True}])
    response = client.get("/current-affairs")
    assert response.status_code == 503
    assert "local-only" not in response.text


def test_empty_database_does_not_resurrect_local_cache(client, monkeypatch, fake_db):
    fake_db.queue(ExecuteResult(data=[]))
    monkeypatch.setattr(routes, "supabase", fake_db)
    monkeypatch.setattr(routes, "_get_local_cached_items", lambda: [{"id": "deleted"}])
    assert client.get("/current-affairs").json()["items"] == []


@pytest.mark.parametrize("limit", [0, -1, 201])
def test_feed_rejects_invalid_limits(client, limit):
    assert client.get(f"/current-affairs?limit={limit}").status_code == 422


def test_current_affairs_admin_status_requires_auth(client):
    assert client.get("/admin/current-affairs/status").status_code in (401, 403)
