"""Owner emails for student feedback, wrong-question reports and current affairs reports."""
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

import owner_alerts as oa
from routers import public as public_mod
from tests.conftest import ExecuteResult

MARK = "2026-12-08T10:00:00+00:00"


@pytest.fixture
def ready(monkeypatch, fake_db):
    monkeypatch.setenv("RESEND_API_KEY", "test-key")
    monkeypatch.setenv("OWNER_ALERT_EMAILS", "owner@example.com")
    monkeypatch.setattr(oa, "supabase", fake_db)
    sent = []
    monkeypatch.setattr(oa, "send", lambda content, to: sent.append((content, to)) or True)
    return fake_db, sent


def _queue_reports(db):
    db.queue_for("feedback", ExecuteResult(data=[{
        "id": "f1", "message": "only FSO exam is there, but i need EO", "user_email": "student@example.com",
        "user_uid": "u1", "created_at": "2026-12-08T18:02:56.172982+00:00",
    }]))
    db.queue_for("question_flags", ExecuteResult(data=[{
        "id": "q-flag", "question_id": "q1", "user_id": "u2", "flag_type": "wrong_answer",
        "note": "Answer should be C", "created_at": "2026-12-08T12:00:00+00:00",
    }]))
    db.queue_for("ca_reports", ExecuteResult(data=[{
        "id": 7, "item_id": 42, "reason": "Wrong date", "created_at": "2026-12-08T13:00:00+00:00",
    }]))
    db.queue_for("questions", ExecuteResult(data=[{
        "id": "q1", "question_text": "Which river flows through Hyderabad?", "exam_name": "TSPSC GROUP 2",
        "exam_year": 2023, "question_number": 12, "correct_answer": "B", "flag_count": 3, "is_active": False,
    }]))
    db.queue_for("user_profiles", ExecuteResult(data=[
        {"firebase_uid": "u2", "display_name": "Ravi", "email": "ravi@example.com"},
    ]))
    db.queue_for("ca_items", ExecuteResult(data=[
        {"id": 42, "edition_date": "2026-12-08", "en": {"headline": "RBI keeps repo rate at 5.5%"},
         "report_count": 1, "hidden": False},
    ]))


def test_new_reports_go_out_in_one_email(ready):
    db, sent = ready
    db.queue_for("app_settings", ExecuteResult(data=[{"value": MARK}]), ExecuteResult(data=[{"name": oa.SETTING}]))
    _queue_reports(db)
    result = oa.flush()
    assert result == {"sent": True, "feedback": 1, "flags": 1, "ca_reports": 1}
    content, to = sent[0]
    assert to == ["owner@example.com"]
    assert content["subject"] == ("ParikshaGPT: 1 feedback message, 1 wrong-question report, "
                                  "1 current affairs report")
    text = content["text"]
    assert "only FSO exam is there, but i need EO" in text and "student@example.com" in text
    assert "Wrong answer — TSPSC GROUP 2 2023, Q12" in text
    assert "Which river flows through Hyderabad?" in text and "Answer key: B" in text
    assert "Answer should be C" in text and "now hidden from students" in text and "ravi@example.com" in text
    assert "RBI keeps repo rate at 5.5% (2026-12-08)" in text and "Wrong date" in text
    assert "/current-affairs?date=2026-12-08" in text
    assert "11:32 PM IST" in text                       # 18:02 UTC shown in India time
    assert "<script" not in content["html"]


def test_html_is_escaped(ready):
    db, sent = ready
    batch = {"feedback": [{"message": "<script>alert(1)</script>", "user_email": None,
                           "created_at": "2026-12-08T18:02:56+00:00"}], "flags": [], "ca_reports": []}
    content = oa.build_email(batch)
    assert "<script>" not in content["html"] and "&lt;script&gt;" in content["html"]
    assert content["subject"] == "ParikshaGPT: 1 feedback message"


