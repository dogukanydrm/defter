import { test, expect } from '@playwright/test';

test('oversized queued and legacy in-flight notes preserve content without blocking other notes', async ({page}) => {
  await page.goto('/');
  const result=await page.evaluate(async()=>{
    const dbPath='/src/db.ts',syncPath='/src/sync.ts',limitsPath='/src/note-limits.ts';
    const {DefterDB,createNote,patchNote}=await import(dbPath);
    const {syncOnce}=await import(syncPath);
    const {noteIssue}=await import(limitsPath);
    const database=new DefterDB('validation-'+crypto.randomUUID());
    const config={url:'http://127.0.0.1:8011',token:'defter-e2e-only-token'};
    try {
      const bad=await createNote(database), legacy=await createNote(database),good=await createNote(database);
      await patchNote(bad.id,{title:'x'.repeat(10001)},database);
      await patchNote(legacy.id,{tags:Array.from({length:101},(_,i)=>'tag'+i)},database);
      const flight=await database.outbox.get(legacy.id);
      await database.inFlight.put(flight);await database.outbox.delete(legacy.id);
      await patchNote(good.id,{title:'Valid note'},database);
      await syncOnce(config,database);
      const preserved=await database.notes.get(bad.id);
      const rejected=await database.rejected.get(flight.mutationId);
      const other=await database.notes.get(good.id);
      const before={title:preserved.title,error:preserved.syncError,other:other.syncState,archived:rejected.entry,flight};
      database.close();await database.open();
      await patchNote(bad.id,{title:'Fixed'},database);
      await patchNote(legacy.id,{tags:['fixed']},database);
      await syncOnce(config,database);
      const repaired=[await database.notes.get(bad.id),await database.notes.get(legacy.id)];
      const astral=noteIssue({...preserved,title:'😀'.repeat(10000)});
      return {before,repaired,astral,archivedStill:!!await database.rejected.get(flight.mutationId),pending:await database.outbox.count(),inFlight:await database.inFlight.count()};
    } finally {await database.delete();}
  });
  expect(result.before.title).toHaveLength(10001);
  expect(result.before.error).toContain('10.000');
  expect(result.before.other).toBe('synced');
  expect(result.before.archived).toEqual(result.before.flight);
  expect(result.repaired.every(note=>note.syncState==='synced'&&!note.syncError)).toBe(true);
  expect(result.astral).toBeUndefined();
  expect(result.archivedStill).toBe(true);
  expect(result.pending+result.inFlight).toBe(0);
});
