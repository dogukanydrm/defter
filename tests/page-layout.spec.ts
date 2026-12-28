import {test,expect} from '@playwright/test';

test('mobile note details share a row and keep history and counts accessible',async({page})=>{
 await page.goto('/');await page.locator('.new-note').click();
 await page.getByLabel('Not başlığı',{exact:true}).fill('Haftalık plan');
 await page.getByLabel('Not içeriği',{exact:true}).fill('Pazartesi toplantı.');
 const folder=page.getByLabel('Not klasörü',{exact:true});
 const history=page.getByRole('button',{name:'Not geçmişi',exact:true});
 for(const width of [320,390]){
  await page.setViewportSize({width,height:844});
  const f=(await folder.boundingBox())!,h=(await history.boundingBox())!;
  expect(f.height).toBeGreaterThanOrEqual(44);expect(h.width).toBeGreaterThanOrEqual(44);
  expect(Math.abs(f.y-h.y)).toBeLessThan(2);expect(f.x+f.width).toBeLessThanOrEqual(h.x);
  await expect(page.locator('.paper-date time')).toBeVisible();await expect(page.locator('.editor-footer')).toContainText('2 kelime');
  await expect(page.locator('.footer-brand')).toBeHidden();await expect(page.locator('.note-kind.personal')).toBeHidden();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 }
 await history.click();await expect(page.getByRole('dialog',{name:'Not geçmişi'})).toBeVisible();await page.getByLabel('Geçmişi kapat').click();
 await page.getByLabel('Odak modunu aç',{exact:true}).click();await expect(folder).toBeHidden();await expect(history).toBeHidden();
 await page.getByLabel('Odak modundan çık',{exact:true}).click();
 await page.getByLabel('Notu sil',{exact:true}).click();await page.getByRole('button',{name:'Çöp kutusuna taşı',exact:true}).click();
 await expect(page.locator('.note-kind')).toHaveText(/Çöp kutusu/);await expect(page.locator('.note-kind')).toBeVisible();
 await expect(folder).toBeDisabled();
 await page.setViewportSize({width:1366,height:768});await expect(page.locator('.footer-brand')).toBeVisible();
});
test('page alignment persists locally; long titles wrap on resize without note mutations',async({page})=>{
 await page.setViewportSize({width:1800,height:1000});await page.goto('/');await page.locator('.new-note').click();const title=page.getByLabel('Not başlığı',{exact:true}),text='Uzun bir çalışma başlığı ve farklı ekranlarda kesilmeden okunması gereken ayrıntılar '.repeat(2);await title.fill(text);await expect.poll(()=>page.evaluate(async()=>{const p='/src/db.ts';const {db}=await import(p);return (await db.notes.toArray())[0]?.title;})).toBe(text);
 const snapshot=()=>page.evaluate(async()=>{const p='/src/db.ts';const {db}=await import(p);return JSON.stringify([await db.notes.toArray(),await db.outbox.toArray()]);});const before=await snapshot();
 const centered=(await page.locator('.paper').boundingBox())!.x;await page.getByRole('button',{name:'Görünüm',exact:true}).click();await page.getByLabel('Not sayfasını ortala',{exact:true}).uncheck();await page.getByRole('button',{name:'Görünümü kapat',exact:true}).click();expect((await page.locator('.paper').boundingBox())!.x).toBeLessThan(centered);expect(await snapshot()).toBe(before);await page.reload();await expect(page.locator('html')).toHaveAttribute('data-centered','false');await expect(title).toHaveValue(text);
 await page.setViewportSize({width:390,height:844});await expect.poll(()=>title.evaluate(el=>el.scrollHeight<=el.clientHeight+1)).toBe(true);expect((await title.boundingBox())!.height).toBeGreaterThan(80);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await expect(page.getByLabel('Not içeriği',{exact:true})).toBeVisible();await page.screenshot({path:'test-results/page-title-mobile.png'});await title.press('Enter');await expect(page.getByLabel('Not içeriği',{exact:true})).toBeFocused();
});
