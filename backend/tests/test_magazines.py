import io
import json
import zipfile
from datetime import datetime, timezone
from types import SimpleNamespace
from unittest.mock import Mock

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from PIL import Image

from magazine_assets import read_package, watermark_page
from routers import magazines as routes
from tests.conftest import ExecuteResult


def webp(color='white'):
    output = io.BytesIO()
    Image.new('RGB', (800, 1000), color).save(output, 'WEBP')
    return output.getvalue()


def package(extra=None, **overrides):
    manifest = dict(slug='october-2026', title='Original exam notes', issue_month='2026-10-01', page_count=1, sample_pages=1)
    manifest.update(overrides)
    output = io.BytesIO()
    with zipfile.ZipFile(output, 'w') as archive:
        archive.writestr('manifest.json', json.dumps(manifest))
        archive.writestr('001.webp', webp())
        archive.writestr('001.txt', 'Accessible exam content.')
        if extra: archive.writestr(extra, b'not permitted')
    return output.getvalue()


@pytest.fixture
def client(monkeypatch, fake_db):
    routes._raw_page_cache.clear()
    monkeypatch.setenv('MAGAZINES_ENABLED', 'true')
    monkeypatch.setattr(routes, 'supabase', fake_db)
    monkeypatch.setattr(routes, '_resolve_uid_pair', lambda user: (user['uid'], user['uid']))
    app = FastAPI()
    app.include_router(routes.router)
    app.dependency_overrides[routes.get_current_user] = lambda: {'uid': 'reader', 'auth_provider': 'supabase', 'name': 'Learner'}
    app.dependency_overrides[routes.verify_admin] = lambda: {'email': 'admin@example.test'}
    return TestClient(app)


def issue(**overrides):
    return dict(slug='october-2026', title='Exam notes', page_count=3, sample_pages=1, published=True, **overrides)


def test_disabled_feature_has_no_database_calls(client, monkeypatch):
    monkeypatch.delenv('MAGAZINES_ENABLED')
    assert client.get('/magazines').status_code == 404


def test_full_reader_needs_login_even_if_sample_is_public(monkeypatch):
    monkeypatch.setenv('MAGAZINES_ENABLED', 'true')
    app = FastAPI(); app.include_router(routes.router)
    response = TestClient(app).get('/magazines/october-2026/pages/2')
    assert response.status_code == 401


def test_public_cannot_request_non_sample_or_negative_page(client, fake_db):
    for page in [0, -1, 2, 999]:
        for query in ['', '?thumbnail=true']:
            fake_db.queue(ExecuteResult([issue()]))
            assert client.get(f'/magazines/october-2026/sample/{page}{query}').status_code == 403


def test_locked_full_page_does_not_touch_storage(client, fake_db, monkeypatch):
    fake_db.queue(ExecuteResult([issue()]))
    monkeypatch.setattr(routes, '_status', lambda *args: ({'unlocked': False}, None))
    assert client.get('/magazines/october-2026/pages/2').status_code == 403


def test_published_full_image_bakes_watermark_without_exposing_source(client, fake_db, monkeypatch):
    fake_db.queue(ExecuteResult([issue()]), ExecuteResult([{'object_key': 'private/page.webp', 'accessible_text': 'Text'}]))
    monkeypatch.setattr(routes, '_status', lambda *args: ({'unlocked': True}, SimpleNamespace(email='buyer@example.test')))
    storage = Mock()
    storage.get_bucket.return_value = SimpleNamespace(public=False)
    storage.from_.return_value.download.return_value = webp()
    fake_db.storage = storage
    response = client.get('/magazines/october-2026/pages/2')
    assert response.status_code == 200
    assert response.headers['content-type'] == 'image/webp'
    assert 'no-store' in response.headers['cache-control']
    assert response.headers['vary'] == 'Authorization'
    assert response.content != webp()
    assert b'%PDF' not in response.content
    storage.from_.return_value.download.assert_called_once_with('private/page.webp')


