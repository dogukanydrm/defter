import {test,expect,type Page} from '@playwright/test';
test.beforeEach(async({page})=>{await page.addInitScript(()=>{if(!localStorage.getItem('defter-sidebar-sections'))localStorage.setItem('defter-sidebar-sections',JSON.stringify({version:2,inbox:true,tags:true,pinned:true,tasks:true}));});});
const config={url:'http://127.0.0.1:8011',token:'defter-e2e-only-token'};
async function sync(page:Page){await page.evaluate(async c=>{const p='/src/sync.ts';await(await import(p)).syncOnce(c);},config);}

test('tag suggestions click and keyboard reuse existing spelling offline without partial duplicates',async({page,context})=>{
 await page.goto('/');await page.locator('.new-note').click();await page.getByLabel('Etiket ekle',{exact:true}).fill('mühendislik');await page.getByLabel('Etiket ekle',{exact:true}).press('Enter');await expect(page.getByRole('status')).toContainText('Bu cihaza kaydedildi');
 await page.locator('.new-note').click();await expect(page.locator('.note-card')).toHaveCount(2);await expect(page.locator('.tag-chip')).toHaveCount(0);await context.setOffline(true);const input=page.getByLabel('Etiket ekle',{exact:true});await input.fill('müh');await page.getByRole('option',{name:'#mühendislik',exact:true}).click();await expect(page.locator('.tag-chip')).toHaveText('mühendislik');
 await input.fill('müh');await expect(page.getByRole('listbox',{name:'Etiket önerileri'})).toHaveCount(0);await input.fill('');await page.getByLabel('mühendislik etiketini kaldır',{exact:true}).click();
 await input.fill('müh');await input.press('ArrowDown');await input.press('Enter');await expect(page.locator('.tag-chip')).toHaveText('mühendislik');await expect(page.getByRole('status')).toContainText('Bu cihaza kaydedildi');await context.setOffline(false);
});

test('note links insert, sync offline, survive rename, navigate back and report deleted target',async({browser})=>{
 const a=await browser.newContext(),b=await browser.newContext();try{
  const A=await a.newPage(),B=await b.newPage();await A.goto('/');await B.goto('/');
  await A.locator('.new-note').click();await A.getByLabel('Not başlığı',{exact:true}).fill('Link target');await expect(A.getByRole('status')).toContainText('Bu cihaza kaydedildi');
  await A.locator('.new-note').click();await expect(A.getByLabel('Not başlığı',{exact:true})).toHaveValue('');await A.getByLabel('Not başlığı',{exact:true}).fill('Link source');await A.getByLabel('Not içeriği',{exact:true}).click();await a.setOffline(true);
  await A.getByLabel('Nota bağlantı ekle',{exact:true}).click();await A.getByRole('dialog',{name:'Nota bağlantı',exact:true}).getByRole('button',{name:'Link target',exact:true}).click();await expect(A.locator('.tiptap a.note-link')).toHaveText('Link target');await expect(A.getByRole('status')).toContainText('Bu cihaza kaydedildi');
  await a.setOffline(false);await sync(A);await sync(B);await B.locator('.note-card').filter({hasText:'Link source'}).click();await B.locator('.tiptap a.note-link').click();await expect(B.getByLabel('Not başlığı',{exact:true})).toHaveValue('Link target');
  await B.getByLabel('Not başlığı',{exact:true}).fill('Renamed target');await B.getByLabel('Önceki nota dön',{exact:true}).click();await expect(B.getByLabel('Not başlığı',{exact:true})).toHaveValue('Link source');await sync(B);await sync(A);
  await A.locator('.tiptap a.note-link').click();await expect(A.getByLabel('Not başlığı',{exact:true})).toHaveValue('Renamed target');await A.getByLabel('Önceki nota dön',{exact:true}).click();
  await A.evaluate(async()=>{const p='/src/db.ts';const {db,patchNote}=await import(p);const n=await db.notes.filter((n:any)=>n.title==='Renamed target').first();await patchNote(n.id,{deletedAt:Date.now()});});
  await A.locator('.tiptap a.note-link').click();await expect(A.getByRole('alert')).toContainText('Bağlantının hedefi');await expect(A.getByLabel('Not başlığı',{exact:true})).toHaveValue('Link source');
 }finally{await a.close();await b.close();}
});

