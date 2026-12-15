"""Student reviews: only consented + approved reviews go public; never emails."""
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from tests.conftest import ExecuteResult
import routers.reviews as mod


class _RecordingDB:
    """Wraps the fake DB and records what the route writes."""

    def __init__(self, inner):
        self.inner = inner
        self.writes = []

    def table(self, name=None):
        outer = self
        chain = self.inner.table(name)

        class _C:
            def __getattr__(self, attr):
                def call(*a, **k):
                    if attr in ("upsert", "update", "insert"):
                        outer.writes.append((attr, a[0] if a else None))
                    return self
                return call

            def execute(self):
                return chain.execute()

        return _C()


@pytest.fixture
def db(fake_db, monkeypatch):
    rec = _RecordingDB(fake_db)
    monkeypatch.setattr(mod, "supabase", rec)
    mod._public_cache.update(at=0.0, data=None)
    return rec


@pytest.fixture
def app():
    a = FastAPI()
    a.include_router(mod.router)
    return a


@pytest.fixture
def client(app):
    return TestClient(app)


STUDENT = {"uid": "u-1", "email": "ravi@example.com", "name": "Ravi Kumar"}
ADMIN = {"uid": "u-9", "email": "admin@example.com", "email_verified": True}


def _student(app, user=STUDENT):
    app.dependency_overrides[mod.get_current_user] = lambda: user


def _viewer(app, user):
    app.dependency_overrides[mod.optional_user] = lambda: user


def test_submit_saves_pending_with_first_name(client, app, db, fake_db):
    _student(app)
    fake_db.queue(ExecuteResult(data=[{}]))
    r = client.post("/reviews", json={"rating": 5, "body": "Real papers helped me a lot.", "consent_public": True, "exam": "APPSC Group 2", "trigger": "good_score"})
    assert r.status_code == 200 and r.json()["consent_public"] is True
    op, row = db.writes[0]
    assert op == "upsert" and row["status"] == "pending" and row["display_name"] == "Ravi"
    assert row["user_id"] == "u-1" and row["reviewed_at"] is None


def test_low_rating_is_never_public(client, app, db, fake_db):
    _student(app)
    fake_db.queue(ExecuteResult(data=[{}]))
    r = client.post("/reviews", json={"rating": 2, "body": "Too few Telugu papers right now.", "consent_public": True})
    assert r.json()["consent_public"] is False
    assert db.writes[0][1]["consent_public"] is False


def test_email_is_stripped_from_display_name(client, app, db, fake_db):
    _student(app)
    fake_db.queue(ExecuteResult(data=[{}]))
    client.post("/reviews", json={"rating": 5, "body": "Very useful for revision.", "display_name": "ravi@example.com", "consent_public": True})
    assert db.writes[0][1]["display_name"] == "Ravi"


@pytest.mark.parametrize("rating", [0, 6, "x", None])
def test_bad_rating_rejected(client, app, db, rating):
    _student(app)
    assert client.post("/reviews", json={"rating": rating}).status_code == 422


def test_unknown_trigger_becomes_other_and_body_is_capped(client, app, db, fake_db):
    _student(app)
    fake_db.queue(ExecuteResult(data=[{}]))
    client.post("/reviews", json={"rating": 4, "body": "a" * 2000, "trigger": "<script>"})
    row = db.writes[0][1]
    assert row["trigger"] == "other" and len(row["body"]) == mod.BODY_MAX


def test_db_failure_is_a_friendly_503(client, app, db, fake_db):
    _student(app)
    fake_db.queue(RuntimeError("down"))
    r = client.post("/reviews", json={"rating": 5, "body": "Good app for practice."})
    assert r.status_code == 503 and "try again" in r.json()["detail"]


def test_public_list_has_no_private_fields(client, db, fake_db):
    fake_db.queue(ExecuteResult(data=[
        {"id": 1, "display_name": "Sita", "exam": "TGPSC", "rating": 5, "body": "Explanations are clear.", "user_id": "secret"},
        {"id": 2, "display_name": None, "exam": None, "rating": 4, "body": "  "},
    ]))
    body = client.get("/reviews/public").json()
    assert body == {"reviews": [{"id": 1, "display_name": "Sita", "exam": "TGPSC", "rating": 5, "body": "Explanations are clear."}]}


def test_public_list_survives_db_error(client, db, fake_db):
    fake_db.queue(RuntimeError("down"))
    assert client.get("/reviews/public").json() == {"reviews": []}


def test_admin_endpoints_need_admin(client, app, db):
    _viewer(app, STUDENT)
    assert client.get("/reviews/admin").status_code == 403
    assert client.post("/reviews/admin/1", json={"status": "approved"}).status_code == 403


def test_admin_approves_and_clears_public_cache(client, app, db, fake_db):
    _viewer(app, ADMIN)
    mod._public_cache.update(at=10**12, data=[{"id": 1}])
    fake_db.queue(ExecuteResult(data=[{"id": 1}]))
    r = client.post("/reviews/admin/1", json={"status": "approved"})
    assert r.status_code == 200 and mod._public_cache["data"] is None
    assert db.writes[0][1]["status"] == "approved"


def test_admin_bad_status_and_missing_review(client, app, db, fake_db):
    _viewer(app, ADMIN)
    assert client.post("/reviews/admin/1", json={"status": "pending"}).status_code == 422
    fake_db.queue(ExecuteResult(data=[]))
    assert client.post("/reviews/admin/99", json={"status": "rejected"}).status_code == 404
