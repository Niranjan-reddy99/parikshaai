"""
Automated Test Suite for Source Authority Hierarchy and Conflict Resolution.
Verifies:
1. Higher authority vs lower authority priority (Tier 1 & 2 > Tier 3).
2. Conflict detection on disputed counts (12 vs 11 plans).
3. Conflict detection on model names (Alan S. Manne vs Alon S. Manney, John W. Mellor vs John W. Miller).
4. Missing table cells grounding rules.
5. OCR corruption detection.
6. Source concentration capping.
"""
import pytest
from ai_engine.types import EvidencePack, EvidenceItem, ContextResolutionResult
from ai_engine.evidence_selector import EvidenceSelector, detect_suspicious_ocr
from ai_engine.retrieval_service import classify_source_authority
from ai_engine.grounding_prompt import GroundingPromptBuilder


def test_classify_source_authority():
    # Tier 1: Official
    t1 = classify_source_authority("Socio Economic Outlook - 2026", "gs://bucket/Telangana/Socio Economic Outlook - 2026.pdf")
    assert t1["authority_tier"] == 1
    assert t1["source_type"] == "official"

    # Tier 2: Standard Academic (Ramesh Singh)
    t2 = classify_source_authority("Ramesh Singh - Indian Economy", "gs://bucket/Ramesh Singh - Indian Economy .pdf")
    assert t2["authority_tier"] == 2
    assert t2["source_type"] == "standard_textbook"

    # Tier 3: Supplementary (Lucent)
    t3 = classify_source_authority("Lucent_GK_Indian_Economy", "gs://bucket/Lucent_GK_Indian_Economy.pdf")
    assert t3["authority_tier"] == 3
    assert t3["source_type"] == "supplementary"


def test_authority_weighted_reranking():
    """Higher authority (Tier 2) candidate should be preferred over lower authority (Tier 3) candidate."""
    ctx = ContextResolutionResult(
        original_question="Explain Indian Five-Year Plans",
        resolved_question="Explain Indian Five-Year Plans",
        retrieval_query="Indian Five Year Plans",
        topic="Five-Year Plans",
        intent="conceptual",
        complexity="conceptual"
    )

    candidates = [
        {
            "id": "lucent_doc",
            "title": "Lucent_GK_Indian_Economy",
            "snippet": "In India, more than 11 Five Year-Plans have been implemented so far with table of models.",
            "relevance": 1.0,
            "authority_tier": 3,
            "source_type": "supplementary",
        },
        {
            "id": "ramesh_singh_doc",
            "title": "Ramesh Singh - Indian Economy",
            "snippet": "Central Planning: A. The Five-Year Plans. The First Plan (1951-56) accorded priority to agriculture. The Second Plan (1956-61) was developed by Mahalanobis.",
            "relevance": 0.95,  # Slightly lower lexical relevance
            "authority_tier": 2,
            "source_type": "standard_textbook",
        }
    ]

    pack = EvidenceSelector.build_evidence_pack(ctx, candidates)
    # The first item selected should be Ramesh Singh due to Tier 2 weight (0.95 * 1.20 + 0.2 = 1.34 vs 1.0 * 0.85 = 0.85)
    assert len(pack.items) >= 2
    assert pack.items[0].source_name_internal == "Ramesh Singh - Indian Economy"
    assert pack.items[0].authority_tier == 2


def test_conflict_detection_11_vs_12_plans():
    """System must detect conflict between outdated 'more than 11 plans' and 12-plan authoritative standard."""
    ctx = ContextResolutionResult(
        original_question="How many Five-Year Plans were implemented in India?",
        resolved_question="How many Five-Year Plans were implemented in India?",
        retrieval_query="Five Year Plans count",
        topic="Five-Year Plans",
        intent="factual",
        complexity="simple_factual"
    )

    candidates = [
        {
            "id": "ramesh_singh",
            "title": "Ramesh Singh - Indian Economy",
            "snippet": "The twelfth five-year plan 2012-17 was the last plan before NITI Aayog replaced the Planning Commission.",
            "relevance": 1.0,
            "authority_tier": 2,
            "source_type": "standard_textbook",
        },
        {
            "id": "lucent_gk",
            "title": "Lucent_GK_Indian_Economy",
            "snippet": "In India, more than 11 Five Year-Plans have been implemented so far.",
            "relevance": 0.9,
            "authority_tier": 3,
            "source_type": "supplementary",
        }
    ]

    pack = EvidenceSelector.build_evidence_pack(ctx, candidates)
    assert pack.has_conflicts is True
    assert "12 Five-Year Plans" in pack.conflict_notes
    assert "disregard pre-2014" in pack.conflict_notes.lower()


