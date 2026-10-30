"""One-time booklet purchases. Never writes Premium memberships or plan payments."""
import hashlib
import hmac
import logging
import os
import re
import secrets
import tempfile
import threading
from datetime import datetime, timezone
from pathlib import Path
from uuid import uuid4

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Response, Query, UploadFile, File
from pydantic import BaseModel, field_validator

from auth import get_current_user, verify_admin
from config import supabase
from booklet_r2 import R2Booklets
from magazine_downloads import DOWNLOAD_BUCKET, prepare_personalised_pdf
from magazine_assets import BUCKET
from routers import magazines as library
from routers import payments as gateway

logger = logging.getLogger('magazine-sales')
router = APIRouter(dependencies=[Depends(library.enabled)])
_generation_slot = threading.BoundedSemaphore(1)


def _delivery_kind():
    kind = os.getenv('MAGAZINE_DELIVERY_MODE', 'r2')
    if kind not in {'r2', 'personalised'}:
        raise HTTPException(503, 'Booklet delivery is not configured.')
    return kind


def _r2_store():
    try:
        return R2Booklets()
    except Exception as exc:
        raise HTTPException(503, 'Private booklet storage is not configured. Please retry later.') from exc


def _r2_asset(slug, required=True):
    rows = _query(supabase.table('magazine_pdf_assets').select('*').eq('magazine_slug', slug)
                  .eq('environment', os.getenv('APP_ENV')).limit(1)) or []
    if not rows and required:
        raise HTTPException(409, 'This PDF is being prepared. Your purchase, if any, is saved.')
    return rows[0] if rows else None


def sales_enabled():
    if os.getenv('MAGAZINE_SALES_ENABLED','').lower() != 'true':
        raise HTTPException(503, 'Booklet purchases are being prepared. Free samples are available.')


def _gateway_mode():
    key = gateway._RAZORPAY_KEY_ID
    if not key or not gateway._RAZORPAY_KEY_SECRET:
        raise HTTPException(503, 'Booklet checkout is not configured.')
    if key.startswith('rzp_test_'):
        return 'test'
    if (key.startswith('rzp_live_') and os.getenv('APP_ENV') == 'production'
            and os.getenv('MAGAZINE_ALLOW_LIVE_PAYMENTS','').lower() == 'true'):
        return 'live'
    raise HTTPException(503, 'Staging booklet purchases require Razorpay test keys.')


def _delivery_mode():
    # Already-paid downloads do not depend on a healthy/configured gateway.
    return 'live' if os.getenv('APP_ENV') == 'production' else 'test'


def _query(query):
    try:
        return query.execute().data
    except Exception as exc:
        logger.error('Booklet purchase database unavailable: %s',type(exc).__name__)
        if 'Booklet storage capacity is full' in str(exc):
            raise HTTPException(409,'Booklet purchases are paused while download storage is expanded. Checkout has not charged you.') from exc
        raise HTTPException(503,'Purchase confirmation is unavailable. Retry here; do not pay again.') from exc


def _rpc(name, params):
    data = _query(supabase.rpc(name,params))
    if isinstance(data,list): data = data[0] if data else None
    if not isinstance(data,dict): raise HTTPException(503,'Purchase confirmation could not be saved. Do not pay again.')
    return data


def _order(order_id):
    rows = _query(supabase.table('magazine_purchases').select('*').eq('razorpay_order_id',order_id).limit(1)) or []
    if not rows: raise HTTPException(404,'Booklet purchase not found.')
    return rows[0]


def _owner(user):
    library._verified_account(user)
    return library._owner(user)


def _public_order(row):
    return {key:row.get(key) for key in ('id','magazine_slug','buyer_name','buyer_phone','status','download_state','delivery_kind')}


class Buyer(BaseModel):
    name: str
    phone: str | None = None
    @field_validator('name')
    @classmethod
    def clean_name(cls,value):
        value = ' '.join(value.split())
        if not 2 <= len(value) <= 80 or any(ord(c)<32 for c in value): raise ValueError('Enter your name (2–80 characters).')
        return value
    @field_validator('phone')
    @classmethod
    def clean_phone(cls,value):
        if value is None or not value.strip(): return None
        digits = re.sub(r'[\s()+-]','',value)
        if digits.startswith('91') and len(digits)==12: digits=digits[2:]
        if not re.fullmatch('[6-9][0-9]{9}',digits): raise ValueError('Enter a valid 10-digit Indian mobile number.')
        return '+91'+digits


