from uuid import uuid4
import pytest
from app.config import get_settings
from test_api import mutation,headers
from test_sync import edit
PULL='/api/v1/sync/pull?includeFolders=true&includeRichText=true&includePurged=true&includeTasks=true&includeOrganization=true'
def send(client,m,groups=True):
    r=client.post('/api/v1/sync/push',headers=headers(),json={'supportsGroups':groups,'supportsOrganization':True,'mutations':[m]})
    assert r.status_code==200,r.text
    return r.json()['accepted'][0]

def test_group_roundtrip_legacy_fence_delete_and_isolation(client,monkeypatch):
    g=mutation();g['payload'].update(kind='group',title='School',body='',tags=[])
    first=send(client,g);assert first['won'] and send(client,g)==first
    f=mutation();f['payload'].update(kind='folder',title='Math',folderId=g['payload']['id']);send(client,f)
    n=mutation();n['payload']['folderId']=f['payload']['id'];send(client,n)
    assert client.get(PULL,headers=headers()).status_code==426
    assert not send(client,edit(f,'',999,folderId=None),False)['won']
    assert send(client,edit(g,'',4,title='Lessons'))['won']
    removed=edit(g,'',5,deletedAt=5);removed['baseVersion']=2;assert send(client,removed)['won']
    changes=client.get(PULL+'&includeGroups=true',headers=headers()).json()['changes']
    assert [r['payload'] for r in changes if r['payload']['id']==f['payload']['id']][-1]['deletedAt'] is None
    assert [r['payload'] for r in changes if r['payload']['id']==n['payload']['id']][-1]['deletedAt'] is None
    monkeypatch.setenv('DEFTER_OWNER_ID',str(uuid4()));get_settings.cache_clear()
    assert client.get(PULL+'&includeGroups=true',headers=headers()).json()['changes']==[]

@pytest.mark.parametrize('field,value',[('title',''),('body','not allowed'),('folderId',str(uuid4())),('tags',['tag'])])
def test_groups_cannot_contain_notes_or_nest(client,field,value):
    m=mutation();m['payload'].update(kind='group',title='Group',body='',tags=[]);m['payload'][field]=value
    assert client.post('/api/v1/sync/push',headers=headers(),json={'supportsGroups':True,'mutations':[m]}).status_code==422
