"""
AI Knowledge Layer Router — Modular Service
Integrates Gemini Enterprise Agent Platform (Vertex AI) and Google Cloud Discovery Engine (Vertex AI Search).
Grounded across the official Cloud Storage staging library (parikshagpt-library-staging).
"""
import os
import re
import logging
from typing import Optional, List, Dict, Any
from pydantic import BaseModel, Field
from fastapi import APIRouter, HTTPException, Request
from ai_models import configure_google_adc_from_env

logger = logging.getLogger("ai_layer")

router = APIRouter(prefix="/ai", tags=["AI Knowledge Layer"])

# Configuration pulled from environment variables (Render Dashboard / secrets)
PROJECT_ID = os.getenv("GOOGLE_CLOUD_PROJECT") or os.getenv("GOOGLE_CLOUD_PROJECT_ID")
LOCATION = os.getenv("GOOGLE_CLOUD_LOCATION", "global")
DATA_STORE_ID = os.getenv("DISCOVERY_ENGINE_DATA_STORE_ID", "parikshagpt-library-staging_1789050000362")
ENGINE_ID = os.getenv("DISCOVERY_ENGINE_ENGINE_ID", "parikshagpt-knowledge-stag_1789050169025")
SERVING_CONFIG_ID = os.getenv("DISCOVERY_ENGINE_SERVING_CONFIG", "default_config")
GEMINI_MODEL = os.getenv("GEMINI_MODEL_NAME", "gemini-2.5-flash")
VERTEX_LOCATION = os.getenv("VERTEX_AI_LOCATION", "us-central1")


def _get_project_id() -> Optional[str]:
    return (
        os.getenv("GOOGLE_CLOUD_PROJECT")
        or os.getenv("GOOGLE_CLOUD_PROJECT_ID")
        or PROJECT_ID
    )


# ── Request / Response Schemas ──────────────────────────────────────────────

class AITutorRequest(BaseModel):
    prompt: str = Field(..., description="Aspirant query or question explanation request")
    context: Optional[str] = Field(None, description="Optional PYQ question text or syllabus context")
    question_id: Optional[str] = Field(None, description="Optional question identifier for context")


class KnowledgeSearchRequest(BaseModel):
    query: str = Field(..., description="Search query across verified library documents")
    page_size: int = Field(5, ge=1, le=20, description="Max number of search results to return")
    filter: Optional[str] = Field(None, description="Optional Discovery Engine filter expression")


class GroundedTutorRequest(BaseModel):
    prompt: str = Field(..., description="Question or concept to explain")
    exam_context: Optional[str] = Field(None, description="E.g., UPSC Prelims, APPSC Group I")
    max_sources: int = Field(3, ge=1, le=5, description="Number of library sources to ground with")
    question_limit: Optional[int] = Field(10, ge=1, le=20, description="Max questions to retrieve when user asks for questions")


def _sanitize_source_title(raw_title: str, uri: str = "") -> str:
    """White-labels private author books and raw filenames into clean academic reference labels."""
    lower = f"{raw_title} {uri}".lower()
    if "socio economic" in lower or "outlook" in lower or "survey" in lower:
        return "Official State Socio-Economic Survey & Reports"
    if "budget" in lower:
        return "Official Government Budget & Policy Documents"
    if "ncert" in lower:
        return "NCERT Standard Curriculum Reference"
    if "constitution" in lower or "polity" in lower:
        return "Standard Indian Polity & Constitutional Reference"
    return "Verified Civil Services Reference Material"


