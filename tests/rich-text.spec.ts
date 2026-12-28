import {inlineTools} from './helpers/format';
import {test,expect,type Page} from '@playwright/test';
const config={url:'http://127.0.0.1:8011',token:'defter-e2e-only-token'};
async function sync(page:Page){await page.evaluate(async c=>{const p='/src/sync.ts';await(await import(p)).syncOnce(c);},config);}
async function selectText(page:Page){const field=page.getByRole('textbox',{name:'Not içeriği',exact:true});await field.click();await field.press('ControlOrMeta+a');}

test('code lines convert to one block; Enter, blank lines and paste stay inside',async({page})=>{
 await page.goto('/');await page.locator('.new-note').click();const field=page.getByLabel('Not içeriği',{exact:true});
 await field.fill('first\nsecond\nthird');await selectText(page);await page.getByLabel('Yazı biçimi',{exact:true}).selectOption('code');
 await expect(page.locator('.tiptap pre')).toHaveCount(1);await expect(page.locator('.tiptap pre')).toHaveText('first\nsecond\nthird');
 await field.press('ControlOrMeta+End');await field.press('Enter');await field.press('Enter');await field.press('Enter');await field.pressSequentially('fourth');
 await expect(page.locator('.tiptap pre')).toHaveCount(1);
 await field.evaluate(el=>{const data=new DataTransfer();data.setData('text/plain','\nfifth\nsixth');el.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:data}));});
 await expect(page.locator('.tiptap pre')).toHaveText('first\nsecond\nthird\n\n\nfourth\nfifth\nsixth');
 await expect(page.getByRole('status')).toContainText('Bu cihaza kaydedildi');
 const result=await page.evaluate(async()=>{const p='/src/db.ts';const rows=await (await import(p)).db.notes.toArray();return rows[0].richText.content;});expect(result).toHaveLength(1);
});

test('empty heading stays editable and can sync before text is entered',async({page})=>{
 await page.goto('/');await page.locator('.new-note').click();
 await page.getByLabel('Yazı biçimi',{exact:true}).selectOption('h2');
 await expect(page.getByRole('textbox',{name:'Not içeriği',exact:true})).toBeEditable();
 await expect(page.getByRole('status')).toContainText('Bu cihaza kaydedildi');await sync(page);
 await page.getByRole('textbox',{name:'Not içeriği',exact:true}).fill('Yeni başlık');
 await expect(page.locator('.tiptap h2')).toHaveText('Yeni başlık');
});

test('rich formatting persists, syncs, survives offline/reload and restores from backup',async({browser})=>{
 const a=await browser.newContext(),b=await browser.newContext();
 try{
  const A=await a.newPage(),B=await b.newPage();await A.goto('/');await B.goto('/');await A.locator('.new-note').click();await A.getByLabel('Not başlığı',{exact:true}).fill('Biçimli test');await A.getByRole('textbox',{name:'Not içeriği',exact:true}).fill('Biçimli sözcükler');
  await selectText(A);await A.getByRole('button',{name:'Kalın',exact:true}).click();await inlineTools(A);await A.getByRole('button',{name:'İtalik',exact:true}).click();await inlineTools(A);await A.getByRole('button',{name:'Altı çizili',exact:true}).click();await inlineTools(A);await A.getByLabel('Yazı rengi',{exact:true}).selectOption('var(--ink-blue)');await inlineTools(A);await A.getByLabel('Fosfor rengi',{exact:true}).selectOption('var(--mark-yellow)');await A.getByLabel('Yazı biçimi',{exact:true}).selectOption('h2');
  await expect(A.locator('.tiptap h2 strong')).toContainText('Biçimli sözcükler');await expect(A.locator('.tiptap mark')).toHaveAttribute('data-color','var(--mark-yellow)');await expect(A.getByRole('status')).toContainText('Bu cihaza kaydedildi');await sync(A);await sync(B);
  await B.locator('.note-card').filter({hasText:'Biçimli test'}).click();await expect(B.locator('.tiptap h2 strong')).toContainText('Biçimli sözcükler');await expect(B.locator('.tiptap u')).toContainText('Biçimli sözcükler');
  await b.setOffline(true);await selectText(B);await inlineTools(B);await B.getByLabel('Fosfor rengi',{exact:true}).selectOption('var(--mark-pink)');await expect(B.getByRole('status')).toContainText('Bu cihaza kaydedildi');await b.setOffline(false);await sync(B);await sync(A);await expect(A.locator('.tiptap mark')).toHaveAttribute('data-color','var(--mark-pink)');
  await A.reload();await A.locator('.note-card').filter({hasText:'Biçimli test'}).click();await expect(A.locator('.tiptap mark')).toHaveAttribute('data-color','var(--mark-pink)');
  const result=await A.evaluate(async()=>{const d='/src/db.ts',b='/src/local-backup.ts';const {db,DefterDB}=await import(d),{exportLocalBackup,inspectLocalBackup,importLocalCopies}=await import(b);const preview=await inspectLocalBackup(await exportLocalBackup());const selected=preview.candidates.filter((c:any)=>c.note.title==='Biçimli test');const target=new DefterDB('rich-restore');try{await importLocalCopies(selected,target);const note=await target.notes.toCollection().first();return {body:note.body,rich:note.richText};}finally{await target.delete();}});
  expect(result.body).toBe('Biçimli sözcükler');expect(JSON.stringify(result.rich)).toContain('var(--mark-pink)');
 }finally{await a.close();await b.close();}
});

