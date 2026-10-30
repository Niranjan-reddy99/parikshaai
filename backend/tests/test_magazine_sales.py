import hashlib
import hmac
import io
import json
import threading
from unittest.mock import Mock

import fitz
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from PIL import Image
from magazine_downloads import prepare_personalised_pdf
from routers import magazine_sales as sales, payments as gateway
from tests.conftest import ExecuteResult as Result

ID='11111111-1111-4111-8111-111111111111'
LEASE='22222222-2222-4222-8222-222222222222'
def order(**change):
    return dict(id=ID,magazine_slug='october-2026',owner_id='reader',buyer_name='Test Reader',buyer_phone='+919876543210',amount_paise=4900,currency='INR',gateway_mode='test',status='created',razorpay_order_id='order_book',download_state='pending')|change
BUY={'name':'Test Reader','phone':'9876543210','amount':1}
SIG=hmac.new(b'fixture-secret',b'order_book|pay_book',hashlib.sha256).hexdigest()
CONF={'order_id':'order_book','payment_id':'pay_book','signature':SIG}
@pytest.fixture
def client(monkeypatch,fake_db):
    for k,v in [('MAGAZINES_ENABLED','true'),('MAGAZINE_SALES_ENABLED','true'),('APP_ENV','staging'),('MAGAZINE_DELIVERY_MODE','personalised')]:monkeypatch.setenv(k,v)
    monkeypatch.setattr(sales,'supabase',fake_db);monkeypatch.setattr(sales,'_owner',lambda user:user['uid'])
    monkeypatch.setattr(sales.library,'_issue',lambda *a,**k:dict(slug='october-2026',page_count=1,sale_ready=True,published=True))
    monkeypatch.setattr(sales.library,'_private_bucket',lambda:None);monkeypatch.setattr(sales,'_generation_slot',threading.BoundedSemaphore(1))
    for k,v in [('_RAZORPAY_KEY_ID','rzp_test_fixture'),('_RAZORPAY_KEY_SECRET','fixture-secret'),('_RAZORPAY_WEBHOOK_SECRET','fixture-webhook')]:monkeypatch.setattr(gateway,k,v)
    provider=Mock();provider.order.create.return_value={'id':'order_book','amount':4900,'currency':'INR'}
    provider.payment.fetch.return_value={'id':'pay_book','order_id':'order_book','amount':4900,'currency':'INR','status':'captured'}
    monkeypatch.setattr(gateway,'_razorpay_client',lambda:provider);fake_db.provider=provider
    app=FastAPI();app.include_router(sales.router);app.include_router(gateway.router)
    app.dependency_overrides[sales.get_current_user]=lambda:{'uid':'reader'}
    app.dependency_overrides[sales.verify_admin]=lambda:{'email':'admin@example.test'}
    return TestClient(app)

def test_no_sale_when_disabled_or_live_keys_on_staging(client,fake_db,monkeypatch):
    monkeypatch.delenv('MAGAZINE_SALES_ENABLED')
    assert client.post('/magazines/october-2026/purchase',json=BUY).status_code==503
    monkeypatch.setenv('MAGAZINE_SALES_ENABLED','true');monkeypatch.setattr(gateway,'_RAZORPAY_KEY_ID','rzp_live_fixture')
    assert client.post('/magazines/october-2026/purchase',json=BUY).status_code==503
    fake_db.provider.order.create.assert_not_called()

def test_price_is_server_owned_and_order_saved_before_checkout(client,fake_db):
    fake_db.queue(Result(order(status='creating',razorpay_order_id=None,reused=False)),Result([order()]))
    r=client.post('/magazines/october-2026/purchase',json=BUY)
    assert r.status_code==200 and r.json()['amount']==4900
    payload=fake_db.provider.order.create.call_args.args[0]
    assert payload['amount']==4900 and payload['notes']['product_type']=='magazine' and payload['receipt']=='mag-'+ID
    assert 'phone' not in str(payload['notes'])

def test_database_failure_never_starts_checkout(client,fake_db):
    fake_db.queue(RuntimeError('missing migration'))
    assert client.post('/magazines/october-2026/purchase',json=BUY).status_code==503
    fake_db.provider.order.create.assert_not_called()

