from uuid import uuid4
import pytest
from test_api import mutation,headers
from test_sync import push,edit
from app.attachments import MAX_FILE

PDF=b'%PDF-1.7\nminimal test content'
def upload(c,n,id=None,data=PDF,name='test.pdf'):
    id=id or uuid4();return c.put(f'/api/v1/attachments/{id}',params={'noteId':n,'name':name},content=data,headers=headers())

def test_attachment_idempotency_cursor_deletion_and_note_purge(client):
    m=mutation();push(client,m);n=m['payload']['id'];id=uuid4()
    a=upload(client,n,id);assert a.status_code==200,a.text;meta=a.json();assert upload(client,n,id).json()==meta
    assert upload(client,n,id,data=PDF+b'other').status_code==409
    page=client.get('/api/v1/attachments',headers=headers()).json();assert page['changes']==[meta]
    assert client.get('/api/v1/attachments',params={'cursor':page['nextCursor']},headers=headers()).json()['changes']==[]
    r=client.get(f'/api/v1/attachments/{id}/content',headers=headers());assert r.content==PDF and r.headers['content-disposition']=='attachment' and r.headers['cache-control']=='no-store'
    d=client.delete(f'/api/v1/attachments/{id}',params={'noteId':n},headers=headers());assert d.status_code==200
    assert upload(client,n,id).json()==d.json() # late upload must never resurrect
    assert client.get(f'/api/v1/attachments/{id}/content',headers=headers()).status_code==404
    other=uuid4();assert upload(client,n,other).status_code==200
    push(client,edit(m,m['payload']['body'],2,deletedAt=2));assert client.post(f'/api/v1/sync/notes/{n}/purge',headers=headers()).status_code==200
    assert client.get(f'/api/v1/attachments/{other}/content',headers=headers()).status_code==404
    assert all(row['deletedAt'] and row['size']==0 for row in client.get('/api/v1/attachments',headers=headers()).json()['changes'])

def test_attachment_limits_and_scope(client,engine,monkeypatch):
    from test_auth import user,login,H
    from app.config import get_settings
    monkeypatch.setenv('DEFTER_ALLOW_LEGACY_TOKEN','false');get_settings.cache_clear()
    a='file-a-'+str(uuid4());b='file-b-'+str(uuid4());user(engine,a);user(engine,b)
    assert client.get('/api/v1/attachments').status_code==401
    login(client,a);m=mutation();assert client.post('/api/v1/sync/push',headers=H,json={'mutations':[m]}).status_code==200
    id=uuid4();path=f'/api/v1/attachments/{id}';q={'noteId':m['payload']['id'],'name':'file.pdf'}
    assert client.put(path,params=q,content=PDF).status_code==403
    assert client.put(path,params=q,content=b'<svg/>',headers=H).status_code==415
    assert client.put(path,params=q,content=PDF+b'x'*MAX_FILE,headers=H).status_code==413
    assert client.put(path,params={**q,'name':'../file.pdf'},content=PDF,headers=H).status_code==422
    assert client.put(path,params=q,content=PDF,headers=H).status_code==200
    monkeypatch.setattr('app.attachments.MAX_TOTAL',1)
    assert client.put('/api/v1/attachments/'+str(uuid4()),params=q,content=PDF,headers=H).status_code==413
    login(client,b);assert client.get(path+'/content').status_code==404
    assert client.get('/api/v1/attachments').json()['changes']==[]
    assert client.put(path,params=q,content=PDF,headers=H).status_code==409


def test_upload_exceeds_old_file_request_and_total_limits(client):
    m=mutation();push(client,m);n=m['payload']['id']
    data=PDF+b'x'*(9*1024*1024)
    for _ in range(3):
        response=upload(client,n,data=data)
        assert response.status_code==200,response.text
    assert len(client.get('/api/v1/attachments',headers=headers()).json()['changes'])==3
