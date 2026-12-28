"""Owner-serialized transactions; no wall-clock cursor and no destructive deletes."""
import hashlib
import json
import time
from uuid import UUID, uuid4
from fastapi import HTTPException
from sqlalchemy import select, text
from sqlalchemy.orm import Session
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert
from .models import Account, ServerNote, NoteChange, MutationReceipt, SyncIdentity
from .attachments import erase as erase_attachment
from .models import Attachment
from .schemas import PushRequest, RemoteNote
from .rich_text import has_tasks, has_links, has_tables, has_lists, has_schedules, has_inline_attachments, has_repeats, has_snoozes, has_sections

def snapshot(note: ServerNote):
    return {'purgedAt':note.purged_at,'payload': {'id':str(note.id),'title':note.title,'body':note.body,'tags':note.tags,
        'richText':note.rich_text,'kind':note.kind,'folderId':str(note.folder_id) if note.folder_id else None,
        'pinned':note.pinned,'inbox':note.inbox,'createdAt':note.created_at,'updatedAt':note.updated_at,'deletedAt':note.deleted_at},
        'serverVersion':note.version,'updatedBy':str(note.updated_by),'cursor':note.cursor,
        'serverUpdatedAt':note.server_updated_at,'mutationId':str(note.winning_mutation),'deleteVersion':note.delete_version,'logicalTime':note.logical_time}

def identity(engine, owner):
    with Session(engine) as session:
        row = session.get(SyncIdentity, 1)
        if row is None:
            raise HTTPException(503, 'Database migration required')
        return {'ownerId':str(owner),'serverId':str(row.server_id),'protocolVersion':1}

