import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';

test('all local versions export; copies preserve tombstones, atomicity and duplicate safety',async({page})=>{
  await page.goto('/');
  const result=await page.evaluate(async()=>{
    const d='/src/db.ts',b='/src/local-backup.ts';const {DefterDB,createNote,patchNote,contentOf}=await import(d);
    const {exportLocalBackup,inspectLocalBackup,importLocalCopies}=await import(b);
    const source=new DefterDB('export-fixture'),target=new DefterDB('import-fixture');
    try {
      const a=await createNote(source);await patchNote(a.id,{title:'kişisel',body:'current',tags:['özel'],pinned:true,inbox:false},source);
      const removed=await createNote(source);await patchNote(removed.id,{title:'deleted',deletedAt:1234},source);
      const note=await source.notes.get(a.id),entry=await source.outbox.get(a.id);
      await source.inFlight.put({...entry,mutationId:crypto.randomUUID(),payload:{...entry.payload,body:'flight'}});
      await source.conflicts.put({id:crypto.randomUUID(),noteId:a.id,payload:{...entry.payload,body:'conflict'},savedAt:1});
      await source.rejected.put({mutationId:crypto.randomUUID(),entry:{...entry,payload:{...entry.payload,body:'rejected'}},reason:'fixture'});
      await source.migrationBackupV1.put({id:a.id,note:{...contentOf(note),body:'old migration'}});
      await source.metadata.put({key:'syncBinding',value:JSON.stringify(['https://old.invalid','old-server','old-user'])});
      const before=JSON.stringify(await source.notes.toArray());
      const file=await exportLocalBackup(source),archive=JSON.parse(await file.text());
      const preview=await inspectLocalBackup(file);
      await target.open();const metadata=await target.metadata.toArray();
      let creates=0;const fail=()=>{if(++creates===2)throw new Error('simulated quota error');};
      target.notes.hook('creating',fail);let failed=false;
      try {await importLocalCopies(preview.candidates,target);}catch{failed=true;}
      target.notes.hook('creating').unsubscribe(fail);
      const rolledBack=failed && await target.notes.count()===0 && await target.outbox.count()===0
        && JSON.stringify(await target.metadata.toArray())===JSON.stringify(metadata);
      const imports=await Promise.all([importLocalCopies(preview.candidates,target),importLocalCopies(preview.candidates,target)]);
      const copies=await target.notes.toArray(),queued=await target.outbox.toArray();
      target.close();await target.open();const again=await importLocalCopies(preview.candidates,target);
      return {tables:Object.keys(archive.data.tables),count:preview.candidates.length,rolledBack,imports,again,
        sourceUnchanged:before===JSON.stringify(await source.notes.toArray()),
        bodies:copies.map((n:any)=>n.body).sort(),deleted:copies.filter((n:any)=>n.deletedAt!==null).length,
        originalIdNotUsed:copies.every((n:any)=>n.id!==a.id&&n.id!==removed.id),
        queueFresh:queued.every((e:any)=>e.baseVersion===0&&e.deviceId!==entry.deviceId&&e.mutationId!==entry.mutationId),
        noOldBinding:!await target.metadata.get('syncBinding'),pinTags:copies.find((n:any)=>n.body==='current')};
    }finally{await source.delete();await target.delete();}
  });
  expect(result.tables.sort()).toEqual(['notes','metadata','outbox','inFlight','conflicts','rejected','migrationBackupV1'].sort());
  expect(result.count).toBe(6);expect(result.rolledBack).toBe(true);expect(result.imports.reduce((s:any,r:any)=>s+r.added,0)).toBe(6);
  expect(result.again).toEqual({added:0,skipped:6});expect(result.sourceUnchanged).toBe(true);
  expect(result.bodies).toEqual(['','conflict','current','flight','old migration','rejected']);
  expect(result.deleted).toBe(1);expect(result.originalIdNotUsed).toBe(true);expect(result.queueFresh).toBe(true);
  expect(result.noOldBinding).toBe(true);expect(result.pinTags.tags).toEqual(['özel']);expect(result.pinTags.pinned).toBe(true);
});

