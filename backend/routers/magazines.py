"""Opt-in, online-only magazine campaigns. No payment/subscription mutation."""
import hashlib
import logging
import os
import threading
import tempfile
from pathlib import Path
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Response, UploadFile, File, Form, Request
from pydantic import BaseModel

from auth import get_current_user, verify_admin, _resolve_uid_pair
from config import supabase
from magazine_assets import BUCKET, MAX_PACKAGE_BYTES, read_package, watermark_page, masked_email
from response_cache import ResponseCache

logger = logging.getLogger('magazines')
_render_slot = threading.BoundedSemaphore(1)
_pdf_import_slot = threading.BoundedSemaphore(1)
# Only source bytes are reused inside this process; personalised output is never
# cached. Publication, entitlement and private-bucket checks run before each use.
_raw_page_cache = ResponseCache(ttl=120, max_entries=12, max_bytes=4 * 1024 * 1024, size_of=len)
MAX_PDF_BYTES = 100 * 1024 * 1024


def enabled():
    if os.getenv('MAGAZINES_ENABLED', '').lower() != 'true':
        raise HTTPException(404, 'Magazines are not enabled.')


router = APIRouter(dependencies=[Depends(enabled)])
PRIVATE_HEADERS = {'Cache-Control': 'private, no-store, max-age=0', 'Vary': 'Authorization',
                   'X-Content-Type-Options': 'nosniff', 'Content-Disposition': 'inline',
                   'Cross-Origin-Resource-Policy': 'same-site'}


def _execute(query):
    try:
        return query.execute().data
    except Exception:
        logger.exception('Magazine database operation failed')
        raise HTTPException(503, 'The magazine service is unavailable. Please retry shortly.')


def _issue(slug: str, published=True):
    query = supabase.table('magazines').select('*').eq('slug', slug)
    if published:
        query = query.eq('published', True)
    rows = _execute(query.limit(1)) or []
    if not rows:
        raise HTTPException(404, 'Magazine not found.')
    return rows[0]


def _owner(user):
    _, legacy = _resolve_uid_pair(user)
    if user.get('auth_provider') == 'supabase' and not legacy:
        raise HTTPException(503, 'Your account is still being linked. Please retry shortly.')
    # Never create a second magazine identity while legacy linking is unresolved.
    return legacy or user['uid']


def _verified_account(user):
    """Read verification/creation time from Auth, never user-editable metadata/claims."""
    if user.get('auth_provider') != 'supabase':
        raise HTTPException(409, 'Please sign in again with Google to use magazine referrals.')
    try:
        account = supabase.auth.admin.get_user_by_id(user['uid']).user
    except Exception:
        raise HTTPException(503, 'Could not verify your account. Please retry.')
    if not account or not account.email_confirmed_at or not account.email:
        raise HTTPException(403, 'Verify your email before using magazine referrals.')
    return account


def _email_hash(email):
    return hashlib.sha256(email.strip().casefold().encode()).hexdigest()


def _status(slug, user):
    account = _verified_account(user)
    result = _execute(supabase.rpc('magazine_referral_status', {
        'p_slug': slug, 'p_owner': _owner(user), 'p_email_hash': _email_hash(account.email),
    }))
    if not isinstance(result, dict) or not isinstance(result.get('unlocked'), bool):
        raise HTTPException(503, 'Could not check reader access.')
    return result, account


@router.get('/magazines')
def list_magazines(response: Response):
    response.headers.update(PRIVATE_HEADERS)
    return {'items': _execute(supabase.table('magazines').select(
        'slug,title,description,issue_month,page_count,sample_pages'
    ).eq('published', True).order('issue_month', desc=True).limit(60)) or []}


@router.get('/magazines/{slug}/access')
def reader_access(slug: str, response: Response, user=Depends(get_current_user)):
    _issue(slug)
    result, _ = _status(slug, user)
    response.headers.update(PRIVATE_HEADERS)
    return result


class ReferralClaim(BaseModel):
    code: UUID


