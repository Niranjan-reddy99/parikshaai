"""Tests for routers/exam_sessions.py — attempt saving + history."""
import hashlib

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from tests.conftest import ExecuteResult
from routers import exam_sessions as router_mod


# ── isolated app wrapping just this router ───────────────────────────────────

@pytest.fixture
def app():
    fastapi_app = FastAPI()
    fastapi_app.include_router(router_mod.router)
    return fastapi_app


@pytest.fixture
def client(app):
    return TestClient(app)


def _authed(app, uid="test-uid-123", auth_provider="firebase", **extra):
    user = {"uid": uid, "auth_provider": auth_provider, **extra}
    app.dependency_overrides[router_mod.get_current_user] = lambda: user
    return user


def _anonymous(app):
    app.dependency_overrides[router_mod.get_current_user] = lambda: {}


VALID_BODY = {
    "examName": "UPSC CSE Prelims",
    "year": 2023,
    "paperId": None,
    "shiftLabel": None,
    "duration": 3600,
    "startTime": 1690000000000,
    "answers": {"1": "A"},
    "questions": [{"id": 1, "question": "q1"}],
    "score": 5,
    "totalCount": 10,
}


# ── pure helpers ──────────────────────────────────────────────────────────────

def test_exam_session_user_ref_is_deterministic_and_nonreversible():
    uid = "some-real-uid"
    ref = router_mod._exam_session_user_ref(uid)
    assert ref == hashlib.sha256(uid.encode("utf-8")).hexdigest()[:10]
    assert len(ref) == 10
    assert ref != uid


def test_exam_session_key_changes_when_paper_identity_changes():
    session_a = router_mod.ExamSessionCreate(**VALID_BODY)
    session_b = router_mod.ExamSessionCreate(**{**VALID_BODY, "paperId": "paper-2"})
    key_a = router_mod._exam_session_key("uid-1", session_a)
    key_b = router_mod._exam_session_key("uid-1", session_b)
    assert key_a != key_b
    assert key_a.startswith("current:")


def test_exam_session_key_is_stable_for_identical_identity():
    session = router_mod.ExamSessionCreate(**VALID_BODY)
    assert router_mod._exam_session_key("uid-1", session) == router_mod._exam_session_key("uid-1", session)


def test_exam_session_summary_converts_started_at_to_epoch_millis():
    row = {
        "id": "s1", "exam_name": "UPSC CSE", "exam_year": 2023, "paper_id": "p1",
        "shift_label": None, "submitted_at": "2023-06-01T00:00:00Z",
        "score": 5, "total_count": 10, "duration_seconds": 3600,
        "started_at": "2023-06-01T00:00:00+00:00",
    }
    summary = router_mod._exam_session_summary(row)
    assert summary["startTime"] == 1685577600000
    assert summary["examName"] == "UPSC CSE"
    assert summary["score"] == 5


def test_exam_session_summary_handles_missing_started_at():
    row = {"id": "s1", "exam_name": "UPSC CSE", "exam_year": 2023}
    assert router_mod._exam_session_summary(row)["startTime"] is None


def test_exam_session_summary_handles_invalid_started_at():
    row = {"id": "s1", "started_at": "not-a-timestamp"}
    assert router_mod._exam_session_summary(row)["startTime"] is None


def test_exam_session_detail_defaults_answers_and_questions():
    detail = router_mod._exam_session_detail({"id": "s1"})
    assert detail["answers"] == {}
    assert detail["questions"] == []


def test_exam_session_detail_includes_answers_and_questions_when_present():
    row = {"id": "s1", "answers": {"1": "A"}, "questions": [{"id": 1}]}
    detail = router_mod._exam_session_detail(row)
    assert detail["answers"] == {"1": "A"}
    assert detail["questions"] == [{"id": 1}]


# ── POST /exam-sessions ───────────────────────────────────────────────────────

def test_save_exam_session_requires_auth(app, client):
    _anonymous(app)
    resp = client.post("/exam-sessions", json=VALID_BODY)
    assert resp.status_code == 401


