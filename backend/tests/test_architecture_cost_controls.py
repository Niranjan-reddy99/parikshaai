import asyncio
import inspect
import json
import subprocess
import sys
import os
import threading
from concurrent.futures import ThreadPoolExecutor
from types import SimpleNamespace
from uuid import uuid4
from unittest.mock import Mock
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from response_cache import ResponseCache


def test_binary_cache_expires_and_stays_within_byte_limit():
    now = [0]
    cache = ResponseCache(ttl=2, max_entries=2, max_bytes=8, clock=lambda: now[0], size_of=len)
    cache.get_or_load('first', lambda: b'1234')
    cache.get_or_load('second', lambda: b'5678')
    assert cache._bytes == 8
    cache.get_or_load('third', lambda: b'90')
    assert cache._bytes <= 8 and len(cache._entries) <= 2
    loader = Mock(return_value=b'5678')
    assert cache.get_or_load('second', loader) == b'5678'
    assert loader.call_count == 0
    now[0] = 3
    assert cache.get_or_load('second', loader) == b'5678'
    assert loader.call_count == 1


def test_binary_cache_does_not_retain_oversized_values():
    cache = ResponseCache(max_bytes=4, size_of=len)
    loader = Mock(return_value=b'12345')
    assert cache.get_or_load('large', loader) == b'12345'
    cache.get_or_load('large', loader)
    assert loader.call_count == 2 and cache._bytes == 0
from ai_engine.costs import estimate_generation_cost
from routers import current_affairs as ca
from tests.conftest import ExecuteResult

@pytest.fixture(autouse=True)
def clear_feed_cache():
    ca._feed_cache.clear()
    yield
    ca._feed_cache.clear()


def test_feed_cache_filter_isolation_and_approval_invalidation(monkeypatch, fake_db):
    uid = str(uuid4())
    fake_db.queue(ExecuteResult(data=[]), ExecuteResult(data=[]), ExecuteResult(data=[{'id': uid}]),
                  ExecuteResult(data=[{'id': uid, 'linked_question_ids': []}]))
    monkeypatch.setattr(ca, 'supabase', fake_db)
    monkeypatch.setattr(ca, '_update_cached_item', lambda *a: None)
    app = FastAPI(); app.include_router(ca.router)
    app.dependency_overrides[ca.verify_admin] = lambda: {'email': 'admin@example.com'}
    with TestClient(app) as client:
        for _ in range(3):
            assert client.get('/current-affairs').json()['items'] == []
        assert client.get('/current-affairs?date=2026-10-13').json()['items'] == []
        assert client.get('/current-affairs?date=bad').status_code == 422
        assert client.post(f'/admin/current-affairs/{uid}/approve').status_code == 200
        assert client.get('/current-affairs').json()['items'][0]['id'] == uid


def test_cache_expiry_errors_and_mutation_isolation():
    now, calls = [0], []
    cache = ResponseCache(ttl=60, clock=lambda: now[0])
    def load():
        calls.append(1)
        return {'items': [len(calls)]}
    first = cache.get_or_load('feed', load)
    first['items'].append('modified')
    assert cache.get_or_load('feed', load) == {'items': [1]}
    now[0] = 60
    assert cache.get_or_load('feed', load) == {'items': [2]}
    cache.clear()
    def fail(): raise RuntimeError('db down')
    with pytest.raises(RuntimeError): cache.get_or_load('feed', fail)
    assert cache.get_or_load('feed', load) == {'items': [3]}


def test_concurrent_cache_misses_only_load_once():
    cache, entered, release, calls = ResponseCache(), threading.Event(), threading.Event(), []
    def load():
        calls.append(1); entered.set()
        assert release.wait(5)
        return {'items': [1]}
    with ThreadPoolExecutor(max_workers=20) as pool:
        futures = [pool.submit(cache.get_or_load, 'feed', load) for _ in range(20)]
        assert entered.wait(5); release.set()
        assert all(f.result() == {'items': [1]} for f in futures)
    assert len(calls) == 1


def test_invalidation_during_refresh_cannot_cache_preapproval_snapshot():
    cache = ResponseCache()
    def load():
        cache.clear()
        return {'items': ['old']}
    cache.get_or_load('feed', load)
    assert cache.get_or_load('feed', lambda: {'items': ['new']})['items'] == ['new']


