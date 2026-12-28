"""One small worker; account locks serialize sends with note edits and other workers.
At-least-once retry: a crash after provider acceptance can repeat a notification,
so delivery IDs are also stable notification tags. No note text leaves the server.
"""
import hashlib,json,time,logging
import requests
from sqlalchemy import select,delete
from sqlalchemy.orm import Session
from pywebpush import webpush,WebPushException
from .database import get_engine
from .config import get_settings
from .models import Account,ServerNote,AuthSession,PushSubscription,ReminderDelivery
from .reminders import valid_endpoint

class NoRedirectSession(requests.Session):
    def request(self,*args,**kwargs):
        kwargs['allow_redirects']=False
        return super().request(*args,**kwargs)

def send_push(sub,payload):
    cfg=get_settings()
    with NoRedirectSession() as http:
        response=webpush(subscription_info={'endpoint':sub.endpoint,'keys':sub.keys},data=json.dumps(payload),vapid_private_key=cfg.vapid_private_key.get_secret_value(),vapid_claims={'sub':cfg.app_origin},timeout=8,ttl=3600,requests_session=http)
        if not 200<=response.status_code<300:raise RuntimeError('Push rejected')

def scheduled_tasks(doc):
    if not doc:return
    if doc.get('type')=='taskItem':
        a=doc.get('attrs',{})
        if not a.get('checked') and a.get('taskId') and a.get('remindAt'):yield a
    for child in doc.get('content',[]):yield from scheduled_tasks(child)

def dispatch(engine,send=send_push,now=None):
    now=int(time.time()*1000) if now is None else now
    with Session(engine) as s:
        owners=list(s.scalars(select(PushSubscription.owner_id).distinct()))
    sent=0
    for owner in owners:
        with Session(engine) as s,s.begin():
            # SQLite tests are serial; PostgreSQL locks bound each owner's dispatch.
            account=s.scalar(select(Account).where(Account.id==owner).with_for_update(skip_locked=True))
            if account is None:continue
            subs=list(s.scalars(select(PushSubscription).join(AuthSession,AuthSession.token_hash==PushSubscription.session_hash).where(PushSubscription.owner_id==owner,AuthSession.user_id==owner,AuthSession.expires_at>now//1000)))
            notes=s.scalars(select(ServerNote).where(ServerNote.owner_id==owner,ServerNote.deleted_at.is_(None),ServerNote.purged_at.is_(None),ServerNote.kind=='note'))
            budget=2
            for note in notes:
                for task in scheduled_tasks(note.rich_text):
                    delivery_time=task.get('snoozedUntil') or task['remindAt']
                    if not now-86400000<=delivery_time<=now:continue
                    for sub in subs:
                        if budget<=0:break
                        key=hashlib.sha256(f"{sub.id}:{note.id}:{task['taskId']}:{delivery_time}".encode()).hexdigest()
                        delivery=s.get(ReminderDelivery,key)
                        if delivery and (delivery.sent_at is not None or delivery.retry_at>now):continue
                        if not valid_endpoint(sub.endpoint):continue
                        if delivery is None:delivery=ReminderDelivery(id=key,owner_id=owner,attempts=0,retry_at=0);s.add(delivery)
                        delivery.attempts+=1;budget-=1
                        try:
                            send(sub,{'id':key,'noteId':str(note.id),'taskId':task['taskId']})
                            delivery.sent_at=now;sent+=1
                        except WebPushException as error:
                            if error.response is not None and error.response.status_code in (404,410):
                                s.delete(sub);subs=[x for x in subs if x.id!=sub.id]
                            delivery.retry_at=now+min(3600000,30000*2**min(delivery.attempts,7))
                        except Exception:
                            delivery.retry_at=now+min(3600000,30000*2**min(delivery.attempts,7))
                        s.flush()
            # Session expiry/logout disables and removes abandoned subscriptions.
            valid=select(AuthSession.token_hash).where(AuthSession.expires_at>now//1000)
            s.execute(delete(PushSubscription).where(PushSubscription.owner_id==owner,PushSubscription.session_hash.not_in(valid)))
            s.execute(delete(ReminderDelivery).where(ReminderDelivery.owner_id==owner,ReminderDelivery.sent_at<now-30*86400000))
    return sent

if __name__=='__main__':
    while True:
        try:
            if get_settings().vapid_private_key:dispatch(get_engine())
        except Exception:logging.warning('Reminder cycle failed; retrying without logging sensitive details')
        time.sleep(30)