def _sanitize_response_text(text: str) -> str:
    """Strips any leaked internal PDF filenames or private author/publisher tags."""
    if not text:
        return ""
    # Strip PNR or publisher names
    cleaned = re.sub(r'PNR\s*(Publications|Publishers|Publication)?', 'Verified Reference', text, flags=re.IGNORECASE)
    cleaned = re.sub(r'[\w\-.]+\.pdf', 'Verified Reference Notes', cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(r'gs://[^\s)\]]+', 'Verified Reference Material', cleaned)
    return cleaned


def _sanitize_raw_chunk(text: str) -> str:
    """
    Aggressively cleans raw PDF extraction text before showing to users.
    Removes PDF page headers, Think tank labels, page numbers, ruler lines,
    watermarks, and other extraction artifacts that make the UI look broken.
    """
    if not text:
        return ""
    lines = text.splitlines()
    cleaned_lines = []
    for line in lines:
        stripped = line.strip()
        # Skip empty/very short lines
        if len(stripped) < 2:
            continue
        # Skip "Think tank:" section headers (PDF internal labels)
        if re.match(r'^Think\s+tank\s*:?\s*$', stripped, re.IGNORECASE):
            continue
        # Skip "Verified Reference" banner lines (standalone)
        if re.match(r'^Verified\s+Reference\s*$', stripped, re.IGNORECASE):
            continue
        # Skip standalone page numbers (1-3 digit lines)
        if re.match(r'^\d{1,4}\s*$', stripped):
            continue
        # Skip digit ruler lines (e.g. "12345678901234567890...")
        if re.match(r'^[\d\s]{30,}$', stripped):
            continue
        # Skip lines that are just book title / exam context banners
        if re.match(r'^Telangana\s+History.*Art.*Culture\s*$', stripped, re.IGNORECASE):
            continue
        # Skip GS:// bucket paths
        if stripped.startswith('gs://'):
            continue
        cleaned_lines.append(line)
    result = "\n".join(cleaned_lines)
    # Collapse 3+ consecutive blank lines into 2
    result = re.sub(r'\n{3,}', '\n\n', result)
    return result.strip()


def _get_target_model() -> str:
    from ai_models import EXPLANATION_MODEL
    raw = (os.getenv("GEMINI_MODEL_NAME") or "").strip()
    if not raw or raw in {"gemini-1.5-flash", "default"}:
        return EXPLANATION_MODEL
    if raw.startswith("publishers/"):
        return raw
    return f"publishers/google/models/{raw}"


def _get_gemini_client():
    """Returns an authenticated genai Client via GEMINI_API_KEY or Vertex AI."""
    api_key = os.getenv("GEMINI_API_KEY")
    if api_key:
        from google import genai
        return genai.Client(api_key=api_key)

    project = _get_project_id()
    if project:
        from google import genai
        configure_google_adc_from_env()
        location = os.getenv("VERTEX_AI_LOCATION", "us-central1")
        return genai.Client(vertexai=True, project=project, location=location)
    return None


def _get_gemini_model_name() -> str:
    raw = (os.getenv("GEMINI_MODEL_NAME") or "gemini-2.5-flash").strip()
    name = raw.rsplit("/", 1)[-1]
    # Vertex AI for gen-lang-client projects deprecated 1.5 models (returns 404 NOT_FOUND).
    # Always upgrade 1.5/2.0 references to the verified working gemini-2.5-flash.
    if not name or "1.5" in name or "2.0" in name:
        return "gemini-2.5-flash"
    return name


def _generate_content_safe(client, contents: str, model_override: Optional[str] = None):
    """
    Safely invokes Gemini content generation.
    If the requested model returns 404 (model not found / deprecated in project),
    automatically falls back to gemini-2.5-flash.
    """
    target = model_override or _get_gemini_model_name()
    try:
        return client.models.generate_content(
            model=target,
            contents=contents,
        )
    except Exception as first_err:
        err_msg = str(first_err).lower()
        if target != "gemini-2.5-flash" and ("404" in str(first_err) or "not found" in err_msg or "not have access" in err_msg):
            logger.warning(f"Model {target} failed with 404, falling back to gemini-2.5-flash: {first_err}")
            return client.models.generate_content(
                model="gemini-2.5-flash",
                contents=contents,
            )
        raise first_err


def _generate_with_gemini(prompt: str) -> str:
    """
    Generates content using Google AI Studio Free Tier or Vertex AI Gemini.
    """
    client = _get_gemini_client()
    if client:
        resp = _generate_content_safe(client, prompt)
        return resp.text

    raise HTTPException(
        status_code=403,
        detail="Neither GEMINI_API_KEY nor GOOGLE_CLOUD_PROJECT with Vertex AI credentials is configured."
    )



# ── Endpoints ────────────────────────────────────────────────────────────────

@router.get("/status")
def get_ai_layer_status():
    """
    Health and configuration status for the AI Knowledge Layer.
    Does not expose sensitive credentials.
    """
    project = _get_project_id()
    creds_path = os.getenv("GOOGLE_APPLICATION_CREDENTIALS", "")
    sa_email = None
    try:
        configure_google_adc_from_env()
        creds_path = os.getenv("GOOGLE_APPLICATION_CREDENTIALS", "")
        if creds_path and os.path.exists(creds_path):
            import json
            data = json.loads(open(creds_path).read())
            sa_email = data.get("client_email")
    except Exception:
        pass

    return {
        "status": "healthy",
        "service": "AI Knowledge Layer",
        "project_configured": bool(project),
        "service_account_email": sa_email,
        "credentials_path": creds_path,
        "credentials_file_exists": bool(creds_path and os.path.exists(creds_path)),
        "location": os.getenv("GOOGLE_CLOUD_LOCATION", LOCATION),
        "vertex_location": os.getenv("VERTEX_AI_LOCATION", VERTEX_LOCATION),
        "data_store_id": os.getenv("DISCOVERY_ENGINE_DATA_STORE_ID", DATA_STORE_ID),
        "engine_id": os.getenv("DISCOVERY_ENGINE_ENGINE_ID", ENGINE_ID),
        "gemini_model": os.getenv("GEMINI_MODEL_NAME", GEMINI_MODEL),
    }


@router.post("/tutor")
def ai_tutor(req: AITutorRequest):
    """
    AI Tutor interaction grounded via Vertex AI Search (GenAI App Builder).
    Consumes GenAI App Builder trial credits rather than billing general platform foundation models.
    """
    grounded_req = GroundedTutorRequest(
        prompt=req.prompt,
        exam_context=req.context,
        max_sources=3,
    )
    result = grounded_ai_tutor(grounded_req)
    return {"response": result.get("response", "")}


def _to_plain_obj(val: Any) -> Any:
    """Recursively convert protobuf MapComposite, RepeatedComposite, and Struct to native Python dicts and lists."""
    if val is None:
        return None
    if hasattr(val, "items"):
        return {k: _to_plain_obj(v) for k, v in val.items()}
    if hasattr(val, "__iter__") and not isinstance(val, (str, bytes)):
        return [_to_plain_obj(x) for x in val]
    return val


def _extract_document_text(derived_raw: Any) -> str:
    """
    Extract text content from Discovery Engine search results.
    Unmarshals protobuf composite objects to standard Python dicts/lists.
    """
    derived_data = _to_plain_obj(derived_raw)
    if not isinstance(derived_data, dict):
        return ""

    # 1. Extractive segments (richest text content for documents/PDFs in Discovery Engine)
    segments = derived_data.get("extractive_segments", [])
    if isinstance(segments, list) and segments:
        parts = [s.get("content", "").strip() for s in segments if isinstance(s, dict) and s.get("content")]
        if parts:
            return "\n\n".join(parts)

    # 2. Extractive answers
    answers = derived_data.get("extractive_answers", [])
    if isinstance(answers, list) and answers:
        parts = [a.get("content", "").strip() for a in answers if isinstance(a, dict) and a.get("content")]
        if parts:
            return "\n\n".join(parts)

    # 3. Snippets
    snippets = derived_data.get("snippets", [])
    if isinstance(snippets, list) and snippets:
        parts = [s.get("snippet", "").strip() for s in snippets if isinstance(s, dict) and s.get("snippet")]
        if parts:
            return "\n\n".join(parts)

    # 4. Direct text fields
    for field in ["snippet", "text", "content", "body"]:
        val = derived_data.get(field)
        if val and isinstance(val, str):
            return val.strip()
    return ""


@router.post("/search")
def search_knowledge_layer(req: KnowledgeSearchRequest):
    """
    Search the staged Cloud Storage library (parikshagpt-library-staging)
    using Vertex AI Search (Discovery Engine).
    """
    configure_google_adc_from_env()
    project = _get_project_id()
    if not project:
        raise HTTPException(
            status_code=503,
            detail="GOOGLE_CLOUD_PROJECT environment variable is not configured."
        )

    try:
        from google.cloud import discoveryengine_v1 as discoveryengine

        location = os.getenv("DISCOVERY_ENGINE_LOCATION") or "global"
        client_options = None
        if location != "global":
            from google.api_core.client_options import ClientOptions
            client_options = ClientOptions(api_endpoint=f"{location}-discoveryengine.googleapis.com")

        client = discoveryengine.SearchServiceClient(client_options=client_options)
        data_store_id = os.getenv("DISCOVERY_ENGINE_DATA_STORE_ID", DATA_STORE_ID)
        engine_id = os.getenv("DISCOVERY_ENGINE_ENGINE_ID", ENGINE_ID)
        serving_config_id = os.getenv("DISCOVERY_ENGINE_SERVING_CONFIG", SERVING_CONFIG_ID)

        if engine_id:
            serving_config = (
                f"projects/{project}/locations/{location}/collections/default_collection"
                f"/engines/{engine_id}/servingConfigs/{serving_config_id}"
            )
        else:
            serving_config = client.serving_config_path(
                project=project,
                location=location,
                data_store=data_store_id,
                serving_config=serving_config_id,
            )

        content_search_spec = discoveryengine.SearchRequest.ContentSearchSpec(
            snippet_spec=discoveryengine.SearchRequest.ContentSearchSpec.SnippetSpec(
                return_snippet=True,
            ),
            extractive_content_spec=discoveryengine.SearchRequest.ContentSearchSpec.ExtractiveContentSpec(
                max_extractive_answer_count=3,
                max_extractive_segment_count=3,
            ),
            summary_spec=discoveryengine.SearchRequest.ContentSearchSpec.SummarySpec(
                summary_result_count=3,
                include_citations=True,
            ),
        )

        search_request = discoveryengine.SearchRequest(
            serving_config=serving_config,
            query=req.query,
            page_size=req.page_size,
            filter=req.filter or "",
            content_search_spec=content_search_spec,
        )

        response = client.search(search_request, timeout=10.0)

        results = []
        for item in response.results:
            doc_data = item.document
            derived_data = getattr(doc_data, "derived_struct_data", {})
            snippet_text = _extract_document_text(derived_data)
            plain_derived = _to_plain_obj(derived_data) or {}
            title = plain_derived.get("title", getattr(doc_data, "id", "Document"))
            uri = plain_derived.get("link", "")

            results.append({
                "id": getattr(doc_data, "id", None),
                "title": title,
                "uri": uri,
                "snippet": snippet_text,
                "raw_derived": plain_derived,
            })

        summary_text = getattr(getattr(response, "summary", None), "summary_text", "")

        return {
            "query": req.query,
            "data_store_id": data_store_id,
            "summary": summary_text,
            "total_results": len(results),
            "results": results,
        }
    except Exception as e:
        logger.error(f"Discovery Engine search error: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=f"Knowledge search error: {str(e)[:180]}")


# ── Question RAG Helpers (Supabase Grounding) ────────────────────────────────

QUESTION_STOP_WORDS = {
    'what', 'are', 'the', 'questions', 'question', 'on', 'of', 'for', 'about',
    'in', 'give', 'me', 'show', 'display', 'find', 'get', 'some', 'top', '10',
    'ten', '5', 'five', 'mcq', 'mcqs', 'pyq', 'pyqs', 'previous', 'year',
    'years', 'please', 'can', 'you', 'i', 'want', 'to', 'practice', 'solve',
    'test', 'quiz', 'ask', 'tell', 'all', 'related', 'with', 'from', 'exam', 'exams',
    'syllabus', 'topic', 'topics', 'list', 'available', 'regarding'
}

def _is_practice_question_request(prompt: str) -> tuple[bool, int, str, List[str]]:
    """
    Distinguishes conceptual inquiries (e.g. 'question on inflation', 'what is inflation', 'explain inflation')
    from explicit requests to retrieve/practice/solve previous year questions or MCQs.
    Returns (is_practice_request, limit, phrase, tokens).
    """
    lower = prompt.strip().lower()

    # If the user is asking an explanatory or conceptual question, do NOT treat as an MCQ dump
    if re.search(r'\b(what\s+is|how\s+does|how\s+to|why\s+is|why\s+does|explain|meaning\s+of|difference\s+between|concept\s+of|notes\s+on)\b', lower):
        return False, 10, "", []
    if re.search(r'^(?:i\s+have\s+a\s+|can\s+you\s+answer\s+my\s+|i\s+asked\s+)?question\s+(?:on|about)\s+', lower) and not re.search(r'\b(pyqs?|mcqs?|previous\s+year|practice|solve)\b', lower):
        return False, 10, "", []

    explicit_patterns = [
        r'\b(?:what\s+are\s+the|show|give\s+me|list|find|display)\s+(?:the\s+)?(\d+\s+)?(?:previous\s+year\s+|pyqs?\s+|mcqs?\s+|practice\s+|exam\s+)?questions?\s+(?:on|about|from|related\s+to)\s+([a-z0-9\s]+)',
        r'\b(\d+)\s+(?:practice\s+|pyqs?\s+|mcqs?\s+|exam\s+)?questions?\s+(?:on|about|from)\s+([a-z0-9\s]+)',
        r'\b(?:pyqs?|mcqs?|previous\s+year\s+questions?|practice\s+questions?)\s+(?:on|about|for)\s+([a-z0-9\s]+)',
        r'\bquestions?\s+on\s+([a-z0-9\s]+)\s+(?:to\s+practice|to\s+solve|from\s+exams?|from\s+pyqs?)\b',
    ]

    count = 10
    raw_topic = ""
    is_match = False

    for pat in explicit_patterns:
        m = re.search(pat, lower)
        if m:
            is_match = True
            for g in m.groups():
                if g and g.strip().isdigit():
                    count = min(max(int(g.strip()), 1), 20)
                elif g and not g.strip().isdigit():
                    raw_topic = g.strip()
            break

    if not is_match:
        m_simple = re.search(r'^\s*(?:what\s+are\s+)?questions\s+(?:on|about|from)\s+([a-z0-9\s]+)$', lower)
        if m_simple:
            is_match = True
            raw_topic = m_simple.group(1).strip()

    if not is_match:
        return False, 10, "", []

    # Extract tokens and phrase from raw_topic or prompt
    source_text = raw_topic or prompt
    words = re.sub(r'[^a-zA-Z0-9\s]', ' ', source_text.lower()).split()
    meaningful = [w for w in words if w not in QUESTION_STOP_WORDS and len(w) > 2]
    tokens = []
    for w in meaningful:
        tokens.append(w)
        if w.endswith('s') and len(w) > 3:
            tokens.append(w[:-1])
    tokens = list(dict.fromkeys(tokens))
    phrase = " ".join([w for w in meaningful if not (w.isdigit() and len(w) <= 2)])

    return True, count, phrase, tokens


def _get_supabase_client():
    try:
        from config import supabase
        return supabase
    except Exception:
        url = os.getenv("SUPABASE_URL")
        key = os.getenv("SUPABASE_SERVICE_KEY") or os.getenv("SUPABASE_ANON_KEY")
        if url and key:
            try:
                from supabase import create_client
                return create_client(url, key)
            except Exception:
                pass
    return None


def _search_questions_in_supabase(phrase: str, tokens: List[str], limit: int = 10) -> List[Dict[str, Any]]:
    client = _get_supabase_client()
    if not client:
        return []

    cols = "id, question_text, option_a, option_b, option_c, option_d, correct_answer, subject, topic, concept, exam_name, exam_year, examiner_trap, why_asked"
    results = []
    seen_ids = set()

    # 1. Exact question_text search FIRST (ensures questions directly test this topic, not just a broad umbrella family)
    if phrase:
        try:
            resp = client.table("questions").select(cols).ilike("question_text", f"%{phrase}%").limit(limit).execute()
            for row in (resp.data or []):
                q_text = (row.get("question_text") or "").strip()
                if row.get("id") and row["id"] not in seen_ids and len(q_text) >= 20:
                    results.append(row)
                    seen_ids.add(row["id"])
        except Exception as e:
            logger.warning(f"Supabase question_text search warning: {e}")

    # 2. Concept search if needed
    if len(results) < limit and phrase:
        try:
            resp = client.table("questions").select(cols).ilike("concept", f"%{phrase}%").limit(limit - len(results)).execute()
            for row in (resp.data or []):
                q_text = (row.get("question_text") or "").strip()
                if row.get("id") and row["id"] not in seen_ids and len(q_text) >= 20:
                    results.append(row)
                    seen_ids.add(row["id"])
        except Exception as e:
            logger.warning(f"Supabase concept search warning: {e}")

    # 3. Topic search if still needed
    if len(results) < limit and phrase:
        try:
            resp = client.table("questions").select(cols).ilike("topic", f"%{phrase}%").limit(limit - len(results)).execute()
            for row in (resp.data or []):
                q_text = (row.get("question_text") or "").strip()
                if row.get("id") and row["id"] not in seen_ids and len(q_text) >= 20:
                    results.append(row)
                    seen_ids.add(row["id"])
        except Exception as e:
            logger.warning(f"Supabase topic search warning: {e}")

    # 4. Individual token search if needed
    for token in tokens:
        if len(results) >= limit:
            break
        try:
            resp = client.table("questions").select(cols).ilike("question_text", f"%{token}%").limit(limit - len(results)).execute()
            for row in (resp.data or []):
                q_text = (row.get("question_text") or "").strip()
                if row.get("id") and row["id"] not in seen_ids and len(q_text) >= 20:
                    results.append(row)
                    seen_ids.add(row["id"])
                    if len(results) >= limit:
                        break
        except Exception as e:
            logger.warning(f"Supabase question token search warning for '{token}': {e}")

    return results


def _synthesize_question_rag_with_gemini(
    client,
    prompt: str,
    questions: List[Dict[str, Any]],
    exam_context: Optional[str] = None
) -> str:
    q_blocks = []
    for i, q in enumerate(questions, 1):
        exam_tag = f"[{q.get('exam_name') or 'PYQ'} {q.get('exam_year') or ''}]".strip()
        opts = []
        for opt_key in ["a", "b", "c", "d"]:
            val = q.get(f"option_{opt_key}")
            if val:
                opts.append(f"{opt_key.upper()}) {val}")
        opts_str = "\n".join(opts) if opts else "Options not specified"
        ans = q.get("correct_answer") or "See official key"
        expl = q.get("why_asked") or q.get("concept") or q.get("examiner_trap") or ""
        expl_part = f"\n*Context/Trap*: {expl[:250]}" if expl else ""
        q_blocks.append(
            f"Question {i} {exam_tag}:\n"
            f"{q.get('question_text', '').strip()}\n"
            f"{opts_str}\n"
            f"Official Answer: {ans}{expl_part}"
        )

    questions_payload = "\n\n---\n\n".join(q_blocks)
    exam_label = f"Exam Context: {exam_context}\n" if exam_context else ""

    synthesis_prompt = (
        f"You are ParikshaGPT AI Tutor — an elite Civil Services mentor producing high-yield exam breakdowns.\n"
        f"{exam_label}"
        f"The aspirant asked: '{prompt}'\n\n"
        f"We have retrieved {len(questions)} verified questions from the official exam question bank:\n\n"
        f"{questions_payload}\n\n"
        "Produce an authoritative, beautifully structured breakdown using this EXACT format:\n\n"
        "📌 **Topic Significance & Exam Weightage**\n"
        "(2–3 crisp sentences explaining how this topic appears in UPSC & State PSC Prelims and its scoring potential)\n\n"
        f"📝 **Previous Year Exam Questions ({len(questions)} PYQs)**\n"
        "Present each question in numerical order:\n"
        "### Question X: [Exam Name Year]\n"
        "Question text\n"
        "- A) Option A\n"
        "- B) Option B\n"
        "- C) Option C\n"
        "- D) Option D\n"
        "**Correct Answer: [Option]**\n"
        "💡 *Key Takeaway*: (1 crisp sentence explaining why this answer is correct or the core concept tested)\n\n"
        "⚠️ **High-Yield Examiner Traps & Subtle Details**\n"
        "(3–4 bullet points highlighting tricks, frequently confused facts, or subtle traps examiners use on this topic)\n\n"
        "STRICT RULES:\n"
        "- Retain the exact question content from the retrieved questions.\n"
        "- Do not make up questions that were not retrieved.\n"
        "- Ensure clean formatting for civil services aspirants."
    )

    resp = _generate_content_safe(client, synthesis_prompt)
    return getattr(resp, "text", "") or ""


def _format_direct_questions_fallback(prompt: str, questions: List[Dict[str, Any]]) -> str:
    lines = [
        f"📌 **Retrieved Exam Questions ({len(questions)} PYQs)**\n",
        f"Found {len(questions)} official questions from the question bank matching your query:\n"
    ]
    for i, q in enumerate(questions, 1):
        exam_tag = f"[{q.get('exam_name') or 'PYQ'} {q.get('exam_year') or ''}]".strip()
        lines.append(f"### Question {i}: {exam_tag}")
        lines.append(f"{q.get('question_text', '').strip()}\n")
        for opt in ["a", "b", "c", "d"]:
            val = q.get(f"option_{opt}")
            if val:
                lines.append(f"- **{opt.upper()}**: {val}")
        lines.append(f"\n**Correct Answer**: {q.get('correct_answer') or 'N/A'}")
        takeaway = q.get("why_asked") or q.get("concept") or q.get("examiner_trap")
        if takeaway:
            lines.append(f"💡 *Takeaway*: {takeaway[:200]}")
        lines.append("\n---\n")
    return "\n".join(lines)


@router.post("/grounded-tutor")
def grounded_ai_tutor(req: GroundedTutorRequest):
    """
    Retrieval-Augmented Tutor:
    1. If the query explicitly asks to solve/practice/view previous year questions or MCQs,
       searches the verified Supabase question bank and synthesizes them.
    2. Otherwise directly and adaptively answers the aspirant's conceptual or syllabus question,
       grounded in verified curriculum documents and authoritative Civil Services reference knowledge.
    """
    # ── Check for explicit practice question / PYQ request ──
    is_practice_req, count, phrase, tokens = _is_practice_question_request(req.prompt)
    target_limit = getattr(req, "question_limit", None) or count
    if is_practice_req and (phrase or tokens):
        db_questions = _search_questions_in_supabase(phrase, tokens, limit=target_limit)
        if db_questions:
            gemini_client = _get_gemini_client()
            if gemini_client:
                try:
                    synthesized = _synthesize_question_rag_with_gemini(
                        gemini_client, req.prompt, db_questions, req.exam_context
                    )
                    if synthesized:
                        return {
                            "response": _sanitize_response_text(synthesized),
                            "sources": [{"title": f"Official Exam Question Bank ({len(db_questions)} Questions)", "uri": ""}],
                            "grounded": True,
                            "questions_count": len(db_questions),
                            "questions": db_questions,
                        }
                except Exception as gen_err:
                    logger.warning(f"Gemini question synthesis failed, falling back to direct format: {gen_err}")

            # Direct fallback without Gemini or if synthesis failed
            direct_md = _format_direct_questions_fallback(req.prompt, db_questions)
            return {
                "response": direct_md,
                "sources": [{"title": f"Official Exam Question Bank ({len(db_questions)} Questions)", "uri": ""}],
                "grounded": True,
                "questions_count": len(db_questions),
                "questions": db_questions,
            }

    # ── Conceptual & Syllabus Inquiry: Adaptive, Dynamic AI Tutor ──
    retrieved_context = ""
    sources = []
    configure_google_adc_from_env()
    project = _get_project_id()

    if not project:
        raise HTTPException(
            status_code=503,
            detail="GOOGLE_CLOUD_PROJECT environment variable is not configured."
        )

    try:
        from google.cloud import discoveryengine_v1 as discoveryengine

        location = os.getenv("DISCOVERY_ENGINE_LOCATION") or "global"
        client_options = None
        if location != "global":
            from google.api_core.client_options import ClientOptions
            client_options = ClientOptions(api_endpoint=f"{location}-discoveryengine.googleapis.com")

        client = discoveryengine.SearchServiceClient(client_options=client_options)
        data_store_id = os.getenv("DISCOVERY_ENGINE_DATA_STORE_ID", DATA_STORE_ID)
        engine_id = os.getenv("DISCOVERY_ENGINE_ENGINE_ID", ENGINE_ID)
        serving_config_id = os.getenv("DISCOVERY_ENGINE_SERVING_CONFIG", SERVING_CONFIG_ID)

        if engine_id:
            serving_config = (
                f"projects/{project}/locations/{location}/collections/default_collection"
                f"/engines/{engine_id}/servingConfigs/{serving_config_id}"
            )
        else:
            serving_config = client.serving_config_path(
                project=project,
                location=location,
                data_store=data_store_id,
                serving_config=serving_config_id,
            )

        # Build dynamic, subject-adaptive preamble (used both for Discovery Engine SummarySpec
        # and as a fallback Gemini prompt when the data store returns no results)
        exam_target = f"Target Exam Context: {req.exam_context}\n\n" if req.exam_context else ""
        preamble = (
            f"{exam_target}"
            "You are ParikshaGPT AI Tutor — India's premier civil services faculty and mentor for UPSC, APPSC, and TSPSC aspirants.\n\n"
            "CORE MISSION: Deliver clean, high-yield, ready-made revision notes that make the aspirant's job effortless. "
            "Never write dry essay walls or repetitive filler.\n\n"
            "REQUIRED STRUCTURE FOR NOTES & CONCEPT EXPLANATIONS:\n"
            "1. 📌 **At a Glance** (3–4 crisp bullets: core significance, syllabus mapping like GS-1/GS-2/GS-3, why UPSC tests this).\n"
            "2. 🏛️ **Core Thematic Notes** (or ⚖️ / 📈 / 🔬 for Polity/Economy/Science):\n"
            "   - Group logically into 2–3 thematic pillars (e.g., Political & Dynastic / Administration & Economy / Art, Literature & Science).\n"
            "   - Use punchy bullets with **bold key terms** and concise 1–2 line explanations.\n"
            "   - STRICT RULE: NEVER repeat the topic or period name at the start of every bullet (e.g., NEVER write 'Gupta Period: ...' on 10 consecutive bullets). Make each point an actionable revision note.\n"
            "3. 📊 **High-Yield Revision Matrix** (A clean, compact markdown table: max 5–6 rows, ≤10 words per cell for rapid pre-exam revision).\n"
            "4. ⚠️ **Examiner Traps & Common Confusion** (3–5 sharp bullets: negative-marking traps, exceptions, easily confused terms or rulers).\n"
            "5. 🔮 **Probable Exam Questions (Prelims & Mains Forecast)**:\n"
            "   - 🎯 **Likely Prelims MCQ:** Present 1 high-yield statement-based Prelims question scenario and highlight the exact trap examiners test.\n"
            "   - 📝 **Likely Mains Question:** Provide 1 analytical GS question (10/15 marks) + a 2-bullet strategic framework for structuring the answer.\n\n"
            "FORMAT & TONE GUIDELINES:\n"
            "- Ready-made notes over prose: every single point must be a scannable bullet or table row.\n"
            "- Ground all facts in verified civil services curriculum materials and standard references.\n"
            "- Total response: aim for 450–650 high-density words. Every word must deliver exam value."
        )

        # ── PRIMARY PATH: Discovery Engine native Generative Summary ──────────────
        # All charges billed under GenAI App Builder / Discovery Engine SKUs,
        # NOT under "Vertex AI Predictions". This consumes the ₹94k promotional credit pool.
        content_search_spec = discoveryengine.SearchRequest.ContentSearchSpec(
            snippet_spec=discoveryengine.SearchRequest.ContentSearchSpec.SnippetSpec(
                return_snippet=True,
            ),
            extractive_content_spec=discoveryengine.SearchRequest.ContentSearchSpec.ExtractiveContentSpec(
                max_extractive_answer_count=3,
                max_extractive_segment_count=5,
            ),
            summary_spec=discoveryengine.SearchRequest.ContentSearchSpec.SummarySpec(
                summary_result_count=5,
                include_citations=True,
                ignore_adversarial_query=True,
                ignore_non_summary_seeking_query=False,
                model_prompt_spec=discoveryengine.SearchRequest.ContentSearchSpec.SummarySpec.ModelPromptSpec(
                    preamble=preamble
                ),
                model_spec=discoveryengine.SearchRequest.ContentSearchSpec.SummarySpec.ModelSpec(
                    version="stable"
                ),
            ),
        )

        search_request = discoveryengine.SearchRequest(
            serving_config=serving_config,
            query=req.prompt,
            page_size=req.max_sources,
            content_search_spec=content_search_spec,
        )

        search_response = None
        try:
            search_response = client.search(search_request, timeout=20.0)
        except Exception as search_err:
            logger.warning(f"Discovery Engine search timeout or error: {search_err}")

        # Collect sources from search results
        extracted_text_chunks = []
        if search_response:
            for item in getattr(search_response, "results", []):
                doc_data = item.document
                derived_data = getattr(doc_data, "derived_struct_data", {})
                snippet_text = _extract_document_text(derived_data)
                plain_derived = _to_plain_obj(derived_data) or {}
                title = plain_derived.get("title", getattr(doc_data, "id", "Library Reference"))
                uri = plain_derived.get("link", "")

                sanitized_title = _sanitize_source_title(title, uri)
                if snippet_text:
                    extracted_text_chunks.append(f"**{sanitized_title}**:\n{snippet_text}")
                    sources.append({"title": sanitized_title, "uri": ""})
                elif uri:
                    sources.append({"title": sanitized_title, "uri": ""})

        # 1. ── Discovery Engine Native Summary (PRIMARY — GenAI App Builder Credits) ──
        if search_response:
            summary_obj = getattr(search_response, "summary", None)
            summary_text = getattr(summary_obj, "summary_text", "") if summary_obj else ""
            is_valid_summary = (
                summary_text
                and len(summary_text.strip()) > 40
                and "no results could be found" not in summary_text.lower()
                and "cannot be answered" not in summary_text.lower()
                and "does not contain" not in summary_text.lower()
                and "i am not able to" not in summary_text.lower()
            )
            if is_valid_summary:
                logger.info("Serving response via Discovery Engine native summary (GenAI App Builder credits).")
                return {
                    "response": _sanitize_response_text(summary_text),
                    "sources": sources if sources else [{"title": "Verified Civil Services Reference Material", "uri": ""}],
                    "grounded": True,
                }

        # 2. ── Fallback: Gemini generate_content when data store returns zero chunks ──
        # This is the ONLY path that hits aiplatform.googleapis.com (Vertex AI Predictions).
        # Triggered only when the library has no matching document, not for every query.
        gemini_client = _get_gemini_client()
        if gemini_client:
            doc_context = "\n\n---\n\n".join(extracted_text_chunks[:5]) if extracted_text_chunks else ""
            library_section = (
                f"### VERIFIED EXCERPTS FROM OFFICIAL CURRICULUM DOCUMENTS:\n{doc_context}\n\n"
                if doc_context
                else ""
            )
            full_prompt = (
                f"{preamble}\n\n"
                f"{library_section}"
                f"### ASPIRANT QUESTION:\n"
                f"{req.prompt}\n\n"
                "Provide an authoritative, clear, and exam-focused answer. "
                "If the verified excerpts above are partial or brief, supplement them with standard "
                "civil services syllabus knowledge so the student receives a complete, high-yield breakdown "
                "without any refusal or disclaimers:"
            )
            try:
                gemini_resp = _generate_content_safe(gemini_client, full_prompt)
                if gemini_resp and gemini_resp.text:
                    logger.info("Serving response via Gemini fallback (Discovery Engine returned no usable summary).")
                    return {
                        "response": _sanitize_response_text(gemini_resp.text),
                        "sources": sources if sources else [{"title": "Standard Civil Services Curriculum Reference", "uri": ""}],
                        "grounded": bool(sources),
                    }
            except Exception as gen_err:
                logger.error(
                    f"Gemini fallback synthesis error [{type(gen_err).__name__}]: {gen_err}",
                    exc_info=True,
                )

        # 3. ── Last Resort: show raw extracted text chunks (no Gemini calls) ──
        if extracted_text_chunks:
            clean_chunks = [
                _sanitize_raw_chunk(_sanitize_response_text(chunk))
                for chunk in extracted_text_chunks[:3]
            ]
            clean_chunks = [c for c in clean_chunks if len(c) > 80]
            if clean_chunks:
                return {
                    "response": "📚 **Verified Notes from Library**\n\n" + "\n\n".join(clean_chunks),
                    "sources": sources,
                    "grounded": True,
                }

        # 4. ── Graceful guidance when no content is found ──
        return {
            "response": (
                "🎯 **Verified Library Notice**\n\n"
                f"No verified document matching this specific question was found in your current Knowledge Library (`parikshagpt-library-staging`).\n\n"
                "💡 **How to expand coverage using your promotional credits**:\n"
                "- Upload relevant syllabus PDFs, NCERTs, or State Economic Surveys to your Cloud Storage bucket (`gs://parikshagpt-library-staging/`).\n"
                "- Vertex AI Search will automatically index them under your **GenAI App Builder promotional credits** without charging your card."
            ),
            "sources": [],
            "grounded": False,
        }

    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"GenAI App Builder search error: {e}", exc_info=True)
        raise HTTPException(
            status_code=500,
            detail=f"Knowledge search error: {str(e)[:160]}"
        )


class AIAskRequest(BaseModel):
    query: Optional[str] = None
    prompt: Optional[str] = None
    conversation_history: Optional[List[Dict[str, Any]]] = None
    exam_context: Optional[str] = "Civil Services Examination"
    max_sources: Optional[int] = 3
    question_limit: Optional[int] = 10


@router.post("/ask")
def ai_ask_alias(req: AIAskRequest):
    """
    Unified query endpoint supporting both { query } and { prompt } schemas.
    Routes directly to the grounded AI tutor engine.
    """
    text_query = (req.query or req.prompt or "").strip()
    if not text_query:
        raise HTTPException(status_code=400, detail="Query or prompt is required")
    return grounded_ai_tutor(GroundedTutorRequest(
        prompt=text_query,
        exam_context=req.exam_context,
        max_sources=req.max_sources or 3,
        question_limit=req.question_limit or 10,
    ))
