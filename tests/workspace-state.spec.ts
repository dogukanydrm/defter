import {test,expect,type Page} from '@playwright/test';
const field=(p:Page)=>p.getByLabel('Not içeriği',{exact:true});
async function snapshot(p:Page){return p.evaluate(async()=>{const path='/src/db.ts';const {db}=await import(path);return JSON.stringify([await db.notes.toArray(),await db.outbox.toArray()]);});}
const scroll=(p:Page,value:number)=>p.locator('.rich-content').evaluate((el,y)=>{el.scrollTop=y;},value);
const top=(p:Page)=>p.locator('.rich-content').evaluate(el=>el.scrollTop);

test('last note, per-note scroll and collapsed groups survive reload without note mutations',async({page})=>{
 await page.goto('/');await page.getByLabel('Klasör grubu oluştur',{exact:true}).click();await page.getByLabel('Grup adı',{exact:true}).fill('Okul');await page.getByRole('button',{name:'Oluştur',exact:true}).click();await page.locator('.group-toggle').click();
 await page.locator('.new-note').click();await page.getByLabel('Not başlığı',{exact:true}).fill('Uzun not');await field(page).fill(Array.from({length:100},(_,i)=>`Satır ${i}`).join('\n'));await expect(page.getByRole('status')).toContainText('Bu cihaza kaydedildi');await page.getByLabel('Not başlığı',{exact:true}).focus();await scroll(page,700);await expect.poll(()=>top(page)).toBe(700);
 await page.locator('.new-note').click();await expect(page.getByLabel('Not başlığı',{exact:true})).toHaveValue('');await page.getByLabel('Not başlığı',{exact:true}).fill('Diğer not');await field(page).fill('İkinci sayfa');await expect(page.getByRole('status')).toContainText('Bu cihaza kaydedildi');await page.locator('.note-card').filter({hasText:'Uzun not'}).click();await expect.poll(()=>top(page)).toBe(700);
 const before=await snapshot(page);await page.reload();await expect(page.getByLabel('Not başlığı',{exact:true})).toHaveValue('Uzun not');await expect.poll(()=>top(page)).toBe(700);await expect(page.locator('.group-toggle')).toHaveAttribute('aria-expanded','false');expect(await snapshot(page)).toBe(before);await expect(field(page)).not.toBeFocused();
 await page.locator('.nav-item').filter({hasText:'Tüm notlar'}).click();await page.reload();await expect(page.locator('.note-card')).toHaveCount(2);await expect(field(page)).toHaveCount(0);
});

test('deleted, missing and container selections are ignored; malformed preferences cannot break opening',async({page})=>{
 await page.goto('/');const ids=await page.evaluate(async()=>{const path='/src/db.ts';const {createNote,patchNote}=await import(path);const n=await createNote();await patchNote(n.id,{title:'Silinmiş',deletedAt:Date.now()});const f=await createNote(undefined,{kind:'folder',title:'Klasör'});return [n.id,f.id,'missing-note'];});
 for(const id of ids){await page.evaluate(id=>localStorage.setItem('defter-workspace-v1',JSON.stringify({selected:id})),id);await page.reload();await expect(page.locator('.folder-row')).toHaveCount(1);await expect(field(page)).toHaveCount(0);}
 await page.evaluate(()=>localStorage.setItem('defter-workspace-v1','{broken'));await page.reload();await page.locator('.new-note').click();await field(page).fill('Korunan metin');await expect(page.getByRole('status')).toContainText('Bu cihaza kaydedildi');
});

test('mobile short viewport restores paper scroll and list back clears the remembered selection',async({page})=>{
 await page.setViewportSize({width:390,height:640});await page.goto('/');await page.getByRole('button',{name:/İlk notunu yaz/}).click();await page.getByLabel('Not başlığı',{exact:true}).fill('Mobil not');await field(page).fill(Array.from({length:70},(_,i)=>`Mobil satır ${i}`).join('\n'));await expect(page.getByRole('status')).toContainText('Bu cihaza kaydedildi');await page.getByLabel('Not başlığı',{exact:true}).focus();await page.locator('.paper').evaluate(el=>{el.scrollTop=500;});await expect.poll(()=>page.locator('.paper').evaluate(el=>el.scrollTop)).toBe(500);await page.reload();await expect(page.getByLabel('Not başlığı',{exact:true})).toHaveValue('Mobil not');await expect.poll(()=>page.locator('.paper').evaluate(el=>el.scrollTop)).toBe(500);
 await page.getByLabel('Not listesine dön',{exact:true}).click();await page.reload();await expect(page.locator('.note-card')).toBeVisible();await expect(field(page)).toHaveCount(0);
});

test('unavailable preference storage does not block local editing',async({page})=>{
 await page.addInitScript(()=>{const get=Storage.prototype.getItem,set=Storage.prototype.setItem;Storage.prototype.getItem=function(k){if(k==='defter-workspace-v1')throw new DOMException('Blocked','SecurityError');return get.call(this,k);};Storage.prototype.setItem=function(k,v){if(k==='defter-workspace-v1')throw new DOMException('Full','QuotaExceededError');return set.call(this,k,v);};});
 await page.goto('/');await page.locator('.new-note').click();await field(page).fill('Tercihler kapalıyken de kaydedilir');await expect(page.getByRole('status')).toContainText('Bu cihaza kaydedildi');await page.reload();await page.locator('.note-card').click();await expect(field(page)).toHaveText('Tercihler kapalıyken de kaydedilir');
});


test('search destination wins over a remembered deep scroll position',async({page})=>{
 await page.goto('/');await page.locator('.new-note').click();await page.getByLabel('Not başlığı',{exact:true}).fill('Aranacak not');await field(page).fill('Hedef sözcük\n'+Array.from({length:100},(_,i)=>`Satır ${i}`).join('\n'));await expect(page.getByRole('status')).toContainText('Bu cihaza kaydedildi');await page.getByLabel('Not başlığı',{exact:true}).focus();await scroll(page,1500);await expect.poll(()=>top(page)).toBe(1500);
 await page.locator('.nav-item').filter({hasText:'Tüm notlar'}).click();await page.getByLabel('Notlarda ara',{exact:true}).fill('Hedef sözcük');await page.locator('.note-card').click();await expect(page.locator('.find-hit-active')).toHaveText('Hedef sözcük');await expect.poll(()=>top(page)).toBeLessThan(100);
});
