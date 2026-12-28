import {test,expect,type Page} from '@playwright/test';
const config={url:'http://127.0.0.1:8011',token:'defter-e2e-only-token'};
async function sync(page:Page){await page.evaluate(async c=>{const p='/src/sync.ts';await(await import(p)).syncOnce(c);},config);}

test('folders UI, offline rename, two clients, lost response and deletion keep content',async({browser})=>{
 const a=await browser.newContext(),b=await browser.newContext();
 try{
  const A=await a.newPage(),B=await b.newPage();await A.goto('/');await B.goto('/');
  const title='Klasör '+Date.now();
  await A.getByRole('button',{name:'Klasör oluştur',exact:true}).click();await A.getByLabel('Klasör adı',{exact:true}).fill(title);await A.getByRole('button',{name:'Oluştur',exact:true}).click();
  await expect(A.locator('h1')).toHaveText(title);
  await A.locator('.new-note').click();await A.getByLabel('Not başlığı',{exact:true}).fill('Klasördeki not');await A.getByLabel('Not içeriği',{exact:true}).fill('Silinmemesi gereken içerik');await expect(A.getByRole('status')).toContainText('Bu cihaza kaydedildi');
  const folderId=await A.getByLabel('Not klasörü',{exact:true}).inputValue();expect(folderId).toBeTruthy();
  await A.route('**/api/v1/sync/push',async route=>{await route.fetch();await route.abort('failed');});await expect(sync(A)).rejects.toThrow();await A.unroute('**/api/v1/sync/push');await A.reload();await sync(A);await sync(B);
  await B.locator('.folder-row .nav-item').filter({hasText:title}).click();await expect(B.locator('.note-card')).toHaveCount(1);await B.locator('.note-card').click();await expect(B.getByLabel('Not klasörü',{exact:true})).toHaveValue(folderId);
  await expect(B.getByLabel('Not içeriği',{exact:true})).toHaveText('Silinmemesi gereken içerik');
  await b.setOffline(true);await B.getByRole('button',{name:`${title} klasörünü yönet`,exact:true}).click();await B.getByLabel('Klasör adı',{exact:true}).fill(title+' yeni');await B.getByRole('button',{name:'Kaydet',exact:true}).click();
  await expect(B.getByRole('dialog',{name:'Klasörü düzenle',exact:true})).not.toBeVisible();
  await b.setOffline(false);await sync(B);await sync(A);await expect(A.getByRole('button',{name:`${title} yeni klasörünü yönet`,exact:true})).toBeVisible();
  // Delete the folder while B still holds its old folder view; B's edit must survive.
  await A.getByRole('button',{name:`${title} yeni klasörünü yönet`,exact:true}).click();await A.getByRole('button',{name:'Klasörü sil',exact:true}).click();await A.getByRole('button',{name:'Evet, klasörü sil',exact:true}).click();await sync(A);
  await B.getByLabel('Not içeriği',{exact:true}).fill('Offline son düzenleme');await expect(B.getByRole('status')).toContainText('Bu cihaza kaydedildi');await sync(B);await sync(A);
  await expect(B.getByLabel('Not klasörü',{exact:true})).toHaveValue('');await expect(B.getByLabel('Not içeriği',{exact:true})).toHaveText('Offline son düzenleme',{useInnerText:true});
  await expect(B.locator('h1')).toHaveText('Tüm notlar');
  const data=await B.evaluate(async()=>{const p='/src/db.ts';return (await import(p)).db.notes.toArray();});expect(data.filter((n:any)=>n.kind!=='folder'&&n.title==='Klasördeki not')[0].deletedAt).toBeNull();
 }finally{await a.close();await b.close();}
});

test('folder backup remaps selected folders and notes, repeats safely and accepts old format',async({page})=>{
 await page.goto('/');
 const r=await page.evaluate(async()=>{
  const d='/src/db.ts',b='/src/local-backup.ts';const {DefterDB,createFolder,createNote,patchNote}=await import(d);const {exportLocalBackup,inspectLocalBackup,importLocalCopies}=await import(b);
  const source=new DefterDB('folder-source'),target=new DefterDB('folder-target');
  try{
   const folder=await createFolder('Yedek klasörü',source);const n=await createNote(source,{folderId:folder.id});await patchNote(n.id,{title:'Yedek notu'},source);
   const preview=await inspectLocalBackup(await exportLocalBackup(source));const one=await importLocalCopies(preview.candidates,target);const two=await importLocalCopies(preview.candidates,target);const rows=await target.notes.toArray();
   const importedFolder=rows.find((v:any)=>v.kind==='folder'), importedNote=rows.find((v:any)=>v.title==='Yedek notu');
   // Old format with no new fields remains readable.
   const legacy=JSON.parse(await (await exportLocalBackup(source)).text());legacy.data.version=1;
   for(const name of Object.keys(legacy.data.tables))legacy.data.tables[name]=[];
   legacy.data.tables.notes=[{...n,folderId:undefined,title:'Eski yedek'}];
   const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(legacy.data)));legacy.sha256=[...new Uint8Array(bytes)].map(v=>v.toString(16).padStart(2,'0')).join('');
   const old=await inspectLocalBackup(new File([JSON.stringify(legacy)],'old.json'));
   return {one,two,linked:importedNote.folderId===importedFolder.id,newId:importedFolder.id!==folder.id,old:old.candidates.length};
  }finally{await source.delete();await target.delete();}
 });expect(r).toEqual({one:{added:2,skipped:0},two:{added:0,skipped:2},linked:true,newId:true,old:1});
});

test('mobile folder creation and note move',async({page})=>{
 await page.setViewportSize({width:390,height:844});await page.goto('/');await page.getByLabel('Menüyü aç',{exact:true}).click();await page.getByLabel('Klasör oluştur',{exact:true}).click();await page.getByLabel('Klasör adı',{exact:true}).fill('Mobil klasör');await page.getByRole('button',{name:'Oluştur',exact:true}).click();await expect(page.locator('h1')).toHaveText('Mobil klasör');await page.getByRole('button',{name:/İlk notunu yaz/}).click();await expect(page.getByLabel('Not klasörü',{exact:true})).not.toHaveValue('');await page.getByLabel('Not klasörü',{exact:true}).selectOption('');await expect(page.getByRole('status')).toContainText('Bu cihaza kaydedildi');expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