def test_failed_email_gives_the_batch_back_for_the_next_run(ready, monkeypatch):
    db, _ = ready
    monkeypatch.setattr(oa, "send", lambda content, to: False)
    # read the mark, claim it, then move it back
    db.queue_for("app_settings", ExecuteResult(data=[{"value": MARK}]), ExecuteResult(data=[{"name": oa.SETTING}]),
                 ExecuteResult(data=[{"name": oa.SETTING}]))
    _queue_reports(db)
    result = oa.flush()
    assert result["sent"] is False and "retry" in result["error"]
    assert db._table_queues["app_settings"] == []      # the give-back update ran


def test_a_batch_another_server_claimed_is_not_sent_twice(ready):
    db, sent = ready
    db.queue_for("app_settings", ExecuteResult(data=[{"value": MARK}]), ExecuteResult(data=[]))
    _queue_reports(db)
    assert oa.flush() == {"sent": False, "claimed_elsewhere": True}
    assert sent == []


def test_nothing_new_sends_nothing(ready):
    db, sent = ready
    db.queue_for("app_settings", ExecuteResult(data=[{"value": MARK}]))
    for table in ("feedback", "question_flags", "ca_reports"):
        db.queue_for(table, ExecuteResult(data=[]))
    assert oa.flush() == {"sent": False, "new": 0}
    assert sent == []


def test_first_run_starts_from_now_without_emailing_old_reports(ready):
    db, sent = ready
    db.queue_for("app_settings", ExecuteResult(data=[]), ExecuteResult(data=[]))
    assert oa.flush() == {"sent": False, "started": True}
    assert sent == []


def test_without_a_mail_key_nothing_is_claimed(monkeypatch, fake_db):
    monkeypatch.delenv("RESEND_API_KEY", raising=False)
    monkeypatch.setenv("OWNER_ALERT_EMAILS", "owner@example.com")
    monkeypatch.setattr(oa, "supabase", fake_db)     # any database call would fail: none is made
    assert oa.flush() == {"sent": False, "error": "RESEND_API_KEY not set"}


def test_recipients_default_to_admin_emails(monkeypatch):
    monkeypatch.delenv("OWNER_ALERT_EMAILS", raising=False)
    monkeypatch.setenv("ADMIN_EMAILS", " Owner@Example.com, ,second@example.com,owner@example.com")
    assert oa.recipients() == ["owner@example.com", "second@example.com"]


def test_database_error_never_reaches_the_student(ready):
    db, _ = ready
    db.queue_for("app_settings", RuntimeError("db down"))
    assert oa.flush()["error"] == "db down"


def test_a_full_page_of_one_kind_holds_back_newer_reports_of_other_kinds(monkeypatch):
    monkeypatch.setattr(oa, "MAX_PER_KIND", 2)
    batch = {
        # a full page of flags: there may be more after 11:00
        "flags": [{"created_at": "2026-12-08T10:00:00+00:00"}, {"created_at": "2026-12-08T11:00:00+00:00"}],
        "feedback": [{"created_at": "2026-12-08T10:30:00+00:00"}],     # before the cut: sent
        "ca_reports": [{"created_at": "2026-12-08T12:00:00+00:00"}],   # after it: next email
    }
    trimmed = oa.trim_to_full_window(batch)
    assert len(trimmed["flags"]) == 2 and len(trimmed["feedback"]) == 1 and trimmed["ca_reports"] == []
    assert oa._newest(trimmed) == "2026-12-08T11:00:00+00:00"


def test_feedback_endpoint_emails_the_owner(monkeypatch, fake_db):
    app = FastAPI()
    app.include_router(public_mod.router)
    calls = []
    monkeypatch.setattr(public_mod.owner_alerts, "flush", lambda: calls.append(1) or {"sent": True})
    fake_db.queue_for("feedback", ExecuteResult(data=[{"id": "f1"}]))
    monkeypatch.setattr(public_mod, "supabase", fake_db)
    resp = TestClient(app).post("/feedback", json={"message": "Please add EO papers"})
    assert resp.status_code == 200 and calls == [1]
