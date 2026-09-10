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


# ── Helper: Vertex AI Model Loader ──────────────────────────────────────────

_vertex_initialized = False

def _get_generative_model(model_name: Optional[str] = None):
    global _vertex_initialized
    configure_google_adc_from_env()
    project = _get_project_id()
    if not project:
        raise HTTPException(
            status_code=503,
            detail="GOOGLE_CLOUD_PROJECT environment variable is not configured."
        )

    try:
        import vertexai
        from vertexai.generative_models import GenerativeModel

        if not _vertex_initialized:
            location = os.getenv("VERTEX_AI_LOCATION", VERTEX_LOCATION)
            vertexai.init(project=project, location=location)
            _vertex_initialized = True

        target_model = model_name or os.getenv("GEMINI_MODEL_NAME", GEMINI_MODEL)
        return GenerativeModel(target_model)
    except Exception as e:
        logger.error(f"Vertex AI initialization error: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="AI Tutor service unavailable.")


# ── Endpoints ────────────────────────────────────────────────────────────────

@router.get("/status")
def get_ai_layer_status():
    """
    Health and configuration status for the AI Knowledge Layer.
    Does not expose sensitive credentials.
    """
    project = _get_project_id()
    return {
        "status": "healthy",
        "service": "AI Knowledge Layer",
        "project_configured": bool(project),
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
    try:
        model = _get_generative_model()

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

        response = model.generate_content(full_prompt)
        return {"response": response.text}
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"AI Tutor generation error: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="AI Tutor service unavailable.")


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

        client = discoveryengine.SearchServiceClient()
        location = os.getenv("GOOGLE_CLOUD_LOCATION", LOCATION)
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

        search_request = discoveryengine.SearchRequest(
            serving_config=serving_config,
            query=req.query,
            page_size=req.page_size,
            filter=req.filter or "",
        )

        response = client.search(search_request)

        results = []
        for item in response.results:
            doc_data = item.document
            derived_data = getattr(doc_data, "derived_struct_data", {})
            snippets = derived_data.get("snippets", [])
            snippet_text = snippets[0].get("snippet", "") if snippets else ""
            title = derived_data.get("title", getattr(doc_data, "id", "Document"))
            uri = derived_data.get("link", "")

            results.append({
                "id": getattr(doc_data, "id", None),
                "title": title,
                "uri": uri,
                "snippet": snippet_text,
            })

        return {
            "query": req.query,
            "data_store_id": data_store_id,
            "total_results": len(results),
            "results": results,
        }
    except Exception as e:
        logger.error(f"Discovery Engine search error: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="Knowledge search service unavailable.")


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

            client = discoveryengine.SearchServiceClient()
            location = os.getenv("GOOGLE_CLOUD_LOCATION", LOCATION)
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

            search_request = discoveryengine.SearchRequest(
                serving_config=serving_config,
                query=req.prompt,
                page_size=req.max_sources,
            )
            search_response = client.search(search_request)

            for item in search_response.results:
                doc_data = item.document
                derived_data = getattr(doc_data, "derived_struct_data", {})
                snippets = derived_data.get("snippets", [])
                snippet_text = snippets[0].get("snippet", "") if snippets else ""
                title = derived_data.get("title", getattr(doc_data, "id", "Library Reference"))
                uri = derived_data.get("link", "")

                if snippet_text:
                    retrieved_context += f"\n[Source: {title}]\n{snippet_text}\n"
                    sources.append({"title": title, "uri": uri})
        except Exception as e:
            logger.warning(f"Grounding retrieval skipped due to search error: {e}")

    # 2. Synthesize response via Gemini
    try:
        model = _get_generative_model()

        grounding_instruction = (
            "You are ParikshaGPT AI Tutor — an elite exam strategy mentor for civil service aspirants (UPSC, APPSC, TSPSC).\n"
            "Format your answer to be EXAM-ORIENTED, SHORT, CRISP, AND HIGH-YIELD:\n"
            "1. Avoid any conversational filler (e.g., 'Sure', 'Here is', 'Hope this helps'). Dive directly into the answer.\n"
            "2. Structure with clean visual sections:\n"
            "   - 🎯 **Key High-Yield Facts & Data**: Use short bullet points with bold numbers, dates, and names.\n"
            "   - 📊 **Concept Breakdown / Model / Timeline**: Use concise tables or structured steps where relevant.\n"
            "   - ⚠️ **Examiner Traps / Common MCQ Pitfalls**: Highlight 1-2 critical distinctions often tested in Prelims/Mains.\n"
            "3. Ground all statistics and facts strictly in the verified references provided."
        )

        prompt = f"{grounding_instruction}\n\n"
        if req.exam_context:
            prompt += f"Target Exam Context: {req.exam_context}\n\n"
        if retrieved_context:
            prompt += f"Verified Library References:\n{retrieved_context}\n\n"
        prompt += f"Aspirant Question:\n{req.prompt}"

        response = model.generate_content(prompt)
        return {
            "response": response.text,
            "sources": sources,
            "grounded": bool(sources),
        }
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Grounded tutor generation error: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="AI Tutor service unavailable.")
