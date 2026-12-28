from copy import deepcopy
from concurrent.futures import ThreadPoolExecutor
from uuid import uuid4, UUID
from sqlalchemy import select, func
from sqlalchemy.orm import Session
from app.models import MutationReceipt, NoteChange, ServerNote
from app.config import get_settings
from app.sync import push_changes
from app.schemas import PushRequest
from test_api import mutation, headers

def push(client,*mutations):
    response=client.post('/api/v1/sync/push',headers=headers(),json={'mutations':list(mutations)})
    assert response.status_code==200,response.text
    return response.json()['accepted']

def edit(previous,body,time,**extra):
    result=deepcopy(previous)
    result.update(mutationId=str(uuid4()),deviceId=str(uuid4()),baseVersion=1,localRevision=2)
    result['payload'].update(body=body,updatedAt=time,**extra)
    result['logicalTime']=time
    return result

def test_roundtrip_pin_tags_tombstone_and_restore(client):
    a=mutation(); first=push(client,a)[0]
    b=edit(a,'B edited offline',200,pinned=True,tags=['sync'])
    second=push(client,b)[0]
    page=client.get('/api/v1/sync/pull?cursor=1',headers=headers()).json()
    assert page['changes'][0]['payload']['body']=='B edited offline'
    assert second['note']['payload']['pinned'] and second['note']['payload']['tags']==['sync']
    deletion=edit(b,'B edited offline',300,deletedAt=300);deletion['baseVersion']=2
    deleted=push(client,deletion)[0]
    stale=edit(b,'Must not resurrect',999999)
    assert not push(client,stale)[0]['won']
    restore=edit(deletion,'restored',400,deletedAt=None);restore.update(baseVersion=3,restore=True)
    assert push(client,restore)[0]['won']
    stale['mutationId']=str(uuid4())
    assert not push(client,stale)[0]['won']
    assert deleted['note']['deleteVersion']==3
    assert first['note']['serverUpdatedAt']>0

def test_lww_tie_break_is_independent_of_arrival_order(client):
    winners=[]
    for reverse in [False,True]:
        base=mutation();push(client,base)
        a=edit(base,'A',500);b=edit(base,'B',500)
        a['deviceId']='00000000-0000-0000-0000-000000000001'
        b['deviceId']='00000000-0000-0000-0000-000000000002'
        for item in ([b,a] if reverse else [a,b]):push(client,item)
        changes=client.get('/api/v1/sync/pull',headers=headers()).json()['changes']
        winners.append([c for c in changes if c['payload']['id']==base['payload']['id']][-1]['payload']['body'])
    assert winners==['B','B']

def test_idempotent_retry_history_hash_mismatch_and_batch_rollback(client,engine):
    a=mutation(); ack=push(client,a)[0]
    assert push(client,a)[0]==ack
    b=edit(a,'new winner',200);push(client,b)
    loser=edit(a,'saved loser',150);assert not push(client,loser)[0]['won']
    with Session(engine) as s:
        owner=get_settings().owner_id
        assert s.scalar(select(func.count()).select_from(NoteChange).where(NoteChange.owner_id==owner))==2
        receipts=s.scalars(select(MutationReceipt).where(MutationReceipt.owner_id==owner)).all()
        assert len(receipts)==3 and any(r.request['payload']['body']=='saved loser' for r in receipts)
    wrong=deepcopy(a);wrong['payload']['body']='same id different content'
    new=mutation()
    response=client.post('/api/v1/sync/push',headers=headers(),json={'mutations':[new,wrong]})
    assert response.status_code==409
    with Session(engine) as s:assert s.get(ServerNote,(get_settings().owner_id,UUID(new['payload']['id']))) is None

def test_pagination_and_owner_isolation(client,monkeypatch):
    push(client,*[mutation() for _ in range(3)])
    first=client.get('/api/v1/sync/pull?limit=2',headers=headers()).json()
    assert len(first['changes'])==2 and first['hasMore']
    last=client.get('/api/v1/sync/pull?cursor=2&limit=2',headers=headers()).json()
    assert len(last['changes'])==1 and not last['hasMore'] and last['nextCursor']==3
    monkeypatch.setenv('DEFTER_OWNER_ID',str(uuid4()));get_settings.cache_clear()
    assert client.get('/api/v1/sync/pull',headers=headers()).json()['changes']==[]
    assert client.get('/api/v1/sync/pull?cursor=3',headers=headers()).status_code==409

def test_concurrent_duplicate_requests(engine):
    owner=uuid4();m=mutation();request=PushRequest.model_validate({'mutations':[m]})
    with ThreadPoolExecutor(max_workers=4) as pool:
        results=list(pool.map(lambda _:push_changes(engine,owner,request),range(4)))
    assert all(r==results[0] for r in results)
    with Session(engine) as s:
        assert s.scalar(select(func.count()).select_from(NoteChange).where(NoteChange.owner_id==owner))==1

def test_deletion_wins_both_arrival_orders(client):
    for reverse in [False,True]:
        base=mutation();push(client,base)
        live=edit(base,'future offline edit',99999)
        deleted=edit(base,'deleted',200,deletedAt=200)
        for m in ([deleted,live] if reverse else [live,deleted]):push(client,m)
        changes=client.get('/api/v1/sync/pull',headers=headers()).json()['changes']
        assert [c for c in changes if c['payload']['id']==base['payload']['id']][-1]['payload']['deletedAt']==200

def test_parallel_distinct_changes_have_contiguous_cursors(engine):
    owner=uuid4()
    requests=[PushRequest.model_validate({'mutations':[mutation()]}) for _ in range(8)]
    with ThreadPoolExecutor(max_workers=4) as pool:
        results=list(pool.map(lambda request:push_changes(engine,owner,request),requests))
    assert sorted(r['accepted'][0]['note']['cursor'] for r in results)==list(range(1,9))
