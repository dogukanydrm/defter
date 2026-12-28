import { test, expect, type Page } from '@playwright/test';

const config={url:'http://127.0.0.1:8011',token:'defter-e2e-only-token'};
async function sync(page: Page) {
  return page.evaluate(async config=>{const path='/src/sync.ts';await (await import(path)).syncOnce(config);},config);
}
async function create(page: Page, title: string) {
  return page.evaluate(async title=>{const path='/src/db.ts';const {db,createNote,patchNote}=await import(path);
    const note=await createNote();await patchNote(note.id,{title,body:'A original'});return note.id;},title);
}
async function edit(page: Page,id: string,patch: Record<string,unknown>) {
  await page.evaluate(async({id,patch})=>{const path='/src/db.ts';await (await import(path)).patchNote(id,patch);},{id,patch});
}
async function read(page: Page,id: string) {
  return page.evaluate(async id=>{const path='/src/db.ts';return (await import(path)).db.notes.get(id);},id);
}

test('A → B → A, offline kayıt, silme ve ayarlardan gerçek frontend bağlantısı', async({browser})=>{
  const a=await browser.newContext();const b=await browser.newContext();
  try {
    const A=await a.newPage(), B=await b.newPage();await A.goto('/');await B.goto('/');
    const id=await create(A,'İki cihaz testi');
    // Exercise the actual settings UI and automatic scheduler on A.
    await A.getByRole('button',{name:'Giriş yap',exact:true}).click();
    await A.getByLabel('Sync sunucu adresi').fill(config.url);
    await A.getByLabel('Kullanıcı adı',{exact:true}).fill(process.env.DEFTER_E2E_USER ?? 'e2e');
    await A.getByLabel('Parola',{exact:true}).fill('test-only-password-123');
    await A.getByRole('button',{name:'Oturum aç',exact:true}).click();
    await expect.poll(async()=> (await read(A,id)).syncState).toBe('synced');
    await sync(B);expect((await read(B,id)).title).toBe('İki cihaz testi');
    // Open A's editor; a remote edit must appear without switching notes.
    await A.locator('.note-card').filter({hasText:'İki cihaz testi'}).click();
    await b.setOffline(true);
    await edit(B,id,{body:'B offline edit',pinned:true,tags:['iki-cihaz']});
    const offlineId=await create(B,'Offline yeni not');
    await expect(sync(B)).rejects.toThrow();
    expect((await read(B,id)).syncState).toBe('pending');
    await b.setOffline(false);await sync(B);
    await expect.poll(async()=> (await read(A,id)).body,{timeout:12000}).toBe('B offline edit');
    await expect(A.getByLabel('Not içeriği',{exact:true})).toHaveText('B offline edit',{useInnerText:true});
    await expect.poll(async()=> (await read(A,offlineId))?.title,{timeout:12000}).toBe('Offline yeni not');
    expect((await read(A,id)).tags).toEqual(['iki-cihaz']);expect((await read(A,id)).pinned).toBe(true);
    await edit(B,id,{deletedAt:Date.now()});await sync(B);
    await expect.poll(async()=> (await read(A,id)).deletedAt,{timeout:12000}).not.toBeNull();
    await expect(A.getByLabel('Not içeriği',{exact:true})).toHaveAttribute('aria-readonly','true');
  } finally {await a.close();await b.close();}
});