@router.get('/magazines/{slug}/purchase')
def purchase_status(slug: str,response: Response,user=Depends(get_current_user)):
    issue=library._issue(slug)
    owner = _owner(user)
    rows = _query(supabase.table('magazine_purchases').select('*').eq('magazine_slug',slug).eq('owner_id',owner).eq('gateway_mode',_delivery_mode()).order('created_at',desc=True).limit(100)) or []
    paid = next((r for r in rows if r['status']=='paid'),None)
    current = paid or next((r for r in rows if r['status']=='created'),None)
    response.headers.update(library.PRIVATE_HEADERS)
    kind = current.get('delivery_kind', 'personalised') if current else _delivery_kind()
    ready = bool(_r2_asset(slug, required=False)) if kind == 'r2' else bool(issue.get('sale_ready'))
    return {'price_paise':4900,'currency':'INR','sale_ready':ready,'delivery_mode':kind,'purchase':_public_order(current) if current else None}


@router.post('/magazines/{slug}/purchase')
def create_purchase(slug: str,body: Buyer,response: Response,user=Depends(get_current_user)):
    sales_enabled();mode=_gateway_mode();issue=library._issue(slug)
    owner=_owner(user)
    if _delivery_kind() == 'r2':
        asset = _r2_asset(slug)
        try: _r2_store().check(slug, asset)
        except HTTPException: raise
        except Exception as exc: raise HTTPException(503, 'This PDF is temporarily unavailable. Checkout has not started.') from exc
        row = _rpc('begin_r2_magazine_purchase', {'p_slug':slug,'p_owner':owner,'p_name':body.name,'p_phone':body.phone,'p_mode':mode})
    else:
        if not body.phone: raise HTTPException(422, 'A mobile number is required for personalised copies.')
        if not issue.get('sale_ready'):raise HTTPException(409,'This booklet download is being prepared. Free samples remain available.')
        try:
            budget=int(os.getenv('MAGAZINE_STORAGE_BUDGET_MB','900'))*1024*1024
            if budget<1:raise ValueError('Invalid storage budget')
        except ValueError as exc:raise HTTPException(503,'Booklet storage budget is not configured.') from exc
        row=_rpc('begin_magazine_purchase',{'p_slug':slug,'p_owner':owner,'p_name':body.name,'p_phone':body.phone,'p_mode':mode,'p_storage_budget':budget})
    response.headers.update(library.PRIVATE_HEADERS)
    if row['status']=='paid':return {'paid':True,'purchase':_public_order(row)}
    if not row.get('razorpay_order_id'):
        if row.get('reused'): raise HTTPException(409,'Checkout is opening. Please retry shortly; do not start another payment.')
        try:
            order=gateway._razorpay_client().order.create({'amount':4900,'currency':'INR','receipt':'mag-'+row['id'],
                'notes':{'product_type':'magazine','purchase_id':row['id'],'magazine_slug':slug,'owner_id':owner}},timeout=10)
        except Exception as exc:
            raise HTTPException(502,'Checkout could not open. No payment was confirmed; retry shortly.') from exc
        if order.get('amount')!=4900 or order.get('currency')!='INR' or not order.get('id'):
            raise HTTPException(502,'Checkout order did not match the booklet price.')
        saved=_query(supabase.table('magazine_purchases').update({'razorpay_order_id':order['id'],'status':'created'}).eq('id',row['id']).eq('status','creating'))
        if not saved:raise HTTPException(503,'Checkout could not be saved. Please retry shortly.')
        row={**row,'razorpay_order_id':order['id'],'status':'created'}
    return {'paid':False,'purchase':_public_order(row),'order_id':row['razorpay_order_id'],'amount':4900,'currency':'INR','key_id':gateway._RAZORPAY_KEY_ID}


class Confirmation(BaseModel):
    order_id: str
    payment_id: str
    signature: str


