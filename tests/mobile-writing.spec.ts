import {inlineTools} from './helpers/format';
import {test,expect} from '@playwright/test';
test.use({viewport:{width:390,height:844},hasTouch:true});

async function fakeViewport(page:any){await page.addInitScript(()=>{
  const viewport=new EventTarget();let height=innerHeight,top=0,scale=1;
  Object.defineProperties(viewport,{height:{get:()=>height},width:{get:()=>innerWidth},offsetTop:{get:()=>top},offsetLeft:{get:()=>0},scale:{get:()=>scale}});
  Object.defineProperty(window,'visualViewport',{configurable:true,value:viewport});
  (window as any).resizeVisual=(h:number,t=0,s=1)=>{height=h;top=t;scale=s;viewport.dispatchEvent(new Event('resize'));};
});}
const resize=(page:any,h:number,t=0,s=1)=>page.evaluate(([h,t,s]:number[])=>(window as any).resizeVisual(h,t,s),[h,t,s]);
async function snapshot(page:any){return page.evaluate(async()=>{const d='/src/db.ts';const {db}=await import(d);return JSON.stringify([await db.notes.toArray(),await db.outbox.toArray()]);});}

test('keyboard viewport keeps toolbar and caret visible without writing data; close restores layout',async({page})=>{
  await fakeViewport(page);await page.goto('/');await page.getByRole('button',{name:/İlk notunu yaz/}).click();const field=page.getByLabel('Not içeriği',{exact:true});
  await field.fill(Array.from({length:65},(_,i)=>`Satır ${i+1} metin`).join('\n'));await expect(page.getByRole('status')).toContainText('Bu cihaza kaydedildi');const before=await snapshot(page);
  await resize(page,420,18);await expect(page.locator('.editor-panel')).toHaveClass(/mobile-writing/);await expect(page.getByLabel('Not başlığı',{exact:true})).toBeHidden();await field.press('ControlOrMeta+End');
  await expect.poll(()=>page.evaluate(()=>{const selection=getSelection(),range=selection!.getRangeAt(0).cloneRange();range.collapse(false);const caret=range.getBoundingClientRect(),scroll=document.querySelector('.rich-content')!.getBoundingClientRect(),tools=document.querySelector('.format-toolbar')!.getBoundingClientRect();return caret.top>=scroll.top-1&&caret.bottom<=scroll.bottom+1&&tools.bottom<=438&&tools.top>=18;})).toBe(true);
  expect(await snapshot(page)).toBe(before);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.getByRole('button',{name:'Klavyeyi kapat',exact:true}).click();await resize(page,844);await expect(page.locator('.mobile-writing')).toHaveCount(0);await expect(page.getByLabel('Not başlığı',{exact:true})).toBeVisible();expect(await snapshot(page)).toBe(before);
});

test('touch formatting keeps selection and offline edits; navigating away cleans keyboard layout',async({page,context})=>{
  await fakeViewport(page);await page.goto('/');await page.getByRole('button',{name:/İlk notunu yaz/}).click();const field=page.getByLabel('Not içeriği',{exact:true});await field.fill('Seçili metin');await field.press('ControlOrMeta+a');await resize(page,400);await context.setOffline(true);
  await page.getByRole('button',{name:'Kalın',exact:true}).tap();await expect(page.locator('.tiptap strong')).toHaveText('Seçili metin');await expect(field).toBeFocused();
  await inlineTools(page);await page.getByLabel('Fosfor rengi',{exact:true}).selectOption('var(--mark-green)');await expect(page.locator('.tiptap mark')).toHaveText('Seçili metin');await expect(field).toBeFocused();await expect(page.getByRole('status')).toContainText('Bu cihaza kaydedildi');
  await page.getByRole('button',{name:'Not listesine dön',exact:true}).click();await expect(page.locator('.mobile-writing')).toHaveCount(0);await resize(page,844);await page.locator('.note-card').first().click();await expect(page.locator('.tiptap strong')).toHaveText('Seçili metin');await expect(page.locator('.tiptap mark')).toHaveAttribute('data-color','var(--mark-green)');
});

