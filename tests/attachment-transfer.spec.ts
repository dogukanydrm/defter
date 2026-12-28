import {test as base,expect,type Page} from '@playwright/test';

const test=base.extend({
  context:async({context,browserName,playwright,baseURL},use)=>{
    if(browserName!=='webkit'){await use(context);return;}
    // Windows WebKit's ephemeral context cannot store even a plain Blob in
    // IndexedDB. A disposable on-disk profile exercises the real file store.
    const profile=await playwright.webkit.launchPersistentContext('',{baseURL});
    try{await use(profile);}finally{await profile.close();}
  }
});

const png='iVBORw0KGgoAAAANSUhEUgAAADAAAAAwCAIAAADYYG7QAAAAQ0lEQVR4nO3OMQ0AIBAAsfeHA0Tgf8QFx9CkAjrr7K9MPhASEhKqB0JCQkL1QEhISKgeCAkJCdUDISEhoXogJCT02AXP7auIAyhBDgAAAABJRU5ErkJggg==';
async function transfer(page:Page,kind:'paste'|'drop',names:string[],html=''){
  return page.locator('.tiptap').evaluate((root,{kind,names,png,html})=>{
    const data=new DataTransfer();
    for(const name of names){
      const bytes=name.endsWith('.png')?Uint8Array.from(atob(png),c=>c.charCodeAt(0)):new Uint8Array([1,2,3]);
      data.items.add(new File([bytes],name,{type:'image/png'}));
    }
    if(html)data.setData('text/html',html);
    // Drop into the last paragraph even though the caret is in the first.
    const box=root.lastElementChild!.getBoundingClientRect();
    const event=kind==='drop'?new MouseEvent('drop',{bubbles:true,cancelable:true,clientX:box.left+2,clientY:box.top+8}):new Event('paste',{bubbles:true,cancelable:true});
    Object.defineProperty(event,kind==='drop'?'dataTransfer':'clipboardData',{value:data});
    root.dispatchEvent(event);
    return event.defaultPrevented;
  },{kind,names,png,html});
}

test.beforeEach(async({page})=>{
  await page.goto('/');await page.locator('.new-note').click();
  await page.getByLabel('Not içeriği',{exact:true}).fill('Önce Sonra');
  await expect(page.getByRole('status')).toContainText('Bu cihaza kaydedildi');
});

test('clipboard image is placed at the caret offline and persists after reload',async({page,context,browserName})=>{
  const field=page.locator('.tiptap');
  await field.evaluate(el=>{el.focus();const r=document.createRange();r.setStart(el.querySelector('p')!.firstChild!,5);r.collapse(true);const s=getSelection()!;s.removeAllRanges();s.addRange(r);document.dispatchEvent(new Event('selectionchange'));});
  // WebKit on Windows makes even new File(['abc'],'a').arrayBuffer() fail
  // under setOffline(true). Block all HTTP(S) while preserving local file I/O.
  const network=/^https?:/;
  if(browserName==='webkit')await context.route(network,route=>route.abort('internetdisconnected'));
  else await context.setOffline(true);
  expect(await transfer(page,'paste',['pano.png'])).toBe(true);
  await expect(field.locator('img')).toHaveJSProperty('naturalWidth',48);
  await expect(field.locator(':scope > p').first()).toHaveText('Önce');
  await expect(field.locator(':scope > p').last()).toHaveText('Sonra');
  await expect(page.getByRole('status')).toContainText('Bu cihaza kaydedildi');
  if(browserName==='webkit')await context.unroute(network);
  else await context.setOffline(false);
  await page.reload();await expect(field.getByAltText('pano.png')).toBeVisible();
});

test('drop keeps file order at the pointer and rejects a mixed invalid batch without partial writes',async({page})=>{
  const field=page.locator('.tiptap');await field.fill('İlk satır\nSon satır');
  await expect(page.getByRole('status')).toContainText('Bu cihaza kaydedildi');
  expect(await transfer(page,'drop',['bir.png','iki.png'])).toBe(true);
  await expect(field.locator('img')).toHaveCount(2);await expect(field.locator('img').first()).toHaveAttribute('alt','bir.png');
  await expect(field.locator(':scope > p').first()).toHaveText('İlk satır');
  await expect(field.locator(':scope > p').last()).toContainText('Son satır');
  await transfer(page,'paste',['eklenmemeli.png','geçersiz.exe']);await expect(page.getByRole('alert')).toContainText('PDF');
  await expect(field.locator('img')).toHaveCount(2);
  expect(await page.evaluate(async()=>{const path='/src/db.ts';return (await import(path)).db.attachments.count();})).toBe(2);
});

test('table clipboard with bitmap fallback still produces an editable table',async({page})=>{
  await transfer(page,'paste',['tablo.png'],'<table><tr><td>Hücre</td></tr></table>');
  await expect(page.locator('.tiptap td')).toContainText('Hücre');await expect(page.locator('.inline-attachment')).toHaveCount(0);
});
