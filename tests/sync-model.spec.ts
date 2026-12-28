import { test, expect } from '@playwright/test';

test('v1 yükseltmesi mevcut notları, silinenleri ve yedeği korur', async ({page}) => {
  await page.goto('/');
  const result = await page.evaluate(async () => {
    const path = '/src/db.ts';
    const { DefterDB } = await import(path);
    const name = `migration-${crypto.randomUUID()}`;
    const original = { id: crypto.randomUUID(), title:'Eski not', body:'İçerik kaybolmasın', tags:['kişisel'], pinned:true, inbox:false, deletedAt:1234, createdAt:100, updatedAt:1200 };
    await new Promise<void>((resolve,reject) => {
      const request = indexedDB.open(name, 10); // Dexie v1 maps to IDB version 10.
      request.onupgradeneeded = () => {
        const store = request.result.createObjectStore('notes',{keyPath:'id'});
        store.createIndex('updatedAt','updatedAt'); store.createIndex('tags','tags',{multiEntry:true});
        store.add(original);
      };
      request.onsuccess = () => {request.result.close();resolve();}; request.onerror = () => reject(request.error);
    });
    const database = new DefterDB(name);
    const note = await database.notes.get(original.id);
    const backup = await database.migrationBackupV1.get(original.id);
    const queue = await database.outbox.get(original.id);
    const identity = await database.metadata.get('deviceId');
    database.close();
    const reopened = new DefterDB(name);
    const sameIdentity = await reopened.metadata.get('deviceId');
    const count = await reopened.outbox.count();
    await reopened.delete();
    return {original,note,backup,queue,identity,sameIdentity,count};
  });
  expect(result.note).toMatchObject({...result.original,localRevision:1,serverVersion:0,syncState:'pending'});
  expect(result.backup.note).toEqual(result.original);
  expect(result.queue.payload).toEqual(result.original);
  expect(result.note.updatedBy).toBe(result.identity.value);
  expect(result.sameIdentity).toEqual(result.identity);
  expect(result.count).toBe(1);
});

test('atomik kayıt, kuyruk birleştirme, paralel düzenleme ve tombstone', async ({page}) => {
  await page.goto('/');
  const result = await page.evaluate(async () => {
    const path='/src/db.ts'; const {DefterDB,createNote,patchNote}=await import(path);
    const name=`queue-${crypto.randomUUID()}`; const a=new DefterDB(name); const b=new DefterDB(name);
    const note=await createNote(a);
    const first=await a.outbox.get(note.id);
    await Promise.all([patchNote(note.id,{title:'Yeni başlık'},a),patchNote(note.id,{body:'Diğer sekme'},b)]);
    const changed=await a.notes.get(note.id);
    await patchNote(note.id,{deletedAt:12345},a);
    const deleted=await a.outbox.get(note.id);
    await patchNote(note.id,{deletedAt:null},a);
    const restored=await a.notes.get(note.id);
    const queue=await a.outbox.get(note.id);
    const count=await a.outbox.count();
    // Simulate storage failure after the note write: the whole transaction must roll back.
    const fail=()=>{throw new Error('simulated storage failure');};
    a.outbox.hook('updating',fail);
    let rejected=false;
    try {await patchNote(note.id,{title:'Kaybolmamalı'},a);} catch {rejected=true;}
    a.outbox.hook('updating').unsubscribe(fail);
    const afterFailure=await a.notes.get(note.id);
    const queueAfterFailure=await a.outbox.get(note.id);
    let missingRejected=false;
    try {await patchNote('missing',{body:'x'},a);} catch {missingRejected=true;}
    b.close(); await a.delete();
    return {first,changed,deleted,restored,queue,count,rejected,afterFailure,queueAfterFailure,missingRejected};
  });
  expect(result.changed).toMatchObject({title:'Yeni başlık',body:'Diğer sekme',localRevision:3});
  expect(result.deleted.payload.deletedAt).toBe(12345);
  expect(result.restored.deletedAt).toBeNull();
  expect(result.queue.localRevision).toBe(5);
  expect(result.queue.mutationId).not.toBe(result.first.mutationId);
  expect(result.queue.baseVersion).toBe(0);
  expect(result.count).toBe(1);
  expect(result.rejected).toBe(true);
  expect(result.afterFailure).toEqual(result.restored);
  expect(result.queueAfterFailure).toEqual(result.queue);
  expect(result.missingRejected).toBe(true);
});
