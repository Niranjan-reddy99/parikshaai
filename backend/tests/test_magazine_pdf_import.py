import io
from contextlib import nullcontext
from pathlib import Path
from unittest.mock import Mock

import fitz
import pytest
from fastapi import FastAPI, Request
from fastapi.testclient import TestClient
from PIL import Image

from magazine_assets import read_package
from routers import magazines as routes
from scripts import prepare_magazine
from tests.conftest import ExecuteResult


def pdf_bytes(encrypted=False):
    doc = fitz.open()
    for n in range(2):
        page = doc.new_page()
        page.insert_text((40, 60), f'Original local test chapter {n+1}')
    return doc.tobytes(encryption=fitz.PDF_ENCRYPT_AES_256, owner_pw='fixture', user_pw='fixture') if encrypted else doc.tobytes()


@pytest.fixture
def client(monkeypatch, fake_db):
    monkeypatch.setenv('MAGAZINES_ENABLED', 'true')
    monkeypatch.setenv('APP_ROLE', 'admin')
    monkeypatch.setattr(routes, 'supabase', fake_db)
    fake_db.storage = Mock()
    fake_db.storage.get_bucket.return_value = {'public': False}
    app = FastAPI()
    app.include_router(routes.router)
    app.dependency_overrides[routes.verify_admin] = lambda: {'email': 'admin@example.test'}
    @app.middleware('http')
    async def local_peer(request, next_handler):
        request.scope['client'] = ('127.0.0.1', 12345)
        return await next_handler(request)
    return TestClient(app, base_url='http://127.0.0.1:8000')


def upload(client, content=None):
    return client.post('/admin/magazines/import-pdf',
                       files={'file': ('my-magazine.pdf', content if content is not None else pdf_bytes(), 'application/pdf')},
                       data={'title': 'Original local magazine', 'slug': 'local-test-2026', 'month': '2026-09', 'sample_pages': '4'})


def test_local_pdf_converts_then_uploads_only_images(client, fake_db, monkeypatch):
    fake_db.queue(ExecuteResult([]), ExecuteResult([]), ExecuteResult([{'slug': 'local-test-2026'}]), ExecuteResult([{'page': 1}, {'page': 2}]))
    paths = []
    real_prepare = prepare_magazine.prepare
    def prepare(*args, **kwargs):
        paths.append(Path(args[0]))
        assert Path(args[0]).stat().st_mode & 0o777 == 0o600
        return real_prepare(*args, **kwargs)
    monkeypatch.setattr(prepare_magazine, 'prepare', prepare)
    real_import = routes._import_prepared_package
    def import_package(raw):
        manifest, pages = read_package(raw)
        assert manifest.title == 'Original local magazine'
        assert manifest.issue_month == '2026-09-01'
        assert manifest.sample_pages == 2 and len(pages) == 2
        return real_import(raw)
    monkeypatch.setattr(routes, '_import_prepared_package', import_package)
    response = upload(client)
    assert response.status_code == 200 and response.json()['published'] is False
    assert response.json()['page_count'] == 2
    calls = fake_db.storage.from_.return_value.upload.call_args_list
    assert len(calls) == 2
    for call in calls:
        assert call.args[0].endswith('.webp')
        assert Image.open(io.BytesIO(call.args[1])).format == 'WEBP'
    assert paths and not paths[0].parent.exists(), 'All temporary original/package files must be deleted'


@pytest.mark.parametrize('role', ['public', 'both'])
def test_hosted_roles_cannot_convert_pdf_even_with_local_peer(client, monkeypatch, role):
    monkeypatch.setenv('APP_ROLE', role)
    assert upload(client).status_code == 403


def test_remote_peer_cannot_spoof_localhost_headers(monkeypatch):
    monkeypatch.setenv('MAGAZINES_ENABLED', 'true'); monkeypatch.setenv('APP_ROLE', 'admin')
    app = FastAPI(); app.include_router(routes.router)
    app.dependency_overrides[routes.verify_admin] = lambda: {'email': 'admin@example.test'}
    remote_client = TestClient(app, base_url='http://127.0.0.1:8000', headers={'X-Forwarded-For': '127.0.0.1'})
    assert upload(remote_client).status_code == 403


def test_non_local_host_is_rejected(client):
    response = client.post('https://hosted.example.test/admin/magazines/import-pdf',
                           files={'file': ('my.pdf', pdf_bytes(), 'application/pdf')},
                           data={'title': 'Test', 'slug': 'test-2026', 'month': '2026-09'})
    assert response.status_code == 403


def test_invalid_pdf_never_touches_storage(client, fake_db):
    assert upload(client, b'not a pdf').status_code == 400
    fake_db.storage.get_bucket.assert_not_called()


def test_oversized_pdf_never_touches_storage(client, fake_db, monkeypatch):
    monkeypatch.setattr(routes, 'MAX_PDF_BYTES', 10)
    assert upload(client).status_code == 400
    fake_db.storage.get_bucket.assert_not_called()


def test_encrypted_pdf_leaves_no_draft_or_images(client, fake_db):
    fake_db.queue(ExecuteResult([]))
    assert upload(client, pdf_bytes(encrypted=True)).status_code == 400
    fake_db.storage.from_.assert_not_called()


def test_busy_conversion_is_rejected_before_read_or_storage(client, fake_db):
    assert routes._pdf_import_slot.acquire(blocking=False)
    try:
        assert upload(client).status_code == 409
        fake_db.storage.get_bucket.assert_not_called()
    finally:
        routes._pdf_import_slot.release()


