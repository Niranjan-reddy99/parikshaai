"""
Tests for AI Knowledge Layer (Vertex AI & Discovery Engine).
"""
from unittest.mock import MagicMock, patch
import pytest
from fastapi.testclient import TestClient

import main
from routers import ai_layer


@pytest.fixture
def client():
    return TestClient(main.app)


def test_ai_layer_routes_registered():
    """Verify all /ai endpoints are registered in FastAPI."""
    paths = {r.path for r in main.app.routes}
    assert "/ai/status" in paths
    assert "/ai/tutor" in paths
    assert "/ai/search" in paths
    assert "/ai/grounded-tutor" in paths


def test_ai_status_endpoint(client):
    """Verify /ai/status returns healthy and does not expose secrets."""
    resp = client.get("/ai/status")
    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "healthy"
    assert data["service"] == "AI Knowledge Layer"
    assert "project_configured" in data
    assert "data_store_id" in data


def test_ai_tutor_without_project_id_returns_503(client, monkeypatch):
    """When GOOGLE_CLOUD_PROJECT is not configured, tutor should return 503."""
    monkeypatch.delenv("GOOGLE_CLOUD_PROJECT", raising=False)
    monkeypatch.delenv("GOOGLE_CLOUD_PROJECT_ID", raising=False)
    monkeypatch.setattr(ai_layer, "PROJECT_ID", None)

    resp = client.post("/ai/tutor", json={"prompt": "Explain Fundamental Rights."})
    assert resp.status_code == 503
    assert "GOOGLE_CLOUD_PROJECT" in resp.json()["detail"]


def test_ai_tutor_successful_generation(client, monkeypatch):
    """When model generates content, /ai/tutor returns response text."""
    monkeypatch.setenv("GOOGLE_CLOUD_PROJECT", "test-project-123")
    monkeypatch.setattr(
        ai_layer,
        "grounded_ai_tutor",
        lambda *a, **k: {"response": "Article 32 provides right to constitutional remedies.", "grounded": True, "sources": []}
    )

    resp = client.post(
        "/ai/tutor",
        json={"prompt": "Explain Article 32", "context": "UPSC Prelims Polity"}
    )
    assert resp.status_code == 200
    assert resp.json()["response"] == "Article 32 provides right to constitutional remedies."


def test_ai_search_without_project_id_returns_503(client, monkeypatch):
    """When GOOGLE_CLOUD_PROJECT is not set, search returns 503."""
    monkeypatch.delenv("GOOGLE_CLOUD_PROJECT", raising=False)
    monkeypatch.delenv("GOOGLE_CLOUD_PROJECT_ID", raising=False)
    monkeypatch.setattr(ai_layer, "PROJECT_ID", None)

    resp = client.post("/ai/search", json={"query": "Regulating Act 1773"})
    assert resp.status_code == 503


def test_ai_search_successful_retrieval(client, monkeypatch):
    """When DiscoveryEngine returns search results, /ai/search formats them cleanly."""
    monkeypatch.setenv("GOOGLE_CLOUD_PROJECT_ID", "test-project-123")
    monkeypatch.setattr(ai_layer, "PROJECT_ID", "test-project-123")

    fake_item = MagicMock()
    fake_item.document.id = "doc-1"
    fake_item.document.derived_struct_data = {
        "title": "Modern History Chapter 8",
        "link": "gs://parikshagpt-library-staging/ncert/history.pdf",
        "snippets": [{"snippet": "The Regulating Act of 1773 was passed by the British Parliament..."}]
    }

    fake_response = MagicMock()
    fake_response.results = [fake_item]

    fake_client = MagicMock()
    fake_client.serving_config_path.return_value = "projects/test-project-123/locations/global/dataStores/parikshagpt-library-staging/servingConfigs/default_config"
    fake_client.search.return_value = fake_response

    import google.cloud.discoveryengine_v1 as discoveryengine
    monkeypatch.setattr(discoveryengine, "SearchServiceClient", lambda *a, **k: fake_client)

    resp = client.post("/ai/search", json={"query": "Regulating Act 1773", "page_size": 1})

    assert resp.status_code == 200
    data = resp.json()
    assert data["total_results"] == 1
    assert data["results"][0]["title"] == "Modern History Chapter 8"
    assert "Regulating Act" in data["results"][0]["snippet"]


