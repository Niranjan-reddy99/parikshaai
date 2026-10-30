import hashlib
import io
from unittest.mock import Mock
from urllib.parse import urlparse, parse_qs

import fitz
import pytest
from botocore.stub import Stubber
from fastapi import FastAPI
from fastapi.testclient import TestClient

from booklet_r2 import R2Booklets
from routers import magazine_sales as sales
from tests.conftest import ExecuteResult as Result
from tests.test_magazine_sales import client, order, BUY


def asset(**overrides):
    return {'magazine_slug':'october-2026','environment':'staging',
            'object_key':'staging/booklets/october-2026/'+'a'*32+'.pdf',
            'file_bytes':1000,'sha256':'b'*64} | overrides


@pytest.fixture
def r2_mode(client, monkeypatch):
    monkeypatch.setenv('MAGAZINE_DELIVERY_MODE', 'r2')
    store = Mock(environment='staging')
    store.download_url.return_value = 'https://fixture.r2.cloudflarestorage.com/signed.pdf'
    monkeypatch.setattr(sales, '_r2_store', lambda: store)
    return store


def test_sdk_signs_private_attachment_with_two_minute_expiry(monkeypatch):
    monkeypatch.setenv('APP_ENV', 'staging')
    store = R2Booklets(); pdf = asset()
    with Stubber(store.client) as stub:
        stub.add_response('head_object', {'ContentLength':1000,'ContentType':'application/pdf','Metadata':{'sha256':'b'*64}},
                          {'Bucket':store.bucket,'Key':pdf['object_key']})
        url = store.download_url('october-2026', pdf)
    parsed = urlparse(url); params = parse_qs(parsed.query)
    assert parsed.scheme == 'https' and parsed.hostname == '0'*32+'.r2.cloudflarestorage.com'
    assert params['X-Amz-Expires'] == ['120']
    assert params['response-content-disposition'] == ['attachment; filename="october-2026.pdf"']
    assert params['response-cache-control'] == ['private, no-store']


@pytest.mark.parametrize('key', ['production/booklets/october-2026/'+'a'*32+'.pdf',
                             'staging/booklets/another-book/'+'a'*32+'.pdf', '../secret.pdf'])
def test_no_signing_cross_book_cross_environment_or_arbitrary_keys(monkeypatch, key):
    monkeypatch.setenv('APP_ENV', 'staging'); store = R2Booklets()
    store.client = Mock()
    with pytest.raises(ValueError): store.download_url('october-2026', asset(object_key=key))
    store.client.head_object.assert_not_called()


def test_changed_file_is_not_signed(monkeypatch):
    monkeypatch.setenv('APP_ENV', 'staging'); store = R2Booklets(); store.client = Mock()
    store.client.head_object.return_value = {'ContentLength':1001,'ContentType':'application/pdf','Metadata':{'sha256':'b'*64}}
    with pytest.raises(ValueError): store.download_url('october-2026', asset())
    store.client.generate_presigned_url.assert_not_called()


def test_r2_checkout_phone_optional_and_no_personal_copy_reserved(client, fake_db, r2_mode):
    calls=[]; original=fake_db.rpc
    fake_db.rpc=lambda name,params: (calls.append((name,params)) or original(name,params))
    fake_db.queue(Result([asset()]),Result(order(status='creating',razorpay_order_id=None,reused=False,delivery_kind='r2',buyer_phone=None)),Result([order()]))
    response=client.post('/magazines/october-2026/purchase',json={'name':'Test Reader'})
    assert response.status_code==200 and response.json()['amount']==4900
    assert calls[0][0]=='begin_r2_magazine_purchase' and calls[0][1]['p_phone'] is None
    assert 'p_storage_budget' not in calls[0][1]
    r2_mode.check.assert_called_once()


def test_missing_or_unavailable_original_blocks_checkout_before_payment(client, fake_db, r2_mode):
    fake_db.queue(Result([]))
    assert client.post('/magazines/october-2026/purchase',json=BUY).status_code==409
    fake_db.queue(Result([asset()]));r2_mode.check.side_effect=RuntimeError('object missing')
    assert client.post('/magazines/october-2026/purchase',json=BUY).status_code==503
    fake_db.provider.order.create.assert_not_called()


