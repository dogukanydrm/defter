import {db,createNote,patchNote,type Note,type DefterDB} from './db';
export const liveContainer=(n:Note)=>!n.deletedAt&&!n.purgedAt;
export const sortFolders=(a:Note,b:Note)=>Number(b.pinned)-Number(a.pinned)||a.title.localeCompare(b.title,'tr')||a.id.localeCompare(b.id);
export function folderTree(folders:Note[],groups:Note[]=[]){
  const available=groups.filter(liveContainer).sort(sortFolders),live=folders.filter(liveContainer).sort(sortFolders);
  // Keep legacy parent references stored, but show every folder as a normal folder.
  const groupOf=(f:Note)=>available.find(g=>g.id===f.folderId);
  return [...live.filter(f=>!groupOf(f)),...available.flatMap(g=>live.filter(f=>f.folderId===g.id))].map(note=>{
    const group=groupOf(note);return {note,depth:0,parentId:group?.id??null,label:group?`${group.title} / ${note.title}`:note.title};
  });
}
export async function saveFolder(id:string|null,title:string,groupId:string|null,pinned:boolean,database:DefterDB=db){
  return database.transaction('rw',database.notes,database.outbox,database.metadata,async()=>{
    const name=title.trim();if(!name||[...name].length>80)throw new Error('Klasör adı 1–80 karakter olmalı.');
    if(id){const f=await database.notes.get(id);if(!f||f.kind!=='folder'||!liveContainer(f))throw new Error('Klasör artık bulunamadı.');}
    if(groupId){const g=await database.notes.get(groupId);if(!g||g.kind!=='group'||!liveContainer(g))throw new Error('Klasör grubu artık bulunamadı.');}
    return id?patchNote(id,{title:name,folderId:groupId,pinned},database):createNote(database,{kind:'folder',title:name,folderId:groupId,pinned});
  });
}
export async function saveGroup(id:string|null,title:string,database:DefterDB=db){
  return database.transaction('rw',database.notes,database.outbox,database.metadata,async()=>{
    const name=title.trim();if(!name||[...name].length>80)throw new Error('Grup adı 1–80 karakter olmalı.');
    if(id){const group=await database.notes.get(id);if(!group||group.kind!=='group'||!liveContainer(group))throw new Error('Grup artık bulunamadı.');}
    return id?patchNote(id,{title:name},database):createNote(database,{kind:'group',title:name});
  });
}
