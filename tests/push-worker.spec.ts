import {test,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';

test('built service worker keeps push content generic and opens the task with or without an existing window',async()=>{
 const handlers:Record<string,(event:any)=>void>={},shown:any[]=[],messages:any[]=[],opened:string[]=[];
 let windows:any[]=[];
 const worker={location:{origin:'https://defter.example'},addEventListener:(name:string,handler:any)=>handlers[name]=handler,
  registration:{showNotification:async(title:string,options:any)=>{shown.push({title,...options});}},
  clients:{matchAll:async()=>windows,openWindow:async(url:string)=>{opened.push(url);}}};
 runInNewContext(await readFile('dist/sw.js','utf8'),{self:worker,URL,encodeURIComponent});
 const payload={id:'a'.repeat(64),noteId:'11111111-1111-4111-8111-111111111111',taskId:'22222222-2222-4222-8222-222222222222',body:'Private task text'};
 let pending:Promise<unknown>=Promise.resolve();
 handlers.push({data:{json:()=>payload},waitUntil:(p:Promise<unknown>)=>pending=p});await pending;
 expect(shown).toHaveLength(1);expect(JSON.stringify(shown)).not.toContain('Private task text');expect(shown[0].tag).toBe(payload.id);
 let closed=0,focused=0;
 const click=()=>({notification:{data:shown[0].data,close:()=>closed++},waitUntil:(p:Promise<unknown>)=>pending=p});
 handlers.notificationclick(click());await pending;expect(opened[0]).toContain('reminderTask='+payload.taskId);
 windows=[{url:'https://defter.example/',focus:async()=>{focused++;},postMessage:(m:any)=>messages.push(m)}];
 handlers.notificationclick(click());await pending;expect(focused).toBe(1);expect(closed).toBe(2);expect(messages[0].taskId).toBe(payload.taskId);expect(opened).toHaveLength(1);
 handlers.push({data:{json:()=>({id:'invalid'})},waitUntil:()=>{throw Error('invalid push accepted');}});expect(shown).toHaveLength(1);
});
