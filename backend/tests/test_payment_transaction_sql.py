"""Real PostgreSQL transaction tests. CI uses an isolated local service."""
import os
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
import pytest

DSN = os.getenv('TEST_POSTGRES_DSN')
pytestmark = pytest.mark.skipif(not DSN, reason='Dedicated local PostgreSQL not configured')

@pytest.fixture(scope='module')
def database():
    import psycopg
    from psycopg.conninfo import conninfo_to_dict
    settings = conninfo_to_dict(DSN)
    assert settings.get('host') in {'localhost', '127.0.0.1', '::1'} or settings.get('host', '').startswith('/tmp/')
    assert settings.get('dbname') == 'pariksha_test', 'Only the dedicated disposable test database is allowed'
    with psycopg.connect(DSN, autocommit=True) as db:
        for role in ['anon','authenticated','service_role']:
            if not db.execute('SELECT 1 FROM pg_roles WHERE rolname=%s',(role,)).fetchone():
                db.execute('CREATE ROLE '+role)
        db.execute('''CREATE TABLE IF NOT EXISTS user_subscriptions(firebase_uid text UNIQUE,plan text,status text,plan_expires_at timestamptz,updated_at timestamptz);
        CREATE TABLE IF NOT EXISTS payments(firebase_uid text NOT NULL,razorpay_order_id text UNIQUE,razorpay_payment_id text,razorpay_signature text,amount_paise int,plan text,status text,verified_at timestamptz);''')
        migration = (Path(__file__).resolve().parents[1] / 'migrations/20261014_atomic_payment_activation.sql').read_text()
        db.execute(migration); db.execute(migration)
    return DSN

@pytest.fixture(autouse=True)
def clean(database):
    import psycopg
    with psycopg.connect(database, autocommit=True) as db:
        db.execute('DROP TRIGGER IF EXISTS test_failure ON payments; TRUNCATE payments,user_subscriptions;')

def activate(database, order='order1', payment='payment1', uid='user1'):
    import psycopg
    with psycopg.connect(database, autocommit=True) as db:
        return db.execute("SELECT activate_razorpay_payment(%s,%s,%s,'yearly',59900)",(order,payment,uid)).fetchone()[0]

def test_concurrent_notifications_activate_once(database):
    with ThreadPoolExecutor(max_workers=8) as pool:
        results = list(pool.map(lambda _: activate(database),range(20)))
    assert sum(not row['already_verified'] for row in results) == 1
    assert len({row['expires_at'] for row in results}) == 1

def test_expired_membership_is_not_reactivated_by_old_payment(database):
    import psycopg
    first = activate(database)
    with psycopg.connect(database,autocommit=True) as db:
        db.execute("UPDATE user_subscriptions SET plan_expires_at='2020-01-01',status='expired'")
        replay = activate(database)
        assert replay['already_verified'] and replay['expires_at'] == first['expires_at']
        assert db.execute('SELECT status FROM user_subscriptions').fetchone()[0] == 'expired'

def test_failed_audit_rolls_back_membership_and_payment(database):
    import psycopg
    with psycopg.connect(database,autocommit=True) as db:
        db.execute("""CREATE OR REPLACE FUNCTION fail_audit() RETURNS trigger LANGUAGE plpgsql AS $$BEGIN RAISE EXCEPTION 'audit failed'; END$$;
        CREATE TRIGGER test_failure BEFORE UPDATE ON payments FOR EACH ROW EXECUTE FUNCTION fail_audit();""")
        with pytest.raises(psycopg.Error): activate(database)
        assert db.execute('SELECT count(*) FROM user_subscriptions').fetchone()[0] == 0
        assert db.execute('SELECT count(*) FROM payments').fetchone()[0] == 0

def test_user_roles_cannot_execute_activation(database):
    import psycopg
    with psycopg.connect(database,autocommit=True) as db:
        for role in ['anon','authenticated']:
            db.execute('SET ROLE '+role)
            with pytest.raises(psycopg.errors.InsufficientPrivilege):
                db.execute("SELECT activate_razorpay_payment('x','x','x','yearly',59900)")
            db.execute('RESET ROLE')

def test_one_payment_cannot_activate_another_order(database):
    import psycopg
    activate(database)
    with pytest.raises(psycopg.Error): activate(database,'other-order','payment1','other-user')

def test_gateway_fallback_creates_a_confirmed_audit_row(database):
    import psycopg
    assert not activate(database)['already_verified']
    with psycopg.connect(database,autocommit=True) as db:
        assert db.execute('SELECT status FROM payments').fetchone()[0] == 'paid'
