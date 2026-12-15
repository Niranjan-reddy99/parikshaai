"""
AI Knowledge Layer Router — Modular Service
Integrates Gemini Enterprise Agent Platform (Vertex AI) and Google Cloud Discovery Engine (Vertex AI Search).
Grounded across the official Cloud Storage staging library (parikshagpt-library-staging).
"""
import os
import re
import time
import logging
from typing import Annotated, Optional, List, Dict, Any
from pydantic import BaseModel, Field, StringConstraints, field_validator
from fastapi import APIRouter, HTTPException, Request, Depends
from ai_models import configure_google_adc_from_env
from auth import optional_user, verify_admin
from subscriptions import _get_subscription

logger = logging.getLogger("ai_layer")

from ai_engine.types import ContextResolutionResult, EvidencePack, EvidenceItem
from ai_engine.context_resolver import ContextResolver
from ai_engine.retrieval_service import DiscoveryEngineRetrievalService
from ai_engine.evidence_selector import EvidenceSelector
from ai_engine.grounding_prompt import GroundingPromptBuilder, sanitize_student_facing_output
from ai_engine.ai_cache import ContextSafeAICache, generate_context_safe_key
from ai_engine.question_retriever import DatabaseQuestionRetriever, extract_clean_topic, extract_search_terms
from ai_engine.telemetry import RequestTelemetry, get_recent_session_stats, reset_session_stats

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

# Size limits for Ask AI requests. The app sends a short topic and the last few chat turns;
# anything bigger is a script, so it is refused (text) or cut down (chat history).
_MAX_PROMPT_CHARS = 2000
_MAX_CONTEXT_CHARS = 2000
_MAX_SHORT_FIELD_CHARS = 100
_MAX_EXCLUDE_IDS = 2000
_MAX_HISTORY_TURNS = 10
_MAX_HISTORY_TURN_CHARS = 4000

# Modes a student may use. Everything else (explainer, notes, summary, ...) calls paid AI
# and is kept for the owner's accounts only.
_QUESTION_MODES = ("questions", "question", "practice", "mcq", "mcqs")


def _trim_history(value: Any) -> Optional[List[Dict[str, Any]]]:
    """Keep the last few chat turns, each with only role and a capped content string."""
    if value is None:
        return None
    if not isinstance(value, list):
        raise ValueError("conversation_history must be a list")
    trimmed: List[Dict[str, Any]] = []
    for turn in value[-_MAX_HISTORY_TURNS:]:
        if not isinstance(turn, dict):
            continue
        role = str(turn.get("role") or "")[:20]
        content = turn.get("content")
        content = content[:_MAX_HISTORY_TURN_CHARS] if isinstance(content, str) else ""
        trimmed.append({"role": role, "content": content})
    return trimmed


class AITutorRequest(BaseModel):
    prompt: str = Field(..., max_length=_MAX_PROMPT_CHARS, description="Aspirant query or question explanation request")
    context: Optional[str] = Field(None, max_length=_MAX_CONTEXT_CHARS, description="Optional PYQ question text or syllabus context")
    question_id: Optional[str] = Field(None, max_length=_MAX_SHORT_FIELD_CHARS, description="Optional question identifier for context")


class KnowledgeSearchRequest(BaseModel):
    query: str = Field(..., description="Search query across verified library documents")
    page_size: int = Field(5, ge=1, le=20, description="Max number of search results to return")
    filter: Optional[str] = Field(None, description="Optional Discovery Engine filter expression")


