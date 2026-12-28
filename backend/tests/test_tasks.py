from copy import deepcopy
import pytest
from test_api import mutation,headers
from test_sync import edit
from app.rich_text import plain_text

def document(checked=False):
    return {'type':'doc','content':[{'type':'paragraph','content':[{'type':'text','text':'Plan'}]},
        {'type':'taskList','content':[{'type':'taskItem','attrs':{'checked':checked},'content':[
            {'type':'paragraph','content':[{'type':'text','text':'İlk görev'}]}]},
            {'type':'taskItem','attrs':{'checked':False},'content':[{'type':'paragraph'}]}]}]}

def send(client,m):
    r=client.post('/api/v1/sync/push',headers=headers(),json={'supportsTasks':True,'mutations':[m]})
    assert r.status_code==200,r.text
    return r.json()['accepted'][0]

def test_tasks_roundtrip_history_idempotency_and_legacy_fence(client):
    m=mutation();m['payload'].update(body=plain_text(document()),richText=document())
    first=send(client,m);assert first['won'];assert send(client,m)==first
    assert m['payload']['body']=='Plan\nİlk görev\n'
    assert client.get('/api/v1/sync/pull?includeFolders=true&includeRichText=true&includePurged=true',headers=headers()).status_code==426
    complete=edit(m,m['payload']['body'],2,richText=document(True));assert send(client,complete)['won']
    old=edit(complete,'old editor text',999,richText=None)
    ack=client.post('/api/v1/sync/push',headers=headers(),json={'mutations':[old]}).json()['accepted'][0]
    assert not ack['won'] and ack['conflict'] and ack['note']['payload']['richText']==document(True)
    rows=client.get('/api/v1/sync/pull?includeFolders=true&includeRichText=true&includePurged=true&includeTasks=true',headers=headers()).json()['changes']
    assert [r['payload']['richText'] for r in rows]==[document(),document(True)]
    # New client can intentionally return to plain text.
    plain=edit(complete,'plain',3,richText=None);plain['baseVersion']=2;assert send(client,plain)['won']

@pytest.mark.parametrize('change',['checked-string','checked-number','empty-list','wrong-child','unknown-attr'])
def test_task_validation(client,change):
    doc=document();lst=doc['content'][1];item=lst['content'][0]
    if change=='checked-string':item['attrs']['checked']='true'
    elif change=='checked-number':item['attrs']['checked']=1
    elif change=='empty-list':lst['content']=[]
    elif change=='wrong-child':item['content']=[{'type':'codeBlock'}]
    else:item['attrs']['onclick']='alert(1)'
    m=mutation();m['payload'].update(body=plain_text(doc),richText=doc)
    assert client.post('/api/v1/sync/push',headers=headers(),json={'supportsTasks':True,'mutations':[m]}).status_code==422
