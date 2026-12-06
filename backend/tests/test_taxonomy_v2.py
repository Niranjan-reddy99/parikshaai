"""December 2026 tags must reach the topic feed exactly as tagged."""
from canonical_taxonomy import canonical_subject_family, derive_canonical_taxonomy
from public_metadata_helpers import build_feed_from_meta
from taxonomy_v2 import TAXONOMY_V2, is_v2_tag


def test_every_subject_has_topics():
    assert len(TAXONOMY_V2) == 20
    assert all(TAXONOMY_V2[s] for s in TAXONOMY_V2)
    assert "Telangana Economy" in TAXONOMY_V2["Economy"]
    assert "Andhra Pradesh Economy" in TAXONOMY_V2["Economy"]
    assert "Telangana & AP Current Affairs" in TAXONOMY_V2["Current Affairs"]


def test_is_v2_tag():
    assert is_v2_tag("Economy", "Telangana Economy")
    assert is_v2_tag(" economy ", "telangana economy")
    assert not is_v2_tag("Economy", "Banking")
    assert not is_v2_tag("", "Telangana Economy")


def test_v2_tags_are_kept_exactly():
    cases = [
        ("General Knowledge", "Static GK", "Capitals"),  # old rules moved this to General Awareness
        ("Computer Knowledge", "Cybersecurity", "Malware"),  # old rules moved this to Science & Technology
        ("Geography", "Physical Geography (General & World)", "Oceanography and Marine Features"),
        ("Education & Pedagogy", "Child Development & Growth", "Stages and Theories of Development (Piaget, Erikson, Kohlberg)"),
    ]
    for subject, topic, subtopic in cases:
        assert canonical_subject_family(subject, topic, subtopic) == subject
        assert derive_canonical_taxonomy(subject, topic, subtopic) == {
            "canonical_subject": subject,
            "canonical_topic_family": topic,
            "canonical_subtopic_family": subtopic,
        }


def test_old_tags_still_use_old_rules():
    out = derive_canonical_taxonomy("Indian History", "Indus Valley", "Harappa")
    assert out["canonical_subject"] == "History"


def test_feed_groups_by_v2_tags():
    rows = [
        {"subject": "Economy", "topic": "Telangana Economy", "subtopic": "GSDP", "exam_name": "TGPSC Group 2", "exam_year": 2024},
        {"subject": "General Knowledge", "topic": "Static GK", "subtopic": "Capitals", "exam_name": "APPSC Group 2", "exam_year": 2023},
    ]
    feed = build_feed_from_meta(rows)
    pairs = {(s["subject"], t["topic"]) for s in feed["subjects"] for t in s["topics"]}
    assert pairs == {("Economy", "Telangana Economy"), ("General Knowledge", "Static GK")}
