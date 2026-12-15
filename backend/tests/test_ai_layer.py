"""Ask AI only returns question-bank questions to students (audit 2026-12-15, finding #5).

* No made-up questions: when the bank has nothing, Gemini is not asked to write MCQs.
* Students cannot use explainer mode (paid AI); it is answered in questions mode.
* Owner accounts can still use explainer mode.
* Text fields have size limits; long chat history is cut down, not refused.
"""
import pytest
from fastapi.testclient import TestClient

import main
from routers import ai_layer
from routers.ai_layer import GroundedTutorRequest, AIAskRequest, grounded_ai_tutor

STUDENT = {"uid": "student-1", "email": "student@example.com"}
OWNER = {"uid": "owner-1", "email": "owner@example.com", "email_verified": True}


class _Boom:
    """Stands in for anything that must not be called."""

    def __init__(self, name):
        self.name = name

    def __call__(self, *args, **kwargs):
        raise AssertionError(f"{self.name} must not be called")


@pytest.fixture()
def ai_env(monkeypatch):
    monkeypatch.delenv("FORCE_PREMIUM", raising=False)
    monkeypatch.setenv("ADMIN_EMAILS", OWNER["email"])
    monkeypatch.setattr(ai_layer, "_get_subscription", lambda uid: {"is_premium": True})
    monkeypatch.setattr(ai_layer, "_get_gemini_client", _Boom("Gemini"))
    monkeypatch.setattr(ai_layer, "_generate_content_safe", _Boom("Gemini"))
    monkeypatch.setattr(
        ai_layer.DiscoveryEngineRetrievalService, "search_library", staticmethod(_Boom("Discovery Engine"))
    )
    monkeypatch.setattr(ai_layer.ContextSafeAICache, "get", staticmethod(lambda key: None))
    calls = {"search": []}

    def fake_search(topic, limit=5, exclude_ids=None, commission=None):
        calls["search"].append(topic)
        return list(calls.get("rows", []))

    monkeypatch.setattr(ai_layer.DatabaseQuestionRetriever, "search_questions", staticmethod(fake_search))
    monkeypatch.setattr(ai_layer, "_fetch_topic_questions_from_db", lambda topic, limit=2: [])
    return calls


def _row(i):
    return {
        "id": f"q{i}",
        "question": f"Which of the following is true about Fundamental Rights, case {i}?",
        "options": {"A": "One", "B": "Two", "C": "Three", "D": "Four"},
        "correct_answer": "A",
        "exam_name": "UPSC",
        "exam_year": 2020,
    }


def test_no_made_up_questions_when_bank_is_empty(ai_env):
    result = grounded_ai_tutor(
        GroundedTutorRequest(prompt="questions on quantum chromodynamics", mode="questions"),
        request=None,
        user=STUDENT,
    )
    assert result["questions_count"] == 0
    assert result["questions"] == []
    assert "No questions found" in result["response"]
    assert ai_env["search"], "the question bank should still be searched"


@pytest.mark.parametrize("mode", ["explainer", "notes", "summary", "context", "explain", "auto"])
def test_student_explainer_mode_is_answered_from_the_bank(ai_env, mode):
    ai_env["rows"] = [_row(1), _row(2)]
    result = grounded_ai_tutor(
        GroundedTutorRequest(prompt="Fundamental Rights", mode=mode),
        request=None,
        user=STUDENT,
    )
    assert result["questions_count"] == 2
    assert [q["id"] for q in result["questions"]] == ["q1", "q2"]


def test_student_explainer_mode_with_empty_bank_calls_no_ai(ai_env):
    result = grounded_ai_tutor(
        GroundedTutorRequest(prompt="explain monetary policy transmission", mode="explainer"),
        request=None,
        user=STUDENT,
    )
    assert result["questions_count"] == 0


def test_owner_can_still_use_explainer_mode(ai_env, monkeypatch):
    searched = []

    def fake_library(query, page_size=5, filter_expr=None, timeout=10.0):
        searched.append(query)
        return []

    monkeypatch.setattr(
        ai_layer.DiscoveryEngineRetrievalService, "search_library", staticmethod(fake_library)
    )
    monkeypatch.setattr(ai_layer, "_get_gemini_client", lambda: None)
    monkeypatch.setattr(ai_layer, "_get_project_id", lambda: "test-project")
    result = grounded_ai_tutor(
        GroundedTutorRequest(prompt="explain inflation", mode="explainer"),
        request=None,
        user=OWNER,
    )
    assert searched, "owner explainer mode should search the library"
    assert ai_env["search"] == []
    assert result["questions_count"] == 0


def test_long_chat_history_is_cut_down():
    history = [{"role": "user", "content": "x" * 50_000, "extra": {"big": "y" * 10_000}}] * 40
    req = AIAskRequest(query="more questions", conversation_history=history)
    assert len(req.conversation_history) == 10
    assert all(len(t["content"]) == 4000 for t in req.conversation_history)
    assert all(set(t) == {"role", "content"} for t in req.conversation_history)


def test_bad_history_turns_are_dropped():
    req = GroundedTutorRequest(prompt="x", conversation_history=["junk", {"role": "user", "content": 5}])
    assert req.conversation_history == [{"role": "user", "content": ""}]


@pytest.fixture()
def client(monkeypatch):
    monkeypatch.delenv("FORCE_PREMIUM", raising=False)
    return TestClient(main.app, raise_server_exceptions=False)


@pytest.mark.parametrize(
    "path,body",
    [
        ("/ai/ask", {"query": "a" * 2001}),
        ("/ai/ask", {"prompt": "a" * 2001}),
        ("/ai/ask", {"query": "polity", "exclude_ids": ["q"] * 2001}),
        ("/ai/ask", {"query": "polity", "exclude_ids": ["q" * 101]}),
        ("/ai/ask", {"query": "polity", "question_limit": 500}),
        ("/ai/ask", {"query": "polity", "max_sources": 50}),
        ("/ai/ask", {"query": "polity", "commission": "U" * 101}),
        ("/ai/grounded-tutor", {"prompt": "a" * 2001}),
        ("/ai/tutor", {"prompt": "a" * 2001}),
    ],
)
def test_oversized_requests_are_refused(client, path, body):
    response = client.post(path, json=body)
    assert response.status_code == 422, response.text


def test_new_topic_with_no_questions_says_none_found_not_no_more(ai_env):
    # The app sends the IDs of every question already shown in the chat.
    result = grounded_ai_tutor(
        GroundedTutorRequest(prompt="Riemann", mode="questions", exclude_ids=["q1", "q2"]),
        request=None,
        user=STUDENT,
    )
    assert "No questions found" in result["response"]
    assert "No more questions" not in result["response"]
    assert "Explainer" not in result["response"]


def test_topic_with_all_questions_shown_says_no_more(ai_env, monkeypatch):
    def fake_search(topic, limit=5, exclude_ids=None, commission=None):
        # Every question on the topic has been shown already.
        return [] if exclude_ids else [_row(1)]

    monkeypatch.setattr(ai_layer.DatabaseQuestionRetriever, "search_questions", staticmethod(fake_search))
    result = grounded_ai_tutor(
        GroundedTutorRequest(prompt="Fundamental Rights", mode="questions", exclude_ids=["q1"]),
        request=None,
        user=STUDENT,
    )
    assert "No more questions" in result["response"]
    assert "Explainer" not in result["response"]
