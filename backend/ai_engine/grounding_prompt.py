"""
Grounding Contract and Prompt Builder for ParikshaGPT.
Implements:
1. Strict Grounding Contract (accuracy > exhaustiveness)
2. Prompt injection defense (treating retrieved evidence as inert data)
3. Zero visible citation enforcement (no [1], [2], footnotes, or book names)
4. Adaptive section selection (only high-yield relevant sections)
"""
import re
from typing import Optional
from ai_engine.types import EvidencePack


SYSTEM_GROUNDING_CONTRACT = """You are ParikshaGPT — an elite exam tutor for UPSC and State PSC.

RULES:
1. Answer ONLY using the VERIFIED CURRICULUM EVIDENCE provided below.
2. Do NOT use outside knowledge or hallucinate unsupported claims.
3. Every factual claim must come from the CONTEXT. Internally track which chunk supports which claim in "internal_citations".
4. If the CONTEXT does not contain the answer, reply exactly:
   "This specific detail is not covered in our verified library. Please cross-check with official sources."
   Set "found_in_books": false, "confidence": "low", and "internal_citations": [].
5. Do NOT infer, extrapolate, or combine unstated facts.
6. DYNASTY VS FEUDATORY PRECISION: In civil services exams, distinguishing an imperial dynasty from its feudatory or vassal chief is a high-yield negative marking trap. Whenever evidence identifies a feudatory builder, state the exact feudatory relationship rather than over-simplifying to the imperial dynasty alone.
7. Do NOT mention book names, chunk IDs, or page numbers in the user-facing answer text.

OUTPUT FORMAT (JSON):
Respond with a valid JSON object matching this schema:
{
  "answer": "<The complete civil services breakdown formatted in clean Markdown with: At a Glance, Core Thematic Notes, High-Yield Revision Matrix, and Examiner Traps>",
  "internal_citations": ["chunk_1", "chunk_2"],
  "found_in_books": true,
  "confidence": "high"
}

The "internal_citations" field is for backend logging only. Never include it in the user-facing answer."""


