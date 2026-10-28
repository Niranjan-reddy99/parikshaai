"""Run only against the dedicated disposable local PostgreSQL database."""
import hashlib
import os
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest

DSN = os.getenv('TEST_POSTGRES_DSN')
pytestmark = pytest.mark.skipif(not DSN, reason='Dedicated local PostgreSQL not configured')


def fingerprint(value): return hashlib.sha256(value.encode()).hexdigest()


@pytest.fixture(scope='module')
def database():
    import psycopg
    from psycopg.conninfo import conninfo_to_dict
    config = conninfo_to_dict(DSN)
    assert config.get('host') in {'localhost', '127.0.0.1', '::1'}
    assert config.get('dbname') == 'pariksha_test'
    with psycopg.connect(DSN, autocommit=True) as db:
        for role in ['anon', 'authenticated', 'service_role']:
            if not db.execute('SELECT 1 FROM pg_roles WHERE rolname=%s', (role,)).fetchone():
                db.execute('CREATE ROLE ' + role)
        db.execute('CREATE SCHEMA IF NOT EXISTS storage; CREATE TABLE IF NOT EXISTS storage.buckets(id text PRIMARY KEY,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);')
        migration = (Path(__file__).resolve().parents[1] / 'migrations/20261028_magazine_reader.sql').read_text()
        db.execute(migration); db.execute(migration)
    return DSN


@pytest.fixture(autouse=True)
def clean(database):
    import psycopg
    with psycopg.connect(database, autocommit=True) as db:
        db.execute('TRUNCATE public.magazines CASCADE')
        db.execute("INSERT INTO magazines(slug,title,issue_month,page_count,sample_pages,published) VALUES('october-2026','Original notes','2026-10-01',10,2,true)")


def status(database, owner='inviter'):
    import psycopg
    with psycopg.connect(database, autocommit=True) as db:
        return db.execute("SELECT magazine_referral_status('october-2026',%s,%s)", (owner, fingerprint(owner))).fetchone()[0]


def claim(database, code, owner='friend', email=None, created=None):
    import psycopg
    with psycopg.connect(database, autocommit=True) as db:
        return db.execute('SELECT claim_magazine_referral(%s,%s,%s,%s)', (code, owner, fingerprint(email or owner), created or datetime.now(timezone.utc))).fetchone()[0]


def test_only_two_distinct_verified_signups_unlock(database):
    invitation = status(database)
    assert not invitation['unlocked'] and invitation['count'] == 0
    claim(database, invitation['code'], 'friend1')
    assert status(database)['count'] == 1 and not status(database)['unlocked']
    claim(database, invitation['code'], 'friend2')
    assert status(database)['unlocked']


def test_concurrent_duplicate_claims_credit_once(database):
    invitation = status(database)
    with ThreadPoolExecutor(max_workers=6) as pool:
        list(pool.map(lambda _: claim(database, invitation['code']), range(16)))
    assert status(database)['count'] == 1


def test_concurrent_competing_invitations_credit_one_owner(database):
    first, second = status(database), status(database, 'other-inviter')
    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(lambda code: claim(database, code), [first['code'], second['code']]))
    assert sum(result['credited'] for result in results) == 1
    assert status(database)['count'] + status(database, 'other-inviter')['count'] == 1


def test_same_verified_email_cannot_credit_twice(database):
    code = status(database)['code']
    claim(database, code, 'friend1', 'one-email')
    claim(database, code, 'friend2', 'one-email')
    assert status(database)['count'] == 1


@pytest.mark.parametrize('owner,email', [('inviter', 'other-email'), ('different-owner', 'inviter')])
def test_self_referrals_rejected_by_identity_or_email(database, owner, email):
    assert claim(database, status(database)['code'], owner, email)['reason'] == 'self_referral'
    assert status(database)['count'] == 0


def test_existing_and_future_accounts_cannot_credit(database):
    code = status(database)['code']
    assert claim(database, code, created=datetime.now(timezone.utc)-timedelta(days=1))['reason'] == 'existing_account'
    assert claim(database, code, created=datetime.now(timezone.utc)+timedelta(days=1))['reason'] == 'existing_account'
    assert status(database)['count'] == 0


def test_unpublished_issue_revokes_claim_and_status(database):
    import psycopg
    code = status(database)['code']
    with psycopg.connect(database, autocommit=True) as db:
        db.execute('UPDATE magazines SET published=false')
    assert claim(database, code)['reason'] == 'invalid_invitation'
    with pytest.raises(psycopg.Error): status(database)


@pytest.mark.parametrize('role', ['anon', 'authenticated'])
def test_browser_roles_cannot_read_private_rows_or_forge_referrals(database, role):
    import psycopg
    with psycopg.connect(database, autocommit=True) as db:
        db.execute('SET ROLE ' + role)
        with pytest.raises(psycopg.Error): db.execute('SELECT * FROM magazine_pages')
        with pytest.raises(psycopg.Error): db.execute("SELECT magazine_referral_status('october-2026','forged',%s)", (fingerprint('forged'),))


def test_status_request_cannot_unlock_another_issue(database):
    import psycopg
    code = status(database)['code']
    claim(database, code, 'friend1'); claim(database, code, 'friend2')
    with psycopg.connect(database, autocommit=True) as db:
        db.execute("INSERT INTO magazines(slug,title,issue_month,page_count,sample_pages,published) VALUES('november-2026','Next notes','2026-11-01',10,2,true)")
        next_issue = db.execute("SELECT magazine_referral_status('november-2026','inviter',%s)", (fingerprint('inviter'),)).fetchone()[0]
    assert not next_issue['unlocked'] and next_issue['count'] == 0