def test_conflict_detection_model_typos():
    """Detects and generates conflict resolution notes for OCR errors like Alon S. Manney or John W. Miller."""
    ctx = ContextResolutionResult(
        original_question="Explain the Fourth Plan model",
        resolved_question="Explain the Fourth Plan model",
        retrieval_query="Fourth Plan model",
        topic="Fourth Plan",
        intent="factual",
        complexity="simple_factual"
    )

    candidates = [
        {
            "id": "lucent_gk",
            "title": "Lucent_GK_Indian_Economy",
            "snippet": "Fourth Plan 1969-74 Ashok Rudra and Alon S. Manney Model John W. Miller Model",
            "relevance": 1.0,
            "authority_tier": 3,
            "source_type": "supplementary",
        }
    ]

    pack = EvidenceSelector.build_evidence_pack(ctx, candidates)
    assert pack.has_conflicts is True
    assert "Alan S. Manne" in pack.conflict_notes
    assert "John W. Mellor" in pack.conflict_notes


def test_detect_suspicious_ocr():
    """Verifies that line-broken table cells are detected as suspicious OCR."""
    broken_text = "Eighth Plan 1992-97 \n John \n W. \n Miller \n Model"
    clean_text = "The Eighth Plan was implemented from 1992 to 1997."
    assert detect_suspicious_ocr(broken_text) is True
    assert detect_suspicious_ocr(clean_text) is False


def test_source_concentration_metric():
    """Ensures source concentration metric is tracked accurately."""
    ctx = ContextResolutionResult(
        original_question="Overview of Indian Economy",
        resolved_question="Overview of Indian Economy",
        retrieval_query="Indian Economy Overview",
        topic="Indian Economy",
        intent="conceptual",
        complexity="conceptual"
    )

    candidates = [
        {"id": "doc1", "title": "Ramesh Singh", "snippet": "Text 1 " * 15, "authority_tier": 2, "relevance": 1.0},
        {"id": "doc2", "title": "Ramesh Singh", "snippet": "Text 2 " * 15, "authority_tier": 2, "relevance": 0.9},
        {"id": "doc3", "title": "Lucent GK", "snippet": "Text 3 " * 15, "authority_tier": 3, "relevance": 0.8},
    ]

    pack = EvidenceSelector.build_evidence_pack(ctx, candidates)
    assert "Ramesh Singh" in pack.source_distribution
    assert pack.source_distribution["Ramesh Singh"] == 2
    assert pack.authority_distribution[2] == 2
    assert pack.authority_distribution[3] == 1
    assert pack.source_concentration == round(2 / 3, 2)


def test_grounding_prompt_source_precedence():
    """Prompt must include authority precedence instruction and never expose citations."""
    ctx = ContextResolutionResult(
        original_question="Explain Five Year Plans",
        resolved_question="Explain Five Year Plans",
        retrieval_query="Five Year Plans",
        topic="Five Year Plans",
        intent="conceptual",
        complexity="conceptual"
    )

    item1 = EvidenceItem(
        text="First Plan priority was agriculture.",
        source_id="rs1",
        source_name_internal="Ramesh Singh - Indian Economy",
        authority_tier=2,
        source_type="standard_textbook"
    )
    item2 = EvidenceItem(
        text="First Plan was based on Herrod-Domar.",
        source_id="luc1",
        source_name_internal="Lucent_GK_Indian_Economy",
        authority_tier=3,
        source_type="supplementary"
    )

    pack = EvidencePack(
        query=ctx.original_question,
        resolved_query=ctx.resolved_question,
        retrieval_query=ctx.retrieval_query,
        topic=ctx.topic,
        items=[item1, item2],
        has_conflicts=True,
        conflict_notes="AUTHORITY OVERRIDE: Follow standard textbook definitions."
    )

    prompt = GroundingPromptBuilder.build_explainer_prompt(pack)
    assert "SOURCE AUTHORITY PRECEDENCE" in prompt
    assert "Tier 2" in prompt
    assert "CRITICAL FACTUAL CONFLICT INSTRUCTIONS" in prompt
    # Strict presentation rule check
    assert "Strictly NO bracket citations" in prompt
