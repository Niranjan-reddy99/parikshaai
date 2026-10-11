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


def test_feed_fallback_applies_visibility_exam_subject_date_and_limit(client, monkeypatch, fake_db):
    fake_db.queue(RuntimeError("database unavailable"))
    monkeypatch.setattr(routes, "supabase", fake_db)
    base = {"exam_relevance": ["UPSC"], "subject": "Polity", "published_date": "2026-10-11", "linked_question_ids": []}
    monkeypatch.setattr(routes, "_get_local_cached_items", lambda: [
        {**base, "id": "approved"},
        {**base, "id": "draft", "needs_review": True},
        {**base, "id": "inactive", "is_active": False},
        {**base, "id": "other-exam", "exam_relevance": ["APPSC"]},
        {**base, "id": "other-subject", "subject": "History"},
        {**base, "id": "other-date", "published_date": "2026-10-10"},
    ])
    response = client.get("/current-affairs?exam=UPSC&subject=Polity&date=2026-10-11&limit=1")
    assert response.status_code == 200
    assert [item["id"] for item in response.json()["items"]] == ["approved"]


@pytest.mark.parametrize("limit", [0, -1, 201])
def test_feed_rejects_invalid_limits(client, limit):
    assert client.get(f"/current-affairs?limit={limit}").status_code == 422


def test_current_affairs_admin_status_requires_auth(client):
    assert client.get("/admin/current-affairs/status").status_code in (401, 403)