test('browser chrome, zoom, desktop and readonly notes do not activate compact writing',async({page})=>{
  await fakeViewport(page);await page.goto('/');await page.getByRole('button',{name:/İlk notunu yaz/}).click();const field=page.getByLabel('Not içeriği',{exact:true});await field.fill('Korunan görünüm');
  await resize(page,760);await expect(page.locator('.mobile-writing')).toHaveCount(0);await resize(page,400,0,2);await expect(page.locator('.mobile-writing')).toHaveCount(0);
  await page.setViewportSize({width:1280,height:844});await resize(page,400);await expect(page.locator('.mobile-writing')).toHaveCount(0);
  await page.setViewportSize({width:390,height:844});await resize(page,844);await page.getByRole('button',{name:'Notu sil',exact:true}).click();await page.getByRole('button',{name:'Çöp kutusuna taşı',exact:true}).click();await expect(field).toHaveAttribute('aria-readonly','true');await field.click();await resize(page,400);await expect(page.locator('.mobile-writing')).toHaveCount(0);
});

test('table editing above a short keyboard keeps the cell visible and all controls usable',async({page,context})=>{
 await fakeViewport(page);await page.goto('/');await page.getByRole('button',{name:/İlk notunu yaz/}).click();
 const field=page.getByLabel('Not içeriği',{exact:true});await field.click();await page.getByLabel('Yazı biçimi',{exact:true}).selectOption('table');
 await field.locator('th p').first().click();await page.keyboard.insertText('Ders');await expect(page.getByRole('status')).toContainText('Bu cihaza kaydedildi');
 const before=await snapshot(page);await resize(page,420,18);await expect(page.locator('.mobile-writing')).toHaveCount(1);
 await expect.poll(()=>page.locator('.rich-content').evaluate(el=>el.clientHeight)).toBeGreaterThanOrEqual(160);
 await expect(page.getByRole('region',{name:'Not ekleri',exact:true})).toBeHidden();
 expect(await page.locator('.table-tools').evaluate(el=>el.clientHeight<70&&el.scrollWidth>el.clientWidth)).toBe(true);
 expect(await snapshot(page)).toBe(before);
 await context.setOffline(true);await page.getByRole('button',{name:'Satır ekle',exact:true}).click();await expect(field.locator('tr')).toHaveCount(4);
 // Exercise an action beyond the first visible part of the horizontal toolbar.
 await page.getByRole('button',{name:'Sütun ekle',exact:true}).click();await expect(field.locator('tr').first().locator('th,td')).toHaveCount(4);
 const lastCell=field.locator('tr').last().locator('td p').last();await lastCell.click();await page.keyboard.insertText('Son hücre');
 await expect(lastCell).toHaveText('Son hücre');
 // Measure the edited line itself: Windows WebKit reports zero rectangles for
 // some collapsed DOM selections even while its editor has focus.
 await expect.poll(()=>lastCell.evaluate(el=>{const line=el.getBoundingClientRect(),bounds=el.closest('.rich-content')!.getBoundingClientRect();return line.height>0&&line.top>=bounds.top&&line.bottom<=bounds.bottom;})).toBe(true);
 await page.getByRole('button',{name:'Not içinde ara',exact:true}).click();await page.getByLabel('Not metninde ara',{exact:true}).fill('Ders');await page.getByLabel('Not metninde ara',{exact:true}).press('Escape');
 await expect(field).toBeFocused();await expect(page.locator('.mobile-writing')).toHaveCount(1);
 await page.setViewportSize({width:320,height:568});await resize(page,360);await expect.poll(()=>page.locator('.rich-content').evaluate(el=>el.clientHeight)).toBeGreaterThanOrEqual(100);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.getByRole('button',{name:'Tabloyu sil',exact:true}).click();await expect(field.locator('table')).toHaveCount(0);
 await page.getByRole('button',{name:'Yazmayı geri al',exact:true}).click();await expect(field.locator('table')).toHaveCount(1);await expect(field).toContainText('Son hücre');
 await expect(page.getByRole('status')).toContainText('Bu cihaza kaydedildi');const saved=await snapshot(page);
 await page.getByRole('button',{name:'Klavyeyi kapat',exact:true}).click();await resize(page,568);await expect(page.locator('.mobile-writing')).toHaveCount(0);
 await expect(page.getByRole('region',{name:'Not ekleri',exact:true})).toBeVisible();expect(await snapshot(page)).toBe(saved);
 await context.setOffline(false);await page.reload();await expect(field).toContainText('Son hücre');await expect(field.locator('tr')).toHaveCount(4);
});
