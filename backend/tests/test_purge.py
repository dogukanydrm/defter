from copy import deepcopy
from uuid import uuid4
from sqlalchemy import select
from sqlalchemy.orm import Session
from app.models import NoteChange,MutationReceipt,ServerNote
from app.config import get_settings
from test_api import mutation,headers
from test_sync import push,edit

def test_permanent_erasure_scrubs_history_receipts_and_survives_retry_restart(client,engine):
    m=mutation();m['payload'].update(title='sensitive title',body='erase this content')
    push(client,m);path=f"/api/v1/sync/notes/{m['payload']['id']}/purge"
    assert client.post(path,headers=headers()).status_code==409
    deleted=edit(m,m['payload']['body'],2,deletedAt=2);push(client,deleted)
    result=client.post(path,headers=headers());assert result.status_code==200
    remote=result.json();assert remote['purgedAt'] and remote['payload']['body']==''
    assert client.post(path,headers=headers()).json()==remote
    assert client.get('/api/v1/sync/pull',headers=headers()).status_code==426
    replay=push(client,m)[0];assert replay['note']['purgedAt'] and replay['note']['payload']['body']==''
    stale=edit(m,'offline secret',999);assert push(client,stale)[0]['note']['purgedAt']
    restored=edit(m,'restore secret',1000);restored.update(restore=True,baseVersion=remote['serverVersion'])
    assert not push(client,restored)[0]['won']
    engine.dispose()
    assert client.post(path,headers=headers()).json()==remote
    data=client.get('/api/v1/sync/pull?includeFolders=true&includeRichText=true&includePurged=true',headers=headers()).json()
    assert all(r['purgedAt'] and r['payload']['body']=='' for r in data['changes'])
    owner=get_settings().owner_id
    with Session(engine) as s:
        for r in s.scalars(select(NoteChange).where(NoteChange.owner_id==owner)):assert r.snapshot['payload']['title']==''
        for r in s.scalars(select(MutationReceipt).where(MutationReceipt.owner_id==owner)):
            assert r.request['payload']['body']=='' and r.response['note']['payload']['body']==''

def test_purge_user_scope_and_auth(client,engine,monkeypatch):
    from test_auth import user,login,H
    from app.config import get_settings
    monkeypatch.setenv('DEFTER_ALLOW_LEGACY_TOKEN','false');get_settings.cache_clear()
    a='purge-a-'+str(uuid4());b='purge-b-'+str(uuid4());user(engine,a);user(engine,b)
    m=mutation();m['payload']['deletedAt']=1;path=f"/api/v1/sync/notes/{m['payload']['id']}/purge"
    assert client.post(path,headers=H).status_code==401
    login(client,a);assert client.post('/api/v1/sync/push',headers=H,json={'mutations':[m]}).status_code==200
    login(client,b);assert client.post(path,headers=H).status_code==404
    login(client,a);assert client.post(path,headers={'Origin':'https://evil.invalid','X-Defter-CSRF':'1'}).status_code==403
    assert client.post(path,headers=H).status_code==200
