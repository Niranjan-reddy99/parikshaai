import pytest
from datetime import datetime as RealDatetime
from current_affairs_dates import parse_publication_date, publication_date_from_html
import current_affairs_dates as dates
import current_affairs_ingest as ingest


@pytest.fixture(autouse=True)
def storage_preflight_for_isolated_ingest_tests(monkeypatch):
    monkeypatch.setattr(ingest, 'assert_storage_ready', lambda db: None)


def test_dates_use_indian_day_and_reject_unknown_dates():
    assert parse_publication_date('Tue, 13 Oct 2026 23:00:00 GMT') == '2026-10-14'
    assert parse_publication_date('2026-10-13T23:00:00Z') == '2026-10-14'
    assert parse_publication_date('13 OCT 2026') == '2026-10-13'
    assert parse_publication_date('not available') is None


def test_source_dates_ignore_dates_mentioned_in_story():
    assert publication_date_from_html('<div>Posted On: 13 OCT 2026 6:00PM by PIB</div><p>Event on September 17</p>') == '2026-10-13'
    assert publication_date_from_html('<p>Event held on 13 October 2026</p>') is None
    assert publication_date_from_html('<script type="application/ld+json">{"@graph":[{"datePublished":"2026-10-12"}]}</script>') == '2026-10-12'
    assert publication_date_from_html('<meta property="article:published_time" content="2026-10-13"><meta property="article:modified_time" content="2026-10-14">') == '2026-10-13'


def test_today_uses_india_timezone(monkeypatch):
    class Clock:
        @staticmethod
        def now(tz):
            assert tz.key == 'Asia/Kolkata'
            return RealDatetime(2026, 10, 14, tzinfo=tz)
    monkeypatch.setattr(dates, 'datetime', Clock)
    assert dates.today_in_india() == '2026-10-14'


def test_pib_ingest_uses_source_date_and_skips_undated_items(monkeypatch):
    monkeypatch.setattr(ingest, 'fetch_feed_items', lambda limit: [
        {'title': 'Article', 'link': 'dated', 'published_date': '2026-10-12'},
        {'title': 'Undated', 'link': 'undated', 'published_date': None},
    ])
    monkeypatch.setattr(ingest, 'already_ingested', lambda url: False)
    monkeypatch.setattr(ingest, 'fetch_article_details', lambda url: ('body', '2026-10-13' if url == 'dated' else None))
    monkeypatch.setattr(ingest, 'is_relevant_raw_item', lambda *args: True)
    calls = []
    def save(db, **kwargs):
        calls.append(kwargs)
        return {'title': 'Article', 'needs_review': True}
    monkeypatch.setattr(ingest, 'ingest_item', save)
    result = ingest.scrape_and_ingest_today()
    assert calls[0]['published_date'] == '2026-10-13'
    assert calls[0]['auto_approve'] is False
    assert len(calls) == 1
    assert result['skipped_count'] == 1


def test_regional_unknown_dates_are_not_relabelled_today(monkeypatch):
    monkeypatch.setattr(ingest, 'fetch_the_hindu_regional_items', lambda **kwargs: [
        {'title': 'Undated', 'source_url': 'x', 'raw_text': 'content ' * 50, 'region': 'APPSC'},
    ])
    monkeypatch.setattr(ingest, 'already_ingested', lambda url: False)
    monkeypatch.setattr(ingest, 'ingest_item', lambda *args, **kwargs: (_ for _ in ()).throw(AssertionError('Must not ingest')))
    assert ingest.scrape_and_ingest_regional(source='hindu')['skipped_count'] == 1


def test_feed_preserves_rss_publication_date(monkeypatch):
    class Response:
        content = b'<rss><channel><item><title>News</title><link>https://pib.gov.in/a</link><pubDate>Tue, 13 Oct 2026 12:00:00 GMT</pubDate></item></channel></rss>'
        def raise_for_status(self):
            pass
    monkeypatch.setattr(ingest.requests, 'get', lambda *args, **kwargs: Response())
    assert ingest.fetch_feed_items(1)[0]['published_date'] == '2026-10-13'


def test_repair_is_read_only_by_default(monkeypatch, fake_db, capsys):
    from tests.conftest import ExecuteResult
    import repair_current_affairs_dates as repair
    import sys
    fake_db.queue(ExecuteResult(data=[{'id': 'existing-id', 'source_url': 'https://pib.gov.in/a', 'published_date': '2026-09-17'}]))
    chain = fake_db.table('current_affairs_items')
    def refuse_update(*args, **kwargs):
        raise AssertionError('Preview must not write to the database')
    monkeypatch.setattr(chain, 'update', refuse_update)
    monkeypatch.setattr(fake_db, 'table', lambda name: chain)
    monkeypatch.setattr(repair, 'supabase', fake_db)
    monkeypatch.setattr(repair, 'fetch_article_details', lambda url: ('body', '2026-10-13'))
    monkeypatch.setattr(sys, 'argv', ['repair_current_affairs_dates.py'])
    repair.main()
    assert 'Preview only. No records changed.' in capsys.readouterr().out


def test_repair_refuses_writes_outside_staging(monkeypatch):
    import repair_current_affairs_dates as repair
    import sys
    import pytest
    monkeypatch.setenv('SUPABASE_URL', 'https://production.invalid')
    monkeypatch.setattr(sys, 'argv', ['repair_current_affairs_dates.py', '--apply'])
    with pytest.raises(SystemExit):
        repair.main()
