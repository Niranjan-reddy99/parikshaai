"""R2 entitlements use the isolated local PostgreSQL fixture, never Supabase."""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import pytest

from tests.test_magazine_purchase_sql import DSN, database as legacy_database

pytestmark=pytest.mark.skipif(not DSN,reason='Dedicated local PostgreSQL not configured')


@pytest.fixture(scope='module')
def database(legacy_database):
    import psycopg
    migration=(Path(__file__).resolve().parents[1]/'migrations/20261030_magazine_r2_downloads.sql').read_text()
    with psycopg.connect(legacy_database,autocommit=True) as db:
        db.execute(migration);db.execute(migration)
    return legacy_database


@pytest.fixture(autouse=True)
def seed(database):
    import psycopg
    with psycopg.connect(database,autocommit=True) as db:
        db.execute('TRUNCATE magazines CASCADE')
        db.execute("INSERT INTO magazines(slug,title,issue_month,page_count,sample_pages,published) VALUES('october-2026','Exam notes','2026-10-01',1,1,true)")
        db.execute("INSERT INTO magazine_pdf_assets(magazine_slug,environment,object_key,file_bytes,sha256) VALUES('october-2026','staging',%s,26214400,%s)",('staging/booklets/october-2026/'+'a'*32+'.pdf','b'*64))


def begin(database,owner='reader',mode='test'):
    import psycopg
    with psycopg.connect(database,autocommit=True) as db:
        return db.execute("SELECT begin_r2_magazine_purchase('october-2026',%s,'Test Reader',NULL,%s)",(owner,mode)).fetchone()[0]


def test_optional_phone_no_personal_copy_allocation(database):
    row=begin(database)
    assert row['buyer_phone'] is None and row['delivery_kind']=='r2'
    import psycopg
    with psycopg.connect(database,autocommit=True) as db:
        assert db.execute('SELECT magazine_storage_usage()').fetchone()[0]['reserved_bytes']==0


def test_concurrent_checkout_reserves_one_order(database):
    with ThreadPoolExecutor(6) as pool:rows=list(pool.map(lambda _:begin(database),range(12)))
    assert len({row['id'] for row in rows})==1 and sum(not row['reused'] for row in rows)==1


def test_many_buyers_share_one_asset_without_storage_reservation(database):
    with ThreadPoolExecutor(6) as pool:list(pool.map(lambda owner:begin(database,owner),[f'reader-{n}' for n in range(20)]))
    import psycopg
    with psycopg.connect(database,autocommit=True) as db:
        assert db.execute('SELECT count(*) FROM magazine_pdf_assets').fetchone()[0]==1
        assert db.execute('SELECT magazine_storage_usage()').fetchone()[0]['reserved_bytes']==0


def test_payment_confirmation_remains_idempotent_and_owner_checked(database):
    import psycopg
    row=begin(database)
    with psycopg.connect(database,autocommit=True) as db:
        db.execute("UPDATE magazine_purchases SET status='created',razorpay_order_id='r2-order' WHERE id=%s",(row['id'],))
        with pytest.raises(psycopg.Error):db.execute("SELECT confirm_magazine_purchase('r2-order','r2-payment','other',4900,'INR')")
        assert not db.execute("SELECT confirm_magazine_purchase('r2-order','r2-payment','reader',4900,'INR')").fetchone()[0]['already_verified']
        assert db.execute("SELECT confirm_magazine_purchase('r2-order','r2-payment','reader',4900,'INR')").fetchone()[0]['already_verified']
    assert begin(database)['status']=='paid'


@pytest.mark.parametrize('role',['anon','authenticated'])
def test_private_keys_and_purchase_rpc_not_available_to_browser(database,role):
    import psycopg
    with psycopg.connect(database,autocommit=True) as db:
        db.execute('SET ROLE '+role)
        for statement in ['SELECT * FROM magazine_pdf_assets',"SELECT begin_r2_magazine_purchase('october-2026','reader','Reader',NULL,'test')"]:
            with pytest.raises(psycopg.errors.InsufficientPrivilege):db.execute(statement)


def test_staging_asset_cannot_back_live_checkout(database):
    import psycopg
    with pytest.raises(psycopg.Error):begin(database,mode='live')


def test_no_checkout_for_unpublished_book(database):
    import psycopg
    with psycopg.connect(database,autocommit=True) as db:db.execute('UPDATE magazines SET published=false')
    with pytest.raises(psycopg.Error):begin(database)
