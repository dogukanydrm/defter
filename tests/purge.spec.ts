import {test,expect,type Page} from '@playwright/test';
const config={url:'http://127.0.0.1:8011',token:'defter-e2e-only-token'};
async function sync(page:Page){await page.evaluate(async c=>{const p='/src/sync.ts';await(await import(p)).syncOnce(c);},config);}
test('permanent deletion handles offline pending data, lost response and all local copies',async({browser})=>{
 const a=await browser.newContext(),b=await browser.newContext();try{
  const A=await a.newPage(),B=await b.newPage();await A.goto('/');await B.goto('/');
  const id=await A.evaluate(async()=>{const p='/src/db.ts';const {db,createNote,patchNote}=await import(p);const n=await createNote();await patchNote(n.id,{title:'Purge test',body:'secret'});await db.migrationBackupV1.put({id:n.id,note:{...n,body:'secret'}});return n.id;});
  await sync(A);await sync(B);await b.setOffline(true);
  await B.evaluate(async id=>{const p='/src/db.ts';const {db,patchNote}=await import(p);await patchNote(id,{body:'offline secret'});await db.conflicts.put({id:crypto.randomUUID(),noteId:id,payload:await db.notes.get(id),savedAt:Date.now()});},id);
  await A.evaluate(async id=>{const p='/src/db.ts';await(await import(p)).patchNote(id,{deletedAt:Date.now()});},id);await sync(A);
  await A.route('**/notes/*/purge',async route=>{await route.fetch();await route.abort('failed');});
  await expect(A.evaluate(async({id,config})=>{const p='/src/sync.ts';await(await import(p)).permanentlyDelete(id,config);},{id,config})).rejects.toThrow();
  await A.unroute('**/notes/*/purge');await sync(A);await b.setOffline(false);await sync(B);
  for(const page of [A,B]){
   const result=await page.evaluate(async id=>{const p='/src/db.ts';const {db}=await import(p);const n=await db.notes.get(id);return {purged:!!n.purgedAt,body:n.body,title:n.title,out:await db.outbox.get(id),flight:await db.inFlight.get(id),copies:await db.conflicts.where('noteId').equals(id).count(),old:await db.migrationBackupV1.get(id)};},id);
   expect(result).toEqual({purged:true,body:'',title:'',out:undefined,flight:undefined,copies:0,old:undefined});
  }
 }finally{await a.close();await b.close();}
});