@pytest.mark.parametrize('status',['created','paid'])
def test_repeated_purchase_reuses_saved_order(client,fake_db,status):
    fake_db.queue(Result(order(status=status,reused=True)))
    assert client.post('/magazines/october-2026/purchase',json=BUY).status_code==200
    fake_db.provider.order.create.assert_not_called()

@pytest.mark.parametrize('phone',['123','1234567890','9876543210<script>'])
def test_invalid_phone_rejected(client,fake_db,phone):
    assert client.post('/magazines/october-2026/purchase',json=BUY|{'phone':phone}).status_code==422
    fake_db.provider.order.create.assert_not_called()

def test_uncertified_download_cannot_be_sold(client,fake_db,monkeypatch):
    monkeypatch.setattr(sales.library,'_issue',lambda *a,**k:{'sale_ready':False})
    assert client.post('/magazines/october-2026/purchase',json=BUY).status_code==409
    fake_db.provider.order.create.assert_not_called()

def test_captured_payment_activates_only_booklet_rpc(client,fake_db):
    calls=[];real=fake_db.rpc;fake_db.rpc=lambda n,p:(calls.append((n,p)) or real(n,p))
    fake_db.queue(Result([order()]),Result({'purchase_id':ID,'already_verified':False}))
    r=client.post('/magazines/october-2026/purchase/confirm',json=CONF)
    assert r.status_code==200 and r.json()['status']=='success'
    assert calls[0][0]=='confirm_magazine_purchase' and calls[0][1]['p_amount']==4900
    assert 'no-store' in r.headers['cache-control']

@pytest.mark.parametrize('change',[{'owner_id':'other'},{'magazine_slug':'other'}])
def test_payment_cannot_move_to_another_account_or_book(client,fake_db,change):
    fake_db.queue(Result([order(**change)]))
    assert client.post('/magazines/october-2026/purchase/confirm',json=CONF).status_code==403
    fake_db.provider.payment.fetch.assert_not_called()

@pytest.mark.parametrize('change',[{'status':'authorized'},{'amount':1},{'currency':'USD'},{'order_id':'other'}])
def test_signature_alone_does_not_unlock(client,fake_db,change):
    fake_db.queue(Result([order()]));fake_db.provider.payment.fetch.return_value.update(change)
    assert client.post('/magazines/october-2026/purchase/confirm',json=CONF).status_code in {400,409}

def test_bad_signature_does_not_touch_purchase(client):
    assert client.post('/magazines/october-2026/purchase/confirm',json=CONF|{'signature':'forged'}).status_code==400

def test_signed_webhook_recovers_missed_browser_callback(client,fake_db):
    fake_db.queue(Result([order()]),Result({'purchase_id':ID,'already_verified':False}))
    event={'event':'payment.captured','payload':{'payment':{'entity':fake_db.provider.payment.fetch.return_value|{'notes':{'product_type':'magazine'}}}}}
    body=json.dumps(event).encode();signature=hmac.new(b'fixture-webhook',body,hashlib.sha256).hexdigest()
    assert client.post('/payment/webhook',content=body,headers={'x-razorpay-signature':signature}).status_code==200

def test_webhook_identifies_booklet_when_notes_are_missing(client,fake_db):
    fake_db.queue(Result([order()]),Result({'purchase_id':ID,'already_verified':True}))
    assert gateway._process_payment_event('payment.captured',{'payload':{'payment':{'entity':fake_db.provider.payment.fetch.return_value}}})=={'status':'ok'}

def test_booklet_lookup_outage_does_not_intercept_premium(client,fake_db):
    fake_db.queue(RuntimeError('booklet database unavailable'))
    assert sales.process_payment_event('payment.captured',{'payload':{'payment':{'entity':{'order_id':'premium'}}}}) is None

def test_recovery_needs_no_browser_receipt(client,fake_db):
    fake_db.queue(Result([order()]),Result({'purchase_id':ID,'already_verified':False}))
    fake_db.provider.order.payments.return_value={'items':[fake_db.provider.payment.fetch.return_value]}
    assert client.post('/magazines/october-2026/purchase/recover').json()['status']=='success'

def test_unpaid_user_cannot_download(client,fake_db):
    fake_db.queue(Result([]));assert client.post('/magazines/october-2026/download').status_code==403