def test_paid_r2_download_does_not_generate_pdf_or_contact_gateway(client, fake_db, r2_mode):
    fake_db.queue(Result([order(status='paid',delivery_kind='r2',buyer_phone=None)]),Result([asset()]))
    response=client.post('/magazines/october-2026/download')
    assert response.status_code==200 and response.json()['url']==r2_mode.download_url.return_value
    assert 'no-store' in response.headers['cache-control']
    fake_db.provider.payment.fetch.assert_not_called()
    fake_db.provider.order.create.assert_not_called()


def test_unpaid_account_does_not_receive_link(client, fake_db, r2_mode):
    calls=[]; original=fake_db.table
    fake_db.table=lambda name: (calls.append(name) or original(name))
    fake_db.queue(Result([]))
    assert client.post('/magazines/october-2026/download').status_code==403
    assert calls==['magazine_purchases']
    r2_mode.download_url.assert_not_called()


def test_storage_outage_keeps_paid_purchase_and_allows_retry(client, fake_db, r2_mode):
    fake_db.queue(Result([order(status='paid',delivery_kind='r2')]),Result([asset()]))
    r2_mode.download_url.side_effect=RuntimeError('temporary outage')
    response=client.post('/magazines/october-2026/download')
    assert response.status_code==503 and 'purchase is saved' in response.json()['detail']
    fake_db.provider.order.create.assert_not_called()


def test_status_does_not_expose_private_object_key(client, fake_db, r2_mode):
    fake_db.queue(Result([]),Result([asset()]))
    response=client.get('/magazines/october-2026/purchase')
    assert response.status_code==200 and response.json()['delivery_mode']=='r2'
    assert response.json()['sale_ready'] and 'object_key' not in response.text


def local_admin(monkeypatch):
    monkeypatch.setenv('APP_ROLE','admin')
    app=FastAPI();app.include_router(sales.router)
    app.dependency_overrides[sales.verify_admin]=lambda: {'email':'admin@example.test'}
    @app.middleware('http')
    async def loopback(request,next_handler):
        request.scope['client']=('127.0.0.1',12345)
        return await next_handler(request)
    return TestClient(app,base_url='http://127.0.0.1:8000')


def original_pdf(pages=1):
    with fitz.open() as doc:
        for _ in range(pages):doc.new_page().insert_text((40,60),'Original book text')
        return doc.tobytes()


def test_admin_uploads_exact_original_once_without_watermark(client, fake_db, r2_mode, monkeypatch):
    raw=original_pdf(); fake_db.queue(Result([asset()]))
    def upload(slug,key,path,digest):
        assert path.read_bytes()==raw
        assert digest==hashlib.sha256(raw).hexdigest()
        assert key.startswith('staging/booklets/october-2026/')
    r2_mode.upload.side_effect=upload
    response=local_admin(monkeypatch).post('/admin/magazines/october-2026/download-pdf',files={'file':('book.pdf',raw,'application/pdf')})
    assert response.status_code==200 and response.json()['file_bytes']==len(raw)
    r2_mode.upload.assert_called_once(); r2_mode.check.assert_called_once()


@pytest.mark.parametrize('raw',[b'not a pdf',original_pdf(2)])
def test_invalid_or_wrong_book_length_never_uploaded(client, fake_db, r2_mode, monkeypatch, raw):
    response=local_admin(monkeypatch).post('/admin/magazines/october-2026/download-pdf',files={'file':('book.pdf',raw,'application/pdf')})
    assert response.status_code==400; r2_mode.upload.assert_not_called()


def test_hosted_admin_cannot_receive_original_pdf(client, fake_db, r2_mode):
    response=client.post('/admin/magazines/october-2026/download-pdf',files={'file':('book.pdf',original_pdf(),'application/pdf')})
    assert response.status_code==403; r2_mode.upload.assert_not_called()