test('iki offline düzenleme LWW, conflict kopyası ve tombstone koruması',async({browser})=>{
  const a=await browser.newContext();const b=await browser.newContext();
  try {
    const A=await a.newPage(),B=await b.newPage();await A.goto('/');await B.goto('/');
    const id=await create(A,'LWW testi');await sync(A);await sync(B);
    await read(B,id);
    await a.setOffline(true);await b.setOffline(true);
    await edit(A,id,{body:'A offline'});await edit(B,id,{body:'B offline'});
    // Equal timestamps: device UUID is the deterministic tie breaker.
    for(const [page,device] of [[A,'00000000-0000-0000-0000-000000000001'],[B,'00000000-0000-0000-0000-000000000002']] as const) {
      await page.evaluate(async({id,device})=>{const path='/src/db.ts';const {db}=await import(path);
        await db.transaction('rw',db.notes,db.outbox,async()=>{
          await db.notes.update(id,{updatedAt:2000000000000,updatedBy:device});
          const entry=await db.outbox.get(id);entry.deviceId=device;entry.payload.updatedAt=2000000000000;await db.outbox.put(entry);
        });},{id,device});
    }
    await a.setOffline(false);await b.setOffline(false);
    await sync(B);await sync(A);await sync(B);
    expect((await read(A,id)).body).toBe('B offline');expect((await read(B,id)).body).toBe('B offline');
    expect((await read(A,id)).syncState).toBe('conflict');
    const copy=await A.evaluate(async id=>{const path='/src/db.ts';return (await import(path)).db.conflicts.where('noteId').equals(id).first();},id);
    expect(copy.payload.body).toBe('A offline');
    await sync(A);expect((await read(A,id)).syncState).toBe('conflict');
    // A has not seen B's deletion. Its later clock must not resurrect the note.
    await edit(B,id,{deletedAt:Date.now()});await sync(B);
    await edit(A,id,{body:'stale live edit'});await sync(A);await sync(B);
    expect((await read(A,id)).deletedAt).not.toBeNull();expect((await read(B,id)).deletedAt).not.toBeNull();
  } finally {await a.close();await b.close();}
});

test('kaybolan push yanıtı, reload, yeni düzenleme ve duplicate retry',async({browser})=>{
  const a=await browser.newContext();const b=await browser.newContext();
  try {
    const A=await a.newPage(),B=await b.newPage();await A.goto('/');await B.goto('/');
    const id=await create(A,'Kesilen sync');
    await A.route('**/api/v1/sync/push',async route=>{await route.fetch();await route.abort('failed');});
    await expect(sync(A)).rejects.toThrow();
    const saved=await A.evaluate(async id=>{const path='/src/db.ts';return (await import(path)).db.inFlight.get(id);},id);
    expect(saved).toBeTruthy();await sync(B);expect((await read(B,id)).title).toBe('Kesilen sync');
    await A.unroute('**/api/v1/sync/push');await A.reload();
    await edit(A,id,{body:'Yanıt beklenirken yazılan yeni içerik'});
    await sync(A);await sync(B);
    expect((await read(B,id)).body).toBe('Yanıt beklenirken yazılan yeni içerik');
    expect((await read(A,id)).syncState).toBe('synced');
    const result=await A.evaluate(async({config,saved})=>{
      const sp='/src/sync.ts',cp='/src/sync-contract.ts',dp='/src/db.ts';
      const send=(await import(sp)).httpTransport(config);const mutation=(await import(cp)).toMutation(saved);
      const one=await send('push',{protocolVersion:1,mutations:[mutation]});const two=await send('push',{protocolVersion:1,mutations:[mutation]});
      const {db}=await import(dp);return {one,two,flight:await db.inFlight.count(),queue:await db.outbox.count()};
    },{config,saved});
    expect(result.one).toEqual(result.two);expect(result.queue).toBe(0);expect(result.flight).toBe(0);
    await sync(B);expect((await read(B,id)).body).toBe('Yanıt beklenirken yazılan yeni içerik');
  } finally {await a.close();await b.close();}
});

test('pull yarıda kesilince cursor ve notlar birlikte devam eder; hesap değişimi reddedilir',async({page})=>{
  await page.goto('/');const id=await create(page,'Cursor güvenliği');await sync(page);
  const result=await page.evaluate(async config=>{
    const sp='/src/sync.ts',dp='/src/db.ts';const {syncOnce,httpTransport}=await import(sp);const {DefterDB}=await import(dp);
    const local=new DefterDB(`pull-retry-${crypto.randomUUID()}`);const send=httpTransport(config);
    let failed=false;
    try {await syncOnce(config,local,async(path:string,body:unknown)=>{const value=await send(path,body);if(path.startsWith('pull'))throw new Error('response lost');return value;});}catch{failed=true;}
    const cursorBefore=(await local.metadata.get('pullCursor')).value;
    await syncOnce(config,local);const count=await local.notes.count();
    let denied=false;try {await syncOnce(config,local,async()=>({ownerId:'different',serverId:'different',protocolVersion:1}));}catch{denied=true;}
    await local.delete();return {failed,cursorBefore,count,denied};
  },config);
  expect(result.failed).toBe(true);expect(result.cursorBefore).toBe('0');expect(result.count).toBeGreaterThan(0);expect(result.denied).toBe(true);
  expect((await read(page,id)).syncState).toBe('synced');
});
