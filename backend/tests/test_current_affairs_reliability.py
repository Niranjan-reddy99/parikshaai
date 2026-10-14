from types import SimpleNamespace
from uuid import UUID, uuid4
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
import current_affairs_pipeline as pipeline
import current_affairs_ingest as ingest
from routers import current_affairs as routes
from tests.conftest import ExecuteResult

@pytest.fixture
def admin_client():
    app = FastAPI()
    app.include_router(routes.router)
    app.dependency_overrides[routes.verify_admin] = lambda: {'email': 'admin@example.com'}
    return TestClient(app)

def mock_ai(monkeypatch, responses):
    calls = []
    responses = iter(responses)
    def generate(**kwargs):
        calls.append(kwargs)
        return SimpleNamespace(text=next(responses))
    monkeypatch.setattr(pipeline, '_CLIENT', SimpleNamespace(models=SimpleNamespace(generate_content=generate)))
    return calls

@pytest.fixture(autouse=True)
def storage_preflight_for_isolated_ingest_tests(monkeypatch):
    monkeypatch.setattr(ingest, 'assert_storage_ready', lambda db: None)


def test_relevance_retries_malformed_json_once(monkeypatch):
    calls = mock_ai(monkeypatch, ['{"relevant": true broken}', '{"relevant":true}'])
    assert pipeline.is_relevant_raw_item('Title', 'Content') is True
    assert len(calls) == 2
    assert calls[0]['config'].response_schema is not None

@pytest.mark.parametrize('invalid', ['{"relevant":"true"}', '{}', 'not JSON'])
def test_invalid_relevance_cannot_become_success(monkeypatch, invalid):
    calls = mock_ai(monkeypatch, [invalid, invalid])
    with pytest.raises(ValueError, match='two attempts'):
        pipeline.is_relevant_raw_item('Title', 'Content')
    assert len(calls) == 2

def test_summary_failure_does_not_fabricate_content(monkeypatch):
    mock_ai(monkeypatch, ['{}', '{}'])
    with pytest.raises(ValueError, match='briefing summary'):
        pipeline.generate_summary('Title', 'Content', {})

@pytest.mark.parametrize('result', [RuntimeError('missing highlights column'), ExecuteResult(data=[])])
def test_failed_insert_never_becomes_cache_success(monkeypatch, fake_db, result):
    fake_db.queue(result)
    monkeypatch.setattr(pipeline, '_save_to_local_cache', lambda row: pytest.fail('No confirmed DB save'))
    with pytest.raises(RuntimeError):
        pipeline._persist_item(fake_db, {'id': str(uuid4())})

def test_scrape_continues_after_one_bad_ai_response(monkeypatch):
    monkeypatch.setattr(ingest, 'fetch_feed_items', lambda limit: [{'title': t, 'link': t} for t in ['bad', 'good']])
    monkeypatch.setattr(ingest, 'already_ingested', lambda url: False)
    monkeypatch.setattr(ingest, 'fetch_article_details', lambda url: ('body', '2026-10-14'))
    def relevance(title, text):
        if title == 'bad': raise ValueError('invalid AI response')
        return True
    monkeypatch.setattr(ingest, 'is_relevant_raw_item', relevance)
    monkeypatch.setattr(ingest, 'ingest_item', lambda *args, **kwargs: {'id': str(uuid4()), 'title': kwargs['title'], 'needs_review': True})
    result = ingest.scrape_and_ingest_today()
    assert result['ingested_count'] == 1 and result['failed_count'] == 1
    assert result['items'][0]['title'] == 'good'

def test_local_cache_does_not_prevent_retry_after_failed_save(monkeypatch, fake_db):
    fake_db.queue(ExecuteResult(data=[]))
    monkeypatch.setattr(ingest, 'supabase', fake_db)
    assert ingest.already_ingested('https://pib.gov.in/failed-save') is False

def test_failed_approval_cannot_be_published(admin_client, monkeypatch, fake_db):
    fake_db.queue(RuntimeError('write failed'))
    monkeypatch.setattr(routes, 'supabase', fake_db)
    monkeypatch.setattr(routes, '_update_cached_item', lambda *args: pytest.fail('No cache approval after failed DB update'))
    assert admin_client.post(f'/admin/current-affairs/{uuid4()}/approve').status_code == 503

def test_legacy_draft_cannot_be_published(admin_client):
    response = admin_client.post('/admin/current-affairs/ca-20260917-123456/approve')
    assert response.status_code == 409 and 'local-only' in response.json()['detail']

