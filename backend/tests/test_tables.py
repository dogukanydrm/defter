from copy import deepcopy
import pytest
from test_api import mutation, headers
from test_sync import edit
from app.rich_text import plain_text, validate_rich

def doc():
    return {'type':'doc','content':[{'type':'table','content':[{'type':'tableRow','content':[{'type':'tableHeader' if i==0 else 'tableCell','attrs':{'colspan':1,'rowspan':1,'colwidth':None},'content':[{'type':'paragraph','content':[{'type':'text','text':str(i)+str(j),'marks':[{'type':'bold'}]}]}]} for j in range(2)]} for i in range(2)]}]}

def send(client,m,tables=True):
    r=client.post('/api/v1/sync/push',headers=headers(),json={'supportsTables':tables,'mutations':[m]});assert r.status_code==200,r.text;return r.json()['accepted'][0]

def test_table_roundtrip_legacy_fence_history_and_delete(client):
    d=doc();assert plain_text(d)=='00\t01\n10\t11';validate_rich(d)
    m=mutation();m['payload'].update(richText=d,body=plain_text(d));ack=send(client,m);assert send(client,m)==ack
    path='/api/v1/sync/pull?includeRichText=true&includePurged=true'
    assert client.get(path,headers=headers()).status_code==426
    assert client.get(path+'&includeTables=true',headers=headers()).json()['changes'][0]['payload']['richText']==d
    old=edit(m,'old plain text',999);old['payload']['richText']=None
    lost=send(client,old,False);assert not lost['won'] and lost['note']['payload']['richText']==d
    assert send(client,old,False)==lost
    id=m['payload']['id'];assert client.get(f'/api/v1/sync/notes/{id}/history/1',headers=headers()).json()['payload']['richText']==d
    deleted=edit(m,plain_text(d),1000,deletedAt=1000);assert send(client,deleted)['note']['payload']['deletedAt']==1000
    # Capability remains after deletion, so an old client never receives table history.
    assert client.get(path,headers=headers()).status_code==426

@pytest.mark.parametrize('mode',['ragged','empty','span','style','nested','width','bool'])
def test_invalid_tables_rejected(mode):
    d=deepcopy(doc());table=d['content'][0];cell=table['content'][0]['content'][0]
    if mode=='ragged':table['content'][1]['content'].pop()
    if mode=='empty':table['content']=[]
    if mode=='span':cell['attrs']['colspan']=2
    if mode=='style':cell['attrs']['style']='background:url(x)'
    if mode=='nested':cell['content']=[deepcopy(table)]
    if mode=='width':cell['attrs']['colwidth']=[100]
    if mode=='bool':cell['attrs']['rowspan']=True
    with pytest.raises(ValueError):validate_rich(d)