test('groups reject folder parents; backup remaps groups, folders and links',async({page})=>{
 await page.goto('/');const result=await page.evaluate(async()=>{
  const d='/src/db.ts',f='/src/folder-tree.ts',b='/src/local-backup.ts';const {DefterDB,createNote,patchNote}=await import(d),{saveFolder,saveGroup,folderTree}=await import(f),{exportLocalBackup,inspectLocalBackup,importLocalCopies}=await import(b);
  const source=new DefterDB('org-source'),target=new DefterDB('org-target'),partial=new DefterDB('org-partial');
  try{
   const parent=await saveGroup(null,'Parent',source),child=await saveFolder(null,'Child',parent.id,true,source);let rejected=false;
   try{await saveFolder(child.id,'Child',child.id,false,source);}catch{rejected=true;}
   const legacy=[{...child,folderId:parent.id},{...child,id:crypto.randomUUID(),folderId:child.id}];const projected=folderTree(legacy),reverse=folderTree([...legacy].reverse());
   const n=await createNote(source,{title:'Target',folderId:child.id}),link=await createNote(source,{title:'Source'});
   await patchNote(link.id,{body:'Target',richText:{type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'Target',marks:[{type:'noteLink',attrs:{noteId:n.id}}]}]}]}},source);
   const preview=await inspectLocalBackup(await exportLocalBackup(source));await importLocalCopies(preview.candidates,target);const again=await importLocalCopies(preview.candidates,target);await importLocalCopies(preview.candidates.filter((c:any)=>c.note.title==='Source'),partial);
   const rows=await target.notes.toArray(),p=rows.find((n:any)=>n.title==='Parent'),c=rows.find((n:any)=>n.title==='Child'),t=rows.find((n:any)=>n.title==='Target'),s=rows.find((n:any)=>n.title==='Source'),single=await partial.notes.toCollection().first();
   return {rejected,cycle:JSON.stringify(projected)===JSON.stringify(reverse)&&projected.length===2&&projected.every((r:any)=>r.parentId===null),tree:p.kind==='group'&&c.kind==='folder'&&c.folderId===p.id&&t.folderId===c.id&&c.pinned,link:s.richText.content[0].content[0].marks[0].attrs.noteId===t.id&&t.id!==n.id,partial:single.body==='Target'&&!JSON.stringify(single.richText).includes('noteLink'),again};
  }finally{await source.delete();await target.delete();await partial.delete();}
 });expect(result).toEqual({rejected:true,cycle:true,tree:true,link:true,partial:true,again:{added:0,skipped:4}});
});

test('mobile selection link picker fits; remove link keeps text and invalid targets are rejected',async({page})=>{
 await page.setViewportSize({width:390,height:844});await page.goto('/');
 await page.evaluate(async()=>{const p='/src/db.ts';const {createNote,patchNote}=await import(p);const a=await createNote();await patchNote(a.id,{title:'Mobile target'});const b=await createNote();await patchNote(b.id,{title:'Mobile source',body:'Selected words'});});
 await page.locator('.note-card').filter({hasText:'Mobile source'}).click();const field=page.getByLabel('Not içeriği',{exact:true});await field.click();await field.press('ControlOrMeta+a');
 await page.getByLabel('Nota bağlantı ekle',{exact:true}).click();const dialog=page.getByRole('dialog',{name:'Nota bağlantı',exact:true});await expect(dialog).toBeVisible();expect(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);await page.screenshot({path:'test-results/organization-mobile-picker.png'});
 await dialog.getByRole('button',{name:'Mobile target',exact:true}).click();await expect(page.locator('.tiptap a.note-link')).toHaveText('Selected words');
 await field.press('ControlOrMeta+a');await page.getByLabel('Nota bağlantı ekle',{exact:true}).click();await page.getByRole('button',{name:'Seçili bağlantıyı kaldır',exact:true}).click();await expect(page.locator('.tiptap a')).toHaveCount(0);await expect(field).toHaveText('Selected words');
 const safe=await page.evaluate(async()=>{const p='/src/rich-text.ts';const {richTextIssue}=await import(p);return !!richTextIssue({type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'unsafe',marks:[{type:'noteLink',attrs:{noteId:'javascript:alert(1)'}}]}]}]});});expect(safe).toBe(true);
});
