import os
import pytest
from sqlalchemy import create_engine,inspect,text
from alembic import command
from alembic.config import Config
from app.config import get_settings
from uuid import uuid4
from sqlalchemy.engine import make_url

@pytest.mark.skipif(not os.environ.get('DEFTER_TEST_DATABASE_URL'),reason='Dedicated PostgreSQL URL not configured')
def test_real_postgres_migrations_and_readiness(engine,client):
    assert engine.dialect.name=='postgresql'
    assert client.get('/health/ready').status_code==200
    with engine.connect() as c:
        assert c.execute(text('SELECT version_num FROM alembic_version')).scalar()=='0018_sections'
        assert 'PostgreSQL' in c.execute(text('SELECT version()')).scalar()
    assert {'users','notes','auth_sessions','note_changes','mutation_receipts'}<=set(inspect(engine).get_table_names())

@pytest.mark.skipif(not os.environ.get('DEFTER_TEST_DATABASE_URL'),reason='Dedicated PostgreSQL URL not configured')
def test_clean_postgres_schema_upgrade_and_downgrade(engine,monkeypatch):
    schema='test_migration_'+uuid4().hex
    with engine.begin() as c:c.execute(text('CREATE SCHEMA '+schema))
    url=make_url(os.environ['DEFTER_TEST_DATABASE_URL']).update_query_dict({'options':'-csearch_path='+schema})
    monkeypatch.setenv('DEFTER_DATABASE_URL',url.render_as_string(hide_password=False));get_settings.cache_clear()
    target=create_engine(url)
    try:
        command.upgrade(Config('alembic.ini'),'head')
        with target.connect() as c:assert c.execute(text('SELECT version_num FROM alembic_version')).scalar()=='0018_sections'
        command.downgrade(Config('alembic.ini'),'base')
        assert inspect(target).get_table_names(schema=schema)==['alembic_version']
    finally:
        target.dispose()
        with engine.begin() as c:c.execute(text('DROP SCHEMA '+schema+' CASCADE'))
        get_settings.cache_clear()
