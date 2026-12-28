from copy import deepcopy
from test_api import mutation, headers
from app.rich_text import validate_rich
import pytest

def test_section_validation_and_old_client_protection(client):
    doc={'type':'doc','content':[{'type':'heading','attrs':{'level':1},'content':[{'type':'text','text':'Title'}]},{'type':'paragraph','attrs':{'sectionStart':True},'content':[{'type':'text','text':'Outside'}]}]}
    validate_rich(doc)
    bad=deepcopy(doc);bad['content'][1]['attrs']['sectionStart']='yes'
    with pytest.raises(ValueError):validate_rich(bad)
    m=mutation();m['payload']['richText']=doc;m['payload']['body']='Title\nOutside'
    r=client.post('/api/v1/sync/push',headers=headers(),json={'supportsSections':True,'mutations':[m]});assert r.status_code==200,r.text
    assert client.get('/api/v1/sync/pull?includeRichText=true',headers=headers()).status_code==426
    r=client.get('/api/v1/sync/pull?includeRichText=true&includeSections=true',headers=headers());assert r.status_code==200,r.text
    assert r.json()['changes'][0]['payload']['richText']==doc

    from test_sync import edit
    old=edit(m,'Old client edit',999999,richText={'type':'doc','content':[{'type':'paragraph','content':[{'type':'text','text':'Old client edit'}]}]})
    r=client.post('/api/v1/sync/push',headers=headers(),json={'mutations':[old]})
    assert r.status_code==200,r.text
    ack=r.json()['accepted'][0];assert not ack['won'] and ack['note']['payload']['richText']==doc
