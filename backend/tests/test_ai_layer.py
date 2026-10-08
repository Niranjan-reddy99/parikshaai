"""
Tests for AI Knowledge Layer (Vertex AI & Discovery Engine).
"""
from unittest.mock import MagicMock, patch
import pytest
from fastapi.testclient import TestClient

import main
from routers import ai_layer


@pytest.fixture
def client(monkeypatch):
    """Authenticated premium/admin client for endpoint behavior tests.

    Authentication requirements themselves are covered separately by
    test_ai_security.py. These overrides let this module exercise the route
    behavior behind those security gates.
    """
    main.app.dependency_overrides[ai_layer.get_current_user] = lambda: {
        "uid": "test-ai-user",
        "email": "admin@example.com",
    }
    main.app.dependency_overrides[ai_layer.verify_admin] = lambda: {
        "uid": "test-admin-user",
        "email": "admin@example.com",
    }
    monkeypatch.setenv("APP_ENV", "test")
    monkeypatch.setenv("FORCE_PREMIUM", "true")
    monkeypatch.setenv("DISCOVERY_ENGINE_DATA_STORE_ID", "test-data-store")
    try:
        yield TestClient(main.app)
    finally:
        main.app.dependency_overrides.pop(ai_layer.get_current_user, None)
        main.app.dependency_overrides.pop(ai_layer.verify_admin, None)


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

    # 3. Exhaustion: all 10 questions seen -> has_more is False, returns clear exhaustion notice
    all_seen = [f"q{i}" for i in range(1, 11)]
    resp3 = client.post("/ai/ask", json={"query": "Economy", "mode": "questions", "question_limit": 5, "exclude_ids": all_seen})
    assert resp3.status_code == 200
    d3 = resp3.json()
    assert d3["questions_count"] == 0
    assert d3["has_more"] is False
    assert "No more questions on this topic" in d3["response"]


def test_question_retriever_term_extraction_and_topic_cleaning():
    """Verify conversational prefixes like 'give me more' do not pollute search terms."""
    from ai_engine.question_retriever import extract_search_terms, extract_clean_topic

    prompt = "give me much more questions on 1857 revolt"
    terms = extract_search_terms(prompt)
    assert "more" not in terms
    assert "much" not in terms
    assert "give" not in terms
    assert "questions" not in terms
    assert "1857 revolt" in terms
    assert "1857" in terms
    assert "revolt" in terms

    clean_topic = extract_clean_topic(prompt)
    assert clean_topic == "1857 Revolt"


def test_bilingual_mojibake_cleaner_and_anchor_entity():
    """Verify corrupted regional font lines are cleanly stripped and anchors are strictly enforced."""
    from ai_engine.question_retriever import (
        clean_bilingual_mojibake,
        extract_anchor_entity,
        is_valid_exam_question
    )

    # 1. Test anchor extraction
    assert extract_anchor_entity("1857 revolt") == "1857"
    assert extract_anchor_entity("Coriolis force") == "coriolis"
    assert extract_anchor_entity("Article 21") == "21"

    # 2. Test mojibake cleaning on raw APPSC question
    messy_text = (
        "Arrange the following events chronologically :\n\n"
        "A. Implementation of Ryatr+,ari settlement in Madras.\n\n"
        "B. Acquisition of Guntur by East India Company.\n\n"
        "C. Battle of Padmanabham.\n\n"
        "D. Abolition of Zamindari settlernent inAndhra.\n\n"
        "Codes:\n\n"
        "{l) A, B, C, D\n\n"
        "$oa.;u;o*SoS: srer$Sri$*+6on, e#.ld;o& :\n\n"
        "e. f4crfcd pei.:r6 SqrSo er5xx.\n\n"
        "B. Se& eoecsr go3$ ruoe::edo es1s5.xa.\n\n"
        "C. *S6;rqYo odD*.\n\n"
        "D. esoig$ albcocr6 Sfb$ dq.\n\n"
        "EIS:E\n\n"
        "?[fJ+,t\n\n"
        "EBffi\n"
    )
    cleaned = clean_bilingual_mojibake(messy_text)
    assert "$oa.;u;o*SoS" not in cleaned
    assert "EBffi" not in cleaned
    assert "?[fJ+,t" not in cleaned
    assert "Battle of Padmanabham" in cleaned
    assert "Acquisition of Guntur" in cleaned
    assert "Ryotwari" in cleaned

    # 3. Test anchor entity rejection:
    # Question 19 (Padmanabham 1794) must be REJECTED when user searches "1857 revolt"
    is_valid_for_1857 = is_valid_exam_question(
        cleaned,
        subject="History",
        topic="Early Revolts in Andhra",
        concept="Revolts",
        anchor_entity="1857"
    )
    assert is_valid_for_1857 is False, "Padmanabham 1794 must NOT be accepted for an 1857 query!"

    # But it IS valid if user searches for "Padmanabham" or "Andhra"
    is_valid_for_padmanabham = is_valid_exam_question(
        cleaned,
        subject="History",
        topic="Early Revolts in Andhra",
        concept="Revolts",
        anchor_entity="padmanabham"
    )
    assert is_valid_for_padmanabham is True


