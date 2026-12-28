import {test,expect,type Locator} from '@playwright/test';

async function selectText(field:Locator,browserName:string){
 if(browserName!=='webkit'){await field.press('ControlOrMeta+a');return;}
 // Windows touch WebKit does not implement Ctrl+A as iOS text selection.
 await field.evaluate(el=>{(el as HTMLElement).focus();const range=document.createRange();range.selectNodeContents(el);const selection=getSelection()!;selection.removeAllRanges();selection.addRange(range);document.dispatchEvent(new Event('selectionchange'));});
}

test('history buttons stay together and reachable as mobile formatting tools scroll',async({page})=>{
 await page.setViewportSize({width:1366,height:768});await page.goto('/');await page.locator('.new-note').click();
 const field=page.getByLabel('Not içeriği',{exact:true}),undo=page.getByLabel('Yazmayı geri al',{exact:true}),redo=page.getByLabel('Yazmayı yinele',{exact:true});
 await field.fill('Taslak');await expect(undo).toBeEnabled();
 const position=async()=>{const a=(await undo.boundingBox())!,b=(await redo.boundingBox())!;expect(b.y).toBe(a.y);expect(b.x).toBeGreaterThanOrEqual(a.x+a.width);return a.x;};
 await position();
 for(const width of [390,320]){
  await page.setViewportSize({width,height:844});const rail=page.locator('.format-options');await rail.evaluate(el=>el.scrollLeft=0);
  const box=(await rail.boundingBox())!,italic=(await page.getByLabel('İtalik',{exact:true}).boundingBox())!;
  expect(italic.x+italic.width).toBeLessThanOrEqual(box.x+box.width+1);
  const before=await position();await rail.evaluate(el=>el.scrollLeft=el.scrollWidth);await expect.poll(()=>rail.evaluate(el=>el.scrollLeft)).toBeGreaterThan(0);
  expect(await position()).toBe(before);await undo.click();await expect(field).toHaveText('');await redo.click();await expect(field).toHaveText('Taslak');
  await field.click();await page.setViewportSize({width,height:420});await expect(page.locator('.mobile-writing')).toHaveCount(1);await position();
  await expect(page.getByLabel('Klavyeyi kapat',{exact:true})).toBeInViewport({ratio:1});expect(await page.locator('.rich-content').evaluate(el=>el.clientHeight)).toBeGreaterThan(150);
  await page.getByLabel('Klavyeyi kapat',{exact:true}).click();
 }
});

test('inline toolbar preserves selection and applies formatting without opening a menu',async({page,browserName})=>{
 await page.goto('/');await page.locator('.new-note').click();const field=page.getByLabel('Not içeriği',{exact:true});await field.fill('Seçili sözcükler');await selectText(field,browserName);await expect(page.getByRole('status')).toContainText('Bu cihaza kaydedildi');
 const revision=()=>page.evaluate(async()=>{const p='/src/db.ts';return (await (await import(p)).db.notes.toCollection().first()).localRevision;});const before=await revision();
 await expect(page.getByLabel('Yazı rengi',{exact:true})).toBeVisible();await expect(page.getByRole('button',{name:'Diğer yazı araçları',exact:true})).toHaveCount(0);expect(await page.evaluate(()=>getSelection()?.toString().trimEnd())).toBe('Seçili sözcükler');expect(await revision()).toBe(before);
 await page.getByRole('button',{name:'İtalik',exact:true}).click();await page.getByLabel('Yazı rengi',{exact:true}).selectOption('var(--ink-blue)');await expect(page.locator('.tiptap em')).toHaveText('Seçili sözcükler');await expect(page.locator('.tiptap span')).toHaveAttribute('style',/--ink-blue/);
 await page.getByLabel('Odak modunu aç',{exact:true}).click();await expect(page.getByLabel('Fosfor rengi',{exact:true})).toBeVisible();await field.press('Escape');await expect(page.locator('.focus-mode')).toHaveCount(0);
});

test('mobile tools scroll above keyboard, preserve selection and keep typing space',async({page,context,browserName})=>{
 await page.setViewportSize({width:390,height:844});await page.goto('/');await page.getByRole('button',{name:/İlk notunu yaz/}).click();const field=page.getByLabel('Not içeriği',{exact:true});await field.fill('Mobil seçim');await selectText(field,browserName);await page.setViewportSize({width:390,height:420});await expect(page.locator('.mobile-writing')).toHaveCount(1);await context.setOffline(true);
 const toolbar=page.getByRole('toolbar',{name:'Yazı biçimlendirme'});expect(await toolbar.evaluate(el=>{const r=el.getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight&&r.left>=0&&r.right<=innerWidth&&el.querySelector('.format-options')!.scrollWidth>el.querySelector('.format-options')!.clientWidth;})).toBe(true);
 await page.getByLabel('Fosfor rengi',{exact:true}).selectOption('var(--mark-green)');await expect(page.locator('.tiptap mark')).toHaveText('Mobil seçim');await expect(field).toBeFocused();await expect(page.getByLabel('Klavyeyi kapat',{exact:true})).toBeVisible();await expect(page.getByRole('status')).toContainText('Bu cihaza kaydedildi');expect(await page.locator('.rich-content').evaluate(e=>e.clientHeight)).toBeGreaterThan(150);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await page.screenshot({path:'test-results/inline-toolbar-mobile.png'});await context.setOffline(false);
});