def test_approval_requires_database_confirmation(admin_client, monkeypatch, fake_db):
    item_id = str(uuid4())
    fake_db.queue(ExecuteResult(data=[{'id': item_id}]))
    monkeypatch.setattr(routes, 'supabase', fake_db)
    monkeypatch.setattr(routes, '_update_cached_item', lambda *args: False)
    assert admin_client.post(f'/admin/current-affairs/{item_id}/approve').json()['storage_status'] == 'database'

def test_batch_reports_actual_counts(admin_client, monkeypatch, fake_db):
    good, bad = str(uuid4()), str(uuid4())
    fake_db.queue(ExecuteResult(data=[{'id': good}]), RuntimeError('write failed'))
    monkeypatch.setattr(routes, 'supabase', fake_db)
    monkeypatch.setattr(routes, '_update_cached_item', lambda *args: False)
    data = admin_client.post('/admin/current-affairs/batch-review', json={'approve_ids': [good, bad]}).json()
    assert data['status'] == 'partial' and data['approved'] == 1 and data['failed_count'] == 1
    assert data['failures'][0]['id'] == bad

def test_legacy_reject_does_not_send_invalid_uuid(admin_client, monkeypatch):
    monkeypatch.setattr(routes, '_delete_cached_item', lambda item_id: True)
    assert admin_client.post('/admin/current-affairs/ca-20260917-123456/reject').json()['storage_status'] == 'local_only'

def test_save_review_publish_student_feed_flow(admin_client, monkeypatch):
    """Exercise pipeline and HTTP review/feed with a stateful simulated database."""
    rows = {}
    class Query:
        def __init__(self): self.filters, self.operation = {}, None
        def select(self, *args, **kwargs): return self
        def order(self, *args, **kwargs): return self
        def limit(self, *args, **kwargs): return self
        def eq(self, key, value):
            self.filters[key] = value
            return self
        def insert(self, row):
            self.operation = ('insert', row)
            return self
        def update(self, updates):
            self.operation = ('update', updates)
            return self
        def execute(self):
            if self.operation and self.operation[0] == 'insert':
                row = self.operation[1]
                UUID(row['id'])
                rows[row['id']] = dict(row)
                return ExecuteResult(data=[dict(row)])
            matches = [r for r in rows.values() if all(r.get(k) == v for k, v in self.filters.items())]
            if self.operation:
                for row in matches: row.update(self.operation[1])
            return ExecuteResult(data=[dict(row) for row in matches])
    db = SimpleNamespace(table=lambda name: Query())
    monkeypatch.setattr(routes, 'supabase', db)
    monkeypatch.setattr(pipeline, 'tag_item', lambda *args: {'is_relevant': True, 'gs_paper': ['GS2'], 'subject': 'Polity', 'topic': 'Policy', 'exam_relevance': ['UPSC']})
    monkeypatch.setattr(pipeline, 'generate_summary', lambda *args: {'headline': 'Headline', 'summary': 'Source summary', 'why_in_news': 'Announcement', 'prelims_angle': 'Policy', 'highlights': ['Source fact'], 'trap_warning': '', 'static_gk_link': '', 'prelims_pointers': ['Fact'], 'micro_quiz': None})
    monkeypatch.setattr(pipeline, 'embed_text', lambda text: [])
    monkeypatch.setattr(pipeline, 'find_linked_questions', lambda *args: [])
    monkeypatch.setattr(pipeline, 'verify_linked_questions', lambda *args: [])
    monkeypatch.setattr(pipeline, '_save_to_local_cache', lambda row: None)
    monkeypatch.setattr(routes, '_update_cached_item', lambda *args: False)
    item = pipeline.ingest_item(db, 'PIB', 'https://pib.gov.in/release', '2026-10-14', 'Title', 'Content')
    assert item['needs_review'] is True
    assert admin_client.get('/current-affairs').json()['items'] == []
    assert admin_client.post(f"/admin/current-affairs/{item['id']}/approve").status_code == 200
    feed = admin_client.get('/current-affairs').json()['items']
    assert feed[0]['id'] == item['id'] and feed[0]['published_date'] == '2026-10-14'


def test_storage_preflight_explains_missing_migration(fake_db):
    fake_db.queue(RuntimeError('highlights missing'))
    with pytest.raises(RuntimeError, match='20261014_current_affairs_briefing_fields.sql'):
        pipeline.assert_storage_ready(fake_db)


def test_api_reports_partial_scrape_failure(admin_client, monkeypatch):
    monkeypatch.setattr(routes, 'scrape_and_ingest_today', lambda **kwargs: {'ingested_count': 1, 'failed_count': 1, 'failures': [{'error': 'invalid AI'}]})
    result = admin_client.post('/admin/current-affairs/scrape-today').json()
    assert result['status'] == 'partial' and result['result']['failed_count'] == 1
