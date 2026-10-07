"""
Vertex AI Search / Discovery Engine Retrieval Service for ParikshaGPT.
Responsible for:
1. Interacting with Google Cloud Discovery Engine SearchServiceClient
2. Retrieving extractive segments and high-relevance snippets from verified library documents
3. Extracting raw metadata (title, link, segments, page markers) for the Evidence Pack
"""
import os
import logging
from typing import List, Dict, Any, Optional

logger = logging.getLogger("ai_engine.retrieval")

# Retrieval targets must be supplied by the deployment environment. Hard-coded
# fallbacks can silently query the wrong commission or an obsolete corpus.
DATA_STORE_ID = os.getenv("DISCOVERY_ENGINE_DATA_STORE_ID", "")
ENGINE_ID = os.getenv("DISCOVERY_ENGINE_ENGINE_ID", "")
SERVING_CONFIG_ID = os.getenv("DISCOVERY_ENGINE_SERVING_CONFIG", "default_config")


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
    Extracts concise, non-redundant text segments from Discovery Engine derived struct data.
    Prioritizes rich extractive segments without duplicating snippets and answers.
    """
    derived_data = _to_plain_obj(derived_raw)
    if not isinstance(derived_data, dict):
        return ""

    import re
    parts: List[str] = []

    # 1. Extractive segments (richest surrounding context for documents/PDFs)
    segments = derived_data.get("extractive_segments", [])
    if isinstance(segments, list) and segments:
        for s in segments[:4]:  # Top 4 segments for complete section/page depth
            if isinstance(s, dict) and s.get("content"):
                c = s["content"].strip()
                if c and len(c) > 30 and c not in parts:
                    parts.append(c)
        if parts:
            # Segments provide complete surrounding context; return up to 3800 chars
            return "\n\n".join(parts)[:3800]

    # 2. Snippets fallback (if no extractive segments returned)
    snippets = derived_data.get("snippets", [])
    if isinstance(snippets, list) and snippets:
        for s in snippets[:2]:
            if isinstance(s, dict) and s.get("snippet"):
                clean = re.sub(r"</?[bi]>", "", s["snippet"]).strip()
                if clean and len(clean) > 30 and clean not in parts:
                    parts.append(clean)
        if parts:
            return "\n\n".join(parts)[:2600]

    # 3. Extractive answers fallback
    answers = derived_data.get("extractive_answers", [])
    if isinstance(answers, list) and answers:
        for a in answers[:1]:
            if isinstance(a, dict) and a.get("content"):
                c = a["content"].strip()
                if c and c not in parts:
                    parts.append(c)
        if parts:
            return "\n\n".join(parts)[:2600]

    # 4. Direct text fields fallback
    for field in ["snippet", "text", "content", "body"]:
        val = derived_data.get(field)
        if val and isinstance(val, str):
            return val.strip()[:2600]
    return ""


def classify_source_authority(title: str, uri: str = "") -> Dict[str, Any]:
    """Classifies document into Tier 1 (Official / State Reference), Tier 2 (Standard Academic), or Tier 3 (Supplementary)."""
    combined = f"{title} {uri}".lower()

    # Quick-revision and coaching compilations must not outrank primary sources.
    if any(k in combined for k in ["lucent", "pnr"]):
        return {"authority_tier": 3, "source_type": "supplementary", "edition_year": None}

    # Tier 1: Official / primary government documents and state references.
    if any(k in combined for k in [
        "socio economic outlook", "economic survey", "budget", "niti aayog",
        "constitution", "ministry", "official", "rbi", "gov.in",
        "telugu academy",
    ]):
        return {"authority_tier": 1, "source_type": "official", "edition_year": None}

    # Tier 2: Standard academic / civil-services canonical textbooks.
    if any(k in combined for k in [
        "ramesh singh", "ncert", "spectrum", "laxmikanth", "bipan chandra",
        "bipin chandra", "nitin singhania", "rajiv ahir", "modern india",
        "history of modern india", "telangana em", "ap history",
        "state reorganization",
    ]):
        return {"authority_tier": 2, "source_type": "standard_textbook", "edition_year": None}

    # Tier 3: Supplementary / unknown sources. Do not invent an edition year.
    return {"authority_tier": 3, "source_type": "supplementary", "edition_year": None}


class DiscoveryEngineRetrievalService:
    """Encapsulates all search and document retrieval interactions with Discovery Engine."""

    @staticmethod
    def search_library(
        query: str,
        page_size: int = 5,
        filter_expr: Optional[str] = None,
        timeout: float = 12.0
    ) -> List[Dict[str, Any]]:
        from ai_models import configure_google_adc_from_env
        configure_google_adc_from_env()

        project = (
            os.getenv("GOOGLE_CLOUD_PROJECT")
            or os.getenv("GOOGLE_CLOUD_PROJECT_ID")
        )
        location = os.getenv("DISCOVERY_ENGINE_LOCATION") or "global"
        data_store_id = os.getenv("DISCOVERY_ENGINE_DATA_STORE_ID", DATA_STORE_ID)
        engine_id = os.getenv("DISCOVERY_ENGINE_ENGINE_ID", ENGINE_ID)
        serving_config_id = os.getenv("DISCOVERY_ENGINE_SERVING_CONFIG", SERVING_CONFIG_ID)

        if not project:
            raise RuntimeError("GOOGLE_CLOUD_PROJECT is required for AI retrieval")
        if not engine_id and not data_store_id:
            raise RuntimeError(
                "DISCOVERY_ENGINE_ENGINE_ID or DISCOVERY_ENGINE_DATA_STORE_ID is required for AI retrieval"
            )

        try:
            from google.cloud import discoveryengine_v1 as discoveryengine
            from google.api_core.client_options import ClientOptions

            client_options = None
            if location != "global":
                client_options = ClientOptions(api_endpoint=f"{location}-discoveryengine.googleapis.com")

            client = discoveryengine.SearchServiceClient(client_options=client_options)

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

            # Fast extractive content spec for maximum evidence quality and low token footprint
            content_search_spec = discoveryengine.SearchRequest.ContentSearchSpec(
                snippet_spec=discoveryengine.SearchRequest.ContentSearchSpec.SnippetSpec(
                    return_snippet=True,
                ),
                extractive_content_spec=discoveryengine.SearchRequest.ContentSearchSpec.ExtractiveContentSpec(
                    max_extractive_answer_count=2,
                    max_extractive_segment_count=4,
                ),
            )

            search_request = discoveryengine.SearchRequest(
                serving_config=serving_config,
                query=query,
                page_size=page_size,
                filter=filter_expr or "",
                content_search_spec=content_search_spec,
            )

            response = client.search(search_request, timeout=timeout)

            results = []
            for rank, item in enumerate(getattr(response, "results", []), start=1):
                doc_data = item.document
                derived_data = getattr(doc_data, "derived_struct_data", {})
                snippet_text = _extract_document_text(derived_data)
                plain_derived = _to_plain_obj(derived_data) or {}
                title = plain_derived.get("title", getattr(doc_data, "id", "Reference Document"))
                uri = plain_derived.get("link", "")

                auth_info = classify_source_authority(title, uri)

                results.append({
                    "id": getattr(doc_data, "id", None),
                    "title": title,
                    "uri": uri,
                    "snippet": snippet_text,
                    "raw_derived": plain_derived,
                    # Preserve Discovery Engine's ordering instead of pretending
                    # every result has equal relevance.
                    "relevance": 1.0 / rank,
                    "search_rank": rank,
                    "authority_tier": auth_info["authority_tier"],
                    "source_type": auth_info["source_type"],
                    "edition_year": auth_info["edition_year"],
                })

            logger.info(f"Discovery Engine returned {len(results)} chunks for query: '{query[:40]}'")
            return results

        except Exception as e:
            logger.warning(f"Discovery Engine search warning: {e}")
            return []