def test_save_exam_session_rejects_score_above_total_count(app, client):
    _authed(app)
    resp = client.post("/exam-sessions", json={**VALID_BODY, "score": 11, "totalCount": 10})
    assert resp.status_code == 422
    assert "Score cannot exceed totalCount" in resp.text


def test_save_exam_session_success(app, client, monkeypatch, fake_db):
    _authed(app)
    fake_db.queue(ExecuteResult(data=[{"id": "session-abc"}]))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.post("/exam-sessions", json=VALID_BODY)
    assert resp.status_code == 200
    body = resp.json()
    assert body == {"id": "session-abc", "status": "success", "source": "supabase"}
    assert resp.headers["x-data-source"] == "supabase"


def test_save_exam_session_falls_back_to_lookup_when_upsert_returns_no_rows(app, client, monkeypatch, fake_db):
    _authed(app)
    fake_db.queue(
        ExecuteResult(data=[]),                     # upsert().execute() -> no rows
        ExecuteResult(data=[{"id": "found-by-lookup"}]),  # fallback select().execute()
    )
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.post("/exam-sessions", json=VALID_BODY)
    assert resp.status_code == 200
    assert resp.json()["id"] == "found-by-lookup"


def test_save_exam_session_returns_503_when_db_raises(app, client, monkeypatch, fake_db):
    _authed(app)
    fake_db.queue(RuntimeError("connection refused"))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.post("/exam-sessions", json=VALID_BODY)
    assert resp.status_code == 503


def test_save_exam_session_returns_503_when_no_id_recoverable(app, client, monkeypatch, fake_db):
    _authed(app)
    fake_db.queue(ExecuteResult(data=[]), ExecuteResult(data=[]))  # both empty
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.post("/exam-sessions", json=VALID_BODY)
    assert resp.status_code == 503


def test_save_exam_session_supabase_user_writes_resolved_firebase_uid(app, client, monkeypatch):
    # A migrated (Firebase -> Supabase) account's raw request uid and its real
    # firebase_uid differ. list_exam_sessions() searches by the resolved
    # firebase_uid, so the save must write under that same identity — writing
    # the raw uid (the bug) makes a user's own saves invisible to themselves.
    _authed(app, uid="supabase-uid", auth_provider="supabase")
    monkeypatch.setattr(router_mod, "_resolve_uid_pair", lambda user: (user["uid"], "legacy-fb-uid"))

    captured = {}

    class _FakeTable:
        def upsert(self, data, on_conflict=None):
            captured["data"] = data
            captured["on_conflict"] = on_conflict
            return self

        def execute(self):
            return ExecuteResult(data=[{"id": "session-abc"}])

    class _FakeSupabase:
        def table(self, name):
            assert name == "exam_sessions"
            return _FakeTable()

    monkeypatch.setattr(router_mod, "supabase", _FakeSupabase())

    resp = client.post("/exam-sessions", json=VALID_BODY)
    assert resp.status_code == 200
    assert captured["data"]["firebase_uid"] == "legacy-fb-uid"
    # session_key must also derive from the resolved identity, or a retake of
    # the same paper after this fix ships would fail to overwrite the row and
    # create an orphaned duplicate instead.
    expected_key = router_mod._exam_session_key(
        "legacy-fb-uid", router_mod.ExamSessionCreate(**VALID_BODY)
    )
    assert captured["data"]["session_key"] == expected_key


def test_save_exam_session_pure_supabase_user_falls_back_to_raw_uid(app, client, monkeypatch, fake_db):
    # A brand-new Supabase-only signup has no distinct legacy firebase_uid —
    # _resolve_uid_pair returns None for it, so the raw uid must still be used
    # rather than writing a literal "None" string into the column.
    _authed(app, uid="fresh-supabase-uid", auth_provider="supabase")
    monkeypatch.setattr(router_mod, "_resolve_uid_pair", lambda user: (user["uid"], None))
    fake_db.queue(ExecuteResult(data=[{"id": "session-abc"}]))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.post("/exam-sessions", json=VALID_BODY)
    assert resp.status_code == 200


# ── GET /exam-sessions ────────────────────────────────────────────────────────

def test_list_exam_sessions_requires_auth(app, client):
    _anonymous(app)
    resp = client.get("/exam-sessions")
    assert resp.status_code == 401


