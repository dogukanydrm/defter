import {isOffice} from './office-files';
import {fileInfo,TOTAL_LIMIT} from './attachments';
import {richTextIssue,remapNoteLinks,remapAttachments,isNoteId,type RichDocument} from './rich-text';
import { db, createNote, patchNote, type DefterDB, type NoteContent } from './db';

export const MAX_BACKUP_BYTES = 400 * 1024 * 1024;
const tables = ['notes','outbox','inFlight','conflicts','rejected','metadata','migrationBackupV1'] as const;
type Tables = Record<typeof tables[number], unknown[]>;
interface BackupData { format:'defter-local-backup'; version:4|5|6|7|8|9|10|11|12; schemaVersion:5|6; attachments?:ArchivedAttachment[]; exportedAt:string; tables:Tables }
interface ArchivedAttachment {id?:string;noteId:string;name:string;mime:string;size:number;sha256:string;data:string}
export interface Candidate { files?:ArchivedAttachment[]; key:string; note:NoteContent; sources:string[] }
export interface BackupPreview { exportedAt:string; candidates:Candidate[]; records:number }
const labels:Record<string,string> = {notes:'Not',outbox:'Bekleyen düzenleme',inFlight:'Gönderim kopyası',
  conflicts:'Çakışma kopyası',rejected:'Kabul edilmeyen düzenleme',migrationBackupV1:'Eski yerel yedek'};
