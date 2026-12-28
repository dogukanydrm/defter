import {completedTask,type TaskRepeat} from './task-repeat';
import {db,patchNote,isNote,type Note,type DefterDB} from './db';
import {plainText,richTextIssue,type RichDocument} from './rich-text';

export type TaskEntry={note:Note;path:number[];text:string;checked:boolean};
export type TaskTarget={noteId:string;path:number[];document:RichDocument};
export function collectTasks(notes:Note[]):TaskEntry[]{
  const tasks:TaskEntry[]=[];
  for(const note of [...notes].sort((a,b)=>Number(b.pinned)-Number(a.pinned)||b.updatedAt-a.updatedAt)){
    if(!isNote(note)||note.deletedAt||note.purgedAt||!note.richText||richTextIssue(note.richText,false))continue;
    function visit(node:RichDocument,path:number[]){
      if(node.type==='taskItem'){const text=plainText(node).trim();if(text)tasks.push({note,path,text,checked:node.attrs?.checked===true});return;}
      node.content?.forEach((child,index)=>visit(child,[...path,index]));
    }
    visit(note.richText,[]);
  }
  return tasks;
}

export async function setTaskChecked(task:TaskEntry,checked:boolean,database:DefterDB=db){
  // Read/compare/edit and enqueue in one transaction. A shifted path must never
  // toggle a different task after a remote edit or another tab's local write.
  return database.transaction('rw',database.notes,database.outbox,database.metadata,async()=>{
    const note=await database.notes.get(task.note.id);
    if(!note||!isNote(note)||note.deletedAt||note.purgedAt)throw new Error('Bu not artık görev listesinde değil.');
    if(!note.richText||JSON.stringify(note.richText)!==JSON.stringify(task.note.richText))throw new Error('Not değişti. Güncel görev listesinden tekrar dene.');
    const document=structuredClone(note.richText);let node=document;
    for(const index of task.path){if(!Number.isInteger(index)||index<0||!node.content?.[index])throw new Error('Görev artık bulunamadı.');node=node.content[index];}
    if(node.type!=='taskItem'||plainText(node).trim()!==task.text)throw new Error('Görev değişti. Listeden yeniden seç.');
    if(node.attrs?.checked===checked)return;
    node.attrs=completedTask(node.attrs??{},checked);
    await patchNote(note.id,{richText:document,body:plainText(document)},database);
  });
}

export async function scheduleTask(task:TaskEntry,dueAt:number|null,remindAt:number|null,database:DefterDB=db,repeat:TaskRepeat=null){
 return database.transaction('rw',database.notes,database.outbox,database.metadata,async()=>{
  const note=await database.notes.get(task.note.id);
  if(!note||note.deletedAt||note.purgedAt||JSON.stringify(note.richText)!==JSON.stringify(task.note.richText))throw Error('Görev değişti. Güncel listeden tekrar dene.');
  const doc=structuredClone(note.richText!);let node=doc;for(const i of task.path){if(!node.content?.[i])throw Error('Görev bulunamadı.');node=node.content[i];}
  if(node.type!=='taskItem')throw Error('Görev bulunamadı.');
  node.attrs={...node.attrs,taskId:node.attrs?.taskId??crypto.randomUUID(),dueAt,remindAt,snoozedUntil:null,repeat};
  const issue=richTextIssue(doc);if(issue)throw Error(issue);
  await patchNote(note.id,{richText:doc,body:plainText(doc)},database);
 });
}
export function taskSchedule(task:TaskEntry):{dueAt:number|null;remindAt:number|null;taskId:string|null;snoozedUntil:number|null;repeat:TaskRepeat}{let node=task.note.richText!;for(const i of task.path)node=node.content![i];return {snoozedUntil:node.attrs?.snoozedUntil??null,dueAt:node.attrs?.dueAt??null,remindAt:node.attrs?.remindAt??null,taskId:node.attrs?.taskId??null,repeat:node.attrs?.repeat??null};}

export type SnoozeChoice='10m'|'1h'|'tomorrow';
export function snoozeTime(choice:SnoozeChoice,now=Date.now()){
 if(choice==='10m')return now+600000;
 if(choice==='1h')return now+3600000;
 const d=new Date(now);d.setDate(d.getDate()+1);d.setHours(9,0,0,0);return d.getTime();
}
export async function snoozeTask(task:TaskEntry,until:number,database:DefterDB=db){
 return database.transaction('rw',database.notes,database.outbox,database.metadata,async()=>{
  const note=await database.notes.get(task.note.id);
  if(!note||note.deletedAt||note.purgedAt||!note.richText||JSON.stringify(note.richText)!==JSON.stringify(task.note.richText))throw Error('Görev değişti. Güncel listeden tekrar dene.');
  const doc=structuredClone(note.richText);let node=doc;for(const i of task.path){if(!node.content?.[i])throw Error('Görev bulunamadı.');node=node.content[i];}
  const a=node.attrs;
  if(node.type!=='taskItem'||a?.checked||a?.remindAt==null)throw Error('Açık ve hatırlatması olan bir görev seç.');
  if(until<=Math.max(Date.now(),a.snoozedUntil??a.remindAt))throw Error('Seçilen saat mevcut hatırlatmadan sonra olmalı.');
  node.attrs={...a,snoozedUntil:until};const issue=richTextIssue(doc);if(issue)throw Error(issue);
  await patchNote(note.id,{richText:doc,body:plainText(doc)},database);
 });
}