@router.post('/magazines/referrals/claim')
def claim_referral(body: ReferralClaim, response: Response, user=Depends(get_current_user)):
    if os.getenv('MAGAZINE_SALES_ENABLED', '').lower() == 'true':
        raise HTTPException(409, 'This booklet now uses one-time purchases. No invitation is needed.')
    account = _verified_account(user)
    result = _execute(supabase.rpc('claim_magazine_referral', {
        'p_code': str(body.code), 'p_referee_owner': _owner(user),
        'p_email_hash': _email_hash(account.email),
        'p_account_created_at': account.created_at.isoformat(),
    }))
    response.headers.update(PRIVATE_HEADERS)
    return result


def _private_bucket():
    try:
        bucket = supabase.storage.get_bucket(BUCKET)
        public = bucket.get('public') if isinstance(bucket, dict) else getattr(bucket, 'public', None)
        if public is not False:
            raise ValueError('Magazine bucket must be private')
    except Exception:
        logger.exception('Magazine private storage check failed')
        raise HTTPException(503, 'Private magazine storage is not ready.')


def _page(slug, page):
    rows = _execute(supabase.table('magazine_pages').select('object_key,accessible_text')
                    .eq('magazine_slug', slug).eq('page', page).limit(1)) or []
    if not rows:
        raise HTTPException(404, 'Page not found.')
    return rows[0]


def _render(row, label, text, *, thumbnail=False):
    if text:
        return Response(row['accessible_text'], media_type='text/plain', headers=PRIVATE_HEADERS)
    _private_bucket()
    if not _render_slot.acquire(timeout=2):
        raise HTTPException(503, 'The reader is busy. Please retry this page shortly.')
    try:
        raw = _raw_page_cache.get_or_load((BUCKET, row['object_key']),
                                         lambda: supabase.storage.from_(BUCKET).download(row['object_key']))
        content = watermark_page(raw, label, max_width=480 if thumbnail else None)
    except Exception:
        _raw_page_cache.clear()  # A transient bad download must not poison retries.
        logger.exception('Magazine page rendering failed')
        raise HTTPException(503, 'This page could not be loaded. Please retry.')
    finally:
        _render_slot.release()
    return Response(content, media_type='image/webp', headers=PRIVATE_HEADERS)


@router.get('/magazines/{slug}/sample/{page}')
def sample_page(slug: str, page: int, text: bool = Query(False), thumbnail: bool = Query(False)):
    issue = _issue(slug)
    if not 1 <= page <= issue['sample_pages']:
        raise HTTPException(403, 'Only the sample pages are public.')
    return _render(_page(slug, page), 'ParikshaGPT | Sample preview', text, thumbnail=thumbnail)


@router.get('/magazines/{slug}/pages/{page}')
def protected_page(slug: str, page: int, text: bool = Query(False), user=Depends(get_current_user)):
    issue = _issue(slug)
    if not 1 <= page <= issue['page_count']:
        raise HTTPException(404, 'Page not found.')
    access, account = _status(slug, user)
    if not access['unlocked']:
        raise HTTPException(403, 'Invite two new friends who verify their accounts to unlock this issue.')
    reader_id = hashlib.sha256(f'{slug}:{_owner(user)}'.encode()).hexdigest()[:12].upper()
    name = str(user.get('name') or 'Reader')[:45]
    # Put the traceable ID first so long names/domains can never truncate it.
    label = f'PG-{reader_id} | {name} | {masked_email(account.email)}'
    return _render(_page(slug, page), label, text)


@router.get('/admin/magazines', dependencies=[Depends(verify_admin)])
def admin_magazines():
    return {'items': _execute(supabase.table('magazines').select('*').order('created_at', desc=True).limit(100)) or []}


@router.post('/admin/magazines/import', dependencies=[Depends(verify_admin)])
def import_magazine(file: UploadFile = File(...)):
    return _import_prepared_package(file.file.read(MAX_PACKAGE_BYTES + 1))


def _local_pdf_only(request: Request):
    # PDF bytes/conversion must stay on the operator's own machine. Public/hosted
    # backends accept prepared packages only, even for an authenticated admin.
    if (os.getenv('APP_ROLE', '').lower() != 'admin'
            or not request.client or request.client.host not in {'127.0.0.1', '::1'}
            or request.url.hostname not in {'127.0.0.1', 'localhost', '::1'}):
        raise HTTPException(403, 'Direct PDF preparation is available only in the private local admin server.')


