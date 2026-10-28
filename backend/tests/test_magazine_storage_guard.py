"""Verify private magazine objects stay private alongside a broad existing policy."""
import os
from pathlib import Path

import pytest

DSN = os.getenv('TEST_POSTGRES_DSN')
pytestmark = pytest.mark.skipif(not DSN, reason='Dedicated local PostgreSQL not configured')


@pytest.fixture(scope='module')
def database():
    import psycopg
    from psycopg.conninfo import conninfo_to_dict
    settings = conninfo_to_dict(DSN)
    assert settings.get('host') in {'localhost', '127.0.0.1', '::1'} and settings.get('dbname') == 'pariksha_test'
    with psycopg.connect(DSN, autocommit=True) as db:
        for role in ['anon', 'authenticated', 'service_role']:
            if not db.execute('SELECT 1 FROM pg_roles WHERE rolname=%s', (role,)).fetchone(): db.execute('CREATE ROLE ' + role)
        db.execute('CREATE SCHEMA IF NOT EXISTS storage; CREATE TABLE IF NOT EXISTS storage.objects(id text PRIMARY KEY,bucket_id text,name text);')
        db.execute('ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY; GRANT USAGE ON SCHEMA storage TO anon,authenticated,service_role; GRANT SELECT ON storage.objects TO anon,authenticated,service_role;')
        db.execute('DROP POLICY IF EXISTS fixture_broad_read ON storage.objects; CREATE POLICY fixture_broad_read ON storage.objects FOR SELECT TO public USING (true);')
        migration = (Path(__file__).resolve().parents[1] / 'migrations/20261028_magazine_storage_guard.sql').read_text()
        db.execute(migration); db.execute(migration)
        db.execute("INSERT INTO storage.objects VALUES('magazine-fixture','magazine-pages','private.webp'),('question-fixture','question-images','public.webp') ON CONFLICT DO NOTHING")
    return DSN


@pytest.mark.parametrize('role', ['anon', 'authenticated'])
def test_browser_roles_cannot_read_magazine_objects_despite_broad_policy(database, role):
    import psycopg
    with psycopg.connect(database, autocommit=True) as db:
        db.execute('SET ROLE ' + role)
        rows = db.execute('SELECT bucket_id FROM storage.objects ORDER BY bucket_id').fetchall()
    assert rows == [('question-images',)]


def test_server_role_keeps_page_access(database):
    import psycopg
    with psycopg.connect(database, autocommit=True) as db:
        db.execute('SET ROLE service_role')
        rows = db.execute('SELECT bucket_id FROM storage.objects ORDER BY bucket_id').fetchall()
    assert rows == [('magazine-pages',), ('question-images',)]
