import {test,expect,type Page} from '@playwright/test';
const config={url:'http://127.0.0.1:8011',token:'defter-e2e-only-token'};
async function sync(page:Page){await page.evaluate(async c=>{const p='/src/sync.ts';await(await import(p)).syncOnce(c);},config);}

test('task list Enter, completion, offline sync, reload and backup preserve checkboxes',async({browser})=>{
 const a=await browser.newContext(),b=await browser.newContext();try{
  const A=await a.newPage(),B=await b.newPage();await A.goto('/');await B.goto('/');await A.locator('.new-note').click();await A.getByLabel('Not başlığı',{exact:true}).fill('Görev denemesi');
  await A.getByLabel('Yazı biçimi',{exact:true}).selectOption('tasks');const field=A.getByLabel('Not içeriği',{exact:true});await field.pressSequentially('Market');await field.press('Enter');await field.pressSequentially('Taslak');await field.press('Enter');await field.press('Enter');await field.pressSequentially('Açıklama');
  await expect(A.locator('.tiptap input[type=checkbox]')).toHaveCount(2);await expect(A.locator('.tiptap>p').last()).toHaveText('Açıklama');
  await A.getByRole('checkbox',{name:'Görev: Market',exact:true}).check();await expect(A.locator('li[data-checked=true]>div')).toHaveCSS('text-decoration-line','line-through');await expect(A.getByRole('status')).toContainText('Bu cihaza kaydedildi');await sync(A);await sync(B);
  await B.locator('.note-card').filter({hasText:'Görev denemesi'}).click();await expect(B.getByRole('checkbox',{name:'Görev: Market',exact:true})).toBeChecked();
  await b.setOffline(true);await B.getByRole('checkbox',{name:'Görev: Taslak',exact:true}).check();await expect(B.getByRole('status')).toContainText('Bu cihaza kaydedildi');await b.setOffline(false);await sync(B);await sync(A);await expect(A.getByRole('checkbox',{name:'Görev: Taslak',exact:true})).toBeChecked();
  await A.reload();await A.locator('.note-card').filter({hasText:'Görev denemesi'}).click();await expect(A.getByRole('checkbox',{name:'Görev: Taslak',exact:true})).toBeChecked();
  const result=await A.evaluate(async()=>{const d='/src/db.ts',p='/src/local-backup.ts';const {DefterDB}=await import(d);const {exportLocalBackup,inspectLocalBackup,importLocalCopies}=await import(p);const preview=await inspectLocalBackup(await exportLocalBackup());const target=new DefterDB('task-restore');try{await importLocalCopies(preview.candidates.filter((c:any)=>c.note.title==='Görev denemesi'),target);return (await target.notes.toCollection().first()).richText;}finally{await target.delete();}});
  expect(result.content[0].type).toBe('taskList');expect(result.content[0].content.every((n:any)=>n.attrs.checked)).toBe(true);
 }finally{await a.close();await b.close();}
});

test('mobile task selection and undo, normal text conversion and trash read-only',async({page})=>{
 await page.setViewportSize({width:390,height:844});await page.goto('/');await page.getByRole('button',{name:/İlk notunu yaz/}).click();await page.getByLabel('Not içeriği',{exact:true}).fill('Mobil görev');await page.getByLabel('Yazı biçimi',{exact:true}).selectOption('tasks');await page.getByRole('checkbox',{name:'Görev: Mobil görev',exact:true}).check();await page.getByRole('button',{name:'Yazmayı geri al',exact:true}).click();await expect(page.getByRole('checkbox',{name:'Görev: Mobil görev',exact:true})).not.toBeChecked();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.getByRole('button',{name:'Notu sil',exact:true}).click();await page.getByRole('button',{name:'Çöp kutusuna taşı',exact:true}).click();await expect(page.getByLabel('Not içeriği',{exact:true})).toHaveAttribute('aria-readonly','true');
 await page.locator('.tiptap input[type=checkbox]').evaluate((el:HTMLInputElement)=>el.click());await expect(page.getByRole('checkbox',{name:'Görev: Mobil görev',exact:true})).not.toBeChecked();
 await page.getByRole('button',{name:'Geri al',exact:true}).click();await page.getByLabel('Not içeriği',{exact:true}).click();await page.getByLabel('Yazı biçimi',{exact:true}).selectOption('p');await expect(page.locator('.tiptap input[type=checkbox]')).toHaveCount(0);await expect(page.locator('.tiptap')).toHaveText('Mobil görev');
});
