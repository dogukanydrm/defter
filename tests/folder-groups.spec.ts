import {test,expect,type Page} from '@playwright/test';
const config={url:'http://127.0.0.1:8011',token:'defter-e2e-only-token'};
async function sync(page:Page){await page.evaluate(async c=>{const p='/src/sync.ts';await(await import(p)).syncOnce(c);},config);}
test('group headers collect folders, collapse, sync offline and delete without deleting content',async({browser})=>{
 const a=await browser.newContext(),b=await browser.newContext();try{
  const A=await a.newPage(),B=await b.newPage();await A.goto('/');await B.goto('/');
  await A.getByLabel('Klasör grubu oluştur',{exact:true}).click();await A.getByLabel('Grup adı',{exact:true}).fill('Okul');await A.getByRole('button',{name:'Oluştur',exact:true}).click();
  const group=A.getByRole('region',{name:'Okul grubu',exact:true});await expect(group).toContainText('Henüz klasör yok.');await expect(A.locator('.note-card')).toHaveCount(0);
  await A.getByLabel('Okul grubuna klasör ekle',{exact:true}).click();await A.getByLabel('Klasör adı',{exact:true}).fill('Matematik');await A.getByLabel('Klasörü sabitle',{exact:true}).check();await A.getByRole('button',{name:'Oluştur',exact:true}).click();await expect(group.locator('.folder-row')).toContainText('Matematik');
  await A.locator('.new-note').click();await A.getByLabel('Not başlığı',{exact:true}).fill('Ders notu');await A.getByLabel('Not içeriği',{exact:true}).fill('Korunacak metin');await expect(A.getByRole('status')).toContainText('Bu cihaza kaydedildi');await expect(A.getByLabel('Not klasörü',{exact:true}).locator('option:checked')).toHaveText('Okul / Matematik');
  await expect(A.getByLabel('Not klasörü',{exact:true}).locator('option').filter({hasText:/^Okul$/})).toHaveCount(0);
  await group.getByRole('button',{name:'Okul',exact:true}).click();await expect(group.locator('.folder-row')).toHaveCount(0);await expect(A.getByLabel('Not içeriği',{exact:true})).toHaveText('Korunacak metin');await group.getByRole('button',{name:'Okul',exact:true}).click();await sync(A);await sync(B);
  await b.setOffline(true);await B.getByLabel('Okul grubunu yönet',{exact:true}).click();await B.getByLabel('Grup adı',{exact:true}).fill('Dersler');await B.getByRole('button',{name:'Kaydet',exact:true}).click();await expect(B.getByRole('region',{name:'Dersler grubu',exact:true})).toBeVisible();await b.setOffline(false);await sync(B);await sync(A);await expect(A.getByRole('region',{name:'Dersler grubu',exact:true})).toBeVisible();
  await A.getByLabel('Dersler grubunu yönet',{exact:true}).click();await A.getByRole('button',{name:'Grubu sil',exact:true}).click();await A.getByRole('button',{name:'Evet, grubu sil',exact:true}).click();await sync(A);await sync(B);
  await expect(B.locator('.folder-group')).toHaveCount(0);await B.locator('.folder-row .nav-item').filter({hasText:'Matematik'}).click();await B.locator('.note-card').filter({hasText:'Ders notu'}).click();await expect(B.getByLabel('Not içeriği',{exact:true})).toHaveText('Korunacak metin');
 }finally{await a.close();await b.close();}
});

test('mobile moves existing folder into group; legacy parent folders and notes stay available',async({page})=>{
 await page.setViewportSize({width:390,height:844});await page.goto('/');
 await page.evaluate(async()=>{const p='/src/db.ts';const {createNote,patchNote}=await import(p);const parent=await createNote(undefined,{kind:'folder',title:'Eski ana klasör'}),child=await createNote(undefined,{kind:'folder',title:'Eski alt klasör',folderId:parent.id});const n=await createNote(undefined,{folderId:parent.id});await patchNote(n.id,{title:'Ana klasördeki not',body:'Silinmedi'});});
 await page.getByLabel('Menüyü aç',{exact:true}).click();await expect(page.locator('.folder-row')).toHaveCount(2);await page.getByLabel('Klasör grubu oluştur',{exact:true}).click();await page.getByLabel('Grup adı',{exact:true}).fill('Kişisel');await page.getByRole('button',{name:'Oluştur',exact:true}).click();await expect(page.getByRole('dialog',{name:'Yeni klasör grubu',exact:true})).not.toBeVisible();
 await page.getByLabel('Eski alt klasör klasörünü yönet',{exact:true}).click();await expect(page.getByLabel('Alt klasör oluştur',{exact:true})).toHaveCount(0);await page.getByLabel('Klasör grubu',{exact:true}).selectOption({label:'Kişisel'});await page.getByRole('button',{name:'Kaydet',exact:true}).click();await expect(page.getByRole('region',{name:'Kişisel grubu',exact:true}).locator('.folder-row')).toContainText('Eski alt klasör');await page.screenshot({path:'test-results/folder-groups-mobile.png'});
 await page.locator('.folder-row .nav-item').filter({hasText:'Eski ana klasör'}).click();await page.locator('.note-card').filter({hasText:'Ana klasördeki not'}).click();await expect(page.getByLabel('Not içeriği',{exact:true})).toHaveText('Silinmedi');expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
