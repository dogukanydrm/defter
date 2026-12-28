import os
from uuid import uuid4
import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from fastapi.testclient import TestClient
from app.database import Base
from app.models import SyncIdentity
from app.config import get_settings
from app.main import app

@pytest.fixture
def engine(tmp_path):
    # Set only against a dedicated, pre-migrated PostgreSQL test database.
    external = os.environ.get('DEFTER_TEST_DATABASE_URL')
    engine = create_engine(external or f'sqlite:///{tmp_path / "sync.db"}',
        connect_args={} if external else {'check_same_thread':False,'timeout':30})
    if not external:
        Base.metadata.create_all(engine)
        with Session(engine) as s, s.begin():
            s.add(SyncIdentity(id=1,server_id=uuid4()))
    yield engine
    engine.dispose()

@pytest.fixture
def client(monkeypatch,engine):
    monkeypatch.setenv('DEFTER_API_TOKEN','test-only-long-token')
    monkeypatch.setenv('DEFTER_ALLOW_LEGACY_TOKEN','true')
    monkeypatch.setenv('DEFTER_OWNER_ID',str(uuid4()))
    get_settings.cache_clear()
    monkeypatch.setattr('app.main.get_engine',lambda:engine)
    monkeypatch.setattr('app.auth.get_engine',lambda:engine)
    monkeypatch.setattr('app.attachments.get_engine',lambda:engine)
    monkeypatch.setattr('app.reminders.get_engine',lambda:engine)
    # Persistent rate limits must remain enabled; each test models a separate client.
    with TestClient(app, client=(f'test-{uuid4()}', 50000)) as client:
        yield client
    get_settings.cache_clear()