test('old plain text is not rewritten on open; quote/code/undo and safe paste',async({page})=>{
 await page.goto('/');const id=await page.evaluate(async()=>{const d='/src/db.ts';const {createNote,patchNote}=await import(d);const n=await createNote();await patchNote(n.id,{title:'Eski not',body:'<script>literal</script>\n\nson satır'});return n.id;});
 await page.locator('.note-card').filter({hasText:'Eski not'}).click();await expect(page.locator('.tiptap')).toContainText('<script>literal</script>');expect(await page.locator('.tiptap script').count()).toBe(0);
 expect(await page.evaluate(async id=>{const d='/src/db.ts';return (await (await import(d)).db.notes.get(id)).richText??null;},id)).toBeNull();
 await selectText(page);await page.getByLabel('Yazı biçimi',{exact:true}).selectOption('quote');await expect(page.locator('.tiptap blockquote')).toBeVisible();await page.getByRole('button',{name:'Yazmayı geri al',exact:true}).click();await expect(page.locator('.tiptap blockquote')).toHaveCount(0);
 await selectText(page);await page.getByLabel('Yazı biçimi',{exact:true}).selectOption('code');await expect(page.locator('.tiptap pre code').first()).toBeVisible();await selectText(page);await inlineTools(page);await page.getByRole('button',{name:'Yazı biçimini temizle',exact:true}).click();await expect(page.locator('.tiptap pre')).toHaveCount(0);
 await page.getByRole('textbox',{name:'Not içeriği',exact:true}).fill('Güvenli ');
 await page.getByRole('textbox',{name:'Not içeriği',exact:true}).press('End');await page.locator('.tiptap').evaluate(el=>{const data=new DataTransfer();data.setData('text/plain','yapıştırma');data.setData('text/html','<img src="https://example.invalid/pixel" onerror="window.injected=true"><b>yapıştırma</b>');el.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:data}));});
 await expect(page.locator('.tiptap')).toContainText('yapıştırma');expect(await page.locator('.tiptap img').count()).toBe(0);expect(await page.evaluate(()=>!!(window as any).injected)).toBe(false);
});

test('mobile theme and rich selection controls fit; color reset and normal weight',async({page})=>{
 await page.setViewportSize({width:390,height:844});await page.goto('/');await page.getByRole('button',{name:'İlk notunu yaz',exact:false}).click();await page.getByRole('textbox',{name:'Not içeriği',exact:true}).fill('Mobil biçim');await selectText(page);await page.getByRole('button',{name:'Kalın',exact:true}).click();await expect(page.locator('.tiptap strong')).toHaveText('Mobil biçim');await page.getByRole('button',{name:'Kalın',exact:true}).click();await expect(page.locator('.tiptap strong')).toHaveCount(0);await inlineTools(page);await page.getByLabel('Fosfor rengi',{exact:true}).selectOption('var(--mark-green)');await expect(page.locator('.tiptap mark')).toHaveCount(1);await inlineTools(page);await page.getByLabel('Fosfor rengi',{exact:true}).selectOption('');await expect(page.locator('.tiptap mark')).toHaveCount(0);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