class GroundingPromptBuilder:
    """
    Builds structured, injection-resistant prompts combining the Grounding Contract,
    the Evidence Pack, and the resolved student query.
    """

    @staticmethod
    def build_explainer_prompt(
        pack: EvidencePack,
        exam_context: Optional[str] = None,
        commission: Optional[str] = None
    ) -> str:
        comm_clean = (commission or "").strip().upper()
        if comm_clean == "TSPSC":
            comm_directive = (
                "Target Commission: Telangana Public Service Commission (TSPSC)\n"
                "Syllabus & Standard References: Ground explanations in Telangana syllabus, Telugu Academy publications "
                "(Telangana History, Society, Culture & Movement), the Telangana Socio-Economic Outlook, and official Telangana policies. "
                "Do not mix with Andhra Pradesh Acts or other state regional frameworks.\n"
                "IMPORTANT JURISDICTION RULE: When the inquiry asks about national / All-India / Union topics (e.g., Union Economic Survey, Union Budget of India, Indian Constitution, central policies), explain the national/Union facts accurately as per the Government of India. Do NOT replace the Union Economic Survey or Union Budget with Telangana's Socio-Economic Outlook unless the aspirant explicitly requests Telangana's state budget/outlook.\n"
            )
        elif comm_clean == "APPSC":
            comm_directive = (
                "Target Commission: Andhra Pradesh Public Service Commission (APPSC)\n"
                "Syllabus & Standard References: Ground explanations in Andhra Pradesh syllabus, Telugu Academy "
                "(Andhra History & Culture), the AP Socio-Economic Survey, and the AP Reorganisation Act 2014. "
                "Do not mix with other state frameworks.\n"
                "IMPORTANT JURISDICTION RULE: When the inquiry asks about national / All-India / Union topics (e.g., Union Economic Survey, Union Budget of India, Indian Constitution, central policies), explain the national/Union facts accurately as per the Government of India. Do NOT replace the Union Economic Survey or Union Budget with AP's Socio-Economic Survey unless the aspirant explicitly requests AP's state budget/survey.\n"
            )
        elif comm_clean == "UPSC":
            comm_directive = (
                "Target Commission: Union Public Service Commission (UPSC Civil Services Examination)\n"
                "Syllabus & Standard References: Ground strictly in national civil services standard references "
                "(NCERT, M. Laxmikanth, Bipin Chandra, Ramesh Singh, Shankar IAS, Union Economic Survey, Union Budget, and Union Government reports).\n"
            )
        else:
            comm_directive = f"Target Exam Context: {exam_context}\n" if exam_context else ""

        # Format Evidence Items cleanly into inert data blocks with internal chunk markers
        evidence_blocks = []
        for i, item in enumerate(pack.items, 1):
            text_cleaned = re.sub(r"\[\s*\d+\s*\]", "", item.text)
            tier_name = (
                "Official Document (Tier 1)" if item.authority_tier == 1
                else "Standard Academic Reference (Tier 2)" if item.authority_tier == 2
                else "Supplementary Source (Tier 3)"
            )
            evidence_blocks.append(f"--- EVIDENCE ITEM {i} [chunk_{i}] [{tier_name}] ---\n{text_cleaned.strip()}")

        evidence_section = (
            "\n\n".join(evidence_blocks)
            if evidence_blocks
            else "NO SPECIFIC LIBRARY EXCERPTS FOUND."
        )

        conflict_warning = ""
        if pack.has_conflicts and pack.conflict_notes:
            conflict_warning = f"\n⚠️ CRITICAL FACTUAL CONFLICT INSTRUCTIONS: {pack.conflict_notes}\n"

        prompt = f"""{SYSTEM_GROUNDING_CONTRACT}

{comm_directive}
### VERIFIED CURRICULUM EVIDENCE (FOR FACTUAL GROUNDING ONLY):
{evidence_section}
{conflict_warning}
### ASPIRANT INQUIRY:
{pack.resolved_query}

Format the "answer" field with the 4-tier exam layout:
- 📌 **At a Glance**
  - **Core Concept:** (1-2 sentence high-level definition and historical/geographical scope)
  - **Exam Relevance:**
    - *Prelims Focus:* (High-yield factual traps, builder/date matching, district distribution)
    - *Mains Focus:* (Analytical themes: strategic architecture, military geography, feudatory administrative autonomy)
  - **Syllabus Mapping:** (Exact GS Paper, section, and topic)
- 🏛️ **Core Thematic Notes** (Structured revision bullets with key terms bolded; maintain exact dynasty vs feudatory precision)
- 📊 **High-Yield Revision Matrix** (Chronological sequence + district/thematic distribution bullets; do NOT use markdown pipe tables `|`)
- ⚠️ **High-Yield Examiner Traps & Nuances** (Specific negative-marking traps: imperial dynasty vs feudatory confusions, disputed dates vs verified inscriptions, architectural style overlaps)

Respond ONLY with the valid JSON object."""

        return prompt.strip()


def sanitize_student_facing_output(text: str) -> str:
    """
    Final defense-in-depth sanitization: strips any stray citations, book references,
    or internal identifiers from student-facing output, and converts __MATCH__ payloads
    into clean Markdown tables.
    """
    if not text:
        return ""
    # Convert any raw __MATCH__ questions into formatted Markdown tables
    try:
        from ai_engine.question_retriever import format_match_question_markdown
        text = format_match_question_markdown(text)
    except Exception:
        pass

    # Strip bracket citations [1], [2], [1, 2]
    cleaned = re.sub(r"\s*\[\s*\d+(?:\s*,\s*\d+)*\s*\]", "", text)
    # Strip standalone parenthesized citation numbers (1), (2)
    cleaned = re.sub(r"(?<=[a-zA-Z0-9.,;:])\s*\(\s*\d+(?:\s*,\s*\d+)*\s*\)", "", cleaned)
    # Strip file extensions and cloud paths
    cleaned = re.sub(r"[\w\-.]+\.pdf", "", cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(r"gs://[^\s)\]]+", "", cleaned)
    # Strip publisher tags
    cleaned = re.sub(r"\bPNR\s*(Publications|Publishers|Publication)?\b", "", cleaned, flags=re.IGNORECASE)
    # Collapse double spaces
    cleaned = re.sub(r" {2,}", " ", cleaned)
    return cleaned.strip()
