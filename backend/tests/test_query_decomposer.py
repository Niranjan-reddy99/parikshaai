import pytest
from unittest.mock import MagicMock
from ai_engine.query_decomposer import decompose_query


def test_decompose_query_broad_topic():
    mock_client = MagicMock()
    mock_resp = MagicMock()
    mock_resp.text = '''```json
    {
      "is_broad": true,
      "sub_queries": [
        "Buddhism origin founder life symbols",
        "Buddhist core doctrines Four Noble Truths",
        "Tripitaka Nikayas Buddhist sacred literature",
        "Buddhist Councils venues patrons results",
        "Hinayana Mahayana Vajrayana Bodhisattvas sects",
        "Buddhist architecture stupas chaityas viharas"
      ]
    }
    ```'''
    mock_client.models.generate_content.return_value = mock_resp

    res = decompose_query("Buddhism", client=mock_client)
    assert res["is_broad"] is True
    assert len(res["sub_queries"]) == 6
    assert "Buddhism origin founder life symbols" in res["sub_queries"]


def test_decompose_query_narrow_topic():
    mock_client = MagicMock()
    mock_resp = MagicMock()
    mock_resp.text = '''```json
    {
      "is_broad": false,
      "sub_queries": ["Who built Ghanpur fort?"]
    }
    ```'''
    mock_client.models.generate_content.return_value = mock_resp

    res = decompose_query("Who built Ghanpur fort?", client=mock_client)
    assert res["is_broad"] is False
    assert res["sub_queries"] == ["Who built Ghanpur fort?"]


def test_decompose_query_fallback_on_error():
    mock_client = MagicMock()
    mock_client.models.generate_content.side_effect = RuntimeError("API error")

    res = decompose_query("Jainism", client=mock_client)
    assert res["is_broad"] is False
    assert res["sub_queries"] == ["Jainism"]
