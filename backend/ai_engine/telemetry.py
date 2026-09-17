"""
Structured Telemetry and Observability for ParikshaGPT AI Engine.
Provides request-level tracking without logging sensitive personal data.
"""
import time
import uuid
import logging
from typing import Optional, Dict, Any

logger = logging.getLogger("ai_engine.telemetry")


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
        self.input_tokens = in_tokens
        self.output_tokens = out_tokens

    def finalize(self, error: Optional[str] = None) -> Dict[str, Any]:
        self.total_latency_ms = round((time.time() - self._start_time) * 1000, 2)
        if error:
            self.error = str(error)[:160]

        summary = {
            "request_id": self.request_id,
            "mode": self.mode,
            "original_question": self.original_question[:60],
            "resolved_question": self.resolved_question[:60],
            "retrieval_query": self.retrieval_query[:60],
            "candidates": self.retrieval_count,
            "evidence_used": self.selected_evidence_count,
            "cache_hit": self.cache_hit,
            "model": self.model,
            "retrieval_ms": self.retrieval_latency_ms,
            "gen_ms": self.generation_latency_ms,
            "total_ms": self.total_latency_ms,
            "error": self.error,
        }

        # Structured log entry
        logger.info(
            f"[ai-telemetry] req={self.request_id} mode={self.mode} cache={self.cache_hit} "
            f"cands={self.retrieval_count} ev={self.selected_evidence_count} "
            f"ret_ms={self.retrieval_latency_ms} gen_ms={self.generation_latency_ms} total_ms={self.total_latency_ms}"
        )
        return summary
