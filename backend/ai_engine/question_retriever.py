"""
Database-First Question Retriever for ParikshaGPT.
CRITICAL GUARANTEE:
When suitable existing questions exist in the Supabase question bank,
this service retrieves and formats them directly.
GEMINI MUST NOT BE CALLED when suitable DB questions exist.
"""
import re
import json
import logging
from typing import List, Dict, Any, Optional

logger = logging.getLogger("ai_engine.question_retriever")

QUESTION_COLS = (
    "id, question_text, option_a, option_b, option_c, option_d, correct_answer, "
    "subject, topic, concept, exam_name, exam_year, examiner_trap, why_asked, "
    "canonical_subject, canonical_topic_family, canonical_subtopic_family, "
    "difficulty, pattern_tag, trap_tag, skill_tag"
)


# Noise patterns in database that represent exam booklet instructions, not real syllabus questions
INSTRUCTION_BOILERPLATE_PATTERNS = [
    r"discrepancy\s+between\s+english\s+and",
    r"in\s+bilingual\s+paper",
    r"shall\s+be\s+treated\s+as\s+final",
    r"invigilator",
    r"hall\s*ticket",
    r"omr\s*sheet",
]


def is_valid_exam_question(q_text: str, opt_a: str = "", opt_b: str = "", opt_c: str = "", opt_d: str = "") -> bool:
    """Rejects exam booklet instructions or questions with OCR option collisions."""
    if not q_text or len(q_text.strip()) < 25:
        return False
    lower = q_text.lower()
    for pat in INSTRUCTION_BOILERPLATE_PATTERNS:
        if re.search(pat, lower):
            return False

    # Guard against OCR/Parsing option collisions:
    # If option_b, option_c, or option_d repeats sentences verbatim from the question prompt,
    # the question's original options were mangled during PDF ingestion.
    collisions = 0
    for opt in [opt_b, opt_c, opt_d]:
        if opt and len(opt.strip()) >= 15 and opt.strip().lower() in lower:
            collisions += 1
    if collisions >= 2:
        return False

    return True


def extract_search_terms(prompt: str) -> List[str]:
    """Extracts high-yield search terms and n-grams from user's practice query."""
    lower = prompt.lower()
    # Strip common command words and query prefixes
    cleaned = re.sub(
        r"\b(questions?(\s+on|\s+about|\s+for|\s+of)?|practice(\s+questions?)?|show\s+me(\s+questions?)?|give\s+me|find|mcqs?(\s+on)?|pyqs?(\s+on)?|related\s+to|from|for|exam|test|quiz|prelims|aspirant|civil\s+services)\b",
        "",
        lower
    )
    words = [w for w in re.sub(r"[^a-zA-Z0-9\s]", " ", cleaned).split() if len(w) > 2]
    words = [w for w in words if w not in {"the", "and", "about", "with", "from", "that", "this", "what", "are", "some", "top", "question", "questions"}]

    terms = []
    # 1. Full tri-gram and singular variant
    if len(words) >= 3:
        tri = " ".join(words[:3])
        terms.append(tri)
        if tri.endswith("s"):
            terms.append(tri[:-1])

    # 2. Key bi-gram
    if len(words) >= 2:
        bi = f"{words[0]} {words[1]}"
        if len(words) > 2 and words[2] in ["plan", "plans"]:
            terms.append(f"{bi} plan")
            terms.append(f"{bi} plans")
        else:
            terms.append(bi)

    # 3. Domain nouns (exclude generic numbers and time words)
    generic_stopwords = {"five", "year", "years", "time", "first", "second", "third", "number", "level"}
    for w in words:
        if w not in generic_stopwords:
            terms.append(w)

    return list(dict.fromkeys(terms))


