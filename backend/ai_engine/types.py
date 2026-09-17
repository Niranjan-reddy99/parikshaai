"""
Data models and types for the ParikshaGPT AI Engine.
All metadata in EvidenceItem and EvidencePack is strictly INTERNAL.
Never expose source tiers, book titles, page numbers, or citations to students.
"""
from typing import Optional, List, Dict, Any
from pydantic import BaseModel, Field


class EvidenceItem(BaseModel):
    """
    Individual piece of retrieved evidence from verified library documents.
    IMPORTANT: All fields are internal only. Never emit to the student.
    """
    text: str = Field(..., description="Cleaned snippet or extractive segment text")
    source_id: str = Field(..., description="Internal document identifier")
    source_name_internal: str = Field(..., description="Internal document title/filename")
    page_number: Optional[int] = Field(None, description="Page number if detected from OCR/document")
    section: Optional[str] = Field(None, description="Chapter or section heading")
    relevance_score: float = Field(1.0, description="Internal relevance or ranking score")
    authority_tier: int = Field(
        3,
        description="Source hierarchy: Tier 1 (Official/Government), Tier 2 (Standard Academic e.g. Ramesh Singh, NCERT), Tier 3 (Supplementary e.g. Lucent)"
    )
    source_type: str = Field("supplementary", description="official, standard_textbook, or supplementary")
    edition_year: Optional[int] = Field(None, description="Publication or edition year if known")
    is_suspicious_ocr: bool = Field(False, description="Flag for detected broken OCR, garbled formatting or typos")
    metadata: Dict[str, Any] = Field(default_factory=dict, description="Raw document metadata for debugging")


class EvidencePack(BaseModel):
    """
    Clean internal representation between retrieval and the generative model.
    Encapsulates verified evidence, resolved queries, source authority distribution, and conflict detection.
    """
    query: str = Field(..., description="Original student query")
    resolved_query: str = Field(..., description="Context-resolved query")
    retrieval_query: str = Field(..., description="Optimized search query for Discovery Engine")
    topic: str = Field(..., description="Primary topic family or subject")
    intent: str = Field("conceptual", description="Intent category: factual, conceptual, comparison, etc.")
    complexity: str = Field("conceptual", description="Complexity: simple_factual, conceptual, comparison, broad_sequence")
    items: List[EvidenceItem] = Field(default_factory=list, description="Ranked and selected evidence chunks")
    has_conflicts: bool = Field(False, description="Flag indicating whether conflicting evidence was detected")
    conflict_notes: Optional[str] = Field(None, description="Internal notes on conflicting facts for model caution")
    source_distribution: Dict[str, int] = Field(default_factory=dict, description="Count of evidence items per source")
    authority_distribution: Dict[int, int] = Field(default_factory=dict, description="Count of evidence items per tier (1, 2, 3)")
    source_concentration: float = Field(0.0, description="Concentration ratio of top single source in the pack (0.0 to 1.0)")


class ContextResolutionResult(BaseModel):
    """
    Output of ContextResolver.
    Maintains original_question, resolved_question, and retrieval_query.
    """
    original_question: str
    resolved_question: str
    retrieval_query: str
    topic: str
    intent: str  # factual, conceptual, comparison, followup, practice_question, general
    complexity: str  # simple_factual, conceptual, comparison, broad_sequence
    requires_retrieval: bool = True
    context_used: bool = False
    resolved_pronouns: List[str] = Field(default_factory=list)
