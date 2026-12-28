from copy import deepcopy
import pytest
from app.rich_text import validate_rich,plain_text
from test_reminders import doc
from test_api import mutation,headers
from test_sync import edit

def test_snooze_sync_history_duplicate_and_old_client(client):
    m=mutation();d=doc(1900000000000);d['content'][0]['content'][0]['attrs']['snoozedUntil']=1900000600000
    m['payload'].update(richText=d,body=plain_text(d))
    def send(item,support=True):
        r=client.post('/api/v1/sync/push',headers=headers(),json={'supportsSnoozes':support,'supportsSchedules':True,'supportsTasks':True,'mutations':[item]})
        assert r.status_code==200,r.text
        return r.json()['accepted'][0]
    ack=send(m);assert send(m)==ack
    path='/api/v1/sync/pull?includeRichText=true&includeTasks=true&includeSchedules=true&includePurged=true'
    assert client.get(path,headers=headers()).status_code==426
    assert client.get(path+'&includeSnoozes=true',headers=headers()).json()['changes'][0]['payload']['richText']==d
    old=edit(m,'old',999);old['payload']['richText']=None;assert not send(old,False)['won']
    assert client.get(f"/api/v1/sync/notes/{m['payload']['id']}/history/1",headers=headers()).json()['payload']['richText']==d

@pytest.mark.parametrize('value',[True,'1900000600000',[],0,1900000000000,253402300799001])
def test_snooze_invalid(value):
    d=doc(1900000000000);d['content'][0]['content'][0]['attrs']['snoozedUntil']=value
    with pytest.raises(ValueError):validate_rich(d)

def test_snooze_needs_reminder():
    d=doc(1900000000000);d['content'][0]['content'][0]['attrs'].update(remindAt=None,snoozedUntil=1900000600000)
    with pytest.raises(ValueError):validate_rich(d)

def test_snoozed_delivery_survives_restart_and_completion(client,engine,monkeypatch):
    import time
    from uuid import uuid4
    from app.config import get_settings
    from app.reminder_worker import dispatch
    from test_auth import user,login,H
    from test_reminders import keys
    monkeypatch.setenv('DEFTER_ALLOW_LEGACY_TOKEN','false')
    monkeypatch.setenv('DEFTER_VAPID_PRIVATE_KEY','test-private')
    monkeypatch.setenv('DEFTER_VAPID_PUBLIC_KEY','test-public');get_settings.cache_clear()
    name='repeat-'+str(uuid4());user(engine,name);assert login(client,name).status_code==200
    assert client.post('/api/v1/reminders/subscription',headers=H,json={'endpoint':'https://fcm.googleapis.com/fcm/send/'+str(uuid4()),'keys':keys()}).status_code==200
    now=int(time.time()*1000);m=mutation();d=doc(now);d['content'][0]['content'][0]['attrs']['repeat']='daily';m['payload'].update(richText=d,body=plain_text(d))
    def send(value):
        r=client.post('/api/v1/sync/push',headers=H,json={'supportsSnoozes':True,'supportsRepeats':True,'supportsSchedules':True,'supportsTasks':True,'mutations':[value]});assert r.status_code==200;return r.json()
    send(m);delivered=[]
    dispatch(engine,lambda s,p:delivered.append(p) if p['noteId']==m['payload']['id'] else None,now)
    assert len(delivered)==1
    next_m=edit(m,'next',2);next_doc=deepcopy(d);next_doc['content'][0]['content'][0]['attrs'].update(snoozedUntil=now+600000)
    next_m['payload'].update(richText=next_doc,body=plain_text(next_doc));ack=send(next_m);assert send(next_m)==ack
    dispatch(engine,lambda s,p:pytest.fail('sent before snooze') if p['noteId']==m['payload']['id'] else None,now+1)
    engine.dispose()
    dispatch(engine,lambda s,p:delivered.append(p) if p['noteId']==m['payload']['id'] else None,now+600000)
    assert len(delivered)==2
    dispatch(engine,lambda s,p:pytest.fail('duplicate') if p['noteId']==m['payload']['id'] else None,now+600001)
    assert len(delivered)==2 and delivered[0]['id']!=delivered[1]['id']
    completed=edit(next_m,'done',3);completed_doc=deepcopy(next_doc);completed_doc['content'][0]['content'][0]['attrs']['checked']=True
    completed['payload'].update(richText=completed_doc,body=plain_text(completed_doc));send(completed)
    dispatch(engine,lambda s,p:pytest.fail('completed task sent') if p['noteId']==m['payload']['id'] else None,now+600002)
