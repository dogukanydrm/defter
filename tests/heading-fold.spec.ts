import {test,expect,type Page} from '@playwright/test';
async function seed(page:Page){await page.goto('/');await page.evaluate(async()=>{
const d='/src/db.ts',r='/src/rich-text.ts';const {db,createNote,patchNote}=await import(d);const {plainText}=await import(r);
const text=(type:string,text:string,level?:number)=>({type,...(level?{attrs:{level}}:{}),content:[{type:'text',text}]});
const richText={type:'doc',content:[text('heading','Alpha',1),text('paragraph','First secret'),text('heading','Child',2),text('paragraph','Nested secret'),text('heading','Omega',1),text('paragraph','Last visible')]};
const n=await createNote(db);await patchNote(n.id,{title:'Folding fixture',body:plainText(richText),richText},db);
});await page.locator('.note-card').filter({hasText:'Folding fixture'}).click();await expect(page.locator('.heading-fold-toggle')).toHaveCount(3);}
async function snapshot(page:Page){return page.evaluate(async()=>{const p='/src/db.ts';const {db}=await import(p);return JSON.stringify({notes:await db.notes.toArray(),queue:await db.outbox.toArray()});});}
test('nested folds are view-only, search reveals ancestors and reload preserves all text',async({page})=>{
 await seed(page);const before=await snapshot(page);
 await page.getByRole('button',{name:'Child: bölümü katla',exact:true}).click();await expect(page.locator('.tiptap p').filter({hasText:'Nested secret'})).toBeHidden();
 await page.getByRole('button',{name:'Alpha: bölümü katla',exact:true}).click();await expect(page.locator('.tiptap h2')).toBeHidden();await expect(page.locator('.tiptap p').filter({hasText:'Last visible'})).toBeVisible();expect(await snapshot(page)).toBe(before);
 await page.getByRole('button',{name:'Not içinde ara',exact:true}).click();await page.getByLabel('Not metninde ara').fill('Nested secret');await expect(page.locator('.find-hit-active')).toBeVisible();await expect(page.getByRole('button',{name:'Alpha: bölümü katla',exact:true})).toBeVisible();expect(await snapshot(page)).toBe(before);
 await page.reload();await expect(page.locator('.tiptap p').filter({hasText:'First secret'})).toBeVisible();await expect(page.locator('.tiptap p').filter({hasText:'Nested secret'})).toBeVisible();
});
test('keyboard collapse, mobile size and delete guard do not discard hidden content',async({page})=>{
 await seed(page);await page.setViewportSize({width:390,height:844});const button=page.getByRole('button',{name:'Alpha: bölümü katla',exact:true});expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);await button.focus();await page.keyboard.press('Enter');await expect(page.locator('.tiptap p').filter({hasText:'First secret'})).toBeHidden();
 await page.locator('.tiptap h1').last().click();await page.keyboard.press('Home');await page.keyboard.press('Backspace');await expect(page.locator('.tiptap p').filter({hasText:'First secret'})).toBeVisible();await expect(page.locator('.tiptap h1').last()).toContainText('Omega');await page.screenshot({path:'test-results/folding-mobile.png'});
});

test('incoming content updates reopen folded sections without losing changes; trash remains read-only',async({page})=>{
 await seed(page);await page.getByRole('button',{name:'Alpha: bölümü katla',exact:true}).click();
 await page.evaluate(async()=>{const d='/src/db.ts',r='/src/rich-text.ts';const {db,patchNote}=await import(d);const {plainText}=await import(r);const n=(await db.notes.toArray()).find((n:any)=>n.title==='Folding fixture');const richText=structuredClone(n.richText);richText.content[1].content[0].text='Updated from sync';await patchNote(n.id,{richText,body:plainText(richText)},db);});
 await expect(page.locator('.tiptap p').filter({hasText:'Updated from sync'})).toBeVisible();
 await page.getByRole('button',{name:'Notu sil',exact:true}).click();await page.getByRole('button',{name:'Çöp kutusuna taşı',exact:true}).click();await expect(page.getByLabel('Not içeriği',{exact:true})).toHaveAttribute('aria-readonly','true');const before=await snapshot(page);
 await page.getByRole('button',{name:'Alpha: bölümü katla',exact:true}).click();await expect(page.locator('.tiptap p').filter({hasText:'Updated from sync'})).toBeHidden();await page.getByRole('button',{name:'Alpha: bölümü aç',exact:true}).click();await expect(page.locator('.tiptap p').filter({hasText:'Updated from sync'})).toBeVisible();expect(await snapshot(page)).toBe(before);
});


