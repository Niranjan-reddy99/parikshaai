"""
AI Knowledge Layer Router — Modular Service
Integrates Gemini Enterprise Agent Platform (Vertex AI) and Google Cloud Discovery Engine (Vertex AI Search).
Grounded across the official Cloud Storage staging library (parikshagpt-library-staging).
"""
import os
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
DATA_STORE_ID = os.getenv("DISCOVERY_ENGINE_DATA_STORE_ID", "parikshagpt-library-staging")
ENGINE_ID = os.getenv("DISCOVERY_ENGINE_ENGINE_ID", "parikshagpt-knowledge-stag_1789050169025")
SERVING_CONFIG_ID = os.getenv("DISCOVERY_ENGINE_SERVING_CONFIG", "default_config")
GEMINI_MODEL = os.getenv("GEMINI_MODEL_NAME", "gemini-1.5-flash")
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


def _get_target_model() -> str:
    from ai_models import EXPLANATION_MODEL
    raw = (os.getenv("GEMINI_MODEL_NAME") or "").strip()
    if not raw or raw in {"gemini-1.5-flash", "default"}:
        return EXPLANATION_MODEL
    if raw.startswith("publishers/"):
        return raw
    return f"publishers/google/models/{raw}"


def _generate_with_gemini(prompt: str) -> str:
    configure_google_adc_from_env()
    project = _get_project_id()
    if not project:
        raise HTTPException(
            status_code=503,
            detail="GOOGLE_CLOUD_PROJECT environment variable is not configured."
        )

    try:
        from ai_models import get_genai_client
        client = get_genai_client()
        target_model = _get_target_model()
        response = client.models.generate_content(
            model=target_model,
            contents=prompt,
        )
        return response.text
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"GenAI generation error: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=f"AI Tutor generation error: {str(e)[:120]}")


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
    Direct AI Tutor interaction via Gemini on Vertex AI.
    Generates structured, pedagogical explanations for civil service aspirants.
    """
    # Build prompt with civil service context if provided
    system_instruction = (
        "You are ParikshaGPT AI Tutor, an expert mentor for UPSC, APPSC, and TSPSC aspirants. "
        "Provide clear, analytical, syllabus-aligned explanations. "
        "Highlight core concepts, elimination techniques, and standard references."
    )

    full_prompt = f"{system_instruction}\n\n"
    if req.context:
        full_prompt += f"Context / Question:\n{req.context}\n\n"
    full_prompt += f"Aspirant Request:\n{req.prompt}"

    response_text = _generate_with_gemini(full_prompt)
    return {"response": response_text}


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


@router.post("/grounded-tutor")
def grounded_ai_tutor(req: GroundedTutorRequest):
    """
    Retrieval-Augmented Tutor: Queries the Discovery Engine library for verified
    curriculum documents, then synthesizes a grounded answer via Gemini.
    """
    # 1. Retrieve relevant library context if Discovery Engine is reachable
    retrieved_context = ""
    sources = []
    configure_google_adc_from_env()
    project = _get_project_id()

    if project:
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
                    max_extractive_segment_count=5,
                ),
                summary_spec=discoveryengine.SearchRequest.ContentSearchSpec.SummarySpec(
                    summary_result_count=3,
                    include_citations=True,
                ),
            )

            search_request = discoveryengine.SearchRequest(
                serving_config=serving_config,
                query=req.prompt,
                page_size=req.max_sources,
                content_search_spec=content_search_spec,
            )
            search_response = client.search(search_request, timeout=10.0)

            # Include Discovery Engine generated summary if available
            summary_text = getattr(getattr(search_response, "summary", None), "summary_text", "")
            if summary_text:
                retrieved_context += f"\n[Official Reference Summary]\n{summary_text}\n"

            for item in search_response.results:
                doc_data = item.document
                derived_data = getattr(doc_data, "derived_struct_data", {})
                snippet_text = _extract_document_text(derived_data)
                plain_derived = _to_plain_obj(derived_data) or {}
                title = plain_derived.get("title", getattr(doc_data, "id", "Library Reference"))
                uri = plain_derived.get("link", "")

                if snippet_text:
                    retrieved_context += f"\n[Source Document: {title}]\n{snippet_text}\n"
                    sources.append({"title": title, "uri": uri})
                elif uri:
                    sources.append({"title": title, "uri": uri})
        except Exception as e:
            logger.warning(f"Grounding retrieval skipped due to search error: {e}")

    # 2. Synthesize response via Gemini
    grounding_instruction = (
        "You are ParikshaGPT AI Tutor — an elite exam strategy mentor for civil service aspirants (UPSC, APPSC, TSPSC).\n"
        "Format your answer to be EXAM-ORIENTED, SHORT, CRISP, AND HIGH-YIELD:\n"
        "1. Avoid conversational filler (e.g., 'Sure', 'Here is', 'Hope this helps'). Dive directly into the answer.\n"
        "2. Structure with clean visual sections:\n"
        "   - 🎯 **Key High-Yield Facts & Data**: Use short bullet points with bold numbers, percentages, dates, and names.\n"
        "   - 📊 **Concept Breakdown / Comparison Table**: Use a clean markdown table comparing key metrics (e.g., Current vs Constant prices, State vs All-India, 2024-25 vs 2025-26).\n"
        "   - ⚠️ **Examiner Traps / Common MCQ Pitfalls**: Highlight 2-3 critical distinctions (e.g., Current vs Constant prices, FRE vs PAE/PE, GSDP vs GSVA sectoral share).\n"
        "3. Ground all statistics and facts strictly in the verified references provided.\n"
        "   NOTE: In official reports like the 'Telangana Socio Economic Outlook 2026', the latest figures are the 2024-25 First Revised Estimates (FRE) and 2025-26 Provisional Advance Estimates (PAE). Treat these figures as the authoritative latest data for the 2026 Outlook. Do NOT claim the data is unavailable if 2024-25 FRE or 2025-26 PAE figures are present in the reference."
    )

    prompt = f"{grounding_instruction}\n\n"
    if req.exam_context:
        prompt += f"Target Exam Context: {req.exam_context}\n\n"
    if retrieved_context:
        prompt += f"Verified Library References:\n{retrieved_context}\n\n"
    prompt += f"Aspirant Question:\n{req.prompt}"

    response_text = _generate_with_gemini(prompt)
    return {
        "response": response_text,
        "sources": sources,
        "grounded": bool(sources),
    }