def test_pdf_import_does_not_replace_existing_issue(client, fake_db):
    fake_db.queue(ExecuteResult([{'slug': 'local-test-2026'}]))
    assert upload(client).status_code == 409
    fake_db.storage.from_.assert_not_called()


def test_launcher_refuses_wrong_database_and_missing_settings(tmp_path, monkeypatch):
    from importlib.util import module_from_spec, spec_from_file_location
    spec = spec_from_file_location('local_admin_launcher', Path(__file__).resolve().parents[2] / 'scripts/run_magazine_admin.py')
    launcher = module_from_spec(spec); spec.loader.exec_module(launcher)
    env_file = tmp_path / '.env.staging.local'
    env_file.write_text('SUPABASE_URL=https://wrong.supabase.co\nSUPABASE_SERVICE_KEY=inert\nADMIN_API_KEY=inert\nFIREBASE_PROJECT_ID=fixture\n')
    with pytest.raises(ValueError, match='mismatch'):
        launcher.load_staging_environment(env_file, launcher.STAGING_PROJECT)
    env_file.write_text('SUPABASE_URL=https://wrong.supabase.co')
    with pytest.raises(ValueError, match='Missing staging settings'):
        launcher.load_staging_environment(env_file, launcher.STAGING_PROJECT)


def test_launcher_uses_staging_settings_without_editing_file(tmp_path, monkeypatch):
    from importlib.util import module_from_spec, spec_from_file_location
    spec = spec_from_file_location('local_admin_launcher', Path(__file__).resolve().parents[2] / 'scripts/run_magazine_admin.py')
    launcher = module_from_spec(spec); spec.loader.exec_module(launcher)
    env_file = tmp_path / '.env.staging.local'
    text = f'SUPABASE_URL=https://{launcher.STAGING_PROJECT}.supabase.co\nSUPABASE_SERVICE_KEY=inert\nADMIN_API_KEY=inert\nFIREBASE_PROJECT_ID=fixture\n'
    env_file.write_text(text)
    monkeypatch.setenv('SUPABASE_URL', 'https://different.supabase.co')
    environment = launcher.load_staging_environment(env_file, launcher.STAGING_PROJECT)
    assert environment['APP_ROLE'] == 'admin' and environment['MAGAZINES_ENABLED'] == 'true'
    assert environment['VITE_ADMIN_API_URL'] == 'http://127.0.0.1:8000'
    assert 'http://127.0.0.1:4001' in environment['CORS_ORIGINS'].split(',')
    assert 'http://localhost:4001' in environment['CORS_ORIGINS'].split(',')
    assert environment['SUPABASE_URL'] == f'https://{launcher.STAGING_PROJECT}.supabase.co'
    assert env_file.read_text() == text
    monkeypatch.setattr(launcher.socket, 'create_connection', lambda *a, **kw: nullcontext())
    with pytest.raises(ValueError, match='already in use'):
        launcher.check_ports()


def test_launcher_ctrl_c_stops_only_its_own_children(tmp_path, monkeypatch):
    from importlib.util import module_from_spec, spec_from_file_location
    import sys
    spec = spec_from_file_location('local_admin_launcher', Path(__file__).resolve().parents[2] / 'scripts/run_magazine_admin.py')
    launcher = module_from_spec(spec); spec.loader.exec_module(launcher)
    (tmp_path / 'node_modules').mkdir(); (tmp_path / 'backend').mkdir()
    env_file = tmp_path / '.env.staging.local'
    env_file.write_text(f'SUPABASE_URL=https://{launcher.STAGING_PROJECT}.supabase.co\nSUPABASE_SERVICE_KEY=inert\nADMIN_API_KEY=inert\nFIREBASE_PROJECT_ID=fixture\n')
    monkeypatch.setattr(launcher, 'ROOT', tmp_path)
    monkeypatch.setattr(sys, 'argv', ['run_magazine_admin.py'])
    monkeypatch.setattr(launcher, 'check_ports', lambda: None)
    children = [Mock(pid=610001), Mock(pid=610002)]
    for child in children: child.poll.return_value = None
    popen = Mock(side_effect=children); killpg = Mock()
    monkeypatch.setattr(launcher.subprocess, 'Popen', popen)
    monkeypatch.setattr(launcher.os, 'killpg', killpg)
    def interrupt(_): raise KeyboardInterrupt
    monkeypatch.setattr(launcher.time, 'sleep', interrupt)
    assert launcher.main() == 0
    assert {call.args[0] for call in killpg.call_args_list} == {610001, 610002}
    assert all(call.kwargs['start_new_session'] for call in popen.call_args_list)
    assert popen.call_args_list[0].kwargs['env']['APP_ROLE'] == 'admin'
    assert popen.call_args_list[1].kwargs['env']['VITE_MAGAZINES_ENABLED'] == 'true'

def test_local_import_accepts_pdf_larger_than_old_25mb_limit(client,fake_db,monkeypatch):
    fake_db.queue(ExecuteResult([]))
    raw=pdf_bytes()+b'\n'+b' '*(26*1024*1024)
    def prepare(source,output,*args,**kwargs):
        assert source.stat().st_size>25*1024*1024
        output.write_bytes(b'prepared-fixture')
    monkeypatch.setattr(prepare_magazine,'prepare',prepare)
    monkeypatch.setattr(routes,'_import_prepared_package',lambda data:{'published':False,'page_count':2})
    assert upload(client,raw).status_code==200
