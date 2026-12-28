import {previewPdf} from './helpers/pdf';
import {test,expect,type Page} from '@playwright/test';
const config={url:'http://127.0.0.1:8011',token:'defter-e2e-only-token'};
async function sync(p:Page){await p.evaluate(async c=>{const s='/src/sync.ts',a='/src/attachments.ts';await(await import(s)).syncOnce(c);await(await import(a)).syncAttachments(c);},config);}
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAADAAAAAwCAIAAADYYG7QAAAAQ0lEQVR4nO3OMQ0AIBAAsfeHA0Tgf8QFx9CkAjrr7K9MPhASEhKqB0JCQkL1QEhISKgeCAkJCdUDISEhoXogJCT02AXP7auIAyhBDgAAAABJRU5ErkJggg==','base64');
test('offline attachment creation, two clients, lost upload reply, downloads and tombstones',async({page,browser,context})=>{
 await page.goto('/');await page.locator('.new-note').click();const title='Files '+Date.now();await page.getByLabel('Not başlığı',{exact:true}).fill(title);await page.getByLabel('Not içeriği',{exact:true}).fill('With files');await context.setOffline(true);await page.getByLabel('Dosya ekle').setInputFiles({name:'photo.png',mimeType:'image/png',buffer:png});await expect(page.getByRole('region',{name:'Not ekleri'})).toContainText('photo.png');await context.setOffline(false);
 let dropped=false;await page.route('**/api/v1/attachments/*',async route=>{if(route.request().method()==='PUT'&&!dropped){dropped=true;await route.fetch();await route.abort();}else await route.continue();});await expect(sync(page)).rejects.toThrow();await page.unroute('**/api/v1/attachments/*');await sync(page);await expect(page.getByRole('region',{name:'Not ekleri'})).toContainText('Çevrimdışı hazır');
 const other=await browser.newContext();try{const b=await other.newPage();await b.goto('/');await sync(b);await b.locator('.note-card').filter({hasText:title}).click();await expect(b.getByAltText('photo.png')).toBeVisible();expect(await b.getByAltText('photo.png').evaluate((img:HTMLImageElement)=>img.naturalWidth)).toBe(48);await other.setOffline(true);await expect(b.getByLabel('photo.png indir')).toHaveAttribute('href',/^blob:/);await b.getByLabel('photo.png ekini kaldır').click();await b.getByRole('button',{name:'Eki kalıcı kaldır',exact:true}).click();await other.setOffline(false);await sync(b);await sync(page);await expect(page.getByAltText('photo.png')).toHaveCount(0);}finally{await other.close();}
});
test('local attachment backup restores fresh IDs and bytes; invalid files rejected without mutation',async({page})=>{
 await page.goto('/');await page.evaluate(async()=>{
 const dp='/src/db.ts',ap='/src/attachments.ts',bp='/src/local-backup.ts';const {DefterDB,createNote}=await import(dp);const {addAttachment}=await import(ap);const {exportLocalBackup,inspectLocalBackup,importLocalCopies}=await import(bp);const a=new DefterDB('files-export'),b=new DefterDB('files-import');try{
 const n=await createNote(a);const file=new File(['%PDF-1.7\nexample'],'example.pdf');const original=await addAttachment(n.id,file,a);const preview=await inspectLocalBackup(await exportLocalBackup(a));await importLocalCopies(preview.candidates,b);const restored=await b.attachments.toArray();if(restored.length!==1||restored[0].id===original.id||restored[0].noteId===n.id||await restored[0].blob.text()!==await file.text())throw Error('Attachment recovery failed');await importLocalCopies(preview.candidates,b);if(await b.attachments.count()!==1)throw Error('Duplicate copy');let failed=false;try{await addAttachment(n.id,new File(['<svg/>'],'bad.svg'),a);}catch{failed=true;}if(!failed||await a.attachments.count()!==1)throw Error('Invalid file accepted');
 }finally{await a.delete();await b.delete();}
 });
});