test('explicit section exit survives save, reload and undo without another heading',async({page})=>{
 await seed(page);
 const outside=page.locator('.tiptap p').filter({hasText:'Nested secret'});
 await outside.click();await page.getByLabel('Yazı biçimi',{exact:true}).selectOption('sectionEnd');
 await expect(outside).toHaveAttribute('data-section-start','true');
 await page.getByRole('button',{name:'Yazmayı geri al',exact:true}).click();await expect(outside).not.toHaveAttribute('data-section-start','true');
 await page.getByRole('button',{name:'Yazmayı yinele',exact:true}).click();await expect(outside).toHaveAttribute('data-section-start','true');
 await page.getByRole('button',{name:'Alpha: bölümü katla',exact:true}).click();
 await expect(page.locator('.tiptap p').filter({hasText:'First secret'})).toBeHidden();await expect(outside).toBeVisible();
 await expect(page.getByRole('status')).toContainText('Bu cihaza kaydedildi');await page.reload();
 await expect(page.locator('.tiptap p').filter({hasText:'Nested secret'})).toHaveAttribute('data-section-start','true');
 await page.getByRole('button',{name:'Alpha: bölümü katla',exact:true}).click();await expect(page.locator('.tiptap p').filter({hasText:'Nested secret'})).toBeVisible();
});


test('section boundaries sync to another client and survive local backup copies',async({page,browser})=>{
 await seed(page);await page.locator('.tiptap p').filter({hasText:'Nested secret'}).click();await page.getByLabel('Yazı biçimi',{exact:true}).selectOption('sectionEnd');await expect(page.getByRole('status')).toContainText('Bu cihaza kaydedildi');
 const config={url:'http://127.0.0.1:8011',token:'defter-e2e-only-token'};
 const id=await page.evaluate(async config=>{const d='/src/db.ts',s='/src/sync.ts',b='/src/local-backup.ts';const {db}=await import(d);const n=(await db.notes.toArray()).find((n:any)=>n.title==='Folding fixture');await(await import(s)).syncOnce(config);const {exportLocalBackup,inspectLocalBackup}=await import(b);const preview=await inspectLocalBackup(await exportLocalBackup());if(!preview.candidates.some((c:any)=>JSON.stringify(c.note.richText).includes('"sectionStart":true')))throw Error('Boundary missing from backup');return n.id;},config);
 const other=await browser.newContext();try{const b=await other.newPage();await b.goto('/');expect(await b.evaluate(async({config,id})=>{const d='/src/db.ts',s='/src/sync.ts';await(await import(s)).syncOnce(config);const n=await(await import(d)).db.notes.get(id);return n.richText.content[3].attrs.sectionStart;},{config,id})).toBe(true);}finally{await other.close();}
});


test('section exit after selecting a whole document preserves every block',async({page})=>{
 await seed(page);const editor=page.getByLabel('Not içeriği',{exact:true});await editor.focus();await editor.press('ControlOrMeta+a');await page.getByLabel('Yazı biçimi',{exact:true}).selectOption('sectionEnd');
 await expect(editor).toContainText('First secret');await expect(editor).toContainText('Nested secret');await expect(editor).toContainText('Last visible');await expect(editor.locator('p[data-section-start="true"]')).not.toHaveCount(0);await expect(page.getByRole('status')).toContainText('Bu cihaza kaydedildi');
});
