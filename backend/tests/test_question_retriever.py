from ai_engine.question_retriever import (
    extract_clean_topic,
    extract_search_terms,
    extract_anchor_entity,
    is_valid_exam_question
)


def test_topic_meta_words_cleaning_and_english_subject_guard():
    """Verify that 'topic', 'subject', 'chapter' meta-words do not pollute search terms or anchors, and English questions are rejected."""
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


def test_no_history_topic_prompt_cleans_to_civil_services_practice():
    """Verify prompts like 'give me questions on this topic' without history do not set topic to 'This'."""
    prompt = "give me questions on this topic"
    assert extract_clean_topic(prompt) == "Civil Services Practice"
    assert extract_search_terms(prompt) == []