def format_match_question_markdown(raw_text: str) -> str:
    """Converts match questions containing __MATCH__:{col1, col2} into a clean Markdown table."""
    if not raw_text or "__MATCH__:" not in raw_text:
        return raw_text

    parts = raw_text.split("__MATCH__:", 1)
    intro_part = parts[0].strip()
    payload_part = parts[1].strip()

    depth = 0
    end_idx = -1
    for i, ch in enumerate(payload_part):
        if ch == "{":
            depth += 1
        elif ch == "}":
            depth -= 1
            if depth == 0:
                end_idx = i + 1
                break

    if end_idx == -1:
        return raw_text

    json_str = payload_part[:end_idx]
    trailing_text = payload_part[end_idx:].strip()

    try:
        data = json.loads(json_str)
        col1 = data.get("col1") or []
        col2 = data.get("col2") or []
        if not col1 and not col2:
            return raw_text

        intro_lines = [l.strip() for l in intro_part.splitlines() if l.strip()]
        header1 = "List I"
        header2 = "List II"
        kept_lines = []

        for line in intro_lines:
            if re.match(r"^(?:group|list|column|table)\s*[-–:]?\s*(?:i|1|a)\b", line, re.IGNORECASE):
                header1 = line
            elif re.match(r"^(?:group|list|column|table)\s*[-–:]?\s*(?:ii|2|b)\b", line, re.IGNORECASE):
                header2 = line
            elif re.match(r"^(?:codes?|common codes?)[\s/:-]*$", line, re.IGNORECASE):
                continue
            else:
                kept_lines.append(line)

        max_rows = max(len(col1), len(col2))
        table_lines = [
            f"| {header1} | {header2} |",
            "| :--- | :--- |"
        ]
        for r in range(max_rows):
            c1 = str(col1[r]).strip() if r < len(col1) else ""
            c2 = str(col2[r]).strip() if r < len(col2) else ""
            c1 = c1.replace("|", "\\|")
            c2 = c2.replace("|", "\\|")
            table_lines.append(f"| {c1} | {c2} |")

        table_md = "\n".join(table_lines)
        clean_intro = "\n\n".join(kept_lines)

        res = ""
        if clean_intro:
            res += clean_intro + "\n\n"
        res += table_md
        if trailing_text:
            res += "\n\n" + trailing_text
        return res.strip()
    except Exception:
        return raw_text