def test_cover_thumbnail_reuses_source_without_reducing_reader_resolution(client, fake_db):
    row = {'object_key': 'private/cover.webp', 'accessible_text': 'Cover'}
    fake_db.queue(ExecuteResult([issue()]), ExecuteResult([row]), ExecuteResult([issue()]), ExecuteResult([row]))
    storage = Mock(); storage.get_bucket.return_value = {'public': False}
    storage.from_.return_value.download.return_value = webp(); fake_db.storage = storage
    thumbnail = client.get('/magazines/october-2026/sample/1?thumbnail=true')
    full_size = client.get('/magazines/october-2026/sample/1')
    assert thumbnail.status_code == full_size.status_code == 200
    assert Image.open(io.BytesIO(thumbnail.content)).width == 480
    assert Image.open(io.BytesIO(full_size.content)).width == 800
    assert storage.from_.return_value.download.call_count == 1
    assert storage.get_bucket.call_count == 2
    assert 'no-store' in thumbnail.headers['cache-control']


def test_invalid_source_download_does_not_poison_the_next_attempt(client, fake_db):
    row = {'object_key': 'private/cover.webp', 'accessible_text': 'Cover'}
    fake_db.queue(ExecuteResult([issue()]), ExecuteResult([row]), ExecuteResult([issue()]), ExecuteResult([row]))
    storage = Mock(); storage.get_bucket.return_value = {'public': False}
    storage.from_.return_value.download.side_effect = [b'temporary invalid response', webp()]
    fake_db.storage = storage
    assert client.get('/magazines/october-2026/sample/1').status_code == 503
    assert client.get('/magazines/october-2026/sample/1').status_code == 200
    assert storage.from_.return_value.download.call_count == 2


@pytest.mark.parametrize('blocked', ['unpublished', 'public-bucket'])
def test_cached_source_never_bypasses_publication_or_private_storage(client, fake_db, blocked):
    row = {'object_key': 'private/cover.webp', 'accessible_text': 'Cover'}
    fake_db.queue(ExecuteResult([issue()]), ExecuteResult([row]))
    storage = Mock(); storage.get_bucket.return_value = {'public': False}
    storage.from_.return_value.download.return_value = webp(); fake_db.storage = storage
    assert client.get('/magazines/october-2026/sample/1').status_code == 200
    if blocked == 'unpublished':
        fake_db.queue(ExecuteResult([]))
    else:
        storage.get_bucket.return_value = {'public': True}
        fake_db.queue(ExecuteResult([issue()]), ExecuteResult([row]))
    response = client.get('/magazines/october-2026/sample/1')
    assert response.status_code == (404 if blocked == 'unpublished' else 503)
    assert storage.from_.return_value.download.call_count == 1


def test_cached_source_never_reuses_identity_or_bypasses_fresh_unlock_checks(client, fake_db, monkeypatch):
    row = {'object_key': 'private/page.webp', 'accessible_text': 'Text'}
    fake_db.queue(ExecuteResult([issue()]), ExecuteResult([row]), ExecuteResult([issue()]), ExecuteResult([row]))
    storage = Mock(); storage.get_bucket.return_value = {'public': False}
    storage.from_.return_value.download.return_value = webp(); fake_db.storage = storage
    reader = {'uid': 'first', 'name': 'First reader', 'auth_provider': 'supabase'}
    client.app.dependency_overrides[routes.get_current_user] = lambda: reader
    status = Mock(side_effect=lambda _slug, user: ({'unlocked': True}, SimpleNamespace(email=f"{user['uid']}@example.test")))
    monkeypatch.setattr(routes, '_status', status)
    first = client.get('/magazines/october-2026/pages/2')
    reader.update(uid='second', name='Second reader')
    second = client.get('/magazines/october-2026/pages/2')
    assert first.status_code == second.status_code == 200
    assert first.content != second.content
    assert status.call_count == 2
    assert storage.from_.return_value.download.call_count == 1
    status.side_effect = lambda *_args: ({'unlocked': False}, None)
    fake_db.queue(ExecuteResult([issue()]))
    assert client.get('/magazines/october-2026/pages/2').status_code == 403
    assert storage.from_.return_value.download.call_count == 1