@router.post('/magazines/{slug}/purchase/recover')
def recover_purchase(slug: str,response: Response,user=Depends(get_current_user)):
    owner=_owner(user)
    rows=_query(supabase.table('magazine_purchases').select('*').eq('magazine_slug',slug).eq('owner_id',owner).eq('gateway_mode',_gateway_mode()).order('created_at',desc=True).limit(100)) or []
    if any(row['status']=='paid' for row in rows):return {'status':'success'}
    # A closed browser/failed callback must not require another payment.
    for row in rows:
        if not row.get('razorpay_order_id'):continue
        try:payments=gateway._razorpay_client().order.payments(row['razorpay_order_id'],timeout=8).get('items',[])
        except Exception as exc:raise HTTPException(503,'Payment check is unavailable. Retry confirmation; do not pay again.') from exc
        for payment in payments:
            if payment.get('status')=='captured' and payment.get('order_id')==row['razorpay_order_id'] and payment.get('amount')==4900 and payment.get('currency')=='INR' and payment.get('id'):
                _confirm(row,payment['id']);response.headers.update(library.PRIVATE_HEADERS);return {'status':'success'}
    response.headers.update(library.PRIVATE_HEADERS)
    return {'status':'pending'}


def _confirm(row,payment_id):
    return _rpc('confirm_magazine_purchase',{'p_order':row['razorpay_order_id'],'p_payment':payment_id,'p_owner':row['owner_id'],'p_amount':4900,'p_currency':'INR'})


@router.post('/magazines/{slug}/purchase/confirm')
def confirm_purchase(slug: str,body: Confirmation,response: Response,user=Depends(get_current_user)):
    if not gateway._RAZORPAY_KEY_SECRET:raise HTTPException(503,'Payment confirmation is unavailable. Do not pay again.')
    expected=hmac.new(gateway._RAZORPAY_KEY_SECRET.encode(),f'{body.order_id}|{body.payment_id}'.encode(),hashlib.sha256).hexdigest()
    if not secrets.compare_digest(expected,body.signature):raise HTTPException(400,'Payment signature verification failed.')
    row=_order(body.order_id)
    if row['owner_id']!=_owner(user) or row['magazine_slug']!=slug:raise HTTPException(403,'This purchase belongs to another account or booklet.')
    if row['gateway_mode']!=_gateway_mode():raise HTTPException(409,'Payment belongs to a different checkout environment.')
    gateway._require_captured_payment(body.order_id,body.payment_id,4900,timeout=10)
    result=_confirm(row,body.payment_id);response.headers.update(library.PRIVATE_HEADERS)
    return {'status':'success',**result}


def process_payment_event(event,data):
    """Called only after the existing shared webhook verifies its signature."""
    payment=data.get('payload',{}).get('payment',{}).get('entity',{})
    hinted=(payment.get('notes') or {}).get('product_type')=='magazine'
    if event not in {'payment.captured','payment.failed'}:return {'status':'ok'} if hinted else None
    try:row=_order(payment.get('order_id',''))
    except HTTPException as exc:
        if hinted and exc.status_code!=404:raise
        # An optional booklet lookup must never break a Premium webhook.
        return None
    if event=='payment.captured':
        if payment.get('amount')!=4900 or payment.get('currency')!='INR' or payment.get('status')!='captured' or not payment.get('id'):
            raise HTTPException(400,'Booklet payment does not match the purchase.')
        if bool(payment.get('live_mode')) != (row['gateway_mode']=='live') and 'live_mode' in payment:
            raise HTTPException(400,'Payment environment mismatch.')
        _confirm(row,payment['id'])
    else:
        _query(supabase.table('magazine_purchases').update({'status':'failed'}).eq('id',row['id']).neq('status','paid'))
    return {'status':'ok'}


def _private_download_bucket():
    try:
        b=supabase.storage.get_bucket(DOWNLOAD_BUCKET)
        if (b.get('public') if isinstance(b,dict) else b.public) is not False:raise ValueError('Public bucket')
    except Exception as exc:raise HTTPException(503,'Private download storage is unavailable. Your purchase is saved.') from exc