test('corrupt, unsupported, malformed and oversized files do not change local data',async({page})=>{
  await page.goto('/');
  const result=await page.evaluate(async()=>{
    const p='/src/local-backup.ts',d='/src/db.ts';const m=await import(p),{db,createNote}=await import(d);
    await createNote();const file=await m.exportLocalBackup(),original=await file.text();
    const before=JSON.stringify(await db.notes.toArray());const cases=['not json'];
    const changed=JSON.parse(original);changed.data.exportedAt='2026-01-01';cases.push(JSON.stringify(changed));
    for(const mutate of [(a:any)=>a.data.version=99,(a:any)=>a.data.tables.notes[0].body={bad:'shape'},(a:any)=>delete a.data.tables.inFlight]){
      const a=JSON.parse(original);mutate(a);a.sha256=[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(a.data))))].map(n=>n.toString(16).padStart(2,'0')).join('');cases.push(JSON.stringify(a));
    }
    let rejected=0;for(const text of cases){try{await m.inspectLocalBackup(new File([text],'bad.json'));}catch{rejected++;}}
    try{await m.inspectLocalBackup(new File([new Uint8Array(m.MAX_BACKUP_BYTES+1)],'large.json'));}catch{rejected++;}
    return {rejected,unchanged:before===JSON.stringify(await db.notes.toArray())};
  });
  expect(result.rejected).toBe(6);expect(result.unchanged).toBe(true);
});

test('UI offline download, explicit selection, confirmation, safe copies and repeat import',async({page,context})=>{
  await page.goto('/');await page.getByRole('button',{name:'Yeni bir not yaz',exact:true}).click();
  await page.getByLabel('Not başlığı',{exact:true}).fill('Dışa aktarma');
  await page.getByLabel('Not içeriği',{exact:true}).fill('<script>not executable</script> son yazılan');
  await context.setOffline(true);
  await page.getByRole('button',{name:'Yerel yedek',exact:true}).click();
  await page.getByRole('button',{name:'Yedeği hazırla',exact:true}).click();
  const downloaded=page.waitForEvent('download');await page.getByRole('button',{name:'Dosyayı indir',exact:true}).click();
  const download=await downloaded;const buffer=await readFile((await download.path())!);
  expect(JSON.parse(buffer.toString()).data.tables.notes[0].body).toContain('son yazılan');
  await page.getByLabel('Defter yedek dosyası',{exact:true}).setInputFiles({name:'backup.json',mimeType:'application/json',buffer});
  const preview=page.getByRole('region',{name:'Yedek önizlemesi'});
  await expect(preview).toBeVisible();await expect(page.getByRole('button',{name:'Seçilenleri kopyala',exact:true})).toBeDisabled();
  await preview.locator('article input[type=checkbox]').check();
  await page.getByText('İçeriği incele',{exact:true}).click();await expect(preview.locator('pre')).toContainText('<script>');
  await expect(page.getByRole('button',{name:'Seçilenleri kopyala',exact:true})).toBeDisabled();
  await page.getByLabel('Seçtiklerimi yeni kopyalar olarak eklemek istiyorum.',{exact:true}).check();
  await page.getByRole('button',{name:'Seçilenleri kopyala',exact:true}).click();await expect(page.getByRole('dialog')).toContainText('1 yeni kopya eklendi.');
  await preview.locator('article input[type=checkbox]').check();await page.getByLabel('Seçtiklerimi yeni kopyalar olarak eklemek istiyorum.',{exact:true}).check();
  await page.getByRole('button',{name:'Seçilenleri kopyala',exact:true}).click();await expect(page.getByRole('dialog')).toContainText('1 daha önce alınmış kopya atlandı.');
  await page.getByLabel('Yedek penceresini kapat').click();await expect(page.locator('.note-card')).toHaveCount(2);
  await context.setOffline(false);
});

test('mobile share is a separate user gesture and cancellation preserves prepared file',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await page.addInitScript(()=>{
    Object.defineProperty(navigator,'canShare',{value:()=>true});
    Object.defineProperty(navigator,'share',{value:async(data:ShareData)=>{
      (window as any).shareActive=navigator.userActivation.isActive;
      (window as any).sharedFile=await data.files![0].text();
      throw new DOMException('cancelled','AbortError');
    }});
  });
  await page.goto('/');await page.getByLabel('Menüyü aç',{exact:true}).click();
  await page.getByRole('button',{name:'Yerel yedek',exact:true}).click();
  await page.getByRole('button',{name:'Yedeği hazırla',exact:true}).click();
  await page.getByRole('button',{name:'Paylaş / Dosyalar’a kaydet',exact:true}).click();
  await expect(page.getByRole('dialog')).toContainText('Paylaşım iptal edildi');
  expect(await page.evaluate(()=>(window as any).shareActive)).toBe(true);
  expect(JSON.parse(await page.evaluate(()=>(window as any).sharedFile)).data.format).toBe('defter-local-backup');
  await expect(page.getByRole('button',{name:'Dosyayı indir',exact:true})).toBeEnabled();
  const fits=await page.getByRole('dialog').evaluate(el=>el.scrollWidth<=el.clientWidth);
  expect(fits).toBe(true);
  await page.screenshot({path:'test-results/local-backup-mobile.png'});
});
