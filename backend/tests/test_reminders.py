from copy import deepcopy
from uuid import uuid4
import time,base64
import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives import serialization
from app.rich_text import validate_rich,plain_text
from app.config import get_settings
from app.reminder_worker import dispatch
from app.models import PushSubscription,ReminderDelivery,ServerNote,AuthSession
from test_api import mutation,headers
from test_sync import edit
from test_auth import user,login,H

def doc(now):return {'type':'doc','content':[{'type':'taskList','content':[{'type':'taskItem','attrs':{'checked':False,'taskId':str(uuid4()),'dueAt':now,'remindAt':now},'content':[{'type':'paragraph','content':[{'type':'text','text':'Private task text'}]}]}]}]}
def keys():
    key=ec.generate_private_key(ec.SECP256R1()).public_key().public_bytes(serialization.Encoding.X962,serialization.PublicFormat.UncompressedPoint)
    return {'p256dh':base64.urlsafe_b64encode(key).decode().rstrip('='),'auth':base64.urlsafe_b64encode(b'1234567890123456').decode().rstrip('=')}

def test_schedule_sync_history_legacy_and_retry(client):
    m=mutation();d=doc(1900000000000);m['payload'].update(richText=d,body=plain_text(d))
    def send(item,support=True):
        r=client.post('/api/v1/sync/push',headers=headers(),json={'supportsSchedules':support,'supportsTasks':True,'mutations':[item]});assert r.status_code==200,r.text;return r.json()['accepted'][0]
    ack=send(m);assert send(m)==ack
    path='/api/v1/sync/pull?includeRichText=true&includeTasks=true&includePurged=true'
    assert client.get(path,headers=headers()).status_code==426
    assert client.get(path+'&includeSchedules=true',headers=headers()).json()['changes'][0]['payload']['richText']==d
    old=edit(m,'older',999);old['payload']['richText']=None;assert not send(old,False)['won']
    assert client.get(f"/api/v1/sync/notes/{m['payload']['id']}/history/1",headers=headers()).json()['payload']['richText']==d

@pytest.mark.parametrize('mode',['duplicate','bad_id','no_id','bool','after_due'])
def test_schedule_validation(mode):
    d=doc(1900000000000);a=d['content'][0]['content'][0]['attrs']
    if mode=='duplicate':d['content'][0]['content'].append(deepcopy(d['content'][0]['content'][0]))
    if mode=='bad_id':a['taskId']='bad'
    if mode=='no_id':a['taskId']=None
    if mode=='bool':a['dueAt']=True
    if mode=='after_due':a['remindAt']+=1
    with pytest.raises(ValueError):validate_rich(d)

def test_push_auth_endpoint_validation_delivery_restart_completion_and_logout(client,engine,monkeypatch):
    monkeypatch.setenv('DEFTER_ALLOW_LEGACY_TOKEN','false');monkeypatch.setenv('DEFTER_VAPID_PRIVATE_KEY','test-private');monkeypatch.setenv('DEFTER_VAPID_PUBLIC_KEY','test-public');get_settings.cache_clear()
    assert client.get('/api/v1/reminders/config').status_code==401
    name='push-'+str(uuid4());owner=user(engine,name);assert login(client,name).status_code==200
    sub={'endpoint':'https://fcm.googleapis.com/fcm/send/'+str(uuid4()),'keys':keys()}
    assert client.post('/api/v1/reminders/subscription',headers=H,json={**sub,'endpoint':'https://127.0.0.1/internal'}).status_code==422
    assert client.post('/api/v1/reminders/subscription',headers=H,json=sub).status_code==200
    assert client.post('/api/v1/reminders/subscription',headers=H,json=sub).status_code==200
    now=int(time.time()*1000);m=mutation();d=doc(now);m['payload'].update(richText=d,body=plain_text(d))
    assert client.post('/api/v1/sync/push',headers=H,json={'supportsSchedules':True,'supportsTasks':True,'mutations':[m]}).status_code==200
    attempts=[]
    def fail(*args):attempts.append(1);raise RuntimeError('temporary')
    assert dispatch(engine,fail,now)==0
    assert dispatch(engine,fail,now+1000)==0 and len(attempts)==1
    delivered=[]
    assert dispatch(engine,lambda sub,p:delivered.append(p),now+61000)==1
    assert 'Private task text' not in str(delivered)
    engine.dispose();assert dispatch(engine,lambda *a:pytest.fail('duplicate'),now+62000)==0
    # A rescheduled completed task must not notify.
    with Session(engine) as s,s.begin():
        n=s.scalar(select(ServerNote).where(ServerNote.owner_id==owner));data=deepcopy(n.rich_text);data['content'][0]['content'][0]['attrs'].update(checked=True,remindAt=now+63000,dueAt=now+63000);n.rich_text=data
    assert dispatch(engine,lambda *a:pytest.fail('completed'),now+64000)==0
    assert client.post('/api/v1/auth/logout',headers=H).status_code==200
    assert dispatch(engine,lambda *a:pytest.fail('logged out'),now+65000)==0
    with Session(engine) as s:assert not s.scalars(select(PushSubscription).where(PushSubscription.owner_id==owner)).all()

