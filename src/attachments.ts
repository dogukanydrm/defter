import {db,isNote,type DefterDB,type LocalAttachment} from './db';
import {httpTransport,SyncHttpError,type SyncConfig} from './sync';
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
  rows.push({id:crypto.randomUUID(),noteId,name,...info,size:file.size,blob:new Blob([file],{type:info.mime}),deletedAt:null,pending:true});
 }
 return database.transaction('rw',database.notes,database.attachments,async()=>{
 const note=await database.notes.get(noteId);if(!note||!isNote(note)||note.deletedAt||note.purgedAt)throw Error('Önce etkin bir not aç.');
 const size=(await database.attachments.toArray()).reduce((n,a)=>n+(a.deletedAt?0:a.size),0);if(size+bytes>TOTAL_LIMIT)throw Error('Toplam ek sınırı 250 MB. Kullanmadığın ekleri kaldır.');
 await database.attachments.bulkAdd(rows);return rows;
 });
}
export async function removeAttachment(id:string,database:DefterDB=db){await database.transaction('rw',database.attachments,async()=>{const a=await database.attachments.get(id);if(a)await database.attachments.put({...a,deletedAt:Date.now(),pending:true,blob:undefined,previewBlob:undefined,name:'',mime:'',size:0,sha256:''});});}
export async function attachmentRequest(config:SyncConfig,path:string,init:RequestInit={}){
 const r=await fetch(config.url.replace(/\/$/,'')+'/api/v1/attachments'+path,{...init,credentials:'include',cache:'no-store',signal:AbortSignal.timeout(60000),headers:{...(config.token?{Authorization:`Bearer ${config.token}`} : {}),'X-Defter-CSRF':'1',...init.headers}});
 if(!r.ok)throw new SyncHttpError(r.status,r.status===413?'Ek boyutu sınırı aşıldı (dosya 25 MB / toplam 250 MB).':r.status===401?'Ekleri eşitlemek için tekrar giriş yap.':`Ek aktarımı tamamlanamadı (${r.status}). Cihazdaki dosyalar korunuyor.`);return r;
}
type Remote=Omit<LocalAttachment,'blob'|'previewBlob'|'pending'>;
async function apply(database:DefterDB,row:Remote){
 const old=await database.attachments.get(row.id);const note=await database.notes.get(row.noteId);
 if(note?.purgedAt){await database.attachments.delete(row.id);return;}
 if(old?.deletedAt&&!row.deletedAt)return;
 await database.attachments.put({...row,pending:false,blob:row.deletedAt?undefined:old?.blob,previewBlob:row.deletedAt?undefined:old?.previewBlob});
}
export async function syncAttachments(config:SyncConfig,database:DefterDB=db){
 const run=async()=>{
 const identity=await httpTransport(config)('identity') as {ownerId:string;serverId:string};const binding=await database.metadata.get('syncBinding');
 if(!binding||JSON.stringify(JSON.parse(binding.value).slice(1))!==JSON.stringify([identity.serverId,identity.ownerId]))throw Error('Ekler için önce not eşitlemesini tamamla.');
 let failure:unknown;
 for(const a of await database.attachments.toArray())if(a.pending){
 const note=await database.notes.get(a.noteId);if(!note||note.purgedAt){await database.attachments.delete(a.id);continue;}if(!note.serverVersion||(!a.deletedAt&&note.deletedAt))continue;
 try{const q=new URLSearchParams({noteId:a.noteId,...(!a.deletedAt?{name:a.name}:{})});const response=await attachmentRequest(config,`/${a.id}?${q}`,{method:a.deletedAt?'DELETE':'PUT',...(!a.deletedAt?{body:a.blob,headers:{'Content-Type':'application/octet-stream'}}:{})});const row=await response.json();await database.transaction('rw',database.attachments,database.notes,()=>apply(database,row));}catch(e){if(e instanceof SyncHttpError&&e.status===401)throw e;failure=e;}
 }
 let more=true;while(more){const cursor=(await database.metadata.get('attachmentCursor'))?.value??'0';const response=await attachmentRequest(config,`?cursor=${cursor}`);const page=await response.json() as {changes:Remote[];nextCursor:number;hasMore:boolean};
 await database.transaction('rw',database.attachments,database.metadata,database.notes,async()=>{for(const a of page.changes)await apply(database,a);await database.metadata.put({key:'attachmentCursor',value:String(page.nextCursor)});});more=page.hasMore;
 }
 // Metadata/cursor is durable first; missing blobs retry independently after interrupted download.
 for(const a of await database.attachments.toArray())if(!a.deletedAt&&!a.blob){try{const response=await attachmentRequest(config,`/${a.id}/content`);const blob=await response.blob();const info=await fileInfo(blob);if(info.sha256!==a.sha256||blob.size!==a.size||info.mime!==a.mime)throw Error('Ek bütünlük kontrolü başarısız.');await database.transaction('rw',database.attachments,async()=>{const current=await database.attachments.get(a.id);if(current&&!current.deletedAt)await database.attachments.update(a.id,{blob:new Blob([blob],{type:a.mime})});});}catch(e){if(e instanceof SyncHttpError&&e.status===401)throw e;failure=e;}}
 if(failure)throw failure;
 };
 if(navigator.locks)return navigator.locks.request(database.name+'-attachments',run);return run();
}
