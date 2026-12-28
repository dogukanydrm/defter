from copy import deepcopy
from uuid import uuid4
import pytest
from test_api import mutation,headers
from test_sync import push,edit
from app.rich_text import plain_text

def document():
    return {'type':'doc','content':[{'type':'heading','attrs':{'level':2},'content':[{'type':'text','text':'Başlık'}]}, {'type':'paragraph','content':[{'type':'text','text':'Renkli yazı','marks':[{'type':'bold'},{'type':'italic'},{'type':'underline'},{'type':'textStyle','attrs':{'color':'var(--ink-blue)'}},{'type':'highlight','attrs':{'color':'var(--mark-yellow)'}}]}]}, {'type':'blockquote','content':[{'type':'paragraph','content':[{'type':'text','text':'Alıntı'}]}]}, {'type':'codeBlock','attrs':{'language':None},'content':[{'type':'text','text':'<script>literal</script>'}]}]}

def rich():
    m=mutation();m['payload'].update(richText=document(),body=plain_text(document()));return m

def test_rich_roundtrip_idempotency_legacy_fence_history_and_tombstone(client):
    m=rich();first=push(client,m)[0];assert first['note']['payload']['richText']==document()
    assert push(client,m)[0]==first
    assert client.get('/api/v1/sync/pull?includeFolders=true',headers=headers()).status_code==426
    data=client.get('/api/v1/sync/pull?includeFolders=true&includeRichText=true',headers=headers()).json()
    assert data['changes'][0]['payload']['richText']==document()
    legacy=edit(m,'overwrite without rich field',200);legacy['payload'].pop('richText')
    conflict=push(client,legacy)[0]
    assert not conflict['won'] and conflict['conflict']
    assert conflict['note']['payload']['richText']==document()
    assert push(client,legacy)[0]==conflict
    deletion=edit(m,m['payload']['body'],300,deletedAt=300);assert push(client,deletion)[0]['note']['payload']['richText']==document()
    stale=edit(m,m['payload']['body'],999);assert not push(client,stale)[0]['won']

@pytest.mark.parametrize('bad',[
 {'type':'doc','content':[{'type':'image','attrs':{'src':'https://example.invalid'}}]},
 {'type':'doc','content':[{'type':'paragraph','attrs':{'onclick':'alert(1)'}}]},
 {'type':'doc','content':[{'type':'paragraph','content':[{'type':'text','text':'x','marks':[{'type':'textStyle','attrs':{'color':'red; background:url(https://example.invalid)'}}]}]}]},
 {'type':'doc','content':[{'type':'heading','attrs':{'level':True}}]},
])
def test_rich_rejects_unknown_nodes_attributes_and_css(client,bad):
    m=rich();m['payload']['richText']=bad
    assert client.post('/api/v1/sync/push',headers=headers(),json={'mutations':[m]}).status_code==422

def test_body_must_match_rich_and_folder_cannot_have_rich(client):
    m=rich();m['payload']['body']='different';assert client.post('/api/v1/sync/push',headers=headers(),json={'mutations':[m]}).status_code==422
    m=rich();m['payload']['kind']='folder';assert client.post('/api/v1/sync/push',headers=headers(),json={'mutations':[m]}).status_code==422

def test_old_mutation_can_retry_after_rich_upgrade(client):
    old=mutation();before=push(client,old)[0]
    updated=edit(old,plain_text(document()),200,richText=document());push(client,updated)
    assert push(client,old)[0]==before

def test_empty_heading_and_rich_lww_in_both_orders(client):
    empty={'type':'doc','content':[{'type':'heading','attrs':{'level':2}}]}
    m=mutation();m['payload'].update(body='',richText=empty)
    assert push(client,m)[0]['note']['payload']['richText']==empty
    for reverse in (False,True):
        base=rich();push(client,base)
        a=edit(base,base['payload']['body'],5);b=edit(base,base['payload']['body'],5)
        a['deviceId']='00000000-0000-0000-0000-000000000001'
        b['deviceId']='00000000-0000-0000-0000-000000000002'
        b['payload']['richText']['content'][0]['attrs']['level']=3
        for item in ([b,a] if reverse else [a,b]):push(client,item)
        rows=client.get('/api/v1/sync/pull?includeFolders=true&includeRichText=true',headers=headers()).json()['changes']
        assert [r for r in rows if r['payload']['id']==base['payload']['id']][-1]['payload']['richText']==b['payload']['richText']
