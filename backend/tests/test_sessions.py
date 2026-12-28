from uuid import uuid4
from app.config import get_settings
from test_auth import user,login,H

def test_session_inventory_scoped_revocation_and_restart(client,engine,monkeypatch):
    monkeypatch.setenv('DEFTER_ALLOW_LEGACY_TOKEN','false');get_settings.cache_clear()
    a='sessions-a-'+str(uuid4());b='sessions-b-'+str(uuid4());user(engine,a);user(engine,b)
    assert client.get('/api/v1/auth/sessions').status_code==401
    login(client,a);cookie=client.cookies.get('defter_session');first=client.get('/api/v1/auth/sessions').json()['sessions'][0]
    assert first['current'] and first['id']!=cookie and 'token_hash' not in first
    client.cookies.clear();login(client,a)
    rows=client.get('/api/v1/auth/sessions').json()['sessions'];assert len(rows)==2
    assert sum(r['current'] for r in rows)==1
    path=f"/api/v1/auth/sessions/{first['id']}/revoke"
    assert client.post(path,json={}).status_code==403
    assert client.post(path,headers=H,json={}).status_code==200
    current=client.cookies.get('defter_session');client.cookies.clear();client.cookies.set('defter_session',cookie)
    assert client.get('/api/v1/sync/identity').status_code==401
    client.cookies.clear();client.cookies.set('defter_session',current);engine.dispose()
    assert len(client.get('/api/v1/auth/sessions').json()['sessions'])==1
    own=client.get('/api/v1/auth/sessions').json()['sessions'][0]['id']
    client.cookies.clear();login(client,b)
    assert client.post(f'/api/v1/auth/sessions/{own}/revoke',headers=H,json={}).status_code==404
