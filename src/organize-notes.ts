import {db,isNote,patchNote,type DefterDB} from './db';
export type BulkPatch={folderId:string|null}|{pinned:boolean};
export async function organizeNotes(ids:string[],patch:BulkPatch,database:DefterDB=db){
 return database.transaction('rw',database.notes,database.outbox,database.metadata,async()=>{
  const unique=[...new Set(ids)];if(!unique.length)return 0;
  if('folderId' in patch&&patch.folderId){const folder=await database.notes.get(patch.folderId);if(!folder||folder.kind!=='folder'||folder.deletedAt||folder.purgedAt)throw new Error('Hedef klasör artık mevcut değil.');}
  const notes=await database.notes.bulkGet(unique);
  if(notes.some(n=>!n||!isNote(n)||n.deletedAt||n.purgedAt))throw new Error('Seçilen notlardan biri artık mevcut değil. Seçimi yenileyip tekrar dene.');
  let count=0;
  for(const note of notes){if(!note)continue;const changed='folderId' in patch?(note.folderId??null)!==patch.folderId:note.pinned!==patch.pinned;if(changed){await patchNote(note.id,patch,database);count++;}}
  return count;
 });
}
