"""
Query Decomposition Service for ParikshaGPT.
Decomposes broad civil services exam topics into targeted search sub-queries
to ensure 100% comprehensive retrieval across all syllabus pillars.
"""
import json
import logging
import re
from typing import List, Dict, Any, Optional

logger = logging.getLogger(__name__)

DECOMPOSITION_PROMPT = """Analyze this civil services exam query: "{user_query}"

If it is a BROAD topic (religion, dynasty, empire, movement, era, broad concept, major exam theme):
Set is_broad to true and generate 5-8 concise keyword-focused library search sub-queries (3-7 words each) that together retrieve all essential syllabus dimensions from our verified textbooks.
Do NOT include filler words like 'for upsc' or 'for civil services'. Keep them like library index search queries.
Dimensions to cover:
1. origin, founder life events, symbols
2. core doctrines, philosophical tenets
3. sacred literature, texts, commentaries
4. all councils, venues, chairmen, patrons, results
5. major sects, sub-sects, evolution
6. architecture, stupas, chaityas, viharas, major shrines, royal patrons

If it is a NARROW topic (specific fort, person, single article, battle, date, or specific question):
Set is_broad to false and return only the original query.

Output ONLY valid JSON in this schema:
{{"is_broad": true, "sub_queries": ["subquery1", "subquery2", ...]}}"""


def decompose_query(user_query: str, client: Optional[Any] = None) -> Dict[str, Any]:
    """
    Analyzes user_query. If broad, breaks it down into 5-8 multi-aspect sub-queries.
    If narrow, returns the original query.
    """
    clean_query = user_query.strip()
    if not clean_query:
        return {"is_broad": False, "sub_queries": [clean_query]}

    # Quick heuristic bypass for obvious single-word lookups or direct questions
    # But allow major broad topics like "Buddhism", "Jainism", "Kakatiyas"
    if client is None:
        try:
            from routers.ai_layer import _get_gemini_client
            client = _get_gemini_client()
        except Exception:
            client = None

    if not client:
        return {"is_broad": False, "sub_queries": [clean_query]}

    try:
        from google.genai import types
        prompt = DECOMPOSITION_PROMPT.format(user_query=clean_query)
        config = types.GenerateContentConfig(
            temperature=0.0,
            max_output_tokens=350,
            thinking_config=types.ThinkingConfig(thinking_budget=0),
        )
        resp = client.models.generate_content(
            model="gemini-2.5-flash",
            contents=prompt,
            config=config,
        )
        if resp and resp.text:
            raw = resp.text.strip()
            # Extract JSON block
            m = re.search(r"```(?:json)?\s*(\{.*?\})\s*```", raw, re.DOTALL)
            json_str = m.group(1) if m else raw
            if not json_str.startswith("{"):
                start_idx = json_str.find("{")
                end_idx = json_str.rfind("}")
                if start_idx != -1 and end_idx != -1:
                    json_str = json_str[start_idx:end_idx+1]
            data = json.loads(json_str)
            is_broad = bool(data.get("is_broad", False))
            sub_queries = data.get("sub_queries", [])
            if isinstance(sub_queries, list) and sub_queries:
                clean_subs = [str(sq).strip() for sq in sub_queries if str(sq).strip()]
                if clean_subs:
                    logger.info(f"Query '{clean_query[:40]}' decomposed (is_broad={is_broad}) into {len(clean_subs)} sub-queries")
                    return {"is_broad": is_broad, "sub_queries": clean_subs}
    except Exception as e:
        logger.warning(f"Query decomposition failed, using original query: {e}")

    return {"is_broad": False, "sub_queries": [clean_query]}
