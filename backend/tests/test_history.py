from uuid import uuid4
from test_api import mutation, headers
from test_sync import push, edit


def test_history_pagination_snapshot_and_erasure(client):
    m=mutation();push(client,m)
    note=m['payload']['id'];path=f'/api/v1/sync/notes/{note}/history'
    for i in range(2,24):
        n=edit(m,f'body {i}',i);n['baseVersion']=i-1;push(client,n)
    page=client.get(path,headers=headers());assert page.status_code==200
    data=page.json();assert len(data['versions'])==20 and data['versions'][0]['version']==23
    assert 'body' not in str(data) and data['nextBefore']==4
    rest=client.get(path+'?before=4',headers=headers()).json();assert [v['version'] for v in rest['versions']]==[3,2,1]
    original=client.get(path+'/1',headers=headers());assert original.status_code==200 and original.json()['payload']==push(client,m)[0]['note']['payload']
    assert client.get(path+'/0',headers=headers()).status_code==422
    assert client.get(path+'/999',headers=headers()).status_code==404
    assert client.get(path+'?before=-1',headers=headers()).status_code==422
    deleted=edit(m,'deleted',24,deletedAt=24);deleted['baseVersion']=23;push(client,deleted)
    assert client.get(path,headers=headers()).json()['versions'][0]['deleted'] is True
    assert client.post(f'/api/v1/sync/notes/{note}/purge',headers=headers()).status_code==200
    assert client.get(path,headers=headers()).status_code==404
    assert client.get(path+'/1',headers=headers()).status_code==404


def test_history_auth_and_owner_scope(client,engine,monkeypatch):
    from test_auth import user,login,H
    from app.config import get_settings
    monkeypatch.setenv('DEFTER_ALLOW_LEGACY_TOKEN','false');get_settings.cache_clear()
    a='history-a-'+str(uuid4());b='history-b-'+str(uuid4());user(engine,a);user(engine,b)
    m=mutation();path=f"/api/v1/sync/notes/{m['payload']['id']}/history"
    assert client.get(path).status_code==401
    login(client,a);assert client.post('/api/v1/sync/push',headers=H,json={'mutations':[m]}).status_code==200
    assert client.get(path).status_code==200
    assert client.get(path+'/1').headers['cache-control']=='no-store'
    login(client,b);assert client.get(path).status_code==404;assert client.get(path+'/1').status_code==404
