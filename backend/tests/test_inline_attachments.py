from uuid import uuid4
import pytest
from app.rich_text import validate_rich,plain_text
from test_api import mutation,headers
from test_sync import edit

def document():
    return {'type':'doc','content':[{'type':'paragraph','content':[{'type':'text','text':'Before'}]}, {'type':'attachment','attrs':{'attachmentId':str(uuid4())}}, {'type':'paragraph','content':[{'type':'text','text':'After'}]}]}

def test_inline_capability_history_idempotency_and_legacy_write(client):
    m=mutation();d=document();m['payload'].update(richText=d,body=plain_text(d))
    def push(value,supported=True):
        r=client.post('/api/v1/sync/push',headers=headers(),json={'supportsInlineAttachments':supported,'mutations':[value]});assert r.status_code==200,r.text;return r.json()['accepted'][0]
    ack=push(m);assert push(m)==ack
    path='/api/v1/sync/pull?includeRichText=true&includePurged=true'
    assert client.get(path,headers=headers()).status_code==426
    assert client.get(path+'&includeInlineAttachments=true',headers=headers()).json()['changes'][0]['payload']['richText']==d
    old=edit(m,'stale',999);old['payload']['richText']=None
    assert not push(old,False)['won']
    history=client.get(f"/api/v1/sync/notes/{m['payload']['id']}/history/1",headers=headers())
    assert history.json()['payload']['richText']==d

@pytest.mark.parametrize('mode',['url','missing','content','marks','extra'])
def test_inline_rejects_invalid_structure(mode):
    d=document();a=d['content'][1]
    if mode=='url':a['attrs']['attachmentId']='https://example.com/private'
    if mode=='missing':del a['attrs']
    if mode=='content':a['content']=[]
    if mode=='marks':a['marks']=[]
    if mode=='extra':a['attrs']['src']='https://example.com'
    with pytest.raises(ValueError):validate_rich(d)
