import {test,expect} from '@playwright/test';

test('typed and pasted addresses open deliberately and update with edited text',async({page,context})=>{
  await page.goto('/');await page.locator('.new-note').click();
  const field=page.getByLabel('Not içeriği',{exact:true});
  await field.pressSequentially('Kaynak: https://example.com/plan.',{delay:10});
  const url=field.locator('a.web-link');
  await expect(url).toHaveText('https://example.com/plan');
  await page.setViewportSize({width:390,height:844});
  await url.click();expect(context.pages()).toHaveLength(1);
  const open=page.getByRole('link',{name:/Bağlantıyı aç/});
  await expect(open).toHaveAttribute('href','https://example.com/plan');
  await context.route('https://example.com/plan',route=>route.fulfill({contentType:'text/plain',body:'Test'}));
  const opened=context.waitForEvent('page');await open.click();const other=await opened;
  await other.waitForLoadState();expect(other.url()).toBe('https://example.com/plan');expect(await other.evaluate(()=>opener===null)).toBe(true);await other.close();
  await page.getByLabel('Web bağlantısını kapat').click();
  await field.fill('Adres: ');await field.press('End');
  await field.evaluate(el=>{const data=new DataTransfer();data.setData('text/plain','http://example.org/a?b=1&c=2');el.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:data}));});
  await expect(url).toHaveAttribute('href','http://example.org/a?b=1&c=2');
  await expect(page.getByRole('status')).toContainText('Bu cihaza kaydedildi');await page.reload();
  await expect(url).toHaveAttribute('href','http://example.org/a?b=1&c=2');
  await url.click();await page.getByLabel('Web bağlantısını kapat').click();
  await field.press('Alt+Enter');await expect(open).toBeFocused();await open.press('Escape');await expect(open).toHaveCount(0);
  await field.fill('adres kaldırıldı');await expect(url).toHaveCount(0);
});

test('old notes derive links without modifying history or interpreting code and internal links as web links',async({page})=>{
  await page.goto('/');
  await page.evaluate(async()=>{
    const path='/src/db.ts';const {createNote,patchNote}=await import(path);
    const target=await createNote(),n=await createNote();
    const t=(text:string,marks?:unknown[])=>({type:'text',text,...(marks?{marks}:{})});
    const richText={type:'doc',content:[
      {type:'paragraph',content:[t('https://example.'),t('org/path',[{type:'bold'}]),t(' bitti.')]},
      {type:'paragraph',content:[t('https://example.net',[{type:'noteLink',attrs:{noteId:target.id}}])]},
      {type:'codeBlock',content:[t('https://example.com/code')]},
      {type:'paragraph',content:[t('https://example.com/inline',[{type:'code'}])]},
      {type:'paragraph',content:[t('javascript:alert(1) data:text/html,abc example.com ftp://example.com https://user:pass@example.com')]},
    ]};
    await patchNote(n.id,{title:'Kaynak denemesi',body:'Kaynaklar',richText});
  });
  const snapshot=()=>page.evaluate(async()=>{const path='/src/db.ts';const {db}=await import(path);return JSON.stringify([await db.notes.toArray(),await db.outbox.toArray()]);});
  const before=await snapshot();await page.locator('.note-card').filter({hasText:'Kaynak denemesi'}).click();
  const links=page.locator('.tiptap a.web-link');await expect(links.first()).toHaveAttribute('href','https://example.org/path');
  expect(await links.evaluateAll(els=>[...new Set(els.map(el=>el.getAttribute('href')))])).toEqual(['https://example.org/path']);
  await expect(page.locator('.tiptap a.note-link')).toHaveCount(1);await expect(page.locator('.tiptap pre a,.tiptap code a')).toHaveCount(0);
  expect(await snapshot()).toBe(before);
});