def test_format_match_question_with_raw_newlines():
    """Verify that match questions with raw unescaped newlines inside JSON are converted to a clean Markdown table."""
    from ai_engine.question_retriever import format_match_question_markdown

    raw_user_payload = (
        "In the context of the Indian Constitution, Match List-I (Cases) with List-II (Articles of Indian Constitution).\n\n"
        '__MATCH__:{"col1": ["a. Maneka Gandhi vs. Union of India", "b. Shayara Bano vs. Union of India", '
        '"c. Indian Young Lawyers Association vs. State of Kerala", "d.Indira Sawhney vs. Union of India" ], '
        '"col2": ["i. Article 15 (Allowed women of all ages to enter the Sabarimala temple)", '
        '"ii. Article 21 (The right to go abroad is part of \'personal liberty\')", '
        '"iii. Article 16 (The children of the following different categories of people belong to \'creamy" , '
        '" iv. Article 14 (Triple Talaq was found to be violative of the fundamental rights guaranteed\n\nunder Constitution)"]}'
    )

    formatted = format_match_question_markdown(raw_user_payload)

    # 1. __MATCH__: token must NOT be in the output
    assert "__MATCH__:" not in formatted

    # 2. Must contain markdown table syntax
    assert "| List-I (Cases) | List-II (Articles of Indian Constitution) |" in formatted
    assert "| :--- | :--- |" in formatted

    # 3. Content items must be preserved in table rows
    assert "Maneka Gandhi vs. Union of India" in formatted
    assert "Shayara Bano vs. Union of India" in formatted
    assert "Article 21" in formatted
    assert "Triple Talaq" in formatted

    # 4. Multi-line unescaped newline in col2 item must be flattened so table row is unbroken
    assert "\nunder Constitution)" not in formatted
    assert "guaranteed under Constitution)" in formatted


def test_options_with_ampersands_and_complete_mcq_options():
    """Verify options containing '&' (like 'B & C only') are preserved and incomplete MCQs are rejected."""
    from ai_engine.question_retriever import (
        clean_bilingual_mojibake,
        DatabaseQuestionRetriever,
        is_valid_exam_question
    )

    # 1. Test clean_bilingual_mojibake preserves &
    assert clean_bilingual_mojibake("B & C only") == "B & C only"
    assert clean_bilingual_mojibake("A & D only") == "A & D only"

    # 2. Test format_questions_markdown preserves all 4 options
    mock_q = {
        "id": "mock_ramappa",
        "exam_name": "TSPSC GROUP 1 PRELIMS",
        "exam_year": 2022,
        "question_text": "Which of following statements are INCORRECT regarding the Ramappa Temple ?",
        "option_a": "A, C & D only",
        "option_b": "A, B & C only",
        "option_c": "B & C only",
        "option_d": "A & D only",
        "correct_answer": "D"
    }
    formatted = DatabaseQuestionRetriever.format_questions_markdown("Ramappa Temple", [mock_q])
    assert "* **(A)** A, C & D only" in formatted
    assert "* **(B)** A, B & C only" in formatted
    assert "* **(C)** B & C only" in formatted
    assert "* **(D)** A & D only" in formatted

    # 3. Test is_valid_exam_question rejects MCQs with missing options
    valid = is_valid_exam_question(
        mock_q["question_text"],
        opt_a="A, C & D only",
        opt_b="A, B & C only",
        opt_c="B & C only",
        opt_d="A & D only"
    )
    assert valid is True

    # Incomplete MCQ missing option D must be rejected
    incomplete = is_valid_exam_question(
        mock_q["question_text"],
        opt_a="A, C & D only",
        opt_b="A, B & C only",
        opt_c="B & C only",
        opt_d=""
    )
    assert incomplete is False


def test_rejects_calculator_and_booklet_instructions():
    """Verify that exam booklet instructions (calculators, OMR sheet rules) are strictly rejected."""
    from ai_engine.question_retriever import is_valid_exam_question

    calculator_text = "Use of Calculators, Mathematical Tables, Log Books, Pagers, Cell Phones or any other electronic gadgets is strictly prohibited."
    assert is_valid_exam_question(calculator_text, opt_a="1", opt_b="2", opt_c="3", opt_d="4") is False

    omr_text = "Mark your Hall Ticket No. as given in the Hall Ticket with Blue/Black Ball Point Pen by darkening appropriate circles in side 1 of the OMR Answer Sheet."
    assert is_valid_exam_question(omr_text, opt_a="1", opt_b="2", opt_c="3", opt_d="4") is False

    # Row marked explicitly as instruction type
    assert is_valid_exam_question("What is the capital of India?", opt_a="A", opt_b="B", opt_c="C", opt_d="D", q_type="instruction") is False


