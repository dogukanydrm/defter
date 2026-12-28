from io import StringIO
from alembic import command
from alembic.config import Config
from alembic.autogenerate import compare_metadata
from alembic.migration import MigrationContext
from sqlalchemy import create_engine, inspect
from app.config import get_settings
from app.database import Base
from app import models  # noqa: F401

def test_postgres_ddl_and_local_migration_roundtrip(tmp_path,monkeypatch):
    output=StringIO(); config=Config('alembic.ini',output_buffer=output)
    monkeypatch.setenv('DEFTER_DATABASE_URL','postgresql+psycopg://unused:unused@127.0.0.1/unused')
    get_settings.cache_clear()
    command.upgrade(config,'head',sql=True)
    sql=output.getvalue()
    assert 'CREATE TABLE notes' in sql and 'CREATE TABLE mutation_receipts' in sql
    # SQLite validates migration shape/ORM parity only; this is not a PG integration test.
    url=f'sqlite:///{tmp_path / "schema.db"}'
    monkeypatch.setenv('DEFTER_DATABASE_URL',url); get_settings.cache_clear()
    command.upgrade(config,'head')
    engine=create_engine(url)
    with engine.connect() as conn:
        assert compare_metadata(MigrationContext.configure(conn),Base.metadata) == []
    command.downgrade(config,'base')
    assert inspect(engine).get_table_names() == ['alembic_version']
    engine.dispose(); get_settings.cache_clear()