def push_changes(engine, owner: UUID, request: PushRequest):
    accepted = []
    with Session(engine) as session, session.begin():
        sqlite = engine.dialect.name == 'sqlite'
        if sqlite:
            session.execute(text('BEGIN IMMEDIATE'))
        insert = sqlite_insert if sqlite else pg_insert
        session.execute(insert(Account).values(id=owner,cursor=0).on_conflict_do_nothing(index_elements=['id']))
        account = session.scalar(select(Account).where(Account.id == owner).with_for_update())
        for mutation in request.mutations:
            body = mutation.model_dump(mode='json')
            # Preserve hashes of immutable requests queued before folders existed.
            for key in ('kind','folderId','richText'):
                if key not in mutation.payload.model_fields_set: body['payload'].pop(key,None)
            if body['logicalTime'] is None: del body['logicalTime']  # preserve old in-flight request hashes
            digest = hashlib.sha256(json.dumps(body,sort_keys=True,separators=(',',':'),ensure_ascii=False).encode()).hexdigest()
            receipt = session.get(MutationReceipt,(owner,mutation.mutationId))
            if receipt:
                if receipt.request_hash != digest:
                    raise HTTPException(409, 'mutationId was already used with a different payload')
                accepted.append(receipt.response)
                continue
            note = session.get(ServerNote,(owner,mutation.payload.id))
            if note and note.purged_at is not None:
                ack={'mutationId':str(mutation.mutationId),'localRevision':mutation.localRevision,
                     'note':snapshot(note),'won':False,'conflict':False}
                # Remember the original hash, never retain newly submitted erased content.
                body['payload']=snapshot(note)['payload']
                session.add(MutationReceipt(owner_id=owner,mutation_id=mutation.mutationId,request_hash=digest,request=body,response=ack))
                session.flush();accepted.append(ack);continue
            version = note.version if note else 0
            if mutation.baseVersion > version:
                raise HTTPException(409, 'baseVersion is ahead of this server; verify server identity')
            conflict = mutation.baseVersion != version
            p = mutation.payload
            # Old immutable inFlight must finish safely after an upgrade: archive
            # it as a losing mutation instead of trapping retries forever.
            legacy_rich_conflict = note is not None and note.rich_text is not None and 'richText' not in p.model_fields_set
            legacy_section_conflict = note is not None and has_sections(note.rich_text) and not request.supportsSections
            legacy_snooze_conflict = note is not None and has_snoozes(note.rich_text) and not request.supportsSnoozes
            legacy_repeat_conflict = note is not None and has_repeats(note.rich_text) and not request.supportsRepeats
            legacy_inline_conflict = note is not None and has_inline_attachments(note.rich_text) and not request.supportsInlineAttachments
            legacy_schedule_conflict = note is not None and has_schedules(note.rich_text) and not request.supportsSchedules
            legacy_list_conflict = note is not None and has_lists(note.rich_text) and not request.supportsLists
            legacy_table_conflict = note is not None and has_tables(note.rich_text) and not request.supportsTables
            legacy_task_conflict = note is not None and has_tasks(note.rich_text) and not request.supportsTasks
            legacy_organization_conflict = note is not None and (has_links(note.rich_text) or (note.kind=='folder' and note.folder_id is not None)) and not request.supportsOrganization
            group_parent = session.get(ServerNote,(owner,note.folder_id)) if note and note.kind=='folder' and note.folder_id else None
            legacy_group_conflict = note is not None and (note.kind=='group' or (group_parent is not None and group_parent.kind=='group')) and not request.supportsGroups
            if p.kind=='group' and (p.folderId is not None or p.body or p.tags or not p.title.strip() or len(p.title)>80):
                raise HTTPException(422,'Invalid folder group')
            if note and 'kind' in p.model_fields_set and p.kind != note.kind:
                raise HTTPException(422, 'Entity kind cannot change')
            if p.kind == 'folder' and (not p.title.strip() or len(p.title)>80 or p.folderId == p.id):
                raise HTTPException(422, 'Invalid folder')
            logical = mutation.logicalTime if mutation.logicalTime is not None else mutation.baseVersion + 1
            won = note is None
            if note:
                newer = (logical,str(mutation.deviceId),str(mutation.mutationId)) > (note.logical_time,str(note.updated_by),str(note.winning_mutation))
                if p.deletedAt is not None:
                    # Deletion beats concurrent live edits, independent of arrival order.
                    won = (note.deleted_at is None and mutation.baseVersion >= note.delete_version) or (note.deleted_at is not None and newer)
                elif note.deleted_at is not None:
                    won = mutation.restore and mutation.baseVersion == note.version
                elif mutation.baseVersion < note.delete_version:
                    won = False  # a stale pre-deletion edit cannot resurrect after a restore
                else:
                    won = newer
            if legacy_section_conflict or legacy_snooze_conflict or legacy_repeat_conflict or legacy_inline_conflict or legacy_schedule_conflict or legacy_list_conflict or legacy_table_conflict or legacy_rich_conflict or legacy_task_conflict or legacy_organization_conflict or legacy_group_conflict: won = False
            if won:
                if note is None:
                    note = ServerNote(owner_id=owner,id=p.id,delete_version=0)
                    session.add(note)
                account.cursor += 1
                note.version = version + 1
                note.title, note.body, note.tags = p.title, p.body, list(p.tags)
                note.rich_text = p.richText
                if p.richText is not None: account.rich_text_enabled = True
                if has_sections(p.richText):account.sections_enabled=True
                if has_snoozes(p.richText):account.snoozes_enabled=True
                if has_repeats(p.richText):account.repeats_enabled=True
                if has_inline_attachments(p.richText):account.inline_attachments_enabled=True
                if has_schedules(p.richText):account.schedules_enabled=True
                if has_lists(p.richText):account.lists_enabled=True
                if has_tables(p.richText):account.tables_enabled=True
                if has_tasks(p.richText):account.tasks_enabled=True
                if has_links(p.richText) or (p.kind=='folder' and p.folderId is not None):account.organization_enabled=True
                if p.kind=='group':account.groups_enabled=True
                note.pinned, note.inbox = p.pinned, p.inbox
                note.kind = p.kind if 'kind' in p.model_fields_set or not version else note.kind
                if 'folderId' in p.model_fields_set or not version: note.folder_id = p.folderId
                note.created_at, note.updated_at, note.deleted_at = p.createdAt, p.updatedAt, p.deletedAt
                note.updated_by, note.winning_mutation = mutation.deviceId, mutation.mutationId
                note.server_updated_at = max(int(time.time()*1000), (note.server_updated_at or 0)+1)
                note.cursor = account.cursor
                note.logical_time = logical
                if p.deletedAt is not None:
                    note.delete_version = note.version
                session.flush()
                session.add(NoteChange(owner_id=owner,cursor=account.cursor,note_id=note.id,version=note.version,snapshot=snapshot(note)))
            ack = {'mutationId':str(mutation.mutationId),'localRevision':mutation.localRevision,
                   'note':snapshot(note),'won':won,'conflict':conflict or not won}
            session.add(MutationReceipt(owner_id=owner,mutation_id=mutation.mutationId,request_hash=digest,request=body,response=ack))
            session.flush()  # duplicate IDs even within the same batch observe the receipt
            accepted.append(ack)
    return {'accepted':accepted}