def _generate(row):
    key=f"{row['id']}/{row['download_lease']}.pdf"
    try:
        _private_download_bucket();library._private_bucket()
        pages=_query(supabase.table('magazine_pages').select('page,object_key').eq('magazine_slug',row['magazine_slug']).order('page')) or []
        issue=library._issue(row['magazine_slug'])
        if [p['page'] for p in pages]!=list(range(1,issue['page_count']+1)):raise ValueError('Incomplete booklet')
        # Phone and name both appear in the repeated body mark, not only a footer.
        label=f"{row['buyer_name']} / {row['buyer_phone']} | PG-{row['id']}"
        sources=(supabase.storage.from_(BUCKET).download(p['object_key']) for p in pages)
        with tempfile.TemporaryDirectory(prefix='magazine-download-') as folder:
            output=Path(folder)/'copy.pdf';prepare_personalised_pdf(sources,label,output)
            size=output.stat().st_size
            supabase.storage.from_(DOWNLOAD_BUCKET).upload(key,output.read_bytes(),{'content-type':'application/pdf','upsert':'false'})
        completed=_query(supabase.rpc('finish_magazine_download',{'p_purchase':row['id'],'p_lease':row['download_lease'],'p_key':key,'p_bytes':size}))
        if completed is not True:
            if completed is False:
                # A confirmed lost lease cannot reference this unique object.
                supabase.storage.from_(DOWNLOAD_BUCKET).remove([key])
            raise ValueError('Generation lease changed')
    except Exception as exc:
        logger.error('Booklet generation failed for purchase %s: %s',row['id'],type(exc).__name__)
        try:
            # A timed-out finish may have committed. Never delete a paid copy
            # after an ambiguous acknowledgement; the conditional update leaves
            # an already-ready row intact. Unreferenced files need reconciliation.
            _query(supabase.table('magazine_purchases').update({'download_state':'failed','download_lease_until':None}).eq('id',row['id']).eq('download_lease',row['download_lease']).neq('download_state','ready'))
        except Exception:logger.error('Booklet generation retry state needs reconciliation')
    finally:_generation_slot.release()


@router.post('/magazines/{slug}/download')
def prepare_download(slug: str,tasks: BackgroundTasks,response: Response,retry: bool=Query(False),user=Depends(get_current_user)):
    library._issue(slug);owner=_owner(user)
    rows=_query(supabase.table('magazine_purchases').select('*').eq('magazine_slug',slug).eq('owner_id',owner).eq('status','paid').eq('gateway_mode',_delivery_mode()).order('paid_at').limit(1)) or []
    if not rows:raise HTTPException(403,'Purchase this booklet to download it.')
    response.headers.update(library.PRIVATE_HEADERS)
    row=rows[0]
    if row.get('delivery_kind') == 'r2':
        asset = _r2_asset(slug)
        try: url = _r2_store().download_url(slug, asset)
        except HTTPException: raise
        except Exception as exc: raise HTTPException(503, 'Download is temporarily unavailable. Your purchase is saved; retry here, not checkout.') from exc
        return {'state':'ready','url':url,'expires_in':120}
    if row.get('download_state')=='failed' and not retry:
        return {'state':'failed','message':'Your purchase is saved. PDF preparation failed; retry download. Do not pay again.'}
    if row.get('download_state')!='ready':
        if not _generation_slot.acquire(blocking=False):
            response.status_code=202;response.headers['Retry-After']='4';return {'state':'preparing'}
        try:row=_rpc('claim_magazine_download',{'p_purchase':row['id'],'p_owner':owner})
        except Exception:_generation_slot.release();raise
        if row.get('claimed'):
            tasks.add_task(_generate,row);response.status_code=202;response.headers['Retry-After']='4';return {'state':'preparing'}
        _generation_slot.release()
    if row.get('download_state')!='ready':
        response.status_code=202;response.headers['Retry-After']='4';return {'state':'preparing'}
    _private_download_bucket()
    expected_prefix=f"{row['id']}/"
    if not str(row.get('download_key','')).startswith(expected_prefix):raise HTTPException(503,'Personalised download is unavailable. Your purchase is saved.')
    try:
        signed=supabase.storage.from_(DOWNLOAD_BUCKET).create_signed_url(row['download_key'],120,{'download':f'{slug}-personalised.pdf'})
        url=signed.get('signedURL') or signed.get('signedUrl')
        if not url:raise ValueError('Missing signed URL')
    except Exception as exc:raise HTTPException(503,'Download link could not be created. Your purchase is saved; retry download.') from exc
    return {'state':'ready','url':url,'expires_in':120}


@router.get('/admin/magazines/storage-usage',dependencies=[Depends(verify_admin)])
def storage_usage():
    return _rpc('magazine_storage_usage',{})


