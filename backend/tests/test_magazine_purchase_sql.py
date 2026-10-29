"""Actual transactions against the isolated local database, never Supabase."""
import os
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import pytest

DSN=os.getenv('TEST_POSTGRES_DSN')
pytestmark=pytest.mark.skipif(not DSN,reason='Dedicated local PostgreSQL not configured')
@pytest.fixture(scope='module')
def database():
    import psycopg
    from psycopg.conninfo import conninfo_to_dict
    c=conninfo_to_dict(DSN);assert c.get('host') in {'localhost','127.0.0.1','::1'} and c.get('dbname')=='pariksha_test'
    with psycopg.connect(DSN,autocommit=True) as db:
        for role in ['anon','authenticated','service_role']:
            if not db.execute('SELECT 1 FROM pg_roles WHERE rolname=%s',(role,)).fetchone():db.execute('CREATE ROLE '+role)
        db.execute('CREATE SCHEMA IF NOT EXISTS storage; CREATE TABLE IF NOT EXISTS storage.buckets(id text PRIMARY KEY,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]); CREATE TABLE IF NOT EXISTS storage.objects(id text PRIMARY KEY,bucket_id text,name text,metadata jsonb); ALTER TABLE storage.objects ADD COLUMN IF NOT EXISTS metadata jsonb;')
        root=Path(__file__).resolve().parents[1]/'migrations'
        db.execute((root/'20261028_magazine_reader.sql').read_text())
        migration=(root/'20261029_magazine_purchases.sql').read_text();db.execute(migration);db.execute(migration)
    return DSN
@pytest.fixture(autouse=True)
def clean(database):
    import psycopg
    with psycopg.connect(database,autocommit=True) as db:
        db.execute('TRUNCATE magazines CASCADE')
        db.execute("INSERT INTO magazines(slug,title,issue_month,page_count,sample_pages,published,sale_ready) VALUES('october-2026','Exam notes','2026-10-01',1,1,true,true)")

def begin(database,owner='reader',slug='october-2026'):
    import psycopg
    with psycopg.connect(database,autocommit=True) as db:
        return db.execute("SELECT begin_magazine_purchase(%s,%s,'Test Reader','+919876543210','test',1073741824)",(slug,owner)).fetchone()[0]
def ordered(database,owner='reader',gateway='order1'):
    import psycopg
    row=begin(database,owner)
    with psycopg.connect(database,autocommit=True) as db:db.execute("UPDATE magazine_purchases SET status='created',razorpay_order_id=%s WHERE id=%s",(gateway,row['id']))
    return row

def confirm(database,gateway='order1',payment='payment1',owner='reader',amount=4900):
    import psycopg
    with psycopg.connect(database,autocommit=True) as db:return db.execute("SELECT confirm_magazine_purchase(%s,%s,%s,%s,'INR')",(gateway,payment,owner,amount)).fetchone()[0]

def test_concurrent_checkout_reserves_one_snapshot(database):
    with ThreadPoolExecutor(6) as pool:rows=list(pool.map(lambda _:begin(database),range(12)))
    assert len({r['id'] for r in rows})==1 and sum(not r['reused'] for r in rows)==1

def test_concurrent_confirmation_records_one_payment(database):
    ordered(database)
    with ThreadPoolExecutor(6) as pool:rows=list(pool.map(lambda _:confirm(database),range(12)))
    assert sum(not r['already_verified'] for r in rows)==1
    assert begin(database)['status']=='paid'

@pytest.mark.parametrize('owner,amount',[('other',4900),('reader',1)])
def test_confirmation_rejects_owner_and_price_tampering(database,owner,amount):
    import psycopg
    ordered(database)
    with pytest.raises(psycopg.Error):confirm(database,owner=owner,amount=amount)
    with psycopg.connect(database,autocommit=True) as db:assert db.execute('SELECT status FROM magazine_purchases').fetchone()[0]=='created'

def test_payment_cannot_purchase_two_books_or_buyers(database):
    import psycopg
    ordered(database);confirm(database)
    ordered(database,'other','order2')
    with pytest.raises(psycopg.Error):confirm(database,'order2','payment1','other')

def test_late_success_after_failure_is_recoverable(database):
    import psycopg
    ordered(database)
    with psycopg.connect(database,autocommit=True) as db:db.execute("UPDATE magazine_purchases SET status='failed'")
    assert not confirm(database)['already_verified']

