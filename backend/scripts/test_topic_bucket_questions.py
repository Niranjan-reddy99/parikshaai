import unittest
import sys
import types
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

BACKEND_DIR = Path(__file__).resolve().parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

if "google" not in sys.modules:
    google_module = types.ModuleType("google")
    genai_module = types.ModuleType("google.genai")
    genai_module.Client = object
    genai_types_module = types.ModuleType("google.genai.types")
    genai_module.types = genai_types_module
    google_module.genai = genai_module
    sys.modules["google"] = google_module
    sys.modules["google.genai"] = genai_module
    sys.modules["google.genai.types"] = genai_types_module

import main


class _FakeTopicQuery:
    def __init__(self, rows):
        self._rows = rows
        self._filters = []
        self._not_filters = []
        self._in_filters = []
        self._range = None
        self._limit = None
        self._count = None
        self._db_log = None

    def select(self, *_args, **kwargs):
        self._count = kwargs.get("count")
        return self

    def eq(self, key, value):
        self._filters.append((key, value))
        return self

    def neq(self, key, value):
        self._not_filters.append((key, value))
        return self

    def in_(self, key, values):
        self._in_filters.append((key, set(values)))
        return self

    def order(self, *_args, **_kwargs):
        return self

    def range(self, start, end):
        self._range = (start, end)
        return self

    def limit(self, value):
        self._limit = value
        return self

    def execute(self):
        rows = [dict(row) for row in self._rows]
        for key, value in self._filters:
            rows = [row for row in rows if row.get(key) == value]
        for key, value in self._not_filters:
            rows = [row for row in rows if row.get(key) != value]
        for key, values in self._in_filters:
            rows = [row for row in rows if row.get(key) in values]
        total = len(rows) if self._count == "exact" else None
        if self._range is not None:
            start, end = self._range
            rows = rows[start:end + 1]
        if self._limit is not None:
            rows = rows[:self._limit]
        if self._db_log is not None:
            self._db_log.append({
                "count": self._count,
                "limit": self._limit,
                "range": self._range,
                "returned": len(rows),
            })
        return SimpleNamespace(data=rows, count=total)


class _FakeTopicSupabase:
    def __init__(self, rows):
        self._rows = rows
        self.query_log = []

    def table(self, _name):
        query = _FakeTopicQuery(self._rows)
        query._db_log = self.query_log
        return query


class TopicBucketQuestionTests(unittest.TestCase):
    def setUp(self):
        main._topic_bucket_cache.clear()

    def test_safe_question_number_sort_value_handles_malformed_values(self):
        self.assertEqual(main._safe_question_number_sort_value(4), 4)
        self.assertEqual(main._safe_question_number_sort_value("12"), 12)
        self.assertEqual(main._safe_question_number_sort_value("Q12"), 10**9)
        self.assertEqual(main._safe_question_number_sort_value(None), 10**9)

    @patch.object(main, "public_row_identity", side_effect=lambda row: (row["id"],))
    @patch.object(main, "_sanitize_public_question_row", side_effect=lambda row: row)
    @patch.object(main, "_apply_public_question_filter", side_effect=lambda query, _cols: query)
    @patch.object(main, "_question_select_clause", return_value="*")
    @patch.object(main, "_question_supported_columns", return_value={"id", "subject", "topic", "exam_name", "exam_year", "question_number"})
    @patch.object(main, "_public_include_all_questions", return_value=True)
    @patch.object(main, "_practice_ready_mode", return_value=False)
    def test_topic_bucket_questions_ignores_malformed_question_numbers_in_sort(
        self,
        _mock_practice_ready,
        _mock_public_all,
        _mock_supported_cols,
        _mock_select_clause,
        _mock_public_filter,
        _mock_sanitize,
        _mock_identity,
    ):
        fake_rows = [
            {
                "id": "bad-qnum",
                "subject": "History",
                "topic": "Modern History",
                "exam_name": "Demo Exam",
                "exam_year": 2024,
                "question_number": "Q12A",
            },
            {
                "id": "good-qnum",
                "subject": "History",
                "topic": "Modern History",
                "exam_name": "Demo Exam",
                "exam_year": 2024,
                "question_number": 3,
            },
        ]

        with patch.object(main, "supabase", _FakeTopicSupabase(fake_rows)):
            result = main._topic_bucket_questions(
                subject="History",
                topic="Modern History",
                admin_mode=False,
                limit=20,
                offset=0,
            )

        self.assertEqual(result["total"], 2)
        self.assertEqual([row["id"] for row in result["questions"]], ["good-qnum", "bad-qnum"])

    @patch.object(main, "_row_matches_topic_request", return_value=True)
    @patch.object(main, "_sanitize_public_question_row", side_effect=lambda row: row)
    @patch.object(main, "_apply_public_question_filter", side_effect=lambda query, _cols: query)
    @patch.object(main, "_question_select_clause", return_value="*")
    @patch.object(main, "_question_supported_columns", return_value={
        "id", "subject", "topic", "canonical_subject", "canonical_topic_family",
        "exam_name", "exam_year", "question_number", "paper_id", "is_active", "public_visibility",
    })
    @patch.object(main, "_public_include_all_questions", return_value=True)
    @patch.object(main, "_practice_ready_mode", return_value=False)
    def test_topic_page_questions_uses_exact_count_and_requested_range_only(
        self,
        _mock_practice_ready,
        _mock_public_all,
        _mock_supported_cols,
        _mock_select_clause,
        _mock_public_filter,
        _mock_sanitize,
        _mock_topic_match,
    ):
        fake_rows = [
            {
                "id": f"q-{idx}",
                "subject": "History",
                "topic": "Modern History",
                "canonical_subject": "History",
                "canonical_topic_family": "Modern History",
                "exam_name": "Demo Exam",
                "exam_year": 2024,
                "question_number": idx,
                "public_visibility": "visible",
            }
            for idx in range(30)
        ]

        fake_supabase = _FakeTopicSupabase(fake_rows)
        with patch.object(main, "supabase", fake_supabase):
            result = main._topic_page_questions(
                subject="History",
                topic="Modern History",
                limit=10,
                offset=20,
            )

        self.assertEqual(result["total"], 30)
        self.assertEqual(len(result["questions"]), 10)
        self.assertEqual(result["offset"], 20)
        self.assertFalse(result["has_more"])
        self.assertEqual(fake_supabase.query_log[0]["count"], "exact")
        self.assertEqual(fake_supabase.query_log[0]["limit"], 1)
        self.assertEqual(fake_supabase.query_log[1]["range"], (20, 29))
        self.assertEqual(fake_supabase.query_log[1]["returned"], 10)


if __name__ == "__main__":
    unittest.main()
