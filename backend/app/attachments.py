import hashlib
import re
import time
from uuid import UUID
from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from sqlalchemy import select, func, text
from sqlalchemy.orm import Session, defer
from .auth import require_owner
from .database import get_engine
from .models import Account, Attachment, ServerNote
from .office import office_mime,OFFICE,convert_office

router=APIRouter(prefix='/api/v1/attachments',tags=['attachments'])
MAX_FILE=25*1024*1024
MAX_TOTAL=250*1024*1024

def mime_of(data):
    if data.startswith(b'\x89PNG\r\n\x1a\n'):return 'image/png'
    if data.startswith(b'\xff\xd8\xff'):return 'image/jpeg'
    if data[:4]==b'RIFF' and data[8:12]==b'WEBP':return 'image/webp'
    if data.startswith(b'%PDF-'):return 'application/pdf'
    office=office_mime(data)
    if office:return office
    raise HTTPException(415,'Only JPEG, PNG, WebP, PDF, Word and PowerPoint are supported')

def metadata(row):
    return dict(id=str(row.id),noteId=str(row.note_id),name=row.name,mime=row.mime,size=row.size,sha256=row.sha256,deletedAt=row.deleted_at,cursor=row.cursor)

def lock(s,owner):
    if s.bind.dialect.name=='sqlite':s.execute(text('BEGIN IMMEDIATE'))
    account=s.scalar(select(Account).where(Account.id==owner).with_for_update())
    if not account:raise HTTPException(409,'Sync the note first')
    return account

def erase(s,account,row):
    if row.deleted_at is None:
        account.attachment_cursor+=1;row.cursor=account.attachment_cursor
        row.deleted_at=int(time.time()*1000);row.data=None;row.preview_data=None;row.name='';row.mime='';row.size=0;row.sha256=''

@router.put('/{attachment_id}')
async def upload(attachment_id:UUID,request:Request,noteId:UUID,name:str=Query(min_length=1,max_length=180),owner:UUID=Depends(require_owner)):
    if re.search(r'[\x00-\x1f\x7f/\\]',name):raise HTTPException(422,'Invalid filename')
    chunks=[];size=0
    async for chunk in request.stream():
        size+=len(chunk)
        if size>MAX_FILE:raise HTTPException(413,'File limit is 25 MB')
        chunks.append(chunk)
    data=b''.join(chunks);mime=mime_of(data);sha=hashlib.sha256(data).hexdigest()
    with Session(get_engine()) as s,s.begin():
        account=lock(s,owner);old=s.get(Attachment,(owner,attachment_id))
        if old:
            if old.note_id!=noteId:raise HTTPException(409,'Attachment identity mismatch')
            if old.deleted_at is not None:return metadata(old)
            if old.sha256!=sha or old.name!=name:raise HTTPException(409,'Attachment identity is immutable')
            return metadata(old)
        note=s.get(ServerNote,(owner,noteId))
        if not note or note.kind!='note' or note.deleted_at is not None or note.purged_at is not None:raise HTTPException(409,'Sync an active note first')
        total=s.scalar(select(func.coalesce(func.sum(Attachment.size),0)).where(Attachment.owner_id==owner))
        if total+size>MAX_TOTAL:raise HTTPException(413,'Total attachment limit is 250 MB')
        account.attachment_cursor+=1
        row=Attachment(owner_id=owner,id=attachment_id,note_id=noteId,name=name,mime=mime,size=size,sha256=sha,data=data,deleted_at=None,cursor=account.attachment_cursor)
        s.add(row);s.flush();return metadata(row)

@router.delete('/{attachment_id}')
def remove(attachment_id:UUID,noteId:UUID,owner:UUID=Depends(require_owner)):
    with Session(get_engine()) as s,s.begin():
        account=lock(s,owner);row=s.get(Attachment,(owner,attachment_id))
        if row and row.note_id!=noteId:raise HTTPException(409,'Attachment identity mismatch')
        if not row:
            note=s.get(ServerNote,(owner,noteId))
            if not note or note.kind!='note':raise HTTPException(404,'Note not found')
            row=Attachment(owner_id=owner,id=attachment_id,note_id=noteId,name='',mime='',size=0,sha256='',data=None,deleted_at=None,cursor=0);s.add(row)
        erase(s,account,row);s.flush();return metadata(row)

@router.get('')
def changes(cursor:int=Query(0,ge=0,le=9007199254740991),owner:UUID=Depends(require_owner)):
    with Session(get_engine()) as s:
        account=s.get(Account,owner);head=account.attachment_cursor if account else 0
        if cursor>head:raise HTTPException(409,'Attachment cursor is ahead of server')
        rows=list(s.scalars(select(Attachment).options(defer(Attachment.data)).where(Attachment.owner_id==owner,Attachment.cursor>cursor,Attachment.cursor<=head).order_by(Attachment.cursor).limit(51)))
        page=rows[:50]
        return dict(changes=[metadata(row) for row in page],nextCursor=page[-1].cursor if page else cursor,hasMore=len(rows)>50)

@router.get('/{attachment_id}/content')
def content(attachment_id:UUID,owner:UUID=Depends(require_owner)):
    with Session(get_engine()) as s:
        row=s.get(Attachment,(owner,attachment_id))
        if not row or row.deleted_at is not None:raise HTTPException(404,'File not found')
        # Always download; PDF/HTML active content is never embedded into the app origin.
        return Response(row.data,media_type=row.mime,headers={'Content-Disposition':'attachment','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'})

@router.post('/{attachment_id}/preview')
def preview(attachment_id:UUID,owner:UUID=Depends(require_owner)):
    with Session(get_engine()) as s:
        row=s.get(Attachment,(owner,attachment_id))
        if not row or row.deleted_at is not None:raise HTTPException(404,'File not found')
        if row.mime not in OFFICE.values():raise HTTPException(415,'Not an Office document')
        data,mime,sha,pdf=row.data,row.mime,row.sha256,row.preview_data
    if pdf is None:
        pdf=convert_office(data,mime)
        with Session(get_engine()) as s,s.begin():
            lock(s,owner);row=s.get(Attachment,(owner,attachment_id))
            if not row or row.deleted_at is not None or row.sha256!=sha:raise HTTPException(404,'File no longer available')
            if row.preview_data is None:
                total=s.scalar(select(func.coalesce(func.sum(func.length(Attachment.preview_data)),0)).where(Attachment.owner_id==owner))
                if total+len(pdf)>40*1024*1024:raise HTTPException(413,'Preview cache limit reached')
                row.preview_data=pdf
    return Response(pdf,media_type='application/pdf',headers={'Content-Disposition':'attachment','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'})