def test_only_one_worker_can_claim_pdf_and_only_its_lease_can_publish(database):
    import psycopg
    row=ordered(database);confirm(database)
    def claim(_):
        with psycopg.connect(database,autocommit=True) as db:return db.execute('SELECT claim_magazine_download(%s,%s)',(row['id'],'reader')).fetchone()[0]
    with ThreadPoolExecutor(6) as pool:claims=list(pool.map(claim,range(12)))
    assert sum(r['claimed'] for r in claims)==1
    lease=next(r for r in claims if r['claimed'])['download_lease'];key=row['id']+'/'+lease+'.pdf'
    with psycopg.connect(database,autocommit=True) as db:
        assert not db.execute("SELECT finish_magazine_download(%s,'00000000-0000-0000-0000-000000000000',%s,100)",(row['id'],key)).fetchone()[0]
        assert db.execute('SELECT finish_magazine_download(%s,%s,%s,100)',(row['id'],lease,key)).fetchone()[0]
    assert claim(0)['download_state']=='ready' and not claim(0)['claimed']

def test_expired_lease_can_retry_without_losing_purchase(database):
    import psycopg
    row=ordered(database);confirm(database)
    with psycopg.connect(database,autocommit=True) as db:
        first=db.execute("SELECT claim_magazine_download(%s,'reader')",(row['id'],)).fetchone()[0]
        db.execute("UPDATE magazine_purchases SET download_lease_until=now()-interval '1 minute'")
        second=db.execute("SELECT claim_magazine_download(%s,'reader')",(row['id'],)).fetchone()[0]
        assert second['claimed'] and first['download_lease']!=second['download_lease']
        assert db.execute('SELECT status FROM magazine_purchases').fetchone()[0]=='paid'

@pytest.mark.parametrize('role',['anon','authenticated'])
def test_browser_roles_cannot_read_phones_forge_payments_or_claim_download(database,role):
    import psycopg
    with psycopg.connect(database,autocommit=True) as db:
        db.execute('SET ROLE '+role)
        for query in ['SELECT * FROM magazine_purchases',"SELECT begin_magazine_purchase('october-2026','forged','Reader','+919876543210','test',1073741824)","SELECT magazine_storage_usage()"]:
            with pytest.raises(psycopg.errors.InsufficientPrivilege):db.execute(query)

def test_sale_migration_does_not_touch_premium_memberships(database):
    import psycopg
    sql=(Path(__file__).resolve().parents[1]/'migrations/20261029_magazine_purchases.sql').read_text()
    assert 'user_subscriptions' not in sql and 'public.payments' not in sql

def test_disabled_sale_cannot_reserve_checkout(database):
    import psycopg
    with psycopg.connect(database,autocommit=True) as db:db.execute('UPDATE magazines SET sale_ready=false')
    with pytest.raises(psycopg.Error):begin(database)

def test_storage_capacity_is_reserved_atomically_before_checkout(database):
    import psycopg
    def reserve(owner):
        try:
            with psycopg.connect(database,autocommit=True) as db:
                return db.execute("SELECT begin_magazine_purchase('october-2026',%s,'Reader','+919876543210','test',52428800)",(owner,)).fetchone()[0]
        except psycopg.Error as error:
            assert 'storage capacity is full' in str(error)
            return None
    with ThreadPoolExecutor(2) as pool:results=list(pool.map(reserve,['one','two']))
    assert sum(r is not None for r in results)==1
    with psycopg.connect(database,autocommit=True) as db:assert db.execute('SELECT count(*) FROM magazine_purchases').fetchone()[0]==1

@pytest.mark.parametrize('role',['anon','authenticated'])
def test_private_pdfs_remain_hidden_alongside_broad_storage_policies(database,role):
    import psycopg
    with psycopg.connect(database) as db:
        db.execute('ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY; GRANT USAGE ON SCHEMA storage TO anon,authenticated; GRANT SELECT ON storage.objects TO anon,authenticated;')
        db.execute('DROP POLICY IF EXISTS booklet_test_broad ON storage.objects; CREATE POLICY booklet_test_broad ON storage.objects FOR SELECT TO public USING (true)')
        db.execute("INSERT INTO storage.objects(id,bucket_id,name,metadata) VALUES('booklet-private-fixture','magazine-downloads','copy.pdf','{\"size\":100}')")
        db.execute('SET LOCAL ROLE '+role)
        assert db.execute("SELECT id FROM storage.objects WHERE id='booklet-private-fixture'").fetchall()==[]
        db.rollback()
