from fastapi import HTTPException
from sqlalchemy import select, BigInteger, cast
from sqlalchemy.orm import Session
from .models import Account, ServerNote, NoteChange


def note_history(engine, owner, note_id, before=None, version=None):
    # Share sync/purge's owner lock so an erasure cannot race snapshot reads.
    with Session(engine) as session, session.begin():
        session.scalar(select(Account).where(Account.id == owner).with_for_update())
        note = session.get(ServerNote, (owner, note_id))
        if not note or note.kind != 'note' or note.purged_at is not None:
            raise HTTPException(404, 'Note not found')
        query = select(NoteChange).where(NoteChange.owner_id == owner, NoteChange.note_id == note_id)
        if version is not None:
            row = session.scalar(query.where(NoteChange.version == version))
            if not row or row.snapshot.get('purgedAt'):
                raise HTTPException(404, 'Version not found')
            return row.snapshot
        if before is not None:
            query = query.where(NoteChange.version < before)
        rows = list(session.execute(query.with_only_columns(NoteChange.version, cast(NoteChange.snapshot['serverUpdatedAt'].as_string(), BigInteger), cast(NoteChange.snapshot['payload']['deletedAt'].as_string(), BigInteger)).order_by(NoteChange.version.desc()).limit(21)))
        return {'versions': [{'version': r.version,
                              'savedAt': r[1],
                              'deleted': r[2] is not None}
                             for r in rows[:20]],
                'nextBefore': rows[19].version if len(rows) > 20 else None}
