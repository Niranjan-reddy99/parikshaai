import unittest

from pipeline import _clean_for_tagging, _validate_and_order_tags


def _tag(item_id: int, *, topic: str = "Ancient History") -> dict:
    return {
        "id": item_id,
        "subject": "History",
        "topic": topic,
        "subtopic": "Indus Valley Civilization",
        "difficulty": "Medium",
    }


class TagBatchValidationTests(unittest.TestCase):
    def test_orders_complete_batch_by_model_id(self):
        ordered, error = _validate_and_order_tags([_tag(2), _tag(1)], 2)
        self.assertEqual(error, "")
        self.assertEqual([item["id"] for item in ordered or []], [1, 2])

    def test_rejects_partial_batch_instead_of_shifting_later_questions(self):
        ordered, error = _validate_and_order_tags([_tag(1)], 2)
        self.assertIsNone(ordered)
        self.assertIn("expected 2", error)

    def test_rejects_duplicate_ids(self):
        ordered, error = _validate_and_order_tags([_tag(1), _tag(1)], 2)
        self.assertIsNone(ordered)
        self.assertIn("duplicate", error)

    def test_rejects_noncanonical_topic(self):
        ordered, error = _validate_and_order_tags([_tag(1, topic="Indus Valley Civilization")], 1)
        self.assertIsNone(ordered)
        self.assertIn("non-canonical topic", error)

    def test_match_payload_is_preserved_for_semantic_tagging(self):
        text = (
            'Match the following:\n\n__MATCH__:{"col1": ["Iron and Steel Industry", '
            '"Jute Industry", "Oil Refinery"], "col2": ["Perambur", "Jamshedpur", '
            '"Kolkata", "Barauni"]}'
        )
        cleaned = _clean_for_tagging(text)
        self.assertIn("Iron and Steel Industry", cleaned)
        self.assertIn("Oil Refinery", cleaned)
        self.assertIn("Jamshedpur", cleaned)


if __name__ == "__main__":
    unittest.main()
