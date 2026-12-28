from copy import deepcopy
from uuid import uuid4, UUID
import hashlib,json
from sqlalchemy.orm import Session
from app.models import MutationReceipt
from app.config import get_settings
from test_api import mutation,headers
from test_sync import push,edit

def folder():
    value=mutation();value['payload'].update(kind='folder',title='Projeler');return value

def test_folder_lifecycle_keeps_notes_and_old_client_membership(client):
    f=folder();push(client,f)
    n=mutation();n['payload']['folderId']=f['payload']['id'];push(client,n)
    renamed=edit(f,'',200,title='Okul');push(client,renamed)
    # Legacy edits omit new optional fields; membership must survive.
    old=edit(n,'old client body',300);old['payload'].pop('folderId');ack=push(client,old)[0]
    assert ack['note']['payload']['folderId']==f['payload']['id']
    deleted=edit(renamed,'',400,deletedAt=400);deleted['baseVersion']=2;push(client,deleted)
    assert not push(client,edit(f,'',999,title='stale rename'))[0]['won']
    assert client.get('/api/v1/sync/pull',headers=headers()).status_code==426
    data=client.get('/api/v1/sync/pull?includeFolders=true',headers=headers()).json()
    notes=[c['payload'] for c in data['changes'] if c['payload']['id']==n['payload']['id']]
    assert notes[-1]['deletedAt'] is None and notes[-1]['body']=='old client body'
    assert push(client,deleted)[0]['note']['payload']['deletedAt']==400

def test_folder_type_validation_and_owner_scope(client,monkeypatch):
    f=folder();push(client,f)
    wrong=edit(f,'',200,kind='note')
    assert client.post('/api/v1/sync/push',headers=headers(),json={'mutations':[wrong]}).status_code==422
    invalid=folder();invalid['payload']['title']=' '
    assert client.post('/api/v1/sync/push',headers=headers(),json={'mutations':[invalid]}).status_code==422
    monkeypatch.setenv('DEFTER_OWNER_ID',str(uuid4()));get_settings.cache_clear()
    assert client.get('/api/v1/sync/pull?includeFolders=true',headers=headers()).json()['changes']==[]

def test_pre_folder_receipt_hash_stays_idempotent(client,engine):
    m=mutation();ack=push(client,m)[0]
    # Reconstruct exactly the pre-folder server canonical request hash.
    old={**m,'restore':False}
    old.pop('logicalTime',None)
    if 'logicalTime' in m:old['logicalTime']=m['logicalTime']
    digest=hashlib.sha256(json.dumps(old,sort_keys=True,separators=(',',':'),ensure_ascii=False).encode()).hexdigest()
    with Session(engine) as session,session.begin():
        receipt=session.get(MutationReceipt,(get_settings().owner_id,UUID(m['mutationId'])))
        assert receipt.request_hash==digest
    assert push(client,m)[0]==ack

def test_folder_rename_lww_is_deterministic_and_membership_can_be_cleared(client):
    for reverse in (False,True):
        f=folder();push(client,f)
        a=edit(f,'',200,title='A');b=edit(f,'',200,title='B')
        a['deviceId']='00000000-0000-0000-0000-000000000001'
        b['deviceId']='00000000-0000-0000-0000-000000000002'
        for m in ([b,a] if reverse else [a,b]):push(client,m)
        changes=client.get('/api/v1/sync/pull?includeFolders=true',headers=headers()).json()['changes']
        assert [c for c in changes if c['payload']['id']==f['payload']['id']][-1]['payload']['title']=='B'
        n=mutation();n['payload']['folderId']=f['payload']['id'];push(client,n)
        moved=edit(n,'not deleted',400,folderId=None)
        assert push(client,moved)[0]['note']['payload']['folderId'] is None
