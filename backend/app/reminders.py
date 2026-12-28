"""Generic push content only. Subscription endpoints are never accepted as arbitrary URLs."""
import base64
import hashlib
import time
from urllib.parse import urlsplit
from uuid import UUID
from fastapi import APIRouter,Depends,HTTPException,Request
from pydantic import BaseModel,ConfigDict,Field,field_validator
from sqlalchemy import select,delete,func
from sqlalchemy.orm import Session
from cryptography.hazmat.primitives.asymmetric.ec import EllipticCurvePublicKey,SECP256R1
from .auth import require_owner,cookie_name,digest
from .config import get_settings
from .database import get_engine
from .models import PushSubscription,AuthSession,Account
router=APIRouter(prefix='/api/v1/reminders',tags=['reminders'])

def valid_endpoint(value):
    try:
        p=urlsplit(value);host=p.hostname or ''
        return p.scheme=='https' and p.port in (None,443) and not p.username and not p.password and not p.fragment and (host in ('fcm.googleapis.com','updates.push.services.mozilla.com','web.push.apple.com') or host.endswith('.push.apple.com') or host.endswith('.notify.windows.com'))
    except ValueError:return False

class SubscriptionInput(BaseModel):
    model_config=ConfigDict(extra='forbid')
    endpoint:str=Field(max_length=2048)
    keys:dict[str,str]
    expirationTime:float|None=None
    @field_validator('endpoint')
    @classmethod
    def endpoint_ok(cls,value):
        if not valid_endpoint(value):raise ValueError('Unsupported push service')
        return value
    @field_validator('keys')
    @classmethod
    def keys_ok(cls,value):
        if set(value)!={'p256dh','auth'} or any(len(v)>150 for v in value.values()):raise ValueError('Invalid keys')
        try:
            key=base64.urlsafe_b64decode(value['p256dh']+'===');auth=base64.urlsafe_b64decode(value['auth']+'===')
            EllipticCurvePublicKey.from_encoded_point(SECP256R1(),key)
            if len(auth)!=16:raise ValueError()
        except Exception:raise ValueError('Invalid keys') from None
        return value

@router.get('/config')
def config(request:Request,owner:UUID=Depends(require_owner)):
    settings=get_settings();session_hash=digest(request.cookies.get(cookie_name(),''))
    with Session(get_engine()) as s:
        enabled=s.scalar(select(PushSubscription.id).where(PushSubscription.owner_id==owner,PushSubscription.session_hash==session_hash).limit(1)) is not None
    return {'available':bool(settings.vapid_private_key and settings.vapid_public_key),'publicKey':settings.vapid_public_key,'enabled':enabled}

@router.post('/subscription')
def subscribe(body:SubscriptionInput,request:Request,owner:UUID=Depends(require_owner)):
    settings=get_settings()
    if not settings.vapid_private_key or not settings.vapid_public_key:raise HTTPException(503,'Push is not configured')
    session_hash=digest(request.cookies.get(cookie_name(),''));key=hashlib.sha256(body.endpoint.encode()).hexdigest()
    with Session(get_engine()) as s,s.begin():
        s.scalar(select(Account).where(Account.id==owner).with_for_update())
        auth=s.get(AuthSession,session_hash)
        if not auth or auth.user_id!=owner or auth.expires_at<=int(time.time()):raise HTTPException(401,'Session required')
        previous=s.get(PushSubscription,key)
        if previous and previous.owner_id!=owner:raise HTTPException(409,'Reset browser notification subscription first')
        s.execute(delete(PushSubscription).where(PushSubscription.owner_id==owner,PushSubscription.session_hash==session_hash,PushSubscription.id!=key))
        if not previous:
            if s.scalar(select(func.count()).select_from(PushSubscription).where(PushSubscription.owner_id==owner))>=20:raise HTTPException(409,'Too many subscribed devices')
            previous=PushSubscription(id=key,owner_id=owner);s.add(previous)
        previous.session_hash=session_hash;previous.endpoint=body.endpoint;previous.keys=body.keys
    return {'ok':True}

@router.delete('/subscription')
def unsubscribe(request:Request,owner:UUID=Depends(require_owner)):
    with Session(get_engine()) as s,s.begin():s.execute(delete(PushSubscription).where(PushSubscription.owner_id==owner,PushSubscription.session_hash==digest(request.cookies.get(cookie_name(),''))))
    return {'ok':True}
