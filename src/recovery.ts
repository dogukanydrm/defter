import {db,createNote,patchNote,contentOf} from './db';

export async function dismissConflict(id: string, database = db) {
  await database.transaction('rw',database.notes,database.outbox,database.inFlight,async()=>{
    if (await database.outbox.get(id) || await database.inFlight.get(id)) return;
    await database.notes.update(id,{syncState:'synced'});
  });
}
export async function recoverConflict(id: string, database = db) {
  // Recovery deliberately creates a new note, never resurrects the deleted ID.
  const copies = await database.conflicts.where('noteId').equals(id).sortBy('savedAt');
  const latest = copies.at(-1); if (!latest) return;
  const note = await createNote(database);
  const {title,body,tags,pinned,inbox,folderId,richText} = contentOf({...latest.payload,localRevision:0,serverVersion:0,updatedBy:'',syncState:'conflict'});
  await patchNote(note.id,{title:`${title || 'Not'} (kurtarılan)`,body,tags,pinned,inbox,folderId,richText},database);
  return note.id;
}