@router.post('/admin/magazines/{slug}/prepare-sale',dependencies=[Depends(verify_admin),Depends(library._local_pdf_only)])
def prepare_sale(slug: str):
    if _delivery_kind() == 'r2':
        raise HTTPException(409, 'Attach the original PDF with Upload download PDF. Personalised preparation is not needed.')
    issue=library._issue(slug,published=False);library._private_bucket()
    if not _generation_slot.acquire(blocking=False):raise HTTPException(409,'Another booklet is being prepared. Retry shortly.')
    try:
        pages=_query(supabase.table('magazine_pages').select('page,object_key').eq('magazine_slug',slug).order('page')) or []
        if [r['page'] for r in pages]!=list(range(1,issue['page_count']+1)):raise HTTPException(409,'Every page must be imported first.')
        sources=(supabase.storage.from_(BUCKET).download(p['object_key']) for p in pages)
        with tempfile.TemporaryDirectory(prefix='booklet-sale-check-') as folder:
            out=Path(folder)/'check.pdf'
            # Longest allowed name approximates footer wrapping and output size.
            prepare_personalised_pdf(sources,'Sample reader '*5+' / +919876543210 | PG-00000000-0000-0000-0000-000000000000',out)
            size=out.stat().st_size
            if size>44*1024*1024:raise ValueError('Leave headroom for personalised footer size')
        saved=_query(supabase.table('magazines').update({'sale_ready':True,'estimated_copy_bytes':size}).eq('slug',slug))
        if not saved:raise HTTPException(503,'Download readiness was not saved.')
        return {'sale_ready':True,'estimated_copy_bytes':size}
    except HTTPException:raise
    except Exception as exc:raise HTTPException(400,'The booklet could not be prepared within the 45 MB download limit. Optimise it before selling.') from exc
    finally:_generation_slot.release()


@router.get('/admin/magazines/download-pdfs', dependencies=[Depends(verify_admin)])
def list_download_pdfs():
    return {'items': _query(supabase.table('magazine_pdf_assets')
                           .select('magazine_slug,file_bytes,updated_at')
                           .eq('environment', os.getenv('APP_ENV'))) or []}


@router.post('/admin/magazines/{slug}/download-pdf', dependencies=[Depends(verify_admin), Depends(library._local_pdf_only)])
def upload_download_pdf(slug: str, file: UploadFile = File(...)):
    """The reviewed original is uploaded once from the private local admin."""
    import fitz
    issue = library._issue(slug, published=False)
    store = _r2_store()
    if not _generation_slot.acquire(blocking=False):
        raise HTTPException(409, 'Another booklet upload is running. Retry shortly.')
    try:
        with tempfile.TemporaryDirectory(prefix='booklet-r2-') as folder:
            path = Path(folder) / 'original.pdf'
            digest = hashlib.sha256(); size = 0
            with path.open('wb') as output:
                while chunk := file.file.read(256 * 1024):
                    size += len(chunk)
                    if size > library.MAX_PDF_BYTES:
                        raise HTTPException(413, 'PDF limit is 100 MB.')
                    digest.update(chunk); output.write(chunk)
            try:
                with fitz.open(path) as document:
                    if (not document.is_pdf or document.needs_pass or document.page_count != issue['page_count']
                            or not 1 <= document.page_count <= 200):
                        raise ValueError('PDF does not match the reviewed issue')
            except Exception as exc:
                raise HTTPException(400, 'Choose an unlocked PDF with the same page count as this issue (maximum 200 pages).') from exc
            key = f'{store.environment}/booklets/{slug}/{uuid4().hex}.pdf'
            store.upload(slug, key, path, digest.hexdigest())
            asset = {'magazine_slug':slug,'environment':store.environment,'object_key':key,
                     'file_bytes':size,'sha256':digest.hexdigest(),'updated_at':datetime.now(timezone.utc).isoformat()}
            store.check(slug, asset)
            saved = _query(supabase.table('magazine_pdf_assets').upsert(asset, on_conflict='magazine_slug,environment'))
            if not saved: raise HTTPException(503, 'Upload could not be recorded. Refresh download files before retrying.')
        # Keep immutable old versions: outstanding signed links remain valid for
        # at most two minutes. Never delete after an ambiguous database response.
        return {'ready':True,'file_bytes':size}
    except HTTPException: raise
    except Exception as exc:
        logger.error('Private PDF upload failed: %s', type(exc).__name__)
        raise HTTPException(503, 'Private PDF upload failed. Refresh download files before retrying.') from exc
    finally:
        file.file.close(); _generation_slot.release()
