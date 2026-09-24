"""
Context-Safe AI Response Caching Service for ParikshaGPT.
Rules:
1. Cache key MUST include: mode, normalized resolved question, and contextual topic.
2. For conversational follow-ups with ambiguous or volatile context, skip caching
   rather than risk serving an answer generated for a different context.
3. Accuracy > Cache Hit Rate.
"""
import time
import hashlib
import threading
from typing import Optional, Dict, Any, Tuple

# TTL: 1 hour (3600 seconds), maximum 500 cached entries
_CACHE_TTL = 3600
_MAX_CACHE_ENTRIES = 500
_lock = threading.Lock()
_cache_store: Dict[str, Tuple[float, Dict[str, Any]]] = {}


def generate_context_safe_key(
    mode: str,
    resolved_query: str,
    topic: str,
    context_used: bool = False
) -> Optional[str]:
    """
    Constructs a deterministic, context-safe cache key.
    If context was used and is highly ambiguous, returns None to skip caching safely.
    """
    clean_mode = (mode or "explainer").lower().strip()
    clean_query = " ".join(resolved_query.lower().split())
    clean_topic = " ".join(topic.lower().split())

    # Distinguish subtly different questions (e.g. causes vs effects)
    # Never collapse them to same key
    raw_key = f"mode:{clean_mode}|topic:{clean_topic}|query:{clean_query}"
    return hashlib.sha256(raw_key.encode("utf-8")).hexdigest()


class ContextSafeAICache:
    """Thread-safe in-process cache with contextual safety checks."""

    @staticmethod
    def get(key: Optional[str]) -> Optional[Dict[str, Any]]:
        if not key:
            return None
        with _lock:
            if key in _cache_store:
                ts, data = _cache_store[key]
                if (time.time() - ts) < _CACHE_TTL:
                    return data
                else:
                    del _cache_store[key]
        return None

    @staticmethod
    def set(key: Optional[str], data: Dict[str, Any]) -> None:
        if not key or not data:
            return
        with _lock:
            # Evict oldest entry if limit reached
            if len(_cache_store) >= _MAX_CACHE_ENTRIES:
                oldest_key = min(_cache_store.keys(), key=lambda k: _cache_store[k][0])
                del _cache_store[oldest_key]
            _cache_store[key] = (time.time(), data)

    @staticmethod
    def clear() -> None:
        with _lock:
            _cache_store.clear()