def test_list_exam_sessions_firebase_user(app, client, monkeypatch, fake_db):
    _authed(app, auth_provider="firebase")
    row = {
        "id": "s1", "exam_name": "UPSC CSE", "exam_year": 2023, "paper_id": None,
        "shift_label": None, "submitted_at": "2023-06-01T00:00:00Z",
        "score": 5, "total_count": 10, "duration_seconds": 3600, "started_at": None,
    }
    fake_db.queue(ExecuteResult(data=[row]))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.get("/exam-sessions")
    assert resp.status_code == 200
    assert resp.json() == [router_mod._exam_session_summary(row)]
    assert resp.headers["x-data-source"] == "supabase"


def test_list_exam_sessions_supabase_user_resolves_uid_pair(app, client, monkeypatch, fake_db):
    # _resolve_uid_pair lives in auth.py and hits its own DB — tested separately
    # in test_auth_helpers.py. Here we only need it to return a fixed pair so
    # this test stays focused on exam_sessions.py's own query-building logic.
    _authed(app, auth_provider="supabase")
    monkeypatch.setattr(router_mod, "_resolve_uid_pair", lambda user: (user["uid"], "resolved-fb-uid"))
    fake_db.queue(ExecuteResult(data=[]))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.get("/exam-sessions")
    assert resp.status_code == 200
    assert resp.json() == []


def test_list_exam_sessions_returns_503_when_db_raises(app, client, monkeypatch, fake_db):
    _authed(app)
    fake_db.queue(RuntimeError("timeout"))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.get("/exam-sessions")
    assert resp.status_code == 503


# ── GET /exam-sessions/{session_id} ──────────────────────────────────────────

def test_get_exam_session_requires_auth(app, client):
    _anonymous(app)
    resp = client.get("/exam-sessions/s1")
    assert resp.status_code == 401


def test_get_exam_session_not_found(app, client, monkeypatch, fake_db):
    _authed(app)
    fake_db.queue(ExecuteResult(data=[]))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.get("/exam-sessions/missing-id")
    assert resp.status_code == 404


def test_get_exam_session_forbidden_when_not_owner(app, client, monkeypatch, fake_db):
    # auth_provider="firebase" (the _authed default) makes _resolve_uid_pair
    # return early without touching the DB, so no need to mock it here.
    _authed(app, uid="requester-uid")
    row = {"id": "s1", "firebase_uid": "someone-else", "user_id": None}
    fake_db.queue(ExecuteResult(data=[row]))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.get("/exam-sessions/s1")
    assert resp.status_code == 403


def test_get_exam_session_returns_detail_when_owner_by_firebase_uid(app, client, monkeypatch, fake_db):
    _authed(app, uid="owner-uid")
    row = {
        "id": "s1", "firebase_uid": "owner-uid", "user_id": None,
        "exam_name": "UPSC CSE", "answers": {"1": "A"}, "questions": [{"id": 1}],
    }
    fake_db.queue(ExecuteResult(data=[row]))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.get("/exam-sessions/s1")
    assert resp.status_code == 200
    body = resp.json()
    assert body["answers"] == {"1": "A"}
    assert body["questions"] == [{"id": 1}]


def test_get_exam_session_returns_detail_when_owner_by_resolved_firebase_uid(app, client, monkeypatch, fake_db):
    # Supabase-auth user whose row was written under their legacy firebase_uid.
    _authed(app, uid="supabase-uid", auth_provider="supabase")
    monkeypatch.setattr(router_mod, "_resolve_uid_pair", lambda user: (user["uid"], "legacy-fb-uid"))
    row = {"id": "s1", "firebase_uid": "legacy-fb-uid", "user_id": None}
    fake_db.queue(ExecuteResult(data=[row]))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.get("/exam-sessions/s1")
    assert resp.status_code == 200


def test_get_exam_session_returns_503_when_db_raises(app, client, monkeypatch, fake_db):
    _authed(app)
    fake_db.queue(RuntimeError("db exploded"))
    monkeypatch.setattr(router_mod, "supabase", fake_db)
    resp = client.get("/exam-sessions/s1")
    assert resp.status_code == 503
