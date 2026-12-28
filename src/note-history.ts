import {TOTAL_LIMIT} from './attachments';
import {createNote,patchNote,db,isNote,type NoteContent} from './db';
import {noteIssue} from './note-limits';
import {richTextIssue,attachmentIds,remapAttachments} from './rich-text';
export async function copyHistory(noteId:string,payload:NoteContent){
 if(payload.id!==noteId||!isNote(payload)||noteIssue(payload)||(payload.richText&&richTextIssue(payload.richText,false)))throw new Error('Bu sürüm desteklenmiyor. İçerik değiştirilmedi.');
 return db.transaction('rw',db.notes,db.outbox,db.metadata,db.attachments,async()=>{
  const original=await db.notes.get(noteId);if(!original||original.purgedAt||!isNote(original))throw new Error('Not artık mevcut değil.');
  const folder=payload.folderId?await db.notes.get(payload.folderId):undefined;
  const copy=await createNote(db,{folderId:folder?.kind==='folder'&&!folder.deletedAt&&!folder.purgedAt?folder.id:null});
  const ids=new Map<string,string>();let total=(await db.attachments.toArray()).reduce((n,a)=>n+(a.deletedAt?0:a.size),0);
  for(const id of new Set(attachmentIds(payload.richText))){const file=await db.attachments.get(id);if(!file||file.noteId!==noteId||file.deletedAt)continue;
   if(!file.blob)throw Error('Ek indirilmedi. Eşitlemeyi tamamlayıp tekrar dene.');total+=file.size;if(total>TOTAL_LIMIT)throw Error('Ek kopyası toplam 250 MB sınırını aşıyor.');
   const newId=crypto.randomUUID();ids.set(id,newId);await db.attachments.add({...file,id:newId,noteId:copy.id,pending:true});
  }
  return patchNote(copy.id,{title:payload.title,body:payload.body,tags:[...payload.tags],richText:remapAttachments(payload.richText,ids)??null},db);
 });
}
