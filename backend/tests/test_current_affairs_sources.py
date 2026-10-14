from datetime import date, timedelta
from types import SimpleNamespace
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
import current_affairs_sources as sources
from routers import current_affairs as routes

TODAY = '2026-10-14'

@pytest.fixture(autouse=True)
def fixed_day(monkeypatch):
    monkeypatch.setattr(sources, 'today_in_india', lambda: TODAY)


def response(body, url='https://indianexpress.com/article/a'):
    return SimpleNamespace(content=body.encode(), text=body, url=url, raise_for_status=lambda: None)


def test_feed_selection_rejects_stale_future_and_foreign_links(monkeypatch):
    xml = '''<rss><channel>
      <item><title>Current</title><link>https://indianexpress.com/article/current</link><pubDate>Wed, 14 Oct 2026 10:00:00 GMT</pubDate></item>
      <item><title>Old</title><link>https://indianexpress.com/article/old</link><pubDate>Sun, 11 Oct 2026 10:00:00 GMT</pubDate></item>
      <item><title>Future</title><link>https://indianexpress.com/article/future</link><pubDate>Fri, 16 Oct 2026 10:00:00 GMT</pubDate></item>
      <item><title>Foreign</title><link>https://unrelated.invalid/article</link><pubDate>Wed, 14 Oct 2026 10:00:00 GMT</pubDate></item>
    </channel></rss>'''
    monkeypatch.setattr(sources.requests, 'get', lambda *args, **kwargs: response(xml))
    entries, errors = sources.fetch_source_candidates('Indian Express', 10)
    assert not errors and [e['title'] for e in entries] == ['Current']
    assert entries[0]['published_date'] == TODAY


def test_sections_are_interleaved(monkeypatch):
    def get(url, **kwargs):
        prefix = 'explainer' if 'explained' in url else 'policy'
        return response('<rss><channel>' + ''.join(f'<item><title>{prefix}{i}</title><link>https://indianexpress.com/{prefix}{i}</link><pubDate>Wed, 14 Oct 2026 10:00:00 GMT</pubDate></item>' for i in range(8)) + '</channel></rss>')
    monkeypatch.setattr(sources.requests, 'get', get)
    entries, _ = sources.fetch_source_candidates('Indian Express', 3)
    assert [entry['title'] for entry in entries[:2]] == ['explainer0', 'policy0']


@pytest.mark.parametrize('html', [
    '<div class="paywall">Subscribe</div>',
    '<script type="application/ld+json">{"isAccessibleForFree":false}</script>',
])
def test_restricted_articles_are_not_processed(monkeypatch, html):
    monkeypatch.setattr(sources.requests, 'get', lambda *args, **kwargs: response(html + '<div class="story_details">' + 'Text ' * 100 + '</div>'))
    with pytest.raises(ValueError, match='publisher access'):
        sources.fetch_candidate_content({'source':'Indian Express','link':'https://indianexpress.com/article/a'})


def test_body_and_verified_date_are_extracted(monkeypatch):
    html = '<meta property="article:published_time" content="2026-10-13"><div class="story_details"><nav>Ignore</nav><p>' + 'Source fact ' * 50 + '</p></div>'
    monkeypatch.setattr(sources.requests, 'get', lambda *args, **kwargs: response(html))
    text, published = sources.fetch_candidate_content({'source':'Indian Express','link':'https://indianexpress.com/article/a'})
    assert published == '2026-10-13' and 'Ignore' not in text


def test_edition_ranks_exam_value_and_stages_selected_stories(monkeypatch):
    monkeypatch.setattr(sources, 'assert_storage_ready', lambda db: None)
    monkeypatch.setattr(sources, 'already_ingested', lambda url: False)
    def candidates(source, limit):
        entries = [{'title': source, 'link': source, 'source': source, 'published_date': TODAY}]
        return entries, []
    monkeypatch.setattr(sources, 'fetch_source_candidates', candidates)
    monkeypatch.setattr(sources, 'fetch_candidate_content', lambda entry: ('source body', TODAY))
    priorities = {'PIB':20, 'The Hindu':90, 'Indian Express':80}
    monkeypatch.setattr(sources, 'assess_exam_priority', lambda title, text: {'relevant':True, 'priority':priorities[title], 'reason':'Concrete syllabus connection'})
    saved = []
    def save(db, **kwargs):
        saved.append(kwargs)
        return {'id': 'confirmed-id', 'title':kwargs['title']}
    monkeypatch.setattr(sources, 'ingest_item', save)
    result = sources.scrape_exam_edition(object(), limit=1)
    assert result['ingested_count'] == 1 and saved[0]['source'] == 'The Hindu'
    assert saved[0]['auto_approve'] is False and result['rejected_count'] == 1
    assert result['items'][0]['exam_priority'] == 90
    assert len(result['sources']) == 3


def test_one_unavailable_source_does_not_fake_success_or_block_others(monkeypatch):
    monkeypatch.setattr(sources, 'assert_storage_ready', lambda db: None)
    monkeypatch.setattr(sources, 'already_ingested', lambda url: False)
    monkeypatch.setattr(sources, 'fetch_source_candidates', lambda source, limit: ([], [{'source':source,'error':'HTTPError'}]) if source == 'The Hindu' else ([{'title':source,'link':source,'source':source,'published_date':TODAY}], []))
    monkeypatch.setattr(sources, 'fetch_candidate_content', lambda entry: ('source text', TODAY))
    monkeypatch.setattr(sources, 'assess_exam_priority', lambda *args: {'relevant':True, 'priority':90, 'reason':'Syllabus policy'})
    monkeypatch.setattr(sources, 'ingest_item', lambda db, **kwargs: {'title':kwargs['title']})
    result = sources.scrape_exam_edition(object(), limit=2)
    assert result['failed_count'] == 1 and result['ingested_count'] == 2
    assert result['failures'][0]['source'] == 'The Hindu'


def test_invalid_source_option_is_rejected():
    app = FastAPI()
    app.include_router(routes.router)
    app.dependency_overrides[routes.verify_admin] = lambda: {}
    assert TestClient(app).post('/admin/current-affairs/scrape-edition?source=unknown').status_code == 422
