import {db,type Note} from './db';

export async function historyFor(id:string):Promise<Note[]> {
  const rows=await db.metadata.where('key').startsWith('history:'+id+':').reverse().toArray();
  return rows.map(row=>JSON.parse(row.value));
}

export async function eraseNote(id:string){
  await db.transaction('rw',db.tables,async()=>{
    const note=await db.notes.get(id);
    if(!note?.deletedAt) throw Error('Önce notu çöp kutusuna taşı.');
    await db.metadata.where('key').startsWith('history:'+id+':').delete();
    await db.attachments.where('noteId').equals(id).delete();
    await db.conflicts.where('noteId').equals(id).delete();
    await db.rejected.where('entry.noteId').equals(id).delete();
    await db.migrationBackupV1.delete(id);
    await db.outbox.delete(id);
    await db.inFlight.delete(id);
    await db.notes.delete(id);
  });
}
