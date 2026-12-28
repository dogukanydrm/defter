import {db,isNote,type DefterDB,type LocalAttachment} from './db';

import {officeMime} from './office-files';
export const FILE_LIMIT=25*1024*1024,TOTAL_LIMIT=250*1024*1024;
export async function fileInfo(blob:Blob){
 if(!blob.size||blob.size>FILE_LIMIT)throw Error('Dosya başına en fazla 25 MB ekleyebilirsin.');
 const bytes=new Uint8Array(await blob.arrayBuffer());const h=Array.from(bytes.slice(0,12));const text=new TextDecoder('ascii').decode(bytes.slice(0,12));
 const mime=h.slice(0,8).join(',')==='137,80,78,71,13,10,26,10'?'image/png':h[0]===255&&h[1]===216&&h[2]===255?'image/jpeg':text.startsWith('RIFF')&&text.slice(8,12)==='WEBP'?'image/webp':text.startsWith('%PDF-')?'application/pdf':officeMime(bytes);
 if(!mime)throw Error('Fotoğraf, PDF, Word (.doc/.docx) veya PowerPoint (.ppt/.pptx) seç. Şifreli ve makrolu OOXML dosyaları desteklenmiyor.');
 const sha256=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');return {mime,sha256};
}
export async function addAttachment(noteId:string,file:File,database:DefterDB=db){
 const [row]=await addAttachments(noteId,[file],database);
 return row;
}
export async function addAttachments(noteId:string,files:File[],database:DefterDB=db){
 const bytes=files.reduce((sum,file)=>sum+file.size,0);
 if(bytes>TOTAL_LIMIT)throw Error('Toplam ek sınırı 250 MB.');
 const rows:LocalAttachment[]=[];
 for(const file of files){
  const info=await fileInfo(file);
  const name=file.name.replace(/[\x00-\x1f\x7f/\\]/g,'_').slice(0,180)||'Ek';
  rows.push({id:crypto.randomUUID(),noteId,name,...info,size:file.size,blob:new Blob([file],{type:info.mime}),deletedAt:null,pending:false});
 }
 return database.transaction('rw',database.notes,database.attachments,async()=>{
 const note=await database.notes.get(noteId);if(!note||!isNote(note)||note.deletedAt||note.purgedAt)throw Error('Önce etkin bir not aç.');
 const size=(await database.attachments.toArray()).reduce((n,a)=>n+(a.deletedAt?0:a.size),0);if(size+bytes>TOTAL_LIMIT)throw Error('Toplam ek sınırı 250 MB. Kullanmadığın ekleri kaldır.');
 await database.attachments.bulkAdd(rows);return rows;
 });
}
export async function removeAttachment(id:string,database:DefterDB=db){await database.transaction('rw',database.attachments,async()=>{const a=await database.attachments.get(id);if(a)await database.attachments.put({...a,deletedAt:Date.now(),pending:false,blob:undefined,previewBlob:undefined,name:'',mime:'',size:0,sha256:''});});}