def test_public_bucket_fails_closed(client, fake_db, monkeypatch):
    fake_db.queue(ExecuteResult([issue()]), ExecuteResult([{'object_key': 'key', 'accessible_text': 'Text'}]))
    storage = Mock(); storage.get_bucket.return_value = {'public': True}; fake_db.storage = storage
    assert client.get('/magazines/october-2026/sample/1').status_code == 503
    storage.from_.assert_not_called()


def test_text_alternative_has_same_unlock_check(client, fake_db, monkeypatch):
    monkeypatch.setattr(routes, '_status', lambda *args: ({'unlocked': False}, None))
    fake_db.queue(ExecuteResult([issue()]))
    assert client.get('/magazines/october-2026/pages/2?text=true').status_code == 403
    monkeypatch.setattr(routes, '_status', lambda *args: ({'unlocked': True}, SimpleNamespace(email='reader@example.test')))
    fake_db.queue(ExecuteResult([issue()]), ExecuteResult([{'object_key': 'key', 'accessible_text': '<script>Literal safe text</script>'}]))
    response = client.get('/magazines/october-2026/pages/2?text=true')
    assert response.status_code == 200 and response.headers['content-type'].startswith('text/plain')
    assert 'no-store' in response.headers['cache-control']


def test_unpublished_issue_returns_no_pages(client, fake_db):
    fake_db.queue(ExecuteResult([]))
    assert client.get('/magazines/october-2026/sample/1').status_code == 404


def test_claim_verifies_server_account_not_browser_fields(client, fake_db):
    account = SimpleNamespace(email='Friend@example.test', email_confirmed_at=datetime.now(timezone.utc), created_at=datetime(2026, 10, 28, tzinfo=timezone.utc))
    fake_db.auth = Mock(); fake_db.auth.admin.get_user_by_id.return_value = SimpleNamespace(user=account)
    real_rpc = fake_db.rpc; calls = []
    fake_db.rpc = lambda name, params: (calls.append((name, params)) or real_rpc(name, params))
    fake_db.queue(ExecuteResult({'credited': True, 'reason': 'verified'}))
    response = client.post('/magazines/referrals/claim', json={'code': '12345678-1234-1234-1234-123456789abc', 'verified': True, 'created_at': 'forged'})
    assert response.json()['credited']
    assert calls[0][1]['p_account_created_at'] == account.created_at.isoformat()
    assert calls[0][1]['p_referee_owner'] == 'reader'
    assert calls[0][1]['p_email_hash'] == routes._email_hash(account.email)


def test_unverified_signup_cannot_be_credited(client, fake_db):
    fake_db.auth = Mock()
    fake_db.auth.admin.get_user_by_id.return_value = SimpleNamespace(user=SimpleNamespace(email='friend@example.test', email_confirmed_at=None))
    assert client.post('/magazines/referrals/claim', json={'code': '12345678-1234-1234-1234-123456789abc'}).status_code == 403


def test_unresolved_legacy_mapping_cannot_create_new_identity(client, monkeypatch):
    monkeypatch.setattr(routes, '_resolve_uid_pair', lambda user: (user['uid'], None))
    with pytest.raises(Exception) as error:
        routes._owner({'uid': 'new-uid', 'auth_provider': 'supabase'})
    assert error.value.status_code == 503


def test_admin_upload_never_accepts_pdf(client):
    response = client.post('/admin/magazines/import', files={'file': ('magazine.pdf', b'%PDF-1.7', 'application/pdf')})
    assert response.status_code == 400


@pytest.mark.parametrize('extra', ['original.pdf', '../001.webp', 'extra.txt'])
def test_package_rejects_originals_traversal_and_extra_files(extra):
    with pytest.raises(ValueError): read_package(package(extra))


@pytest.mark.parametrize('overrides', [{'sample_pages': 2}, {'issue_month': '2026-13-01'}, {'slug': '../bad'}])
def test_package_validates_manifest(overrides):
    with pytest.raises(ValueError): read_package(package(**overrides))


