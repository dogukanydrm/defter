from copy import deepcopy
import pytest
from test_api import mutation, headers
from test_sync import edit
from app.rich_text import validate_rich, plain_text

def doc():
    return {'type':'doc','content':[{'type':'orderedList','attrs':{'start':3,'type':None},'content':[{'type':'listItem','content':[{'type':'paragraph','content':[{'type':'text','text':'Item'}]},{'type':'bulletList','content':[{'type':'listItem','content':[{'type':'paragraph','content':[{'type':'text','text':'Nested'}]}]}]}]}]}]}

def test_lists_roundtrip_history_idempotency_and_legacy_fence(client):
    d=doc();validate_rich(d);assert plain_text(d)=='Item\nNested'
    m=mutation();m['payload'].update(richText=d,body=plain_text(d))
    def send(m,support=True):
        r=client.post('/api/v1/sync/push',headers=headers(),json={'supportsLists':support,'mutations':[m]});assert r.status_code==200,r.text;return r.json()['accepted'][0]
    ack=send(m);assert send(m)==ack
    path='/api/v1/sync/pull?includeRichText=true&includePurged=true'
    assert client.get(path,headers=headers()).status_code==426
    assert client.get(path+'&includeLists=true',headers=headers()).json()['changes'][0]['payload']['richText']==d
    old=edit(m,'old text',999);old['payload']['richText']=None;lost=send(old,False);assert not lost['won'] and lost['note']['payload']['richText']==d;assert send(old,False)==lost
    assert client.get(f"/api/v1/sync/notes/{m['payload']['id']}/history/1",headers=headers()).json()['payload']['richText']==d
    deleted=edit(m,plain_text(d),1000,deletedAt=1000);assert send(deleted)['note']['payload']['deletedAt']==1000
    assert client.get(path,headers=headers()).status_code==426

@pytest.mark.parametrize('mode',['empty','start','bool','null','type','item','badchild'])
def test_bad_lists(mode):
    d=deepcopy(doc());lst=d['content'][0]
    if mode=='empty':lst['content']=[]
    if mode=='start':lst['attrs']['start']=0
    if mode=='bool':lst['attrs']['start']=True
    if mode=='null':lst['attrs']['start']=None
    if mode=='type':lst['attrs']['type']='i'
    if mode=='item':lst['content'][0]['content']=[]
    if mode=='badchild':lst['content'][0]['content']=[1]
    with pytest.raises(ValueError):validate_rich(d)
