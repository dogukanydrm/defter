import io,zipfile
from uuid import uuid4
import pytest
from fastapi import HTTPException
from test_api import mutation,headers
from test_sync import push,edit
from test_attachments import upload,PDF
from app.office import OFFICE,office_mime

def office_zip(kind):
    b=io.BytesIO()
    with zipfile.ZipFile(b,'w',zipfile.ZIP_DEFLATED) as z:
        z.writestr('[Content_Types].xml','<Types/>');z.writestr('word/document.xml' if kind=='docx' else 'ppt/presentation.xml','<document/>')
    return b.getvalue()

@pytest.mark.parametrize('kind',['docx','pptx','doc','ppt'])
def test_office_identification(kind):
    data=office_zip(kind) if kind.endswith('x') else bytes.fromhex('d0cf11e0a1b11ae1')+('WordDocument' if kind=='doc' else 'PowerPoint Document').encode('utf-16le')
    assert office_mime(data)==OFFICE[kind]
    assert office_mime(b'<html>not office</html>') is None

def test_office_preview_cached_without_cursor_mutation_and_erased(client,monkeypatch,engine):
    m=mutation();push(client,m);n=m['payload']['id'];id=uuid4();calls=[]
    monkeypatch.setattr('app.attachments.convert_office',lambda data,mime:(calls.append(mime) or PDF))
    r=upload(client,n,id,data=office_zip('docx'),name='report.docx');assert r.status_code==200,r.text
    before=client.get('/api/v1/attachments',headers=headers()).json()
    for _ in range(2):
        p=client.post(f'/api/v1/attachments/{id}/preview',headers=headers());assert p.status_code==200 and p.content==PDF
    assert calls==[OFFICE['docx']]
    assert client.get('/api/v1/attachments',headers=headers()).json()==before
    push(client,edit(m,'',2,deletedAt=2));assert client.post(f'/api/v1/sync/notes/{n}/purge',headers=headers()).status_code==200
    assert client.post(f'/api/v1/attachments/{id}/preview',headers=headers()).status_code==404
    from app.models import Attachment
    from sqlalchemy.orm import Session
    from app.config import get_settings
    with Session(engine) as s:assert s.get(Attachment,(get_settings().owner_id,id)).preview_data is None

def test_preview_failure_preserves_original_and_retry(client,monkeypatch):
    m=mutation();push(client,m);n=m['payload']['id'];id=uuid4();data=office_zip('pptx');upload(client,n,id,data=data,name='slides.pptx')
    def fail(*args):raise HTTPException(503,'Busy')
    monkeypatch.setattr('app.attachments.convert_office',fail)
    assert client.post(f'/api/v1/attachments/{id}/preview',headers=headers()).status_code==503
    assert client.get(f'/api/v1/attachments/{id}/content',headers=headers()).content==data
    monkeypatch.setattr('app.attachments.convert_office',lambda *args:PDF)
    assert client.post(f'/api/v1/attachments/{id}/preview',headers=headers()).status_code==200

def test_office_preview_scope_and_csrf(client,engine,monkeypatch):
    from test_auth import user,login,H
    from app.config import get_settings
    monkeypatch.setenv('DEFTER_ALLOW_LEGACY_TOKEN','false');get_settings.cache_clear()
    a='office-a-'+str(uuid4());b='office-b-'+str(uuid4());user(engine,a);user(engine,b)
    login(client,a);m=mutation();assert client.post('/api/v1/sync/push',headers=H,json={'mutations':[m]}).status_code==200
    id=uuid4();path=f'/api/v1/attachments/{id}'
    assert client.put(path,params={'noteId':m['payload']['id'],'name':'test.docx'},headers=H,content=office_zip('docx')).status_code==200
    assert client.post(path+'/preview').status_code==403
    monkeypatch.setattr('app.attachments.convert_office',lambda *args:PDF)
    login(client,b);assert client.post(path+'/preview',headers=H).status_code==404
    client.cookies.clear();assert client.post(path+'/preview',headers=H).status_code==401

def test_preview_cannot_resurrect_file_deleted_during_conversion(client,monkeypatch):
    m=mutation();push(client,m);n=m['payload']['id'];id=uuid4();upload(client,n,id,data=office_zip('docx'),name='test.docx')
    def convert(*args):
        assert client.delete(f'/api/v1/attachments/{id}',params={'noteId':n},headers=headers()).status_code==200
        return PDF
    monkeypatch.setattr('app.attachments.convert_office',convert)
    assert client.post(f'/api/v1/attachments/{id}/preview',headers=headers()).status_code==404

def test_unsafe_office_packages_are_rejected(client):
    m=mutation();push(client,m);n=m['payload']['id']
    for macro in (False,True):
        b=io.BytesIO()
        with zipfile.ZipFile(b,'w',zipfile.ZIP_DEFLATED) as z:
            z.writestr('[Content_Types].xml','<Types/>');z.writestr('word/document.xml','<document/>')
            if macro:z.writestr('word/vbaProject.bin','macro')
            else:z.writestr('large.bin',b'0'*(65*1024*1024))
        assert upload(client,n,data=b.getvalue(),name='unsafe.docx').status_code==415
    encrypted=bytes.fromhex('d0cf11e0a1b11ae1')+'EncryptedPackage'.encode('utf-16le')
    assert upload(client,n,data=encrypted,name='locked.docx').status_code==415