test('interrupted download resumes from durable metadata and note purge erases cached bytes',async({page,browser})=>{
 await page.goto('/');const id=await page.evaluate(async()=>{const d='/src/db.ts',a='/src/attachments.ts';const {createNote,patchNote}=await import(d);const n=await createNote();await patchNote(n.id,{title:'Download retry '+n.id});await(await import(a)).addAttachment(n.id,new File(['%PDF-1.7\nretry'],'retry.pdf'));return n.id;});await sync(page);
 const context=await browser.newContext();try{const b=await context.newPage();await b.goto('/');await b.route('**/attachments/*/content',route=>route.abort());await expect(sync(b)).rejects.toThrow();expect(await b.evaluate(async id=>{const d='/src/db.ts';const {db}=await import(d);const files=await db.attachments.where('noteId').equals(id).toArray();return files.length===1&&!files[0].blob&&!!await db.metadata.get('attachmentCursor');},id)).toBe(true);await b.unroute('**/attachments/*/content');await sync(b);expect(await b.evaluate(async id=>{const d='/src/db.ts';return !!(await(await import(d)).db.attachments.where('noteId').equals(id).first())?.blob;},id)).toBe(true);
 await page.evaluate(async({id,config})=>{const d='/src/db.ts',s='/src/sync.ts';await(await import(d)).patchNote(id,{deletedAt:Date.now()});await(await import(s)).syncOnce(config);await(await import(s)).permanentlyDelete(id,config);},{id,config});await sync(b);expect(await b.evaluate(async id=>{const d='/src/db.ts';return(await import(d)).db.attachments.where('noteId').equals(id).count();},id)).toBe(0);
 }finally{await context.close();}
});

test('full image and PDF pages render from local bytes offline on mobile; broken PDF remains downloadable',async({page,context,browser})=>{
 await page.goto('/');await page.locator('.new-note').click();const title='Preview '+Date.now();await page.getByLabel('Not başlığı',{exact:true}).fill(title);await page.getByLabel('Not içeriği',{exact:true}).fill('Preview body');
 await page.getByLabel('Dosya ekle').setInputFiles({name:'pages.pdf',mimeType:'application/pdf',buffer:previewPdf()});const canvas=page.getByRole('img',{name:'pages.pdf, sayfa 1',exact:true});await expect(canvas).toBeVisible();
 expect(await canvas.evaluate((el:HTMLCanvasElement)=>Array.from(el.getContext('2d')!.getImageData(el.width/2,el.height/2,1,1).data))).toEqual([255,0,0,255]);
 await context.setOffline(true);await page.getByLabel('Sonraki PDF sayfası').click();const second=page.getByRole('img',{name:'pages.pdf, sayfa 2',exact:true});await expect(second).toBeVisible();expect(await second.evaluate((el:HTMLCanvasElement)=>Array.from(el.getContext('2d')!.getImageData(el.width/2,el.height/2,1,1).data))).toEqual([0,0,255,255]);
 await page.getByLabel('Dosya ekle').setInputFiles({name:'large.png',mimeType:'image/png',buffer:png});await page.setViewportSize({width:390,height:844});const photo=page.getByAltText('large.png');await expect(photo).toBeVisible();expect((await photo.boundingBox())!.width).toBeGreaterThan(200);
 await context.setOffline(false);await sync(page);const other=await browser.newContext({viewport:{width:390,height:844}});try{const b=await other.newPage();await b.goto('/');await sync(b);await b.locator('.note-card').filter({hasText:title}).click();await expect(b.getByRole('img',{name:'pages.pdf, sayfa 1',exact:true})).toBeVisible();await other.setOffline(true);await b.getByLabel('Sonraki PDF sayfası').click();await expect(b.getByRole('img',{name:'pages.pdf, sayfa 2',exact:true})).toBeVisible();}finally{await other.close();}
 await page.getByLabel('Dosya ekle').setInputFiles({name:'broken.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.7\nbroken')});await expect(page.getByText('PDF önizlemesi açılamadı. Dosyayı indirerek açabilirsin.')).toBeVisible();await expect(page.getByLabel('broken.pdf indir')).toHaveAttribute('href',/^blob:/);
});


test('multiple uploads accept over 5 MB and reject an oversized batch atomically',async({page})=>{
 await page.goto('/');await page.locator('.new-note').click();
 const large=Buffer.concat([Buffer.from('%PDF-1.7\n'),Buffer.alloc(6*1024*1024)]);
 await page.getByLabel('Dosya ekle',{exact:true}).setInputFiles([{name:'large.pdf',mimeType:'application/pdf',buffer:large},{name:'small.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.7\nsmall')}]);
 await expect(page.getByRole('region',{name:'Not ekleri'})).toContainText('2 ek');
 await page.evaluate(async()=>{const p='/src/attachments.ts',d='/src/db.ts';const {addAttachments,FILE_LIMIT}=await import(p);const {db}=await import(d);const n=(await db.notes.toArray()).find((n:any)=>n.kind==='note');const before=await db.attachments.count();let rejected=false;try{await addAttachments(n.id,[new File(['%PDF-1.7\nsmall'],'ok.pdf'),new File([new Uint8Array(FILE_LIMIT+1)],'huge.pdf')]);}catch{rejected=true;}if(!rejected||await db.attachments.count()!==before)throw Error('Batch was not atomic');});
});
