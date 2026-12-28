from uuid import uuid4
import pytest
from test_api import mutation, headers
from test_sync import edit

PULL='/api/v1/sync/pull?includeFolders=true&includeRichText=true&includePurged=true&includeTasks=true'

def send(client,m,capable=True):
    response=client.post('/api/v1/sync/push',headers=headers(),json={'supportsOrganization':capable,'supportsTasks':True,'mutations':[m]})
    assert response.status_code==200,response.text
    return response.json()['accepted'][0]

def link_document(target):
    return {'type':'doc','content':[{'type':'paragraph','content':[{'type':'text','text':'Target','marks':[{'type':'noteLink','attrs':{'noteId':target}}]}]}]}

def test_nested_folder_pin_history_idempotency_and_legacy_fence(client):
    parent=mutation();parent['payload'].update(kind='folder',title='Parent');send(client,parent)
    child=mutation();child['payload'].update(kind='folder',title='Child',folderId=parent['payload']['id'],pinned=True)
    ack=send(client,child);assert ack['won'] and send(client,child)==ack
    old=edit(child,'',999,folderId=None)
    assert not send(client,old,False)['won']
    assert client.get(PULL,headers=headers()).status_code==426
    removed=edit(parent,'',3,deletedAt=3);assert send(client,removed)['won']
    rows=client.get(PULL+'&includeOrganization=true',headers=headers()).json()['changes']
    saved=[r['payload'] for r in rows if r['payload']['id']==child['payload']['id']][-1]
    assert saved['pinned'] and saved['folderId']==parent['payload']['id'] and saved['deletedAt'] is None
    moved=edit(child,'',4,folderId=None,pinned=False);assert send(client,moved)['won']

def test_note_links_survive_old_edits_and_target_deletion(client):
    target=mutation();send(client,target)
    m=mutation();doc=link_document(target['payload']['id']);m['payload'].update(body='Target',richText=doc)
    first=send(client,m);assert first['won'] and send(client,m)==first
    old=edit(m,'old editor',999,richText=None)
    ack=send(client,old,False);assert not ack['won'] and ack['conflict']
    assert ack['note']['payload']['richText']==doc
    assert client.get(PULL,headers=headers()).status_code==426
    send(client,edit(target,'',4,deletedAt=4))
    rows=client.get(PULL+'&includeOrganization=true',headers=headers()).json()['changes']
    assert [r['payload'] for r in rows if r['payload']['id']==m['payload']['id']][-1]['richText']==doc
    # A capable editor may explicitly remove a link.
    assert send(client,edit(m,'plain',5,richText=None))['won']

@pytest.mark.parametrize('kind',['self-parent','url-id','unknown-attribute'])
def test_organization_input_validation(client,kind):
    m=mutation()
    if kind=='self-parent':m['payload'].update(kind='folder',title='Self',folderId=m['payload']['id'])
    else:
        doc=link_document(str(uuid4()));attrs=doc['content'][0]['content'][0]['marks'][0]['attrs']
        if kind=='url-id':attrs['noteId']='javascript:alert(1)'
        else:attrs['href']='https://example.invalid'
        m['payload'].update(body='Target',richText=doc)
    assert client.post('/api/v1/sync/push',headers=headers(),json={'supportsOrganization':True,'mutations':[m]}).status_code==422