class DatabaseQuestionRetriever:
    """
    Directly queries the Supabase question bank across canonical taxonomy,
    topics, concepts, and question text.
    """

    @staticmethod
    def get_supabase_client():
        try:
            from config import supabase
            return supabase
        except Exception as e:
            logger.warning(f"Could not import config.supabase: {e}")
            return None

    @classmethod
    def search_questions(
        cls,
        prompt: str,
        limit: int = 5,
        exclude_ids: Optional[List[str]] = None,
        client=None,
        commission: Optional[str] = None,
    ) -> List[Dict[str, Any]]:
        sb = client or cls.get_supabase_client()
        if not sb:
            return []

        search_terms = extract_search_terms(prompt)
        if not search_terms:
            return []

        results = []
        seen_ids = set(exclude_ids or [])
        comm_filter = commission.strip().upper() if commission and commission.strip().upper() not in ["ALL", "COMMON"] else None

        # Step 1: Search question_text with multi-word phrase
        for term in search_terms[:3]:
            if len(results) >= limit:
                break
            try:
                base_q = sb.table("questions").select(QUESTION_COLS).ilike("question_text", f"%{term}%")
                if comm_filter:
                    base_q = base_q.ilike("exam_name", f"{comm_filter}%")
                fetch_count = min(100, (limit - len(results)) * 3 + len(seen_ids))
                resp = base_q.limit(fetch_count).execute()
                for r in (resp.data or []):
                    qid = r.get("id")
                    q_text = (r.get("question_text") or "").strip()
                    if qid and qid not in seen_ids and is_valid_exam_question(
                        q_text, r.get("option_a", ""), r.get("option_b", ""), r.get("option_c", ""), r.get("option_d", "")
                    ):
                        seen_ids.add(qid)
                        results.append(r)
                        if len(results) >= limit:
                            break
            except Exception as e:
                logger.debug(f"Question text search error for term '{term}': {e}")

        # Step 2: Search concept & canonical_topic_family if needed
        if len(results) < limit:
            for term in search_terms[:3]:
                if len(results) >= limit:
                    break
                try:
                    base_q = sb.table("questions").select(QUESTION_COLS).ilike("concept", f"%{term}%")
                    if comm_filter:
                        base_q = base_q.ilike("exam_name", f"{comm_filter}%")
                    fetch_count = min(100, (limit - len(results)) * 3 + len(seen_ids))
                    resp = base_q.limit(fetch_count).execute()
                    for r in (resp.data or []):
                        qid = r.get("id")
                        q_text = r.get("question_text", "")
                        if qid and qid not in seen_ids and is_valid_exam_question(
                            q_text, r.get("option_a", ""), r.get("option_b", ""), r.get("option_c", ""), r.get("option_d", "")
                        ):
                            seen_ids.add(qid)
                            results.append(r)
                            if len(results) >= limit:
                                break
                except Exception:
                    pass

        # Step 3: Search canonical_topic_family and topic
        if len(results) < limit:
            for term in search_terms[:3]:
                if len(results) >= limit:
                    break
                try:
                    base_q = sb.table("questions").select(QUESTION_COLS).ilike("topic", f"%{term}%")
                    if comm_filter:
                        base_q = base_q.ilike("exam_name", f"{comm_filter}%")
                    fetch_count = min(100, (limit - len(results)) * 3 + len(seen_ids))
                    resp = base_q.limit(fetch_count).execute()
                    for r in (resp.data or []):
                        qid = r.get("id")
                        q_text = r.get("question_text", "")
                        if qid and qid not in seen_ids and is_valid_exam_question(
                            q_text, r.get("option_a", ""), r.get("option_b", ""), r.get("option_c", ""), r.get("option_d", "")
                        ):
                            seen_ids.add(qid)
                            results.append(r)
                            if len(results) >= limit:
                                break
                except Exception:
                    pass

        # Step 4: Search individual keyword tokens in question_text
        if len(results) < limit:
            for term in search_terms[1:]:
                if len(results) >= limit:
                    break
                try:
                    base_q = sb.table("questions").select(QUESTION_COLS).ilike("question_text", f"%{term}%")
                    if comm_filter:
                        base_q = base_q.ilike("exam_name", f"{comm_filter}%")
                    fetch_count = min(100, (limit - len(results)) * 3 + len(seen_ids))
                    resp = base_q.limit(fetch_count).execute()
                    for r in (resp.data or []):
                        qid = r.get("id")
                        if qid and qid not in seen_ids and len(r.get("question_text", "")) >= 20:
                            seen_ids.add(qid)
                            results.append(r)
                            if len(results) >= limit:
                                break
                except Exception:
                    pass

        return results

    @staticmethod
    def format_questions_markdown(prompt: str, questions: List[Dict[str, Any]], start_index: int = 1) -> str:
        """Formats verified civil services database questions into high-yield practice blocks."""
        if not questions:
            return ""

        clean_topic = prompt.strip().title()
        end_index = start_index + len(questions) - 1
        lines = [
            f"🎯 **Official Exam Questions: {clean_topic} (Questions {start_index}–{end_index})**\n",
            "Verified civil services questions retrieved from the official question bank:\n"
        ]

        for i, q in enumerate(questions, start_index):
            exam_name = q.get("exam_name") or "Civil Services Examination"
            exam_year = q.get("exam_year") or ""
            exam_tag = f"[{exam_name} {exam_year}]".strip()
            raw_text = (q.get("question_text") or q.get("question") or "").strip()
            clean_text = format_match_question_markdown(raw_text)

            lines.append(f"### 🎯 Question {i}: {exam_tag}")
            lines.append(f"{clean_text}\n")

            opts = []
            for opt_key in ["a", "b", "c", "d"]:
                val = q.get(f"option_{opt_key}")
                if val:
                    opts.append(f"* **({opt_key.upper()})** {str(val).strip()}")
            if not opts and "options" in q and isinstance(q["options"], list):
                for idx, opt_text in enumerate(q["options"]):
                    opt_letter = chr(ord("A") + idx)
                    opts.append(f"* **({opt_letter})** {str(opt_text).strip()}")
            if opts:
                lines.append("\n".join(opts))
                lines.append("")


            ans = q.get("correct_answer")
            if ans:
                lines.append(f"✅ **Correct Answer:** Option {str(ans).strip()}")

            trap = q.get("examiner_trap") or q.get("why_asked") or q.get("concept")
            if trap and len(str(trap).strip()) > 5:
                lines.append(f"💡 *Key Takeaway & Trap:* {str(trap).strip()[:260]}")

            lines.append("\n---\n")

        return "\n".join(lines).strip()