def test_cache_has_entry_and_byte_limits():
    cache = ResponseCache(max_entries=2, max_bytes=80)
    for key in range(10): cache.get_or_load(key, lambda: {'items': []})
    assert len(cache._entries) == 2
    cache.get_or_load('huge', lambda: {'items': ['x' * 100]})
    assert 'huge' not in cache._entries and cache._bytes <= 80


def test_blocking_ca_routes_use_fastapi_threadpool():
    for route in ca.router.routes: assert not inspect.iscoroutinefunction(route.endpoint), route.path


def test_public_startup_never_resets_admin_jobs(monkeypatch):
    import main
    monkeypatch.setenv('APP_ROLE', 'public')
    monkeypatch.setattr(main.threading, 'Thread', lambda *a, **k: pytest.fail('Public API touched admin jobs'))
    asyncio.run(main._startup_reset_stuck_jobs())


def test_pipeline_import_needs_no_ai_credentials():
    env = {k: v for k, v in os.environ.items() if not k.startswith(('GOOGLE_', 'GEMINI_'))}
    result = subprocess.run([sys.executable, '-c', 'import current_affairs_pipeline'], env=env, capture_output=True, text=True)
    assert result.returncode == 0, result.stderr


def test_cost_uses_verified_model_rates_and_reports_unknown(monkeypatch):
    monkeypatch.setenv('AI_MODEL_PRICING_JSON', json.dumps({'test-model': {'input_inr_per_million': 10, 'output_inr_per_million': 20}}))
    assert estimate_generation_cost('publishers/google/models/test-model', 1000000, 500000)['cost_inr'] == 20
    assert estimate_generation_cost('unknown-model', 10, 20) == {}
    monkeypatch.setenv('AI_MODEL_PRICING_JSON', '{bad json')
    assert estimate_generation_cost('test-model', 10, 20) == {}


def test_ai_override_cannot_bypass_output_cap(monkeypatch):
    from routers import ai_layer
    monkeypatch.setenv('CHATBOT_MAX_OUTPUT_TOKENS', '2000')
    captured = []
    client = SimpleNamespace(models=SimpleNamespace(generate_content=lambda **kw: captured.append(kw)))
    ai_layer._generate_content_safe(client, 'prompt', max_tokens_override=8192)
    assert captured[0]['config'].max_output_tokens == 2000


def test_unpriced_generation_is_never_reported_as_free(monkeypatch):
    from ai_engine import telemetry
    monkeypatch.delenv('AI_MODEL_PRICING_JSON', raising=False)
    telemetry.reset_session_stats()
    req = telemetry.RequestTelemetry('explainer', 'test')
    req.record_generation('unknown-model', 100, 1000, 500)
    assert req.finalize()['cost_inr'] is None
    stats = telemetry.get_recent_session_stats()
    assert stats['unpriced_query_count'] == 1
    assert stats['total_cost_inr'] is None
    assert stats['avg_cost_per_query_inr'] is None
    telemetry.reset_session_stats()


def test_unknown_route_metrics_do_not_grow_for_every_random_path():
    import main
    app = FastAPI()
    app.add_middleware(main._RequestMetricsMiddleware)
    with main._request_metrics_lock: main._request_metrics.clear()
    with TestClient(app) as client:
        for i in range(50): assert client.get(f'/random-path-{i}').status_code == 404
    rows = main._request_metrics_snapshot()
    assert len(rows) == 1 and rows[0]['path'] == '/{unmatched}'


def test_slow_feed_database_call_does_not_block_health(monkeypatch):
    entered, release = threading.Event(), threading.Event()
    def slow_load(*args):
        entered.set()
        assert release.wait(5)
        return {'items': [], 'total': 0}
    monkeypatch.setattr(ca, '_load_current_affairs', slow_load)
    app = FastAPI(); app.include_router(ca.router)
    @app.get('/health')
    def health(): return {'status': 'ok'}
    with TestClient(app) as client, ThreadPoolExecutor(max_workers=2) as pool:
        feed = pool.submit(client.get, '/current-affairs')
        try:
            assert entered.wait(2)
            health_response = pool.submit(client.get, '/health').result(timeout=2)
            assert health_response.status_code == 200
        finally:
            release.set()
        assert feed.result(timeout=2).status_code == 200