class GroundedTutorRequest(BaseModel):
    prompt: str = Field(..., max_length=_MAX_PROMPT_CHARS, description="Question or concept to explain")
    exam_context: Optional[str] = Field(None, max_length=_MAX_CONTEXT_CHARS, description="E.g., UPSC Prelims, APPSC Group I")
    max_sources: int = Field(3, ge=1, le=5, description="Number of library sources to ground with")
    question_limit: Optional[int] = Field(5, ge=1, le=50, description="Max questions to retrieve")
    exclude_ids: Optional[List[Annotated[str, StringConstraints(max_length=_MAX_SHORT_FIELD_CHARS)]]] = Field(
        None, max_length=_MAX_EXCLUDE_IDS, description="Question IDs to exclude for pagination"
    )
    mode: Optional[str] = Field("questions", max_length=_MAX_SHORT_FIELD_CHARS, description="'questions' for students; 'explainer' (paid AI) is owner-only")
    commission: Optional[str] = Field(None, max_length=_MAX_SHORT_FIELD_CHARS, description="Target commission: 'UPSC', 'TSPSC', 'APPSC'")
    conversation_history: Optional[List[Dict[str, Any]]] = Field(None, description="Recent conversation turns")

    @field_validator("conversation_history", mode="before")
    @classmethod
    def _trim_conversation_history(cls, value: Any) -> Optional[List[Dict[str, Any]]]:
        return _trim_history(value)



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
    """Strips leaked internal PDF filenames, private author/publisher tags, citation brackets, and stray mains sections."""
    if not text:
        return ""
    # Strip any accidental mains questions generated by LLM
    text = re.split(r'\n(?:\d+\.\s*)?(?:📝|🔮)?\s*\*\*Likely Mains Question', text, flags=re.IGNORECASE)[0]
    # Strip PNR or publisher names
    cleaned = re.sub(r'PNR\s*(Publications|Publishers|Publication)?', 'Verified Reference', text, flags=re.IGNORECASE)
    cleaned = re.sub(r'[\w\-.]+\.pdf', 'Verified Reference Notes', cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(r'gs://[^\s)\]]+', 'Verified Reference Material', cleaned)
    # Strip citation bracket numbers like [1], [2], [1, 2], [1, 2, 3], etc.
    cleaned = re.sub(r'\s*\[\s*\d+(?:\s*,\s*\d+)*\s*\]', '', cleaned)
    # Strip parenthesized citation numbers like (1), (1, 2) when standing alone after facts
    cleaned = re.sub(r'(?<=[a-zA-Z0-9.,;:])\s*\(\s*\d+(?:\s*,\s*\d+)*\s*\)', '', cleaned)
    # Collapse double spaces caused by stripped citations
    cleaned = re.sub(r' +', ' ', cleaned)
    return cleaned.strip()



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


def _generate_content_safe(client, contents: str, model_override: Optional[str] = None, max_tokens_override: Optional[int] = None):
    """
    Safely invokes Gemini content generation.
    If the requested model returns 404 (model not found / deprecated in project),
    automatically falls back to gemini-2.5-flash.
    Cuts token costs by ~10x by disabling hidden thinking tokens and capping output length.
    """
    target = model_override or _get_gemini_model_name()
    from google.genai import types

    thinking_budget = int(os.getenv("CHATBOT_THINKING_BUDGET", "0"))
    max_tokens = max_tokens_override or int(os.getenv("CHATBOT_MAX_OUTPUT_TOKENS", "4096"))
    config = types.GenerateContentConfig(
        thinking_config=types.ThinkingConfig(thinking_budget=thinking_budget),
        max_output_tokens=max_tokens,
        temperature=0.7,
    )
    try:
        return client.models.generate_content(
            model=target,
            contents=contents,
            config=config,
        )
    except Exception as first_err:
        err_msg = str(first_err).lower()
        if target != "gemini-2.5-flash" and ("404" in str(first_err) or "not found" in err_msg or "not have access" in err_msg):
            logger.warning(f"Model {target} failed with 404, falling back to gemini-2.5-flash: {first_err}")
            return client.models.generate_content(
                model="gemini-2.5-flash",
                contents=contents,
                config=config,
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

@router.get("/status", dependencies=[Depends(verify_admin)])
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
def ai_tutor(
    req: AITutorRequest,
    request: Request = None,
    user: dict = Depends(optional_user),
):
    """
    AI Tutor interaction grounded via Vertex AI Search (GenAI App Builder).
    Consumes GenAI App Builder trial credits rather than billing general platform foundation models.
    """
    grounded_req = GroundedTutorRequest(
        prompt=req.prompt,
        exam_context=req.context,
        max_sources=3,
    )
    # Pass the caller through so the Premium check sees who is asking.
    result = grounded_ai_tutor(grounded_req, request=request, user=user)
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


@router.post("/search", dependencies=[Depends(verify_admin)])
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
COMMON_TOPIC_PRESETS = [
    (["indus", "harapp", "lothal", "kalibangan", "dholavira", "banawali", "banwali", "chanhudaro"], ["%indus valley%", "%harapp%", "%lothal%", "%kalibangan%"]),
    (["maurya", "ashoka", "bindusara", "kautilya", "chanakya"], ["%maurya%", "%ashoka%"]),
    (["gupta", "samudragupta", "skandagupta", "chandragupta ii", "vikramaditya"], ["%gupta%"]),
    (["buddh", "hinayana", "mahayana", "tripitaka", "dhamma"], ["%buddh%"]),
    (["jain", "mahavir", "tirthankar", "digambara", "svetambara"], ["%jain%"]),
    (["satavahana", "gautamiputra"], ["%satavahana%"]),
    (["kakatiya", "rudrama", "prataparudra"], ["%kakatiya%"]),
    (["mughal", "akbar", "babur", "shah jahan", "aurangzeb"], ["%mughal%", "%akbar%"]),
    (["delhi sultanate", "alauddin", "balban", "tughlaq", "khilji"], ["%sultanate%", "%alauddin%", "%tughlaq%"]),
    (["fundamental right", "article 21", "article 19", "article 32"], ["%fundamental right%"]),
    (["directive principle", "dpsp"], ["%directive principle%"]),
    (["preamble"], ["%preamble%"]),
    (["president", "election of president"], ["%president%"]),
    (["governor", "ordinance"], ["%governor%"]),
    (["supreme court", "high court", "judiciary", "judicial review"], ["%supreme court%", "%judicial%"]),
    (["panchayat", "73rd amendment", "74th amendment", "municipality"], ["%panchayat%"]),
    (["inflation", "cpi", "wpi"], ["%inflation%"]),
    (["monetary policy", "repo rate", "cash reserve ratio", "crr", "slr"], ["%monetary policy%", "%repo%"]),
    (["fiscal deficit", "frbm", "budget"], ["%fiscal deficit%", "%budget%"]),
]


def _fetch_topic_questions_from_db(prompt: str, limit: int = 2) -> List[Dict[str, Any]]:
    """
    Intelligently retrieves 1-2 real, verified Prelims exam questions from the Supabase
    database matching the conceptual topic or query (e.g. Indus Valley, Mauryan, Gupta, Preamble).
    """
    client = _get_supabase_client()
    if not client:
        return []

    cols = "id, question_text, option_a, option_b, option_c, option_d, correct_answer, subject, topic, concept, exam_name, exam_year, examiner_trap, why_asked"
    lower = prompt.lower()
    search_terms = []

    # 1. Check curated subject triggers
    for triggers, queries in COMMON_TOPIC_PRESETS:
        if any(trig in lower for trig in triggers):
            search_terms.extend(queries)
            break

    # 2. Extract meaningful bigrams and nouns from the query
    words = [
        w for w in re.sub(r"[^a-zA-Z0-9\s]", " ", lower).split()
        if w not in {"tell", "me", "about", "what", "is", "the", "are", "notes", "on", "kingdom", "empire", "period", "for", "upsc", "cse", "appsc", "tspsc", "sites", "site"}
        and len(w) > 3
    ]
    if len(words) >= 2:
        search_terms.append(f"%{words[0]} {words[1]}%")
    for w in words[:3]:
        if w != "indus":
            search_terms.append(f"%{w}%")
        else:
            search_terms.append("%indus valley%")

    results = []
    seen = set()
    for term in search_terms:
        if len(results) >= limit:
            break
        try:
            resp = client.table("questions").select(cols).ilike("question_text", term).limit(limit - len(results)).execute()
            for r in (resp.data or []):
                qid = r.get("id")
                q_text = r.get("question_text", "")
                # Guard: ensure 'indus' query does not falsely match 'industry'
                if "indus" in term and "indus valley" not in q_text.lower() and "harapp" not in q_text.lower():
                    continue
                if qid and qid not in seen and len(q_text) > 25:
                    seen.add(qid)
                    results.append(r)
                    if len(results) >= limit:
                        break
        except Exception as e:
            logger.warning(f"Question DB search warning for term '{term}': {e}")

    # Fallback: search topic field if question_text yielded nothing
    if not results and words:
        for w in words[:2]:
            if len(results) >= limit:
                break
            try:
                resp = client.table("questions").select(cols).ilike("topic", f"%{w}%").limit(limit - len(results)).execute()
                for r in (resp.data or []):
                    qid = r.get("id")
                    if qid and qid not in seen:
                        seen.add(qid)
                        results.append(r)
                        if len(results) >= limit:
                            break
            except Exception:
                pass

    return results


def _format_db_questions_markdown(questions: List[Dict[str, Any]]) -> str:
    """Renders database exam questions into clean, high-yield civil services revision blocks."""
    if not questions:
        return ""

    lines = [
        "5. 🎯 **Relevant Prelims Questions from Question Bank**\n"
    ]

    for i, q in enumerate(questions, 1):
        name = q.get("exam_name") or "Official Civil Services Exam"
        year = q.get("exam_year") or ""
        exam_tag = f"[{name} {year}]".strip()
        raw_text = (q.get("question_text") or q.get("question") or "").strip()

        # Format match-the-following tables cleanly if __MATCH__: structure is embedded
        from ai_engine.question_retriever import format_match_question_markdown
        raw_text = format_match_question_markdown(raw_text)

        lines.append(f"### 🎯 Exam Question {i}: {exam_tag}")
        lines.append(f"{raw_text}\n")

        opts = []
        for opt_key in ["a", "b", "c", "d"]:
            val = q.get(f"option_{opt_key}")
            if val:
                opts.append(f"* **({opt_key.upper()})** {str(val).strip()}")
        if opts:
            lines.append("\n".join(opts))
            lines.append("")

        ans = q.get("correct_answer")
        if ans:
            lines.append(f"✅ **Correct Answer:** Option {str(ans).strip()}")

        expl = q.get("examiner_trap") or q.get("why_asked") or q.get("concept")
        if expl and len(str(expl).strip()) > 5:
            lines.append(f"💡 *Key Takeaway & Trap:* {str(expl).strip()[:260]}")

        lines.append("\n---\n")

    return "\n".join(lines).strip()


def _is_owner(user: Optional[dict]) -> bool:
    if not user:
        return False
    admin_emails = {e.strip().lower() for e in os.getenv("ADMIN_EMAILS", "").split(",") if e.strip()}
    return (user.get("email") or "").strip().lower() in admin_emails


def _verify_premium_access(request: Optional[Request], user: dict) -> None:
    if os.getenv("FORCE_PREMIUM", "").lower() in ("1", "true", "yes"):
        return
    client_host = getattr(getattr(request, "client", None), "host", "") if request else ""
    if client_host in ("127.0.0.1", "localhost") and not user:
        return
    if not user or not user.get("uid"):
        raise HTTPException(
            status_code=401,
            detail="Please sign in to access Pariksha AI Question Copilot.",
        )
    if _is_owner(user):
        return
    sub = _get_subscription(user["uid"])
    if not sub.get("is_premium"):
        raise HTTPException(
            status_code=403,
            detail="AI Question Mode is an exclusive feature for Pariksha Premium members. Please upgrade your subscription to access.",
        )


@router.post("/grounded-tutor")
def grounded_ai_tutor(
    req: GroundedTutorRequest,
    request: Request = None,
    user: dict = Depends(optional_user),
):
    """
    Modular Retrieval-Augmented Tutor:
    1. Question Mode: Hard guarantee that Supabase question bank is queried first.
       If suitable questions exist, returns them directly with ZERO Gemini calls.
    2. Explainer Mode (owner accounts only; student requests always use Question Mode):
       - ContextResolver resolves pronouns ('it', 'this', 'that') using conversation_history.
       - Context-safe caching checks for previously generated answers.
       - DiscoveryEngineRetrievalService retrieves extractive evidence.
       - EvidenceSelector builds internal EvidencePack (deduplicated & adaptive).
       - GroundingPromptBuilder enforces strict Grounding Contract (accuracy > exhaustiveness).
       - Gemini 2.5 Flash synthesizes clean, grounded civil services revision notes.
       - Strictly NO visible citations, bracket numbers, or internal metadata to students.
    """
    _verify_premium_access(request, user)

    raw_prompt = req.prompt.strip()
    history = req.conversation_history or []
    mode = (getattr(req, "mode", None) or "questions").lower().strip()
    if mode not in _QUESTION_MODES and not _is_owner(user):
        # Ask AI only shows question-bank questions to students. Other modes call paid AI,
        # and the app never sends them, so a student request is answered in questions mode.
        mode = "questions"

    telemetry = RequestTelemetry(mode=mode, original_question=raw_prompt)

    # 1. Resolve conversation context, pronouns, and intent
    ctx_res = ContextResolver.resolve_context(raw_prompt, history)
    telemetry.resolved_question = ctx_res.resolved_question

    is_questions_mode = mode in _QUESTION_MODES
    is_explainer_mode = mode in ["explainer", "notes", "summary", "context", "explain"]
    is_practice_req = ctx_res.intent == "practice_question" or _is_practice_question_request(raw_prompt)[0]

    # Google Cloud Project is only required if Discovery Engine search / explainer mode is needed
    if not is_questions_mode and not (is_practice_req and not is_explainer_mode):
        project = _get_project_id()
        if not project:
            raise HTTPException(
                status_code=503,
                detail="GOOGLE_CLOUD_PROJECT environment variable is not configured."
            )

    target_limit = getattr(req, "question_limit", None) or 5
    exclude_ids = list(getattr(req, "exclude_ids", None) or [])
    start_index = len(exclude_ids) + 1

    # Detect if this prompt is a pagination continuation (e.g. 'more questions', 'give me more')
    is_continuation_query = bool(re.search(
        r"\b(more|another|next|extra)\s+questions?\b|\b(give|show)\s+(me\s+)?(much\s+)?more\b",
        raw_prompt.lower()
    ))

    # ── 1. QUESTION MODE (DB-First HARD GUARANTEE) ──
    if is_questions_mode or (is_practice_req and not is_explainer_mode):
        query_topic = ctx_res.resolved_question
        # If user asked a continuation like "more questions" and resolved_question is just noise or empty terms:
        if not extract_search_terms(query_topic) and ctx_res.topic:
            query_topic = ctx_res.topic

        clean_topic_title = extract_clean_topic(ctx_res.topic or query_topic)

        # Query limit + 1 to determine has_more with 100% precision
        db_questions_raw = DatabaseQuestionRetriever.search_questions(
            query_topic,
            limit=target_limit + 1,
            exclude_ids=exclude_ids,
            commission=getattr(req, "commission", None)
        )
        if not db_questions_raw and ctx_res.topic and ctx_res.topic != query_topic:
            db_questions_raw = DatabaseQuestionRetriever.search_questions(
                ctx_res.topic,
                limit=target_limit + 1,
                exclude_ids=exclude_ids,
                commission=getattr(req, "commission", None)
            )
        if not db_questions_raw and not exclude_ids and not is_continuation_query:
            # Secondary fallback to legacy presets if needed
            db_questions_raw = _fetch_topic_questions_from_db(query_topic, limit=target_limit + 1)

        has_more = len(db_questions_raw) > target_limit
        db_questions = db_questions_raw[:target_limit]

        if db_questions:
            # HARD GUARANTEE: GEMINI IS NOT CALLED!
            formatted_md = DatabaseQuestionRetriever.format_questions_markdown(
                clean_topic_title,
                db_questions,
                start_index=start_index
            )
            telemetry.finalize()
            return {
                "response": sanitize_student_facing_output(formatted_md),
                "sources": [],  # Strictly no visible citations
                "grounded": True,
                "questions_count": len(db_questions),
                "questions": db_questions,
                "has_more": has_more,
                "topic": clean_topic_title,
            }
        else:
            telemetry.finalize()
            # If exclude_ids was provided or this was a continuation request,
            # clearly report that all questions for this topic have been exhausted:
            # "No more" is only true if the topic had questions to begin with. The app sends
            # the IDs of every question already shown in the chat, so a new topic with no
            # questions at all would otherwise get "all questions have been loaded".
            topic_has_questions = False
            if (exclude_ids or is_continuation_query) and extract_search_terms(query_topic):
                try:
                    topic_has_questions = bool(DatabaseQuestionRetriever.search_questions(
                        query_topic,
                        limit=1,
                        exclude_ids=[],
                        commission=getattr(req, "commission", None),
                    ))
                except Exception as e:
                    logger.warning(f"Topic check failed: {e}")
                    topic_has_questions = True
            if topic_has_questions:
                return {
                    "response": (
                        f"### ✓ No more questions on this topic\n\n"
                        f"All available official civil services questions on **{clean_topic_title}** have been loaded from the question bank.\n\n"
                        f"*Try practicing another topic.*"
                    ),
                    "sources": [],
                    "grounded": True,
                    "questions_count": 0,
                    "questions": [],
                    "has_more": False,
                    "topic": clean_topic_title,
                }
            elif not extract_search_terms(query_topic) and not ctx_res.context_used:
                guide_msg = (
                    "🎯 **Which topic would you like to practice?**\n\n"
                    "Please specify a syllabus topic to retrieve verified civil services questions from our official question bank.\n\n"
                    "**Popular High-Yield Areas:**\n"
                    "* 🏛️ **History:** Buddhism & Jainism, Indus Valley Civilization, 1857 Revolt, Mauryan Empire\n"
                    "* 📜 **Polity:** Fundamental Rights, Preamble, Directive Principles, Writs & Judiciary\n"
                    "* 📈 **Economy:** Inflation & Monetary Policy, Fiscal Deficit, Banking System\n"
                    "* 🌍 **Geography:** Monsoons & Climate, River Systems, Soils & Agriculture\n\n"
                    "*Tip:* Type **\"questions on Buddhism\"** or **\"practice Fundamental Rights\"**."
                )
                return {
                    "response": guide_msg,
                    "sources": [],
                    "grounded": True,
                    "questions_count": 0,
                    "questions": [],
                    "has_more": False,
                    "topic": "Civil Services Practice",
                }
            else:
                # No AI fallback: Ask AI only ever shows real questions from the question bank.
                return {
                    "response": (
                        f"### No questions found on **{clean_topic_title}**\n\n"
                        f"Ask AI shows real previous-year exam questions from our question bank, "
                        f"and we don't have any on this topic yet.\n\n"
                        f"*Try a syllabus topic such as \"Fundamental Rights\", \"Monsoons\" or \"Inflation\".*"
                    ),
                    "sources": [],
                    "grounded": False,
                    "questions_count": 0,
                    "questions": [],
                    "has_more": False,
                    "topic": clean_topic_title,
                }

    # ── 2. EXPLAINER MODE (Grounding with Discovery Engine & Strict Grounding Contract) ──
    # Step 1: Check Context-Safe Cache (includes commission to isolate state materials)
    comm_val = getattr(req, "commission", None)
    cache_comm_prefix = f"[{comm_val.upper()}]" if comm_val else "[ALL]"
    cache_key = generate_context_safe_key(f"{mode}:{cache_comm_prefix}", ctx_res.resolved_question, ctx_res.topic, ctx_res.context_used)
    cached_payload = ContextSafeAICache.get(cache_key)
    if cached_payload:
        telemetry.cache_hit = True
        telemetry.finalize()
        return cached_payload

    # Step 2A: Search Discovery Engine for verified curriculum evidence with commission partitioning
    t_ret0 = time.time()
    # Note: Unstructured GCS PDFs in Discovery Engine do not have custom 'commission' fields,
    # so filter_expr must remain None to prevent 400 Invalid filter syntax errors.
    filter_expr = None

    raw_results = DiscoveryEngineRetrievalService.search_library(
        query=ctx_res.retrieval_query,
        page_size=req.max_sources or 5,
        filter_expr=filter_expr,
        timeout=10.0,
    )
    ret_duration_ms = (time.time() - t_ret0) * 1000

    # Step 2B: Build adaptive EvidencePack
    evidence_pack = EvidenceSelector.build_evidence_pack(ctx_res, raw_results)
    telemetry.record_retrieval(
        query=ctx_res.retrieval_query,
        candidate_count=len(raw_results),
        selected_count=len(evidence_pack.items),
        duration_ms=ret_duration_ms,
    )

    # Step 2C: Build Grounded Prompt with Commission Syllabus Directives
    grounded_prompt = GroundingPromptBuilder.build_explainer_prompt(evidence_pack, req.exam_context, comm_val)

    # Step 2D: Generate Grounded Answer with Gemini 2.5 Flash
    gemini_client = _get_gemini_client()
    if gemini_client:
        t_gen0 = time.time()
        try:
            gemini_resp = _generate_content_safe(gemini_client, grounded_prompt, max_tokens_override=4096)
            gen_duration_ms = (time.time() - t_gen0) * 1000
            if gemini_resp and gemini_resp.text:
                in_tok = getattr(getattr(gemini_resp, "usage_metadata", None), "prompt_token_count", 0) or 0
                out_tok = getattr(getattr(gemini_resp, "usage_metadata", None), "candidates_token_count", 0) or 0
                telemetry.record_generation(
                    model=_get_gemini_model_name(),
                    duration_ms=gen_duration_ms,
                    in_tokens=in_tok,
                    out_tokens=out_tok,
                )
                clean_text = sanitize_student_facing_output(gemini_resp.text)
                payload = {
                    "response": clean_text,
                    "sources": [],  # Strictly no visible citations/sources
                    "grounded": bool(evidence_pack.items),
                    "questions": [],
                    "questions_count": 0,
                    "usage": {
                        "prompt_tokens": in_tok,
                        "completion_tokens": out_tok,
                        "total_tokens": in_tok + out_tok,
                        "cost_inr": telemetry.cost_inr,
                        "cost_paise": round(telemetry.cost_inr * 100, 2),
                    },
                }
                ContextSafeAICache.set(cache_key, payload)
                telemetry.finalize()
                return payload
        except Exception as gen_err:
            logger.warning(f"Gemini generation error: {gen_err}", exc_info=True)

    # Fallback if Gemini unavailable: render cleanest raw evidence chunks
    if evidence_pack.items:
        clean_chunks = [item.text for item in evidence_pack.items[:3] if len(item.text) > 50]
        if clean_chunks:
            fallback_text = "📌 **Curriculum Notes**\n\n" + "\n\n".join(clean_chunks)
            payload = {
                "response": sanitize_student_facing_output(fallback_text),
                "sources": [],
                "grounded": True,
                "questions": [],
                "questions_count": 0,
            }
            telemetry.finalize(error="Gemini unavailable, served raw evidence")
            return payload

    telemetry.finalize(error="No content found")
    return {
        "response": (
            "📌 **Curriculum Notice**\n\n"
            "This topic could not be verified in the authoritative curriculum library. "
            "Please refine your inquiry or ask about a standard Civil Services syllabus topic."
        ),
        "sources": [],
        "grounded": False,
        "questions": [],
        "questions_count": 0,
    }


class AIAskRequest(BaseModel):
    # Same limits as GroundedTutorRequest, so a bad request gets a 422 here instead of
    # failing later when the inner request is built.
    query: Optional[str] = Field(None, max_length=_MAX_PROMPT_CHARS)
    prompt: Optional[str] = Field(None, max_length=_MAX_PROMPT_CHARS)
    conversation_history: Optional[List[Dict[str, Any]]] = None
    exam_context: Optional[str] = Field("Civil Services Examination", max_length=_MAX_CONTEXT_CHARS)
    max_sources: Optional[int] = Field(3, ge=1, le=5)
    question_limit: Optional[int] = Field(5, ge=1, le=50)
    exclude_ids: Optional[List[Annotated[str, StringConstraints(max_length=_MAX_SHORT_FIELD_CHARS)]]] = Field(
        None, max_length=_MAX_EXCLUDE_IDS
    )
    mode: Optional[str] = Field("questions", max_length=_MAX_SHORT_FIELD_CHARS)
    commission: Optional[str] = Field(None, max_length=_MAX_SHORT_FIELD_CHARS)

    @field_validator("conversation_history", mode="before")
    @classmethod
    def _trim_conversation_history(cls, value: Any) -> Optional[List[Dict[str, Any]]]:
        return _trim_history(value)


@router.post("/ask")
def ai_ask_alias(
    req: AIAskRequest,
    request: Request = None,
    user: dict = Depends(optional_user),
):
    """
    Unified query endpoint supporting both { query } and { prompt } schemas.
    Preserves conversation_history and routes to the modular AI engine.
    """
    text_query = (req.query or req.prompt or "").strip()
    if not text_query:
        raise HTTPException(status_code=400, detail="Query or prompt is required")
    return grounded_ai_tutor(
        GroundedTutorRequest(
            prompt=text_query,
            exam_context=req.exam_context,
            commission=req.commission,
            max_sources=req.max_sources or 3,
            question_limit=req.question_limit or 5,
            exclude_ids=req.exclude_ids or [],
            mode=req.mode or "questions",
            conversation_history=req.conversation_history or [],
        ),
        request=request,
        user=user,
    )


@router.get("/telemetry-stats", dependencies=[Depends(verify_admin)])
def get_telemetry_stats(limit: int = 10):
    """Returns real-time token counts, latency, and estimated cost in INR for recent queries."""
    return get_recent_session_stats(limit=limit)


@router.post("/telemetry-reset", dependencies=[Depends(verify_admin)])
def reset_telemetry_stats_endpoint():
    """Resets the query session buffer."""
    reset_session_stats()
    return {"status": "ok", "message": "Session stats reset"}


