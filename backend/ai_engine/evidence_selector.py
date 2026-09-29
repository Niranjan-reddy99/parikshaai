"""
Adaptive Evidence Selection and Conflict Resolution Service for ParikshaGPT.
Implements:
1. Source Authority-Weighted Ranking (Tier 1 > Tier 2 > Tier 3)
2. Source Diversity and Concentration Capping
3. Heuristic & Conflict Detection between authoritative and supplementary sources
4. Adaptive token and chunk quota based on query complexity
5. Jaccard deduplication and noise stripping
"""
import re
import math
from typing import List, Dict, Any, Optional
from ai_engine.types import EvidencePack, EvidenceItem, ContextResolutionResult

# Authority Tier Weights for Re-ranking
TIER_WEIGHTS = {
    1: 1.35,  # Official / Primary Government
    2: 1.20,  # Standard Academic (Ramesh Singh, NCERT)
    3: 0.85,  # Supplementary / Coaching (Lucent)
}

# OCR / Noise patterns to strip from raw chunks
OCR_NOISE_PATTERNS = [
    r"Think\s+tank:.*",
    r"Verified\s+Reference\s+Material",
    r"gs://\S+",
    r"Lucents\s+General\s+Knowledge",
    r"Lucent['’]?s\s+GK",
    r"Scanner\s+Go",
    r"CamScanner",
    r"Downloaded\s+from.*",
    r"Page\s+\d+\s+of\s+\d+",
    r"https?://\S+",
    r"www\.\S+",
    r"©\s*[A-Za-z0-9\s]+",
    r"^\s*\d{15,}\s*$",
]


def clean_ocr_chunk(text: str) -> str:
    """Strips watermark noise, header clutter, and normalizes spacing."""
    cleaned = text
    for pat in OCR_NOISE_PATTERNS:
        cleaned = re.sub(pat, "", cleaned, flags=re.IGNORECASE | re.MULTILINE)

    # Normalize excessive newlines but preserve paragraph structure
    cleaned = re.sub(r"\n{3,}", "\n\n", cleaned)
    return cleaned.strip()


def extract_internal_page_number(text: str, derived: Dict[str, Any]) -> Optional[int]:
    """Attempts to discover page numbers for internal telemetry."""
    for k in ["page_identifier", "page", "page_number", "pageNumber"]:
        if k in derived:
            try:
                return int(derived[k])
            except (ValueError, TypeError):
                pass

    # Look for isolated page numbers in text headers
    m = re.search(r"\b(?:page|p\.)\s*(\d{1,4})\b", text, re.IGNORECASE)
    if m:
        return int(m.group(1))

    # Fallback: scan top 3 lines for a standalone 2-4 digit number
    top_lines = text.strip().split("\n")[:3]
    for line in top_lines:
        m_standalone = re.match(r"^\s*(\d{1,4})\s*$", line)
        if m_standalone:
            return int(m_standalone.group(1))

    return None


def calculate_text_overlap(text1: str, text2: str) -> float:
    """Calculates word-level Jaccard similarity to detect duplicate chunks."""
    w1 = set(text1.lower().split())
    w2 = set(text2.lower().split())
    if not w1 or not w2:
        return 0.0
    return len(w1.intersection(w2)) / len(w1.union(w2))


def detect_suspicious_ocr(text: str) -> bool:
    """Detects broken table cells, broken line wraps, or obvious OCR artifacts."""
    # E.g. disjointed name wraps like 'John \n W. \n Miller' or 'Alon \n S. \n Manney'
    if re.search(r"\b[A-Z][a-z]+\s*\n\s*[A-Z]\.\s*\n\s*[A-Z][a-z]+", text):
        return True
    # Incomplete table fragments
    if re.search(r"\|\s*\n\s*\|", text):
        return True
    return False