def test_package_contains_only_bounded_pages_and_text():
    manifest, pages = read_package(package())
    assert manifest.page_count == 1 and pages[0][2] == 'Accessible exam content.'


def test_different_reader_watermarks_produce_different_pixels():
    first = watermark_page(webp(), 'Learner | a***@test.in | PG-ABC123')
    second = watermark_page(webp(), 'Learner | b***@test.in | PG-DEF456')
    assert first != second
    image = Image.open(io.BytesIO(first))
    assert image.width == 800 and image.height > 1000


def test_watermark_does_not_cover_the_original_bottom_content():
    from PIL import ImageDraw
    original = Image.new('RGB', (800, 1000), 'white')
    ImageDraw.Draw(original).rectangle((0, 970, 799, 999), fill='black')
    source = io.BytesIO(); original.save(source, 'WEBP')
    result = Image.open(io.BytesIO(watermark_page(source.getvalue(), 'PG-ABC123 | Reader | r***@test.in')))
    assert max(result.getpixel((400, 990))) < 40
    assert result.height > original.height


def test_body_watermark_is_faint_but_still_personalised_after_footer_is_cropped():
    from PIL import ImageChops
    first = Image.open(io.BytesIO(watermark_page(webp(), 'PG-ABC123 | Reader | r***@test.in'))).crop((0, 0, 800, 1000))
    second = Image.open(io.BytesIO(watermark_page(webp(), 'PG-DEF456 | Reader | r***@test.in'))).crop((0, 0, 800, 1000))
    assert min(first.convert('L').getextrema()) >= 220
    assert ImageChops.difference(first, second).getbbox() is not None


def test_publish_incomplete_import_is_blocked(client, fake_db, monkeypatch):
    fake_db.queue(ExecuteResult([issue()]), ExecuteResult([{'page': 1}]))
    monkeypatch.setattr(routes, '_private_bucket', lambda: None)
    assert client.post('/admin/magazines/october-2026/publication', json={'published': True}).status_code == 409


def test_failed_storage_import_remains_unpublished(client, fake_db, monkeypatch):
    fake_db.queue(ExecuteResult([]), ExecuteResult([{'slug': 'october-2026'}]), ExecuteResult([]))
    storage = Mock(); storage.from_.return_value.upload.side_effect = RuntimeError('Storage offline'); fake_db.storage = storage
    monkeypatch.setattr(routes, '_private_bucket', lambda: None)
    response = client.post('/admin/magazines/import', files={'file': ('issue.zip', package(), 'application/zip')})
    assert response.status_code == 503 and 'Nothing was published' in response.json()['detail']


def test_import_uploads_only_images_and_stays_draft(client, fake_db):
    fake_db.queue(ExecuteResult([]), ExecuteResult([{'slug': 'october-2026'}]), ExecuteResult([{'page': 1}]))
    storage = Mock(); storage.get_bucket.return_value = {'public': False}; fake_db.storage = storage
    response = client.post('/admin/magazines/import', files={'file': ('issue.zip', package(), 'application/zip')})
    assert response.status_code == 200 and response.json()['published'] is False
    args = storage.from_.return_value.upload.call_args.args
    assert args[0] == 'october-2026/001.webp'
    assert Image.open(io.BytesIO(args[1])).format == 'WEBP'
    assert storage.from_.return_value.upload.call_count == 1


def test_admin_must_authenticate_for_import(monkeypatch):
    monkeypatch.setenv('MAGAZINES_ENABLED', 'true')
    app = FastAPI(); app.include_router(routes.router)
    response = TestClient(app).post('/admin/magazines/import', files={'file': ('issue.zip', b'private', 'application/zip')})
    assert response.status_code == 403


def test_duplicate_import_does_not_modify_existing_issue(client, fake_db):
    fake_db.queue(ExecuteResult([{'slug': 'october-2026'}]))
    storage = Mock(); storage.get_bucket.return_value = {'public': False}; fake_db.storage = storage
    response = client.post('/admin/magazines/import', files={'file': ('issue.zip', package(), 'application/zip')})
    assert response.status_code == 409
    storage.from_.assert_not_called()