def test_subscription_owner_isolation(client,engine,monkeypatch):
    monkeypatch.setenv('DEFTER_ALLOW_LEGACY_TOKEN','false');monkeypatch.setenv('DEFTER_VAPID_PRIVATE_KEY','test-private');monkeypatch.setenv('DEFTER_VAPID_PUBLIC_KEY','test-public');get_settings.cache_clear()
    a='a'+str(uuid4());b='b'+str(uuid4());user(engine,a);user(engine,b);login(client,a)
    sub={'endpoint':'https://web.push.apple.com/'+str(uuid4()),'keys':keys()}
    assert client.post('/api/v1/reminders/subscription',headers=H,json=sub).status_code==200
    login(client,b);assert not client.get('/api/v1/reminders/config').json()['enabled']
    assert client.post('/api/v1/reminders/subscription',headers=H,json=sub).status_code==409
    assert client.delete('/api/v1/reminders/subscription',headers=H).status_code==200
    with Session(engine) as s:assert s.scalar(select(PushSubscription).where(PushSubscription.endpoint==sub['endpoint'])) is not None

@pytest.mark.parametrize('mode',['deleted','purged','cleared','future','expired','gone'])
def test_cancelled_or_unavailable_reminders(client,engine,monkeypatch,mode):
    from pywebpush import WebPushException
    from requests import Response
    monkeypatch.setenv('DEFTER_ALLOW_LEGACY_TOKEN','false');monkeypatch.setenv('DEFTER_VAPID_PRIVATE_KEY','test-private');monkeypatch.setenv('DEFTER_VAPID_PUBLIC_KEY','test-public');get_settings.cache_clear()
    name='cancel-'+str(uuid4());owner=user(engine,name);login(client,name)
    sub={'endpoint':'https://fcm.googleapis.com/fcm/send/'+str(uuid4()),'keys':keys()}
    assert client.post('/api/v1/reminders/subscription',headers=H,json=sub).status_code==200
    now=int(time.time()*1000);m=mutation();d=doc(now);m['payload'].update(richText=d,body=plain_text(d))
    assert client.post('/api/v1/sync/push',headers=H,json={'supportsSchedules':True,'supportsTasks':True,'mutations':[m]}).status_code==200
    with Session(engine) as s,s.begin():
        n=s.scalar(select(ServerNote).where(ServerNote.owner_id==owner))
        if mode=='deleted':n.deleted_at=now
        if mode=='purged':n.purged_at=now
        if mode in ('cleared','future'):
            data=deepcopy(n.rich_text);data['content'][0]['content'][0]['attrs']['remindAt']=None if mode=='cleared' else now+60000;n.rich_text=data
        if mode=='expired':
            for auth in s.scalars(select(AuthSession).where(AuthSession.user_id==owner)):auth.expires_at=now//1000-1
    calls=[]
    def send(*args):
        calls.append(1)
        response=Response();response.status_code=410
        raise WebPushException('Gone',response=response)
    assert dispatch(engine,send,now)==0
    assert len(calls)==(1 if mode=='gone' else 0)
    assert dispatch(engine,lambda *a:pytest.fail('unexpected send'),now+1000)==0
    if mode in ('expired','gone'):
        with Session(engine) as s:assert not s.scalars(select(PushSubscription).where(PushSubscription.owner_id==owner)).all()

def test_webpush_encrypts_and_signs_without_following_redirects(monkeypatch):
    import requests
    from types import SimpleNamespace
    from app.reminder_worker import send_push
    key=ec.generate_private_key(ec.SECP256R1())
    secret=base64.urlsafe_b64encode(key.private_numbers().private_value.to_bytes(32,'big')).decode().rstrip('=')
    monkeypatch.setenv('DEFTER_VAPID_PRIVATE_KEY',secret);monkeypatch.setenv('DEFTER_APP_ORIGIN','https://defter.example');get_settings.cache_clear()
    requests_seen=[]
    def request(self,method,url,**kwargs):
        requests_seen.append((method,url,kwargs));response=requests.Response();response.status_code=201;return response
    monkeypatch.setattr(requests.Session,'request',request)
    send_push(SimpleNamespace(endpoint='https://web.push.apple.com/test',keys=keys()),{'id':'a'*64,'noteId':str(uuid4()),'taskId':str(uuid4())})
    assert len(requests_seen)==1
    options=requests_seen[0][2]
    assert options['allow_redirects'] is False and options['timeout']==8
    assert options['headers']['content-encoding']=='aes128gcm'
    assert 'vapid' in options['headers']['authorization']
    assert b'noteId' not in options['data']
