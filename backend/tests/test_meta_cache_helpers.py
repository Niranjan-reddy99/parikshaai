"""Unit tests for the pure (no-DB) helper functions in backend/meta_cache.py."""
import pytest

import meta_cache


class _CountQuery:
    def __init__(self, count=None, error=None):
        self.count = count
        self.error = error
        self.filters = []

    def select(self, *_args, **_kwargs):
        return self

    def eq(self, *args):
        self.filters.append(("eq", args))
        return self

    def or_(self, *args):
        self.filters.append(("or", args))
        return self

    def is_(self, *args):
        self.filters.append(("is", args))
        return self

    def limit(self, *_args):
        return self

    def execute(self):
        if self.error:
            raise self.error
        return type("CountResult", (), {"count": self.count})()


class _CountSupabase:
    def __init__(self, query):
        self.query = query

    def table(self, name):
        assert name == "questions"
        return self.query


# ── _explanation_contradicts_answer ──────────────────────────────────────────


def test_count_public_topic_questions_uses_exact_count_without_fetching_rows(monkeypatch):
    query = _CountQuery(count=47)
    monkeypatch.setattr(meta_cache, "supabase", _CountSupabase(query))
    monkeypatch.setattr(meta_cache, "_apply_public_question_filter", lambda q, _cols: q)

    count = meta_cache._count_public_topic_questions(
        subject="Polity",
        topic="Preamble",
        supported_cols={"public_visibility"},
        subject_col="canonical_subject",
        topic_col="canonical_topic_family",
        publishable_paper_ids=None,
    )

    assert count == 47
    assert ("eq", ("canonical_subject", "Polity")) in query.filters
    assert ("eq", ("canonical_topic_family", "Preamble")) in query.filters


def test_count_public_topic_questions_falls_back_when_count_is_unavailable(monkeypatch):
    query = _CountQuery(error=RuntimeError("count unavailable"))
    monkeypatch.setattr(meta_cache, "supabase", _CountSupabase(query))
    monkeypatch.setattr(meta_cache, "_apply_public_question_filter", lambda q, _cols: q)

    count = meta_cache._count_public_topic_questions(
        subject="Polity",
        topic="Preamble",
        supported_cols=set(),
        subject_col="subject",
        topic_col="topic",
        publishable_paper_ids=None,
    )

    assert count is None

def test_explanation_contradicts_answer_when_text_names_a_different_option():
    assert meta_cache._explanation_contradicts_answer(
        "The correct answer is B because...", "A"
    ) is True


def test_explanation_agrees_with_answer_is_not_a_contradiction():
    assert meta_cache._explanation_contradicts_answer(
        "The correct answer is A because...", "A"
    ) is False


def test_explanation_contradicts_answer_ignores_ambiguous_text():
    # matches two different "answer is X" patterns -> can't tell which one is "implied"
    text = "The correct answer is A. Actually, the correct answer is B."
    assert meta_cache._explanation_contradicts_answer(text, "C") is False


@pytest.mark.parametrize("explanation,answer", [
    ("", "A"),
    ("The correct answer is B", ""),
    ("The correct answer is B", "Z"),
])
def test_explanation_contradicts_answer_handles_missing_input(explanation, answer):
    assert meta_cache._explanation_contradicts_answer(explanation, answer) is False


# ── _regional_script_ratio ───────────────────────────────────────────────────

def test_regional_script_ratio_all_latin_is_zero():
    assert meta_cache._regional_script_ratio("This is plain English text") == 0.0


def test_regional_script_ratio_empty_string_is_zero():
    assert meta_cache._regional_script_ratio("") == 0.0


def test_regional_script_ratio_all_devanagari_is_one():
    assert meta_cache._regional_script_ratio("नमस्ते दुनिया") == 1.0


# ── _structural_failure_threshold ────────────────────────────────────────────

def test_structural_failure_threshold_never_below_the_minimum():
    assert meta_cache._structural_failure_threshold(0) == meta_cache._REUPLOAD_STRUCTURAL_THRESHOLD_MIN
    assert meta_cache._structural_failure_threshold(1) == meta_cache._REUPLOAD_STRUCTURAL_THRESHOLD_MIN


def test_structural_failure_threshold_scales_with_question_count():
    large_count = 10000
    expected_minimum = int(large_count * meta_cache._REUPLOAD_STRUCTURAL_THRESHOLD_PCT)
    assert meta_cache._structural_failure_threshold(large_count) >= expected_minimum


# ── _safe_question_number_sort_value ─────────────────────────────────────────

@pytest.mark.parametrize("value,expected", [
    (5, 5),
    ("12", 12),
    (" 7 ", 7),
    ("abc", 10**9),
    (None, 10**9),
    ("", 10**9),
])
def test_safe_question_number_sort_value(value, expected):
    assert meta_cache._safe_question_number_sort_value(value) == expected


# ── _has_inline_option_blob / _is_statement_style_question ──────────────────

def test_has_inline_option_blob_detects_two_or_more_inline_options():
    # _INLINE_OPTION_RE wants "A)"/"A." style markers preceded by whitespace/start.
    text = "Some stem A) first option B) second option C) third option"
    assert meta_cache._has_inline_option_blob(text) is True


def test_has_inline_option_blob_false_for_plain_text():
    assert meta_cache._has_inline_option_blob("Just a normal question stem.") is False


def test_has_inline_option_blob_false_for_empty_text():
    assert meta_cache._has_inline_option_blob("") is False


def test_is_statement_style_question_false_when_fewer_than_four_options_filled():
    text = "Consider statements: (a) one (b) two"
    assert meta_cache._is_statement_style_question(text, ["opt1", "opt2"]) is False


# ── _prefer_richer_public_value ──────────────────────────────────────────────

def test_prefer_richer_public_value_picks_longer_candidate():
    assert meta_cache._prefer_richer_public_value("short", "a much longer value") == "a much longer value"


def test_prefer_richer_public_value_keeps_current_when_candidate_shorter():
    assert meta_cache._prefer_richer_public_value("a much longer value", "short") == "a much longer value"


def test_prefer_richer_public_value_falls_back_to_current_when_candidate_empty():
    assert meta_cache._prefer_richer_public_value("existing", "") == "existing"


def test_prefer_richer_public_value_falls_back_to_candidate_when_current_empty():
    assert meta_cache._prefer_richer_public_value("", "candidate") == "candidate"