const invalid = () => new Error('Geçerli bir Defter yerel yedeği değil. Hiçbir not değiştirilmedi.');
function object(value:unknown):Record<string,unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw invalid();
  return value as Record<string,unknown>;
}
function noteContent(value:unknown):NoteContent {
  const n=object(value);
  if (typeof n.id!=='string' || !n.id || typeof n.title!=='string' || typeof n.body!=='string'
    || !Array.isArray(n.tags) || !n.tags.every(t=>typeof t==='string')
    || (n.kind!==undefined && n.kind!=='note' && n.kind!=='folder' && n.kind!=='group')
    || (n.folderId!==undefined && n.folderId!==null && typeof n.folderId!=='string')
    || typeof n.pinned!=='boolean' || typeof n.inbox!=='boolean'
    || !Number.isSafeInteger(n.createdAt) || !Number.isSafeInteger(n.updatedAt)
    || !(n.deletedAt===null || Number.isSafeInteger(n.deletedAt))) throw invalid();
  if(n.richText!==undefined&&n.richText!==null&&richTextIssue(n.richText,false))throw invalid();
  return {id:n.id,title:n.title,body:n.body,tags:[...n.tags] as string[],pinned:n.pinned,inbox:n.inbox,
    ...(n.richText!==undefined?{richText:n.richText as RichDocument|null}:{}),...(n.kind?{kind:n.kind as 'note'|'folder'|'group'}:{}),...(n.folderId!==undefined?{folderId:n.folderId as string|null}:{}),
    createdAt:n.createdAt as number,updatedAt:n.updatedAt as number,deletedAt:n.deletedAt as number|null};
}
async function digest(value:unknown) {
  const bytes=new TextEncoder().encode(JSON.stringify(value));
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(b=>b.toString(16).padStart(2,'0')).join('');
}
export async function exportLocalBackup(database:DefterDB=db):Promise<File> {
  const snapshot=await database.transaction('r',database.tables,async()=>{
    const data={} as Tables;
    for(const name of tables) data[name]=await database.table(name).toArray();
    data.metadata=data.metadata.filter(row=>!(row as {key:string}).key.startsWith('history:'));
    return {tables:data,files:await database.attachments.filter(a=>!a.deletedAt).toArray()};
  });
  const files:ArchivedAttachment[]=[];
  for(const a of snapshot.files){if(!a.blob)throw Error('Ekler henüz indirilmedi. Ekleri kontrol edip tekrar dene.');const bytes=new Uint8Array(await a.blob.arrayBuffer());let binary='';for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));files.push({id:a.id,noteId:a.noteId,name:a.name,mime:a.mime,size:a.size,sha256:a.sha256,data:btoa(binary)});}
  const serialized=JSON.stringify(snapshot.tables);
  const containsLists=serialized.includes('"bulletList"')||serialized.includes('"orderedList"');
  const data:BackupData={format:'defter-local-backup',version:serialized.includes('"sectionStart":true')?12:files.some(a=>isOffice(a.mime))?11:/"snoozedUntil":\d/.test(serialized)?10:/"repeat":"(daily|weekly)"/.test(serialized)?9:serialized.includes('"attachment"')?8:serialized.includes('"taskId"')?7:containsLists?6:files.length?5:4,schemaVersion:files.length?6:5,...(files.length?{attachments:files}:{}),
    exportedAt:new Date().toISOString(),tables:snapshot.tables};
  const file=new File([JSON.stringify({data,sha256:await digest(data)})],
    `defter-yerel-${data.exportedAt.replace(/[:.]/g,'-')}.json`,{type:'application/json'});
  if(file.size>MAX_BACKUP_BYTES) throw new Error('Yerel yedek 400 MB sınırını aşıyor. Notların korundu; teknik destekle dışa aktar.');
  // Every emitted file must pass the same import limits and integrity checks.
  await inspectLocalBackup(file);
  return file;
}
export async function inspectLocalBackup(file:File):Promise<BackupPreview> {
  if(file.size>MAX_BACKUP_BYTES) throw new Error('En fazla 400 MB boyutunda bir yedek seç.');
  let envelope:Record<string,unknown>;
  try {envelope=object(JSON.parse(await file.text()));} catch {throw invalid();}
  const data=object(envelope.data);
  if(data.format!=='defter-local-backup' || ![1,2,3,4,5,6,7,8,9,10,11,12].includes(data.version as number) || ((data.version===6||data.version===7||data.version===8||data.version===9||data.version===10||data.version===11||data.version===12)?![5,6].includes(data.schemaVersion as number):data.schemaVersion!==(data.version===5?6:5))
    || typeof data.exportedAt!=='string' || !Number.isFinite(Date.parse(data.exportedAt))) throw invalid();
  if(envelope.sha256!==await digest(data)) throw new Error('Dosyanın bütünlük kontrolü başarısız. Değiştirilmiş veya bozulmuş olabilir.');
  const stored=object(data.tables);
  if(Object.keys(stored).length!==tables.length || !tables.every(name=>Array.isArray(stored[name]))) throw invalid();
  const records=tables.reduce((sum,name)=>sum+(stored[name] as unknown[]).length,0);
  if(records>50000) throw new Error('Bu yedek 50.000 kayıt sınırını aşıyor; teknik destekle kurtar.');
  const files=await validateFiles(data.version===5||(data.version===6||data.version===7||data.version===8||data.version===9||data.version===10||data.version===11||data.version===12)&&data.schemaVersion===6?data.attachments:[]);
  const unique=new Map<string,Candidate>();
  for(const name of tables) {
    for(const row of stored[name] as unknown[]) {
      const record=object(row);
      if(name==='notes'&&record.purgedAt)continue;
      if(name==='metadata') continue; // Archive only; never apply another device's sync state.
      const payload=name==='notes'?record:name==='migrationBackupV1'?record.note:
        name==='rejected'?object(record.entry).payload:record.payload;
      const note=noteContent(payload), attachments=files.filter(a=>a.noteId===note.id),key=await digest(attachments.length?{note,files:attachments}:note);
      const existing=unique.get(key);
      if(existing) {if(!existing.sources.includes(labels[name]))existing.sources.push(labels[name]);}
      else unique.set(key,{key,note,...(attachments.length?{files:attachments}:{}),sources:[labels[name]]});
    }
  }
  return {exportedAt:data.exportedAt,candidates:[...unique.values()],records};
}
export async function importLocalCopies(candidates:Candidate[],database:DefterDB=db) {
  if(candidates.length>1000) throw new Error('Tek seferde en fazla 1.000 kopya oluşturabilirsin.');
  const prepared:{note:NoteContent;key:string;files:ArchivedAttachment[];blobs:Blob[]}[]=[];
  for(const candidate of candidates) {
    const note=noteContent(candidate.note);
    const files=await validateFiles(candidate.files??[]);if(files.some(a=>a.noteId!==note.id))throw invalid();const blobs=files.map(a=>decodeFile(a));prepared.push({note,files,blobs,key:await digest(files.length?{note,files}:note)});
  }
  return database.transaction('rw',database.notes,database.outbox,database.metadata,database.attachments,async()=>{
    let added=0,skipped=0;let fileBytes=(await database.attachments.toArray()).reduce((n,a)=>n+(a.deletedAt?0:a.size),0);
    const ids=new Map<string,string>(),folderIds=new Map<string,string>();
    const pending:{note:NoteContent;key:string;id:string;fileIds:Map<string,string>}[]=[];
    for(const {note,key,files,blobs} of prepared){
      const existing=await database.metadata.get('recovery-import:'+key);
      if(existing && await database.notes.get(existing.value)){if(!ids.has(note.id))ids.set(note.id,existing.value);if((note.kind==='folder'||note.kind==='group'))folderIds.set(note.id,existing.value);skipped++;continue;}
      const copy=await createNote(database,(note.kind==='folder'||note.kind==='group')?{kind:note.kind,title:note.title}:{});
      const fileIds=new Map<string,string>();
      for(let i=0;i<files.length;i++){const a=files[i];fileBytes+=a.size;if(fileBytes>TOTAL_LIMIT)throw Error('Ekler toplam 250 MB sınırını aşıyor. Hiçbir kopya eklenmedi.');const fileId=crypto.randomUUID();if(a.id)fileIds.set(a.id,fileId);await database.attachments.add({id:fileId,noteId:copy.id,name:a.name,mime:a.mime,size:a.size,sha256:a.sha256,blob:blobs[i],deletedAt:null,pending:false});}
      if(!ids.has(note.id))ids.set(note.id,copy.id);
      if((note.kind==='folder'||note.kind==='group'))folderIds.set(note.id,copy.id);
      await database.metadata.put({key:'recovery-import:'+key,value:copy.id});
      pending.push({note,key,id:copy.id,fileIds});added++;
    }
    // Allocate all IDs before remapping nested folders and cross-note links.
    for(const {note,id,fileIds} of pending)await patchNote(id,{title:note.title,body:note.body,tags:note.tags,pinned:note.pinned,
      richText:remapAttachments(remapNoteLinks(note.richText,ids),fileIds),inbox:note.inbox,deletedAt:note.deletedAt,
      folderId:note.folderId?folderIds.get(note.folderId)??null:null},database);
    return {added,skipped};
  });
}

function decodeFile(a:ArchivedAttachment){return new Blob([Uint8Array.from(atob(a.data),c=>c.charCodeAt(0))],{type:a.mime});}
async function validateFiles(value:unknown):Promise<ArchivedAttachment[]>{
 if(!Array.isArray(value)||value.length>1000)throw invalid();let total=0;const seen=new Set<string>();
 for(const raw of value){const a=object(raw);if(a.id!==undefined){if(typeof a.id!=='string'||!isNoteId(a.id)||seen.has(a.id))throw invalid();seen.add(a.id);}if(typeof a.noteId!=='string'||typeof a.name!=='string'||!a.name||a.name.length>180||/[\x00-\x1f\x7f/\\]/.test(a.name)||typeof a.data!=='string'||a.data.length>7*1024*1024||typeof a.size!=='number')throw invalid();
 let blob:Blob;try{blob=decodeFile(raw);}catch{throw invalid();}total+=blob.size;if(total>TOTAL_LIMIT)throw invalid();const info=await fileInfo(blob);if(info.sha256!==a.sha256||info.mime!==a.mime||blob.size!==a.size)throw invalid();}
 return value;
}
