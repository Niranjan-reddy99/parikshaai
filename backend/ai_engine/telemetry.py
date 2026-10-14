"""
Structured Telemetry and Observability for ParikshaGPT AI Engine.
Provides request-level tracking without logging sensitive personal data.
"""
import time
import uuid
import logging
from typing import Optional, Dict, Any

logger = logging.getLogger("ai_engine.telemetry")


from ai_engine.costs import estimate_generation_cost

SESSION_QUERIES: list[Dict[str, Any]] = []


def get_recent_session_stats(limit: int = 10) -> Dict[str, Any]:
    """Returns aggregated token and cost stats for recent queries."""
    recent = SESSION_QUERIES[-limit:]
    total_in = sum(q.get("input_tokens", 0) for q in recent)
    total_out = sum(q.get("output_tokens", 0) for q in recent)
    priced = [q for q in recent if q.get("cost_inr") is not None]
    total_cost = sum(q["cost_inr"] for q in priced)
    return {
        "query_count": len(recent),
        "unpriced_query_count": len(recent) - len(priced),
        "cost_is_estimate": True,
        "cost_scope": "Generation only; excludes retrieval, embeddings, retries and other infrastructure.",
        "total_input_tokens": total_in,
        "total_output_tokens": total_out,
        "total_tokens": total_in + total_out,
        "total_cost_inr": round(total_cost, 4) if len(priced) == len(recent) else None,
        "priced_generation_subtotal_inr": round(total_cost, 4),
        "total_cost_paise": round(total_cost * 100, 2) if len(priced) == len(recent) else None,
        "avg_cost_per_query_inr": round(total_cost / len(priced), 4) if priced and len(priced) == len(recent) else None,
        "queries": recent,
    }


def reset_session_stats():
    """Resets the query session buffer."""
    SESSION_QUERIES.clear()


class RequestTelemetry:
    """Tracks latency, token counts, retrieval counts, and cache metrics per AI request."""

    def __init__(self, mode: str, original_question: str):
        self.request_id = str(uuid.uuid4())[:8]
        self.mode = mode
        self.original_question = original_question
        self.resolved_question = original_question
        self.retrieval_query = ""
        self.retrieval_count = 0
        self.selected_evidence_count = 0
        self.cache_hit = False
        self.model = "gemini-2.5-flash"
        self.input_tokens = 0
        self.output_tokens = 0
        self.retrieval_latency_ms = 0
        self.generation_latency_ms = 0
        self.total_latency_ms = 0
        self.cost_inr = 0.0
        self.error: Optional[str] = None
        self._start_time = time.time()

    def record_retrieval(self, query: str, candidate_count: int, selected_count: int, duration_ms: float):
        self.retrieval_query = query
        self.retrieval_count = candidate_count
        self.selected_evidence_count = selected_count
        self.retrieval_latency_ms = round(duration_ms, 2)

    def record_generation(self, model: str, duration_ms: float, in_tokens: int = 0, out_tokens: int = 0):
        self.model = model
        self.generation_latency_ms = round(duration_ms, 2)
        try:
            self.input_tokens = int(in_tokens)
        except (TypeError, ValueError):
            self.input_tokens = 0
        try:
            self.output_tokens = int(out_tokens)
        except (TypeError, ValueError):
            self.output_tokens = 0

        self.cost_inr = estimate_generation_cost(model, self.input_tokens, self.output_tokens).get("cost_inr")

    def finalize(self, error: Optional[str] = None) -> Dict[str, Any]:
        self.total_latency_ms = round((time.time() - self._start_time) * 1000, 2)
        if error:
            self.error = str(error)[:160]

        cost_val = self.cost_inr

        try:
            in_tok = int(self.input_tokens)
        except (TypeError, ValueError):
            in_tok = 0

        try:
            out_tok = int(self.output_tokens)
        except (TypeError, ValueError):
            out_tok = 0

        summary = {
            "request_id": self.request_id,
            "mode": self.mode,
            "question": self.original_question[:70],
            "resolved_question": self.resolved_question[:70],
            "cache_hit": self.cache_hit,
            "model": self.model,
            "input_tokens": in_tok,
            "output_tokens": out_tok,
            "total_tokens": in_tok + out_tok,
            "cost_inr": cost_val,
            "cost_paise": round(cost_val * 100, 2) if cost_val is not None else None,
            "cost_is_estimate": True,
            "retrieval_ms": self.retrieval_latency_ms,
            "gen_ms": self.generation_latency_ms,
            "total_ms": self.total_latency_ms,
            "error": self.error,
        }

        # Store in session query log
        SESSION_QUERIES.append(summary)
        if len(SESSION_QUERIES) > 100:
            SESSION_QUERIES.pop(0)

        # Prominent structured log entry for instant real-time cost observability
        logger.info(
            f"📊 [AI-CHATBOT] #{len(SESSION_QUERIES)} req={self.request_id} | "
            f"Query: \"{self.original_question[:45]}...\" | "
            f"Tokens: {in_tok} in + {out_tok} out = {in_tok + out_tok} total | "
            f"Generation estimate INR: {cost_val if cost_val is not None else 'unconfigured'} | "
            f"Cache: {'HIT' if self.cache_hit else 'MISS'} | Time: {self.total_latency_ms:.0f}ms"
        )
        return summary

