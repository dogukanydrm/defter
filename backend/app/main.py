from secrets import compare_digest
from uuid import UUID
from fastapi import Depends, FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from fastapi.responses import JSONResponse
from fastapi.responses import RedirectResponse
from fastapi.exceptions import RequestValidationError
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from .config import get_settings
from .database import get_engine
from .schemas import PullResponse, PushRequest, PushResponse
from .sync import identity, push_changes, pull_changes, purge_note
from .auth import router as auth_router, require_owner
from .history import note_history
from .attachments import router as attachments_router
from .reminders import router as reminders_router
from fastapi.middleware.trustedhost import TrustedHostMiddleware
from fastapi.staticfiles import StaticFiles
from pathlib import Path
from .body_limit import RequestBodyLimit

app = FastAPI(title='Defter Sync API', version='0.2.0', description='Local-first, idempotent incremental sync.', docs_url=None if get_settings().environment=='production' else '/docs', redoc_url=None, openapi_url=None if get_settings().environment=='production' else '/openapi.json')
app.add_middleware(CORSMiddleware, allow_origins=get_settings().cors_origins,
                   allow_methods=['GET', 'POST', 'PUT', 'DELETE'], allow_headers=['Authorization', 'Content-Type','X-Defter-CSRF'], allow_credentials=True)
app.add_middleware(RequestBodyLimit)
app.add_middleware(TrustedHostMiddleware, allowed_hosts=get_settings().allowed_hosts)
app.include_router(auth_router)
app.include_router(reminders_router)
app.include_router(attachments_router)
bearer = HTTPBearer(auto_error=False)

@app.exception_handler(RequestValidationError)
async def validation_error(request,error):
    return JSONResponse(status_code=422,content={'detail':[{'loc':e['loc'],'msg':e['msg'],'type':e['type']} for e in error.errors()]})

@app.exception_handler(SQLAlchemyError)
async def storage_error(request, error):
    return JSONResponse(status_code=503, content={'detail':'Storage temporarily unavailable; retry the same mutationId'})

@app.get('/health/live')
def live():
    return {'status': 'ok', 'syncEnabled': True}

@app.get('/health/ready')
def ready():
    try:
        with get_engine().connect() as connection:
            revision = connection.execute(text('SELECT version_num FROM alembic_version')).scalar()
            if revision != '0018_sections':
                raise HTTPException(503, 'Database migration required')
    except SQLAlchemyError:
        raise HTTPException(503, 'Database unavailable or migration required') from None
    return {'status': 'ok', 'syncEnabled': True}

@app.get('/api/v1/sync/identity')
def sync_identity(owner: UUID = Depends(require_owner)):
    return identity(get_engine(), owner)

@app.post('/api/v1/sync/push', response_model=PushResponse)
def push(request: PushRequest, owner: UUID = Depends(require_owner)):
    return push_changes(get_engine(), owner, request)

@app.get('/api/v1/sync/pull', response_model=PullResponse)
def pull(cursor: int = Query(0, ge=0, le=9007199254740991), limit: int = Query(100, ge=1, le=100), includeFolders: bool = False, includeRichText: bool = False, includePurged: bool = False, includeTasks: bool = False, includeOrganization: bool = False, includeGroups: bool = False, includeTables: bool = False, includeLists: bool = False, includeSchedules: bool = False, includeInlineAttachments: bool = False, includeRepeats: bool = False, includeSnoozes: bool = False, includeSections: bool = False, owner: UUID = Depends(require_owner)):
    return pull_changes(get_engine(), owner, cursor, limit, includeFolders, includeRichText, includePurged, includeTasks, includeOrganization, includeGroups, includeTables, includeLists, includeSchedules, includeInlineAttachments, includeRepeats, includeSnoozes, includeSections)

@app.post('/api/v1/sync/notes/{note_id}/purge')
def purge(note_id:UUID,owner:UUID=Depends(require_owner)):
    return purge_note(get_engine(),owner,note_id)

@app.get('/api/v1/sync/notes/{note_id}/history')
def history(note_id:UUID, before:int|None=Query(None,ge=1,le=9007199254740991), owner:UUID=Depends(require_owner)):
    return note_history(get_engine(),owner,note_id,before=before)

@app.get('/api/v1/sync/notes/{note_id}/history/{version}')
def history_version(note_id:UUID, version:int, owner:UUID=Depends(require_owner)):
    if version < 1 or version > 9007199254740991: raise HTTPException(422,'Invalid version')
    return note_history(get_engine(),owner,note_id,version=version)

@app.middleware('http')
async def hardening(request, call_next):
    if get_settings().environment=='production' and request.url.scheme!='https' and not request.url.path.startswith('/health/'):
        return RedirectResponse(get_settings().app_origin+request.url.path,status_code=308)
    response=await call_next(request)
    response.headers['X-Content-Type-Options']='nosniff'
    response.headers['X-Frame-Options']='DENY'
    response.headers['Referrer-Policy']='no-referrer'
    response.headers['Permissions-Policy']='camera=(), microphone=(), geolocation=()'
    if request.url.path.startswith(('/api/','/health/')):response.headers['Cache-Control']='no-store'
    if request.url.path in ('/','/index.html','/sw.js'):response.headers['Cache-Control']='no-cache'
    if get_settings().environment=='production':
        response.headers['Strict-Transport-Security']='max-age=31536000; includeSubDomains'
        response.headers['Content-Security-Policy']="default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; connect-src 'self'; worker-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"
    return response

static=Path(get_settings().static_dir)
if static.is_dir():
    app.mount('/',StaticFiles(directory=static,html=True),name='frontend')