@router.post('/admin/magazines/import-pdf', dependencies=[Depends(verify_admin), Depends(_local_pdf_only)])
def import_pdf(
    file: UploadFile = File(...),
    title: str = Form(..., min_length=1, max_length=180),
    slug: str = Form(..., pattern=r'^[a-z0-9][a-z0-9-]{2,79}$'),
    month: str = Form(..., pattern=r'^\d{4}-\d{2}$'),
    sample_pages: int = Form(4, ge=1, le=5),
):
    if not _pdf_import_slot.acquire(blocking=False):
        raise HTTPException(409, 'Another PDF is being prepared. Wait for it to finish before retrying.')
    try:
        raw = file.file.read(MAX_PDF_BYTES + 1)
        if len(raw) > MAX_PDF_BYTES:
            raise HTTPException(400, 'PDF exceeds 100 MB. Optimise the source or use a prepared ZIP.')
        if not raw.lstrip().startswith(b'%PDF-'):
            raise HTTPException(400, 'Choose a valid PDF file.')
        _private_bucket()
        if _execute(supabase.table('magazines').select('slug').eq('slug', slug).limit(1)):
            raise HTTPException(409, 'This issue already exists. Refresh issues before starting another import.')
        from scripts.prepare_magazine import prepare
        # This process runs on the Mac; no PDF is sent to Render or object storage.
        with tempfile.TemporaryDirectory(prefix='pariksha-magazine-') as folder:
            source = Path(folder) / 'source.pdf'
            package = Path(folder) / 'pages.zip'
            source.touch(mode=0o600)
            source.write_bytes(raw)
            try:
                prepare(source, package, slug, title.strip(), month, sample_pages)
            except Exception as exc:
                logger.info('Local magazine PDF preparation failed: %s', type(exc).__name__)
                detail = str(exc) if isinstance(exc, ValueError) else 'This PDF could not be opened. Choose an unencrypted PDF with readable text.'
                raise HTTPException(400, detail[:300])
            return _import_prepared_package(package.read_bytes())
    finally:
        _pdf_import_slot.release()


def _import_prepared_package(raw: bytes):
    try:
        manifest, pages = read_package(raw)
    except Exception as exc:
        raise HTTPException(400, f'Invalid magazine package: {str(exc)[:200]}')
    _private_bucket()
    existing = _execute(supabase.table('magazines').select('slug').eq('slug', manifest.slug).limit(1))
    if existing:
        raise HTTPException(409, 'This issue already exists. Use a new slug for a corrected edition.')
    uploaded = []
    inserted = False
    try:
        # Reserve the slug before uploading. Concurrent imports cannot delete another draft.
        _execute(supabase.table('magazines').insert(manifest.model_dump()))
        inserted = True
        rows = []
        for number, content, accessible_text in pages:
            key = f'{manifest.slug}/{number:03}.webp'
            supabase.storage.from_(BUCKET).upload(key, content, {'content-type': 'image/webp', 'upsert': 'false'})
            uploaded.append(key)
            rows.append({'magazine_slug': manifest.slug, 'page': number, 'object_key': key, 'accessible_text': accessible_text})
        _execute(supabase.table('magazine_pages').insert(rows))
    except Exception:
        logger.exception('Magazine import failed')
        if inserted:
            try:
                if uploaded:
                    supabase.storage.from_(BUCKET).remove(uploaded)
                supabase.table('magazines').delete().eq('slug', manifest.slug).eq('published', False).execute()
            except Exception:
                logger.exception('Unpublished magazine draft cleanup needs admin attention')
        raise HTTPException(503, 'Import failed. Nothing was published. Check the draft before retrying.')
    return {'slug': manifest.slug, 'published': False, 'page_count': len(pages)}


class Publication(BaseModel):
    published: bool


@router.post('/admin/magazines/{slug}/publication', dependencies=[Depends(verify_admin)])
def publish_magazine(slug: str, body: Publication):
    issue = _issue(slug, published=False)
    if body.published:
        _private_bucket()
        pages = _execute(supabase.table('magazine_pages').select('page').eq('magazine_slug', slug)) or []
        if {p['page'] for p in pages} != set(range(1, issue['page_count']+1)):
            raise HTTPException(409, 'Every page must be imported before publication.')
    result = _execute(supabase.table('magazines').update({'published': body.published}).eq('slug', slug))
    if not result:
        raise HTTPException(503, 'Publication was not confirmed.')
    _raw_page_cache.clear()
    return {'slug': slug, 'published': body.published}
