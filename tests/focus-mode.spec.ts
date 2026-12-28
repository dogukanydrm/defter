import {test,expect,type Page} from '@playwright/test';
const config={url:'http://127.0.0.1:8011',token:'defter-e2e-only-token'};
async function sync(page:Page){await page.evaluate(async c=>{const s='/src/sync.ts';await (await import(s)).syncOnce(c);},config);}
async function snapshot(page:Page){return page.evaluate(async()=>{const d='/src/db.ts';const {db}=await import(d);return JSON.stringify([await db.notes.toArray(),await db.outbox.toArray()]);});}

test('focus preserves editor instance, selection, local data and list filters; Escape closes inner controls first',async({page})=>{
  await page.goto('/');await page.locator('.new-note').click();await page.getByLabel('Not başlığı',{exact:true}).fill('Odak denemesi');const field=page.getByLabel('Not içeriği',{exact:true});await field.fill('Seçimi koru');await expect(page.getByRole('status')).toContainText('Bu cihaza kaydedildi');await page.getByLabel('Notlarda ara',{exact:true}).fill('Odak');
  await field.click();await field.press('ControlOrMeta+a');await field.evaluate(el=>(el as any).focusMarker='same-editor');const before=await snapshot(page);
  await page.getByRole('button',{name:'Odak modunu aç',exact:true}).click();await expect(page.locator('.app')).toHaveClass(/focus-mode/);await expect(page.locator('.sidebar')).toBeHidden();await expect(page.getByRole('region',{name:'Not listesi',exact:true})).toBeHidden();await expect(page.getByLabel('Not başlığı',{exact:true})).toBeVisible();await expect(page.getByLabel('Etiket ekle',{exact:true})).toBeHidden();
  expect(await field.evaluate(el=>(el as any).focusMarker)).toBe('same-editor');expect(await page.evaluate(()=>getSelection()?.toString())).toBe('Seçimi koru');expect(await snapshot(page)).toBe(before);
  await field.press('ControlOrMeta+f');await page.getByLabel('Not metninde ara',{exact:true}).fill('koru');await page.getByLabel('Not metninde ara',{exact:true}).press('Escape');await expect(page.locator('.app')).toHaveClass(/focus-mode/);
  await field.press('Escape');await expect(page.locator('.focus-mode')).toHaveCount(0);await expect(page.getByLabel('Notlarda ara',{exact:true})).toHaveValue('Odak');await expect(page.locator('.sidebar')).toBeVisible();
  await page.getByRole('button',{name:'Odak modunu aç',exact:true}).click();await field.fill('/');await expect(page.locator('.slash-menu')).toBeVisible();await field.press('Escape');await expect(page.locator('.slash-menu')).toHaveCount(0);await expect(page.locator('.app')).toHaveClass(/focus-mode/);await field.press('Escape');await expect(page.locator('.focus-mode')).toHaveCount(0);
});

test('offline writing and two-client sync continue in focus; reload defaults to normal layout',async({browser})=>{
  const a=await browser.newContext(),b=await browser.newContext();try{const A=await a.newPage(),B=await b.newPage();await A.goto('/');await B.goto('/');await A.locator('.new-note').click();await A.getByLabel('Not başlığı',{exact:true}).fill('Odak sync');const field=A.getByLabel('Not içeriği',{exact:true});await field.fill('İlk metin');await expect(A.getByRole('status')).toContainText('Bu cihaza kaydedildi');await sync(A);await sync(B);
    await A.getByRole('button',{name:'Odak modunu aç',exact:true}).click();await a.setOffline(true);await field.fill('Offline odak metni');await expect(A.getByRole('status')).toContainText('Bu cihaza kaydedildi');await a.setOffline(false);await sync(A);await sync(B);await B.locator('.note-card').filter({hasText:'Odak sync'}).click();await expect(B.getByLabel('Not içeriği',{exact:true})).toHaveText('Offline odak metni');await B.getByLabel('Not içeriği',{exact:true}).fill('Diğer cihaz düzenledi');await expect(B.getByRole('status')).toContainText('Bu cihaza kaydedildi');await sync(B);await sync(A);await expect(field).toHaveText('Diğer cihaz düzenledi');await expect(A.locator('.app')).toHaveClass(/focus-mode/);
    await A.reload();await expect(A.locator('.focus-mode')).toHaveCount(0);await A.locator('.note-card').filter({hasText:'Odak sync'}).click();await expect(field).toHaveText('Diğer cihaz düzenledi');
  }finally{await a.close();await b.close();}
});

test('mobile focus hides metadata, exit and back stay reachable and next note opens normally',async({page})=>{
  await page.setViewportSize({width:390,height:844});await page.goto('/');await page.getByRole('button',{name:/İlk notunu yaz/}).click();await page.getByLabel('Not içeriği',{exact:true}).fill('Mobil odak');await page.getByRole('button',{name:'Odak modunu aç',exact:true}).click();await expect(page.getByRole('button',{name:'Odak modundan çık',exact:true})).toBeVisible();await expect(page.getByLabel('Not klasörü',{exact:true})).toBeHidden();expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.getByRole('button',{name:'Not listesine dön',exact:true}).click();await expect(page.locator('.focus-mode')).toHaveCount(0);await page.locator('.note-card').first().click();await expect(page.getByRole('button',{name:'Odak modunu aç',exact:true})).toBeVisible();await expect(page.getByLabel('Not klasörü',{exact:true})).toBeVisible();await expect(page.getByLabel('Not içeriği',{exact:true})).toHaveText('Mobil odak');
});
