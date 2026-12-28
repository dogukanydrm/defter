import hashlib
import secrets
import time
from uuid import UUID
from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError, InvalidHashError, VerificationError
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field, ConfigDict
from sqlalchemy import select, delete, text
from sqlalchemy.orm import Session
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert
from .config import get_settings
from .database import get_engine
from .models import User, AuthSession, LoginAttempt

router=APIRouter(prefix='/api/v1/auth',tags=['authentication'])
hasher=PasswordHasher()  # Argon2id, 64 MiB, 3 iterations
DUMMY=hasher.hash(secrets.token_urlsafe(32))
REMEMBERED_SESSION_DAYS = 30
def cookie_name(): return '__Host-defter' if get_settings().environment=='production' else 'defter_session'
def digest(value): return hashlib.sha256(value.encode()).hexdigest()
def csrf(request: Request):
    if request.headers.get('x-defter-csrf') != '1' or request.headers.get('origin') not in [get_settings().app_origin,*get_settings().cors_origins]:
        raise HTTPException(403,'Invalid request origin')

def require_owner(request: Request):
    settings=get_settings()
    # Compatibility is opt-in for old development tests only, forbidden in production.
    if settings.allow_legacy_token:
        value=request.headers.get('authorization','')
        if settings.api_token and settings.owner_id and secrets.compare_digest(value.encode(),('Bearer '+settings.api_token.get_secret_value()).encode()):
            return settings.owner_id
    raw=request.cookies.get(cookie_name())
    if not raw: raise HTTPException(401,'Login required')
    with Session(get_engine()) as s,s.begin():
        session=s.get(AuthSession,digest(raw))
        if not session or session.expires_at <= int(time.time()): raise HTTPException(401,'Session expired')
        if not session.last_seen_at or int(time.time())-session.last_seen_at>=60:session.last_seen_at=int(time.time())
        owner=session.user_id
    if request.method not in ('GET','HEAD','OPTIONS'): csrf(request)
    return owner

def throttle(request: Request, username: str):
    now=int(time.time());engine=get_engine()
    # DB-backed per-account and per-IP limits survive restarts and multiple workers.
    for scope,limit in [('user:'+username,10),('ip:'+(request.client.host if request.client else 'unknown'),30)]:
        key=digest(scope)
        with Session(engine) as s,s.begin():
            sqlite=engine.dialect.name=='sqlite'
            if sqlite:s.execute(text('BEGIN IMMEDIATE'))
            insert=sqlite_insert if sqlite else pg_insert
            s.execute(insert(LoginAttempt).values(key=key,window_start=now,count=0).on_conflict_do_nothing(index_elements=['key']))
            row=s.scalar(select(LoginAttempt).where(LoginAttempt.key==key).with_for_update())
            if now-row.window_start>=900:row.window_start=now;row.count=0
            if row.count>=limit:raise HTTPException(429,'Too many attempts; retry later',headers={'Retry-After':'900'})
            row.count+=1

class Login(BaseModel):
    model_config=ConfigDict(extra='forbid')
    username: str=Field(min_length=1,max_length=254)
    password: str=Field(min_length=1,max_length=1024)
    rememberMe: bool=Field(default=False,strict=True)

@router.post('/login')
def login(body: Login,request: Request,response: Response):
    csrf(request);username=body.username.strip().casefold();throttle(request,username)
    with Session(get_engine()) as s,s.begin():
        user=s.scalar(select(User).where(User.username==username))
        try: hasher.verify(user.password_hash if user else DUMMY,body.password)
        except (VerifyMismatchError,InvalidHashError,VerificationError):raise HTTPException(401,'Invalid username or password') from None
        if user is None:raise HTTPException(401,'Invalid username or password')
        if hasher.check_needs_rehash(user.password_hash):user.password_hash=hasher.hash(body.password)
        old=request.cookies.get(cookie_name())
        if old:s.execute(delete(AuthSession).where(AuthSession.token_hash==digest(old)))
        raw=secrets.token_urlsafe(32)
        seconds=(REMEMBERED_SESSION_DAYS if body.rememberMe else get_settings().session_days)*86400
        now=int(time.time());expires_at=now+seconds
        s.execute(delete(AuthSession).where(AuthSession.expires_at<=now))
        s.add(AuthSession(token_hash=digest(raw),user_id=user.id,expires_at=expires_at,
            created_at=now,last_seen_at=now,user_agent=request.headers.get('user-agent','')[:300],
            ip_address=(request.client.host if request.client else '')[:64]))
        result={'userId':str(user.id),'username':user.username,'expiresAt':expires_at}
    response.set_cookie(cookie_name(),raw,httponly=True,secure=get_settings().environment=='production',samesite='strict',max_age=seconds,path='/')
    return result

@router.get('/me')
def me(owner: UUID=Depends(require_owner)):
    with Session(get_engine()) as s:
        user=s.get(User,owner)
        return {'userId':str(owner),'username':user.username if user else 'legacy'}

@router.post('/logout')
def logout(request: Request,response: Response):
    csrf(request)
    raw=request.cookies.get(cookie_name())
    if raw:
        with Session(get_engine()) as s,s.begin():s.execute(delete(AuthSession).where(AuthSession.token_hash==digest(raw)))
    response.delete_cookie(cookie_name(),path='/',secure=get_settings().environment=='production',httponly=True,samesite='strict')
    return {'ok':True}

@router.get('/sessions')
def sessions(request:Request,owner:UUID=Depends(require_owner)):
    current=digest(request.cookies.get(cookie_name(),''))
    with Session(get_engine()) as s:
        rows=s.scalars(select(AuthSession).where(AuthSession.user_id==owner,AuthSession.expires_at>int(time.time())).order_by(AuthSession.last_seen_at.desc())).all()
        return {'sessions':[{'id':str(r.public_id),'current':r.token_hash==current,'createdAt':r.created_at,
            'lastSeenAt':r.last_seen_at,'expiresAt':r.expires_at,'device':r.user_agent or 'Önceki oturum (cihaz bilgisi yok)',
            'ip':r.ip_address or ''} for r in rows]}

@router.post('/sessions/{session_id}/revoke')
def revoke(session_id:UUID,request:Request,owner:UUID=Depends(require_owner)):
    with Session(get_engine()) as s,s.begin():
        row=s.scalar(select(AuthSession).where(AuthSession.public_id==session_id,AuthSession.user_id==owner))
        if row is None:raise HTTPException(404,'Session not found')
        s.delete(row)
    return {'ok':True}