class EvidenceSelector:
    """
    Adaptively filters, deduplicates, and structures retrieved chunks into an EvidencePack
    with strict authority prioritization and source conflict resolution.
    """

    @staticmethod
    def build_evidence_pack(
        context_res: ContextResolutionResult,
        raw_results: List[Dict[str, Any]],
        is_broad: bool = False,
    ) -> EvidencePack:
        # Determine quota adaptively based on complexity and topic scope
        complexity = context_res.complexity
        if is_broad:
            target_quota = 10
            max_total_chars = 20000
        elif complexity == "simple_factual":
            target_quota = 2
            max_total_chars = 4000
        elif complexity == "comparison":
            target_quota = 4
            max_total_chars = 7000
        elif complexity == "broad_sequence":
            target_quota = 5
            max_total_chars = 8500
        else:  # conceptual / broad exam topics
            target_quota = 4
            max_total_chars = 7000

        # Step 1: Score candidates by Authority-Weighted Composite Ranking
        scored_candidates = []
        for idx, item in enumerate(raw_results):
            tier = item.get("authority_tier", 3)
            weight = TIER_WEIGHTS.get(tier, 0.85)
            rel = float(item.get("relevance", 1.0))
            composite_score = rel * weight

            # Topic-Source Affinity Alignment:
            # If the inquiry is historical (e.g. 1956, 1969, movement, safeguards, treaties, ancient/medieval/modern history),
            # heavily penalize modern 2026 economic survey/budget documents so they don't displace textbook chapter pages!
            is_historical = bool(re.search(r"\b(19\d\d|18\d\d|17\d\d|\d+th\s+century|ancient|medieval|modern\s+history|movement|struggle|safeguard|dynasty|revolt|treaty|accord)\b", context_res.resolved_question.lower()))
            source_combined = f"{item.get('title', '')} {item.get('uri', '')}".lower()
            if is_historical and any(k in source_combined for k in ["socio economic outlook", "budget", "economic survey"]):
                composite_score *= 0.1

            # Conversely, if the inquiry is about modern economy, schemes, inflation, or budget, penalize historical textbooks
            is_current_economy = bool(re.search(r"\b(budget|economic\s+survey|current\s+gdp|inflation\s+rate|rbi\s+repo|deficit|fiscal\s+target|schemes\s+202|outlook\s+202)\b", context_res.resolved_question.lower()))
            if is_current_economy and any(k in source_combined for k in ["pnr", "complete_history", "ancient"]):
                composite_score *= 0.1

            scored_candidates.append({
                "item": item,
                "composite_score": composite_score,
                "tier": tier,
                "original_rank": idx
            })

        # Sort by composite authority score descending
        scored_candidates.sort(key=lambda x: x["composite_score"], reverse=True)

        selected_items: List[EvidenceItem] = []
        seen_texts: List[str] = []
        source_counts: Dict[str, int] = {}
        tier_counts: Dict[int, int] = {1: 0, 2: 0, 3: 0}

        # Check if higher-tier sources (Tier 1 or Tier 2) exist in the candidates
        has_higher_tier = any(c["tier"] in [1, 2] for c in scored_candidates)

        # Step 2: Select evidence respecting diversity & concentration limits
        total_evidence_chars = 0
        for cand in scored_candidates:
            if len(selected_items) >= target_quota:
                break
            if len(selected_items) >= 3 and total_evidence_chars >= max_total_chars:
                break

            item = cand["item"]
            tier = cand["tier"]
            raw_text = item.get("snippet", "") or item.get("text", "")
            cleaned = clean_ocr_chunk(raw_text)
            if len(cleaned) < 40:
                continue

            # Preserve complete tables and council lists without premature truncation
            if len(cleaned) > 2200:
                cleaned = cleaned[:2200].rsplit(" ", 1)[0] + "..."

            # Deduplication: check if near-duplicate of already selected chunk
            is_duplicate = False
            for seen in seen_texts:
                if calculate_text_overlap(cleaned, seen) > 0.65:
                    is_duplicate = True
                    break
            if is_duplicate:
                continue

            source_id = str(item.get("id") or "doc_internal")
            source_title = str(item.get("title") or "Curriculum Document")

            # Source concentration limit: If higher tier exists, cap Tier 3 items
            current_source_count = source_counts.get(source_title, 0)
            if has_higher_tier and tier == 3:
                max_tier3_for_single_source = max(1, math.floor(target_quota * 0.4))
                if current_source_count >= max_tier3_for_single_source and any(c["tier"] in [1, 2] and c["item"].get("title") != source_title for c in scored_candidates):
                    continue

            seen_texts.append(cleaned)
            total_evidence_chars += len(cleaned)
            derived = item.get("raw_derived") or {}
            page_num = extract_internal_page_number(cleaned, derived)
            is_suspicious = detect_suspicious_ocr(raw_text)

            # Extract possible section heading
            section = None
            if "section" in derived:
                section = str(derived["section"])
            elif "chapter" in derived:
                section = str(derived["chapter"])

            evidence_item = EvidenceItem(
                text=cleaned,
                source_id=source_id,
                source_name_internal=source_title,
                page_number=page_num,
                section=section,
                relevance_score=cand["composite_score"],
                authority_tier=tier,
                source_type=item.get("source_type", "supplementary"),
                edition_year=item.get("edition_year"),
                is_suspicious_ocr=is_suspicious,
                metadata={"title": source_title, "link": item.get("uri", "")}
            )
            selected_items.append(evidence_item)
            source_counts[source_title] = current_source_count + 1
            tier_counts[tier] = tier_counts.get(tier, 0) + 1

        # Step 3: Conflict Detection & Resolution
        has_conflicts = False
        conflict_notes = []

        all_text = " ".join([it.text for it in selected_items])
        lower_all = all_text.lower()

        # Conflict 1: Preamble status (Berubari vs Kesavananda)
        if "not a part" in lower_all and "is a part" in lower_all and "preamble" in context_res.topic.lower():
            has_conflicts = True
            conflict_notes.append("Preamble status evolved historically: Berubari (1960) held it was not a part; Kesavananda Bharati (1973) authoritatively established that Preamble is an integral part of the Constitution.")

        # Conflict 2: Number of Five-Year Plans & Outdated Counts (11 vs 12)
        if ("more than 11" in lower_all or "11 five" in lower_all) and ("twelfth" in lower_all or "12th" in lower_all or "2012–17" in lower_all or "niti aayog" in lower_all or tier_counts.get(2, 0) > 0):
            has_conflicts = True
            conflict_notes.append("AUTHORITY OVERRIDE: Standard civil services references (Tier 2/1) confirm India completed exactly 12 Five-Year Plans (1951–2017) before the Planning Commission was replaced by NITI Aayog (2015). Disregard pre-2014 supplementary statements claiming 'more than 11 plans'.")

        # Conflict 3: Model attribution typos (Alan S. Manne vs Alon S. Manney; John W. Mellor vs John W. Miller)
        if "manney" in lower_all or "john w. miller" in lower_all:
            has_conflicts = True
            conflict_notes.append("AUTHORITY OVERRIDE: Standard economics textbooks attribute the 4th Plan consistency model to Ashok Rudra and Alan S. Manne (not 'Alon Manney'), and the 8th Plan to the Rao-Manmohan model / John W. Mellor agricultural strategy (not 'Miller'). Use standard canonical UPSC terminology.")

        # Calculate concentration metric
        total_selected = len(selected_items)
        max_source_count = max(source_counts.values()) if source_counts else 0
        concentration = (max_source_count / total_selected) if total_selected > 0 else 0.0

        return EvidencePack(
            query=context_res.original_question,
            resolved_query=context_res.resolved_question,
            retrieval_query=context_res.retrieval_query,
            topic=context_res.topic,
            intent=context_res.intent,
            complexity=context_res.complexity,
            items=selected_items,
            has_conflicts=has_conflicts,
            conflict_notes=" ".join(conflict_notes) if conflict_notes else None,
            source_distribution=source_counts,
            authority_distribution=tier_counts,
            source_concentration=round(concentration, 2),
        )