def test_rejects_incomplete_match_questions_without_lists():
    """Verify that match questions without Group-I/Group-II items are rejected."""
    from ai_engine.question_retriever import is_valid_exam_question

    incomplete_match = "Suppose some principal amount P is given at r % simple interest per annum for a period of 12 years to get an amount A. Match the following :"
    assert is_valid_exam_question(
        incomplete_match,
        opt_a="i-c, ii-d, iii-b, iv-a",
        opt_b="i-c, ii-d, iii-a, iv-b",
        opt_c="i-c, ii-a, iii-d, iv-b",
        opt_d="i-c, ii-b, iii-d, iv-a"
    ) is False

    # Valid match with __MATCH__: payload must be accepted
    valid_match = 'Match the following:\n__MATCH__:{"col1": ["P", "Q"], "col2": ["R", "S"]}'
    assert is_valid_exam_question(
        valid_match,
        opt_a="i-c, ii-d, iii-b, iv-a",
        opt_b="i-c, ii-d, iii-a, iv-b",
        opt_c="i-c, ii-a, iii-d, iv-b",
        opt_d="i-c, ii-b, iii-d, iv-a"
    ) is True


def test_topic_meta_words_cleaning_and_english_subject_guard():
    """Verify that 'topic', 'subject', 'chapter' meta-words do not pollute search terms or anchors, and English questions are rejected."""
    from ai_engine.question_retriever import (
        extract_clean_topic,
        extract_search_terms,
        extract_anchor_entity,
        is_valid_exam_question
    )

    prompt = "give me questions on topic Buddhism"
    assert extract_clean_topic(prompt) == "Buddhism"
    terms = extract_search_terms(prompt)
    assert "topic" not in terms
    assert "questions" not in terms
    assert "buddhism" in terms
    assert "buddhist" in terms
    assert "buddha" in terms
    assert extract_anchor_entity(prompt) == "buddhism"

    # Verify English Language questions are blocked for General Studies queries
    ap_high_court_q = (
        "Four sentences related to a topic are given as options. Three of them can be "
        "put together to form a meaningful and coherent short paragraph. Identify the odd one."
    )
    assert is_valid_exam_question(
        ap_high_court_q,
        opt_a="Option A text here for testing",
        opt_b="Option B text here for testing",
        opt_c="Option C text here for testing",
        opt_d="Option D text here for testing",
        subject="English Language",
        canonical_subject="English Language",
        required_term="topic",
        anchor_entity="buddhism",
        is_english_query=False
    ) is False


def test_syllabus_strategy_intent_classification():
    """Verify that syllabus, strategy, and important topic queries are classified as syllabus_strategy."""
    from ai_engine.context_resolver import ContextResolver

    queries = [
        "Give me the important topics on biology",
        "What are the high-yield topics in Modern Indian History?",
        "Important topics in Indian Polity for UPSC",
        "What to study in Indian Economy",
        "Syllabus and strategy for Science and Technology",
        "Core themes for Geography Prelims",
    ]
    for q in queries:
        res = ContextResolver.resolve_context(q)
        assert res.intent == "syllabus_strategy", f"Expected syllabus_strategy for query: '{q}', got '{res.intent}'"
        assert res.complexity == "syllabus_strategy"


def test_syllabus_strategy_prompt_builder():
    """Verify that GroundingPromptBuilder structures syllabus queries into thematic pillars and trends."""
    from ai_engine.grounding_prompt import GroundingPromptBuilder
    from ai_engine.types import EvidencePack

    pack = EvidencePack(
        query="Give me the important topics on biology",
        resolved_query="Give me the important topics on biology",
        retrieval_query="biology",
        topic="biology",
        intent="syllabus_strategy",
        complexity="syllabus_strategy",
        items=[],
    )
    prompt = GroundingPromptBuilder.build_explainer_prompt(pack, "Civil Services", "UPSC")
    assert "Executive Overview & Exam Relevance" in prompt
    assert "High-Yield Thematic Pillars & Core Topics" in prompt
    assert "Exam Trends & High-Frequency Application Themes" in prompt
    assert "High-Yield Examiner Traps & Strategic Nuances" in prompt
    # Ensure ancient councils are NOT forced onto biology
    assert "Key Councils / Milestones & Chronology" not in prompt







