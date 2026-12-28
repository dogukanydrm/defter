import {test,expect,type Page} from '@playwright/test';
const config={url:'http://127.0.0.1:8011',token:'defter-e2e-only-token'};
async function sync(p:Page){await p.evaluate(async c=>{const s='/src/sync.ts';await(await import(s)).syncOnce(c);},config);}
async function seed(p:Page){
 await p.goto('/');return p.evaluate(async()=>{
  const d='/src/db.ts';const {createNote,patchNote}=await import(d);const n=await createNote();
  const item={type:'taskItem',attrs:{checked:false,taskId:crypto.randomUUID(),dueAt:1900000000000,remindAt:1899999100000,repeat:'daily'},content:[{type:'paragraph',content:[{type:'text',text:'Read'}]}]};
  await patchNote(n.id,{title:'Recurring '+n.id,body:'Read',richText:{type:'doc',content:[{type:'taskList',content:[item]}]}});return n.id;
 });
}
async function attrs(p:Page,id:string){return p.evaluate(async id=>{const d='/src/db.ts';return (await(await import(d)).db.notes.get(id)).richText.content[0].content[0].attrs;},id);}
async function toggle(p:Page,id:string){await p.evaluate(async id=>{const d='/src/db.ts',t='/src/tasks.ts';const {db}=await import(d);const {collectTasks,setTaskChecked}=await import(t);await setTaskChecked(collectTasks([await db.notes.get(id)])[0],true);},id);}

test('same offline occurrence on two clients advances once, repeat and backup remain stable',async({page,context,browser})=>{
 const id=await seed(page);await sync(page);const other=await browser.newContext();try{const b=await other.newPage();await b.goto('/');await sync(b);const original=await attrs(page,id);await context.setOffline(true);await other.setOffline(true);await toggle(page,id);await toggle(b,id);expect(await attrs(page,id)).toEqual({...original,dueAt:original.dueAt+86400000,remindAt:original.remindAt+86400000});await context.setOffline(false);await other.setOffline(false);await sync(page);await sync(b);await sync(page);expect(await attrs(b,id)).toEqual(await attrs(page,id));expect((await attrs(page,id)).dueAt).toBe(original.dueAt+86400000);
 const report=await page.evaluate(async id=>{const d='/src/db.ts',l='/src/local-backup.ts';const {DefterDB}=await import(d);const {exportLocalBackup,inspectLocalBackup,importLocalCopies}=await import(l);const f=await exportLocalBackup();const t=new DefterDB('repeat-restore');try{const preview=await inspectLocalBackup(f);await importLocalCopies(preview.candidates.filter((c:any)=>c.note.id===id&&c.note.richText.content[0].content[0].attrs.dueAt===1900086400000),t);return {version:JSON.parse(await f.text()).data.version,attrs:(await t.notes.toCollection().first()).richText.content[0].content[0].attrs};}finally{await t.delete();}},id);expect(report.version).toBeGreaterThanOrEqual(9);expect(report.attrs).toEqual(await attrs(page,id));
 }finally{await other.close();}
});

test('editor completion and undo, weekly dialog and clear preserve repeat semantics',async({page})=>{
 const id=await seed(page);await page.locator('.note-card').filter({hasText:'Recurring '+id}).click();const original=await attrs(page,id);const checkbox=page.getByRole('checkbox',{name:'Görev: Read',exact:true});await expect(checkbox).toBeVisible();await checkbox.click();await expect.poll(async()=>(await attrs(page,id)).dueAt).toBe(original.dueAt+86400000);await expect(checkbox).not.toBeChecked();await page.getByRole('button',{name:'Yazmayı geri al',exact:true}).click();await expect.poll(async()=>(await attrs(page,id)).dueAt).toBe(original.dueAt);
 await page.getByRole('navigation',{name:'Not görünümleri'}).getByRole('button',{name:/Yapılacaklar/}).click();const group=page.getByRole('region',{name:'Recurring '+id+' görevleri',exact:true});await group.getByRole('button',{name:'Read görevini planla',exact:true}).click();await page.getByLabel('Görev tekrarı',{exact:true}).selectOption('weekly');await page.getByRole('dialog',{name:'Görevi planla'}).getByRole('button',{name:'Kaydet',exact:true}).click();const weekly=await attrs(page,id);await group.getByRole('checkbox').click();await expect.poll(async()=>(await attrs(page,id)).dueAt).toBe(weekly.dueAt+604800000);await group.getByRole('button',{name:'Read görevini planla',exact:true}).click();await page.getByRole('button',{name:'Planı kaldır',exact:true}).click();expect((await attrs(page,id)).repeat).toBeNull();await group.getByRole('checkbox').click();await expect.poll(async()=>(await attrs(page,id)).checked).toBe(true);
});

 test('mobile tap, reload and task split do not duplicate recurrence',async({browser})=>{
 const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true});try{
 const p=await context.newPage(),id=await seed(p);await p.locator('.note-card').filter({hasText:'Recurring '+id}).click();await p.getByRole('checkbox',{name:'Görev: Read',exact:true}).tap();await expect.poll(async()=>(await attrs(p,id)).dueAt).toBe(1900086400000);await p.reload();await expect(p.getByRole('checkbox',{name:'Görev: Read',exact:true})).not.toBeChecked();
 const editor=p.getByLabel('Not içeriği',{exact:true});await editor.evaluate(root=>{const text=root.querySelector('p')!.firstChild!;const r=document.createRange();r.setStart(text,text.textContent!.length);r.collapse(true);const s=getSelection()!;s.removeAllRanges();s.addRange(r);(root as HTMLElement).focus();});await editor.press('Enter');await editor.pressSequentially('Other');await expect(p.getByRole('status')).toContainText('Bu cihaza kaydedildi');
 const items=await p.evaluate(async id=>{const d='/src/db.ts';return (await(await import(d)).db.notes.get(id)).richText.content[0].content.map((x:any)=>x.attrs);},id);expect(items).toHaveLength(2);expect(items[0].repeat).toBe('daily');expect(items[1].repeat).toBeNull();expect(items[1].taskId).toBeNull();expect(items[1].dueAt).toBeNull();
 const checkbox=p.getByRole('checkbox',{name:'Görev: Read',exact:true});await checkbox.focus();await checkbox.press('Space');await expect.poll(async()=>(await attrs(p,id)).dueAt).toBe(1900172800000);
 }finally{await context.close();}
 });

test('repeat validation rejects coerced values and requires a date',async({page})=>{
 await page.goto('/');const result=await page.evaluate(async()=>{const r='/src/rich-text.ts';const {richTextIssue}=await import(r);const attrs={checked:false,taskId:crypto.randomUUID(),dueAt:1900000000000,remindAt:null};const issue=(a:any)=>!!richTextIssue({type:'doc',content:[{type:'taskList',content:[{type:'taskItem',attrs:a,content:[{type:'paragraph'}]}]}]});return {invalid:[['daily'],{},true,'monthly'].every(repeat=>issue({...attrs,repeat})),missing:issue({...attrs,repeat:'daily',dueAt:null}),valid:!issue({...attrs,repeat:'weekly'})};});expect(result).toEqual({invalid:true,missing:true,valid:true});
});
