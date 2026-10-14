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


def test_new_shorter_plan_preserves_existing_paid_expiry(database):
    import psycopg
    with psycopg.connect(database, autocommit=True) as db:
        expiry = db.execute("SELECT now() + interval '500 days'").fetchone()[0]
        db.execute("INSERT INTO user_subscriptions VALUES ('user1','yearly','active',%s,now())", (expiry,))
        result = db.execute("SELECT activate_razorpay_payment('renewal','new-payment','user1','half_yearly',29900)").fetchone()[0]
        assert not result['already_verified']
        assert db.execute('SELECT plan_expires_at FROM user_subscriptions').fetchone()[0] == expiry


def test_failed_renewal_preserves_existing_subscription(database):
    import psycopg
    first = activate(database)
    with psycopg.connect(database, autocommit=True) as db:
        previous = db.execute('SELECT * FROM user_subscriptions').fetchone()
        db.execute("""CREATE OR REPLACE FUNCTION fail_audit() RETURNS trigger LANGUAGE plpgsql AS $$BEGIN RAISE EXCEPTION 'audit failed'; END$$;
        CREATE TRIGGER test_failure BEFORE UPDATE ON payments FOR EACH ROW EXECUTE FUNCTION fail_audit();""")
        with pytest.raises(psycopg.Error):
            activate(database, 'renewal', 'new-payment')
        assert db.execute('SELECT * FROM user_subscriptions').fetchone() == previous
        assert db.execute('SELECT activation_expires_at::text FROM payments').fetchone()[0]
        assert first['expires_at']


def test_legacy_paid_row_keeps_membership_without_reactivation(database):
    import psycopg
    with psycopg.connect(database, autocommit=True) as db:
        db.execute("INSERT INTO user_subscriptions VALUES ('user1','pro','active',now()+interval '100 days',now())")
        db.execute("INSERT INTO payments(firebase_uid,razorpay_order_id,razorpay_payment_id,amount_paise,plan,status) VALUES ('user1','order1','payment1',59900,'yearly','paid')")
        previous = db.execute('SELECT * FROM user_subscriptions').fetchone()
        assert activate(database)['already_verified']
        assert db.execute('SELECT * FROM user_subscriptions').fetchone() == previous


def test_migration_does_not_modify_existing_memberships(database):
    import psycopg
    activate(database)
    migration = (Path(__file__).resolve().parents[1] / 'migrations/20261014_atomic_payment_activation.sql').read_text()
    with psycopg.connect(database, autocommit=True) as db:
        before = db.execute('SELECT * FROM user_subscriptions').fetchall()
        payments = db.execute('SELECT * FROM payments').fetchall()
        db.execute(migration)
        assert db.execute('SELECT * FROM user_subscriptions').fetchall() == before
        assert db.execute('SELECT * FROM payments').fetchall() == payments


def test_unlimited_membership_cannot_be_replaced_with_finite_expiry(database):
    import psycopg
    with psycopg.connect(database, autocommit=True) as db:
        db.execute("INSERT INTO user_subscriptions VALUES ('user1','pro','active',NULL,now())")
        before = db.execute('SELECT * FROM user_subscriptions').fetchone()
        with pytest.raises(psycopg.Error):
            activate(database)
        assert db.execute('SELECT * FROM user_subscriptions').fetchone() == before
