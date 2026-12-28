import { test, expect, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

test.skip(!process.env.DEFTER_RECOVERY_ARTIFACTS, 'Run through the isolated PostgreSQL recovery drill launcher.');
const config={url:'http://127.0.0.1:8011',token:'defter-e2e-only-token'};
function control(action:string) {
  return JSON.parse(execFileSync('backend/.venv/Scripts/python.exe',['backend/tests/recovery_database.py',action],
    {encoding:'utf8',env:process.env}));
}
async function sync(page:Page) {
  await page.evaluate(async config=>{const p='/src/sync.ts';await (await import(p)).syncOnce(config);},config);
}
async function edit(page:Page,id:string,patch:Record<string,unknown>) {
  await page.evaluate(async({id,patch})=>{const p='/src/db.ts';await (await import(p)).patchNote(id,patch);},{id,patch});
}
async function create(page:Page,title:string) {
  return page.evaluate(async title=>{const p='/src/db.ts';const m=await import(p);const n=await m.createNote();
    await m.patchNote(n.id,{title,body:title});return n.id;},title);
}
async function snapshot(page:Page) {
  return page.evaluate(async()=>{const p='/src/db.ts';const {db}=await import(p);
    return db.transaction('r',db.tables,async()=>Object.fromEntries(await Promise.all(
      db.tables.map(async(table:any)=>[table.name,await table.toArray()]))));});
}

test('old PostgreSQL backup + ahead/offline clients: quarantine, export, deliberate recovery',async({browser})=>{
  const a=await browser.newContext(),b=await browser.newContext(),fresh=await browser.newContext();
  try {
    const A=await a.newPage(),B=await b.newPage(),C=await fresh.newPage();
    await A.goto('/');await B.goto('/');await C.goto('/');
    const id=await create(A,'baseline'),deleted=await create(A,'deleted before backup');
    const lateDeleted=await create(A,'deleted after backup');
    await edit(A,deleted,{deletedAt:Date.now()});await sync(A);await sync(B);
    // Persist a genuine session in the dump, then prove recovery revokes it.
    const login=await A.request.post(config.url+'/api/v1/auth/login',{headers:{Origin:'http://127.0.0.1:5173','X-Defter-CSRF':'1'},
      data:{username:'e2e',password:'test-only-password-123'}});
    expect(login.ok()).toBe(true);
    expect(control('counts').auth_sessions).toBe(1);
    control('backup');
    await edit(A,lateDeleted,{deletedAt:Date.now()});await sync(A);await sync(B);
    await edit(A,id,{body:'newer acknowledged text',tags:['saved-after-backup'],pinned:true});await sync(A);await sync(B);
    const after=await create(A,'created after backup');await sync(A);await sync(B);
    // Receipt exists on server but response lost: preserve immutable retry and a newer outbox edit.
    await edit(B,id,{body:'lost acknowledgement text'});
    await B.route('**/api/v1/sync/push',async route=>{await route.fetch();await route.abort('failed');});
    await expect(sync(B)).rejects.toThrow();await B.unroute('**/api/v1/sync/push');
    await edit(B,id,{body:'B pending after lost ack'});
    await a.setOffline(true);const offline=await create(A,'A never sent offline');
    await edit(A,id,{body:'A offline alternative'});await a.setOffline(false);
    const beforeA=await snapshot(A),beforeB=await snapshot(B);
    expect(beforeB.inFlight).toHaveLength(1);expect(beforeB.outbox).toHaveLength(1);
    control('restore');
    // Existing guards are useful but not a disaster-recovery fence.
    const cursor=beforeA.metadata.find((row:any)=>row.key==='pullCursor').value;
    const ahead=await A.request.get(config.url+'/api/v1/sync/pull?cursor='+cursor,
      {headers:{Authorization:'Bearer '+config.token}});
    expect(ahead.status()).toBe(409);
    // A new baseVersion=0 mutation can still push to an unrotated restored DB.
    const entry=beforeA.outbox.find((row:any)=>row.noteId===offline);
    const hazard=await A.evaluate(async({config,entry})=>{
      const s='/src/sync.ts',c='/src/sync-contract.ts';
      return (await import(s)).httpTransport(config)('push',{mutations:[(await import(c)).toMutation(entry)],protocolVersion:1});
    },{config,entry});
    expect(hazard.accepted[0].won).toBe(true);
    // Restore again, this time using the safe offline procedure before any clients connect.
    control('restore');control('prepare');const baselineCounts=control('counts');
    expect(baselineCounts.auth_sessions).toBe(0);
    const denied=await A.request.get(config.url+'/api/v1/sync/identity');expect(denied.status()).toBe(401);
    const relogin=await A.request.post(config.url+'/api/v1/auth/login',{headers:{Origin:'http://127.0.0.1:5173','X-Defter-CSRF':'1'},
      data:{username:'e2e',password:'test-only-password-123'}});
    expect(relogin.ok()).toBe(true);
    await expect(A.evaluate(async url=>{const p='/src/sync.ts';await (await import(p)).syncOnce({url});},config.url))
      .rejects.toThrow(/başka bir hesap veya sunucu/);
    baselineCounts.auth_sessions=1;
    for(const page of [A,B]) await expect(sync(page)).rejects.toThrow(/başka bir hesap veya sunucu/);
    expect(await snapshot(A)).toEqual(beforeA);expect(await snapshot(B)).toEqual(beforeB);
    expect(control('counts')).toEqual(baselineCounts);
    await A.reload();await B.reload();
    for(const page of [A,B]) await expect(sync(page)).rejects.toThrow(/başka bir hesap veya sunucu/);
    expect(await snapshot(A)).toEqual(beforeA);expect(await snapshot(B)).toEqual(beforeB);
    // Separate full IndexedDB exports, including metadata, conflicts/rejected and both queues.
    for(const [name,value] of [['A',beforeA],['B',beforeB]] as const)
      writeFileSync(join(process.env.DEFTER_RECOVERY_ARTIFACTS!,`client-${name}.json`),JSON.stringify(value));
    await sync(C);
    const restored=await snapshot(C);
    expect(restored.notes.find((n:any)=>n.id===id).body).toBe('baseline');
    expect(restored.notes.find((n:any)=>n.id===deleted).deletedAt).not.toBeNull();
    expect(restored.notes.some((n:any)=>n.id===after)).toBe(false);
    // A post-backup deletion cannot be in the old dump; reconcile it deliberately.
    expect(restored.notes.find((n:any)=>n.id===lateDeleted).deletedAt).toBeNull();
    expect(beforeA.notes.find((n:any)=>n.id===lateDeleted).deletedAt).not.toBeNull();
    await edit(C,lateDeleted,{deletedAt:beforeA.notes.find((n:any)=>n.id===lateDeleted).deletedAt});
    // Operator reviews versions; copies selected live contents under NEW IDs, never raw queue replay.
    const selected=[beforeA.notes.find((n:any)=>n.id===id),beforeB.notes.find((n:any)=>n.id===id),
      beforeA.notes.find((n:any)=>n.id===after),beforeA.notes.find((n:any)=>n.id===offline),
      beforeB.inFlight[0].payload];
    const recovered=await C.evaluate(async selected=>{const p='/src/db.ts';const m=await import(p);const ids=[];
      for(const old of selected){const n=await m.createNote();await m.patchNote(n.id,{title:old.title+' (kurtarılan)',
        body:old.body,tags:old.tags,pinned:old.pinned,inbox:old.inbox});ids.push(n.id);}return ids;},selected);
    await sync(C);await sync(C);
    const final=await snapshot(C);
    expect(new Set(recovered).size).toBe(5);
    expect(final.notes).toHaveLength(8);expect(final.outbox).toHaveLength(0);expect(final.inFlight).toHaveLength(0);
    for(const n of selected) expect(final.notes.some((copy:any)=>recovered.includes(copy.id)&&copy.body===n.body)).toBe(true);
    expect(final.notes.find((n:any)=>n.id===deleted).deletedAt).not.toBeNull();
    expect(final.notes.find((n:any)=>n.id===lateDeleted).deletedAt).not.toBeNull();
    expect(control('counts').notes).toBe(8);
    expect(await snapshot(A)).toEqual(beforeA);expect(await snapshot(B)).toEqual(beforeB);
    writeFileSync(join(process.env.DEFTER_RECOVERY_ARTIFACTS!,'result.json'),JSON.stringify({
      database:'PostgreSQL',actualDumpRestore:true,unrotatedNewPushAccepted:true,
      identityFence:true,sessionsRevoked:true,oldClientStoresUnchanged:true,
      offlineAndLostAckVersionsRecovered:true,tombstonePreserved:true,postBackupDeletionReconciled:true,
      recoveredCopies:5,finalNotes:8},null,2));
  } finally {await a.close();await b.close();await fresh.close();}
});
