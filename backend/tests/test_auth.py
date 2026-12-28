import time
from uuid import uuid4
from sqlalchemy.orm import Session
from sqlalchemy import select
from app.models import Account,User,AuthSession
from app.auth import hasher
from app.config import get_settings
from test_api import mutation

H={'Origin':'http://127.0.0.1:5173','X-Defter-CSRF':'1'}

def user(engine,name):
    with Session(engine) as s,s.begin():
        row=User(id=uuid4(),username=name,password_hash=hasher.hash('safe-test-password-123'))
        s.add(Account(id=row.id,cursor=0));s.flush();s.add(row);return row.id

def login(client,name):return client.post('/api/v1/auth/login',headers=H,json={'username':name,'password':'safe-test-password-123'})

def test_login_sync_logout_isolation_and_http_only(client,engine,monkeypatch):
    monkeypatch.setenv('DEFTER_ALLOW_LEGACY_TOKEN','false');get_settings.cache_clear()
    a='a-'+str(uuid4());b='b-'+str(uuid4());aid=user(engine,a);user(engine,b)
    assert client.get('/api/v1/sync/pull').status_code==401
    response=login(client,a);assert response.status_code==200
    assert 'HttpOnly' in response.headers['set-cookie'] and 'SameSite=strict' in response.headers['set-cookie']
    m=mutation();assert client.post('/api/v1/sync/push',headers=H,json={'mutations':[m]}).status_code==200
    assert len(client.get('/api/v1/sync/pull').json()['changes'])==1
    old=client.cookies.get('defter_session')
    assert client.post('/api/v1/auth/logout',headers=H).status_code==200
    assert client.get('/api/v1/sync/pull').status_code==401
    client.cookies.set('defter_session',old);assert client.get('/api/v1/sync/pull').status_code==401;client.cookies.clear()
    assert login(client,b).status_code==200
    assert client.get('/api/v1/sync/pull').json()['changes']==[]
    with Session(engine) as s:
        assert s.get(User,aid).password_hash.startswith('$argon2id$')
        assert not s.scalars(select(AuthSession).where(AuthSession.token_hash==old)).all()

def test_csrf_expiry_and_rate_limit(client,engine,monkeypatch):
    monkeypatch.setenv('DEFTER_ALLOW_LEGACY_TOKEN','false');get_settings.cache_clear()
    name='limit-'+str(uuid4());uid=user(engine,name)
    assert client.post('/api/v1/auth/login',json={'username':name,'password':'safe-test-password-123'}).status_code==403
    assert login(client,name).status_code==200
    assert client.post('/api/v1/sync/push',headers={'Origin':'https://evil.invalid','X-Defter-CSRF':'1'},json={'mutations':[mutation()]}).status_code==403
    with Session(engine) as s,s.begin():
        for row in s.scalars(select(AuthSession).where(AuthSession.user_id==uid)):row.expires_at=int(time.time())-1
    assert client.get('/api/v1/sync/pull').status_code==401
    for _ in range(9):assert client.post('/api/v1/auth/login',headers=H,json={'username':name,'password':'wrong'}).status_code==401
    assert login(client,name).status_code==429

def test_persistent_session_and_idempotency_after_engine_restart(client,engine,monkeypatch):
    name='restart-'+str(uuid4());user(engine,name);assert login(client,name).status_code==200
    m=mutation();first=client.post('/api/v1/sync/push',headers=H,json={'mutations':[m]}).json()
    engine.dispose()  # discard every pooled connection; state must live in the DB
    assert client.get('/api/v1/auth/me').status_code==200
    assert client.post('/api/v1/sync/push',headers=H,json={'mutations':[m]}).json()==first
    assert client.get('/api/v1/sync/pull').json()['nextCursor']==1