def pull_changes(engine, owner, cursor, limit, include_folders=False, include_rich_text=False, include_purged=False, include_tasks=False, include_organization=False, include_groups=False, include_tables=False, include_lists=False, include_schedules=False, include_inline_attachments=False, include_repeats=False, include_snoozes=False, include_sections=False):
    with Session(engine) as session:
        if not include_purged and session.scalar(select(ServerNote.id).where(ServerNote.owner_id==owner,ServerNote.purged_at.is_not(None)).limit(1)):
            raise HTTPException(426,'Update Defter to apply permanent erasures')
        account=session.get(Account,owner)
        if account and account.sections_enabled and not include_sections:
            raise HTTPException(426,'Update Defter to sync heading sections; local changes are preserved')
        if account and account.snoozes_enabled and not include_snoozes:
            raise HTTPException(426,'Update Defter to sync snoozed reminders; local changes are preserved')
        if account and account.repeats_enabled and not include_repeats:
            raise HTTPException(426,'Update Defter to sync recurring tasks; local changes are preserved')
        if account and account.inline_attachments_enabled and not include_inline_attachments:
            raise HTTPException(426,'Update Defter to sync inline attachments; local changes are preserved')
        if account and account.schedules_enabled and not include_schedules:
            raise HTTPException(426,'Update Defter to sync scheduled tasks; local changes are preserved')
        if account and account.lists_enabled and not include_lists:
            raise HTTPException(426,'Update Defter to sync lists; local changes are preserved')
        if account and account.tables_enabled and not include_tables:
            raise HTTPException(426,'Update Defter to sync tables; local changes are preserved')
        if account and account.groups_enabled and not include_groups:
            raise HTTPException(426,'Update Defter to sync folder groups; local changes are preserved')
        if account and account.organization_enabled and not include_organization:
            raise HTTPException(426,'Update Defter to sync nested folders and note links; local changes are preserved')
        if account and account.tasks_enabled and not include_tasks:
            raise HTTPException(426,'Update Defter to sync task lists; local changes are preserved')
        if account and account.rich_text_enabled and not include_rich_text:
            raise HTTPException(426, 'Update Defter to sync rich text; local changes are preserved')
        if not include_folders and session.scalar(select(ServerNote.id).where(ServerNote.owner_id==owner,ServerNote.kind=='folder').limit(1)):
            raise HTTPException(426, 'Update Defter to sync folders; local changes are preserved')
        head = session.scalar(select(Account.cursor).where(Account.id == owner)) or 0
        if cursor > head:
            raise HTTPException(409,'Cursor is ahead of this server; verify server identity')
        rows = session.scalars(select(NoteChange).where(NoteChange.owner_id == owner,
            NoteChange.cursor > cursor, NoteChange.cursor <= head).order_by(NoteChange.cursor).limit(limit+1)).all()
        page = rows[:limit]
        changes = [RemoteNote.model_validate(row.snapshot).model_dump(mode='json') for row in page]
        return {'changes':changes,'nextCursor':page[-1].cursor if page else cursor,'hasMore':len(rows)>limit}

def purge_note(engine,owner,note_id):
    with Session(engine) as session,session.begin():
        if engine.dialect.name=='sqlite':session.execute(text('BEGIN IMMEDIATE'))
        account=session.scalar(select(Account).where(Account.id==owner).with_for_update())
        note=session.get(ServerNote,(owner,note_id))
        if note is None:raise HTTPException(404,'Note not found')
        if note.purged_at is not None:return snapshot(note)
        if note.deleted_at is None or note.kind!='note':raise HTTPException(409,'Move the note to trash first')
        for attachment in session.scalars(select(Attachment).where(Attachment.owner_id==owner,Attachment.note_id==note_id)):
            erase_attachment(session,account,attachment)
        now=int(time.time()*1000)
        note.purged_at=now;note.title='';note.body='';note.rich_text=None;note.tags=[]
        note.pinned=False;note.inbox=False;note.folder_id=None
        note.version+=1;note.delete_version=note.version;note.logical_time+=1
        note.updated_at=now;note.server_updated_at=now;note.winning_mutation=uuid4()
        account.cursor+=1;note.cursor=account.cursor
        erased=snapshot(note)
        for row in session.scalars(select(NoteChange).where(NoteChange.owner_id==owner,NoteChange.note_id==note_id)):
            row.snapshot={**erased,'cursor':row.cursor}
        # Receipts are owner scoped. Original digests remain for safe retry validation.
        for row in session.scalars(select(MutationReceipt).where(MutationReceipt.owner_id==owner)):
            if row.request.get('payload',{}).get('id')==str(note_id):
                row.request={**row.request,'payload':erased['payload']}
                row.response={**row.response,'note':erased,'won':False,'conflict':False}
        session.add(NoteChange(owner_id=owner,cursor=account.cursor,note_id=note_id,version=note.version,snapshot=erased))
        return erased