def test_repeat_download_reuses_private_copy_without_gateway(client,fake_db,monkeypatch):
    ready=order(status='paid',download_state='ready',download_key=ID+'/'+LEASE+'.pdf',claimed=False)
    fake_db.queue(Result([ready]),Result(ready))
    store=Mock();store.get_bucket.return_value={'public':False};store.from_.return_value.create_signed_url.return_value={'signedURL':'https://storage.example.test/signed-copy'};fake_db.storage=store
    monkeypatch.setattr(gateway,'_RAZORPAY_KEY_SECRET','')
    r=client.post('/magazines/october-2026/download')
    assert r.status_code==200 and r.json()['state']=='ready'
    store.from_.return_value.download.assert_not_called()
    assert store.from_.return_value.create_signed_url.call_args.args[1]==120

def test_public_download_bucket_is_blocked(client,fake_db):
    ready=order(status='paid',download_state='ready',download_key=ID+'/'+LEASE+'.pdf',claimed=False)
    fake_db.queue(Result([ready]),Result(ready));fake_db.storage=Mock();fake_db.storage.get_bucket.return_value={'public':True}
    assert client.post('/magazines/october-2026/download').status_code==503

@pytest.mark.parametrize('fail',[False,True])
def test_generation_updates_delivery_separately_from_payment(client,fake_db,monkeypatch,fail):
    working=order(status='paid',claimed=True,download_lease=LEASE,download_state='working')
    fake_db.queue(Result([working]),Result(working),Result([{'page':1,'object_key':'private/page.webp'}]),Result([] if fail else True))
    store=Mock();store.get_bucket.return_value={'public':False};fake_db.storage=store
    def generate(pages,label,path):
        assert 'Test Reader' in label and '+919876543210' in label and ID in label
        if fail:raise RuntimeError('generation failed')
        path.write_bytes(b'%PDF-personalised-fixture')
    monkeypatch.setattr(sales,'prepare_personalised_pdf',generate)
    assert client.post('/magazines/october-2026/download').status_code==202
    assert store.from_.return_value.upload.call_count==(0 if fail else 1)
    assert sales._generation_slot.acquire(blocking=False);sales._generation_slot.release()

def test_pdf_contains_only_pre_watermarked_images_including_telugu_name(tmp_path):
    source=io.BytesIO();Image.new('RGB',(800,1000),'white').save(source,'WEBP')
    a=tmp_path/'a.pdf';b=tmp_path/'b.pdf'
    prepare_personalised_pdf(iter([source.getvalue()]),'నిరంజన్ / +919876543210 | PG-DEMO-001',a)
    prepare_personalised_pdf(iter([source.getvalue()]),'Other Reader / +919999999999 | PG-DEMO-002',b)
    with fitz.open(a) as first,fitz.open(b) as second:
        assert len(first)==1 and first[0].get_text()=='' and len(first[0].get_images())==1
        assert first.extract_image(first[0].get_images()[0][0])['image']!=second.extract_image(second[0].get_images()[0][0])['image']

def test_failed_generation_is_not_automatically_restarted_on_every_poll(client,fake_db):
    fake_db.queue(Result([order(status='paid',download_state='failed')]))
    response=client.post('/magazines/october-2026/download')
    assert response.status_code==200 and response.json()['state']=='failed'

def test_untrusted_product_note_cannot_divert_an_existing_premium_order(client,fake_db):
    fake_db.queue(Result([]))
    event={'payload':{'payment':{'entity':{'order_id':'premium','notes':{'product_type':'magazine'}}}}}
    assert sales.process_payment_event('payment.captured',event) is None

def test_ambiguous_finish_acknowledgement_never_deletes_uploaded_paid_copy(client,fake_db,monkeypatch):
    working=order(status='paid',claimed=True,download_lease=LEASE,download_state='working')
    fake_db.queue(Result([working]),Result(working),Result([{'page':1,'object_key':'private/page.webp'}]),RuntimeError('acknowledgement lost'),Result([]))
    store=Mock();store.get_bucket.return_value={'public':False};fake_db.storage=store
    monkeypatch.setattr(sales,'prepare_personalised_pdf',lambda pages,label,path:path.write_bytes(b'%PDF-paid-copy'))
    assert client.post('/magazines/october-2026/download').status_code==202
    store.from_.return_value.upload.assert_called_once()
    store.from_.return_value.remove.assert_not_called()