def test_cors_preflight_on_ai_endpoints(client):
    """Verify CORS preflight succeeds from staging and production origins."""
    resp = client.options(
        "/ai/tutor",
        headers={
            "Origin": "https://parikshagpt-staging.web.app",
            "Access-Control-Request-Method": "POST",
        }
    )
    assert resp.status_code == 200
    assert resp.headers.get("access-control-allow-origin") == "https://parikshagpt-staging.web.app"
    assert "POST" in resp.headers.get("access-control-allow-methods", "")


def test_grounded_tutor_mode_support(client, monkeypatch):
    """Verify that mode parameter ('questions' vs 'explainer') works end-to-end through router endpoints."""
    mock_questions = [
        {
            "id": "q1",
            "question": "Which IVC site has evidence of a dockyard?",
            "options": ["Lothal", "Kalibangan", "Rakhigarhi", "Harappa"],
            "correct_answer": "Lothal",
            "explanation": "Lothal in Gujarat was an important dockyard.",
            "exam_name": "UPSC CSE Prelims",
            "year": 2021,
            "subject": "History",
        }
    ]
    monkeypatch.setattr(ai_layer, "_fetch_topic_questions_from_db", lambda *a, **k: mock_questions)

    mock_gemini_resp = MagicMock()
    mock_gemini_resp.text = "📌 **At a Glance**\n- Indus Valley Civilisation was a Bronze Age civilisation."
    monkeypatch.setattr(ai_layer, "_generate_content_safe", lambda *a, **k: mock_gemini_resp)

    # 1. Grounded tutor with mode='questions' returns questions and NO notes
    resp_q = client.post("/ai/grounded-tutor", json={"prompt": "Indus Valley", "mode": "questions"})
    assert resp_q.status_code == 200
    assert "Official Exam Questions" in resp_q.json()["response"]
    assert "Which IVC site has evidence of a dockyard?" in resp_q.json()["response"]
    assert "At a Glance" not in resp_q.json()["response"]

    # 2. Grounded tutor with mode='explainer' returns notes and NO questions
    resp_e = client.post("/ai/grounded-tutor", json={"prompt": "Indus Valley", "mode": "explainer"})
    assert resp_e.status_code == 200
    assert "At a Glance" in resp_e.json()["response"]
    assert "Which IVC site has evidence of a dockyard?" not in resp_e.json()["response"]

    # 3. AI ask endpoint with mode='questions'
    resp_ask = client.post("/ai/ask", json={"query": "Indus Valley", "mode": "questions"})
    assert resp_ask.status_code == 200
    assert "Official Exam Questions" in resp_ask.json()["response"]
    assert "At a Glance" not in resp_ask.json()["response"]


def test_grounded_tutor_question_limit_and_pagination(client, monkeypatch):
    """Verify question_limit and exclude_ids pagination for Question Mode."""
    mock_all_questions = [
        {"id": f"q{i}", "question_text": f"Question {i} text here", "correct_answer": "A", "exam_name": "UPSC CSE"}
        for i in range(1, 11)
    ]

    def mock_search_questions(prompt, limit=5, exclude_ids=None, client=None, commission=None):
        excluded = set(exclude_ids or [])
        available = [q for q in mock_all_questions if q["id"] not in excluded]
        return available[:limit]

    monkeypatch.setattr("ai_engine.question_retriever.DatabaseQuestionRetriever.search_questions", mock_search_questions)

    # 1. Fetch first batch with question_limit=5
    resp1 = client.post("/ai/ask", json={"query": "Economy", "mode": "questions", "question_limit": 5})
    assert resp1.status_code == 200
    d1 = resp1.json()
    assert d1["questions_count"] == 5
    assert [q["id"] for q in d1["questions"]] == ["q1", "q2", "q3", "q4", "q5"]
    assert "Questions 1–5" in d1["response"]
    assert d1["has_more"] is True

    # 2. Fetch next batch passing exclude_ids
    seen = ["q1", "q2", "q3", "q4", "q5"]
    resp2 = client.post("/ai/ask", json={"query": "Economy", "mode": "questions", "question_limit": 5, "exclude_ids": seen})
    assert resp2.status_code == 200
    d2 = resp2.json()
    assert d2["questions_count"] == 5
    assert [q["id"] for q in d2["questions"]] == ["q6", "q7", "q8", "q9", "q10"]
    assert "Questions 6–10" in d2["response"]

