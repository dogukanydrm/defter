from types import SimpleNamespace
from uuid import uuid4
from sqlalchemy.orm import Session
import app.auth as auth
from app.models import AuthSession
from app.config import get_settings
from test_auth import user, H


def test_default_and_remembered_absolute_expiry_cookie_and_logout(client, engine, monkeypatch):
    monkeypatch.setenv('DEFTER_ALLOW_LEGACY_TOKEN','false')
    get_settings.cache_clear()
    now=int(auth.time.time())
    clock=[now]
    monkeypatch.setattr(auth,'time',SimpleNamespace(time=lambda:clock[0]))
    name='remember-'+str(uuid4());user(engine,name)
    payload={'username':name,'password':'safe-test-password-123'}
    normal=client.post('/api/v1/auth/login',headers=H,json=payload)
    assert normal.status_code==200
    assert normal.json()['expiresAt']==now+7*86400
    assert 'Max-Age=604800' in normal.headers['set-cookie']
    short=client.cookies.get('defter_session')
    client.cookies.clear()  # Model a second independent browser; preserve first session.
    remembered=client.post('/api/v1/auth/login',headers=H,json={**payload,'rememberMe':True})
    assert remembered.status_code==200
    assert remembered.json()['expiresAt']==now+30*86400
    assert 'Max-Age=2592000' in remembered.headers['set-cookie']
    assert 'HttpOnly' in remembered.headers['set-cookie'] and 'SameSite=strict' in remembered.headers['set-cookie']
    long=client.cookies.get('defter_session')
    with Session(engine) as s:
        assert s.get(AuthSession,auth.digest(short)).expires_at==now+7*86400
        assert s.get(AuthSession,auth.digest(long)).expires_at==now+30*86400
    clock[0]=now+8*86400
    client.cookies.clear();client.cookies.set('defter_session',short)
    assert client.get('/api/v1/sync/identity').status_code==401
    client.cookies.clear();client.cookies.set('defter_session',long)
    assert client.get('/api/v1/sync/identity').status_code==200
    with Session(engine) as s:
        assert s.get(AuthSession,auth.digest(long)).expires_at==now+30*86400  # No sliding extension.
    engine.dispose()
    assert client.get('/api/v1/sync/identity').status_code==200
    clock[0]=now+30*86400
    assert client.get('/api/v1/sync/identity').status_code==401  # Exact boundary enforced on server.
    # Renewed long session is revoked immediately by normal logout.
    client.cookies.clear()
    assert client.post('/api/v1/auth/login',headers=H,json={**payload,'rememberMe':True}).status_code==200
    revoked=client.cookies.get('defter_session')
    assert client.post('/api/v1/auth/logout',headers=H).status_code==200
    client.cookies.clear();client.cookies.set('defter_session',revoked)
    assert client.get('/api/v1/sync/identity').status_code==401


def test_remember_requires_boolean_and_relogin_rotates_session(client, engine):
    name='remember-validation-'+str(uuid4());user(engine,name)
    payload={'username':name,'password':'safe-test-password-123'}
    for invalid in ['true','false',1,None]:
        assert client.post('/api/v1/auth/login',headers=H,json={**payload,'rememberMe':invalid}).status_code==422
    assert client.post('/api/v1/auth/login',headers=H,json={**payload,'rememberMe':True}).status_code==200
    old=client.cookies.get('defter_session')
    normal=client.post('/api/v1/auth/login',headers=H,json={**payload,'rememberMe':False})
    assert normal.status_code==200 and 'Max-Age=604800' in normal.headers['set-cookie']
    assert client.cookies.get('defter_session')!=old
    with Session(engine) as s:assert s.get(AuthSession,auth.digest(old)) is None
