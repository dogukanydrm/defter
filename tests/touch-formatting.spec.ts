import {test,expect,type Page} from '@playwright/test';

test.use({viewport:{width:390,height:844},hasTouch:true});

async function selectWord(page:Page){
 await page.getByLabel('Not içeriği',{exact:true}).evaluate(root=>{
  root.focus();const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);let node;
  while(node=walker.nextNode()){const offset=node.textContent!.indexOf('Seçili');if(offset<0)continue;
   const range=document.createRange();range.setStart(node,offset);range.setEnd(node,offset+6);
   const selection=getSelection()!;selection.removeAllRanges();selection.addRange(range);document.dispatchEvent(new Event('selectionchange'));return;
  }throw Error('Missing selected text');
 });
 await expect.poll(()=>page.evaluate(()=>getSelection()?.toString())).toBe('Seçili');
}

for(const separator of ['same line','Enter','Shift+Enter'])test(`touch formats only the selected word after ${separator}`,async({page})=>{
 await page.goto('/');await page.getByRole('button',{name:/İlk notunu yaz/}).click();const field=page.getByLabel('Not içeriği',{exact:true});
 await field.fill('Önce ');if(separator!=='same line')await field.press(separator);
 await page.keyboard.insertText('Seçili Sonra');await expect(page.getByRole('status')).toContainText('Bu cihaza kaydedildi');await selectWord(page);
 await page.getByRole('button',{name:'Kalın',exact:true}).tap();await expect(field.locator('strong')).toHaveText('Seçili');
 // A second tap must toggle exactly once, not run both touch and click handlers.
 await page.getByRole('button',{name:'Kalın',exact:true}).tap();await expect(field.locator('strong')).toHaveCount(0);
 await page.getByRole('button',{name:'İtalik',exact:true}).tap();await expect(field.locator('em')).toHaveText('Seçili');
 await page.getByRole('button',{name:'Altı çizili',exact:true}).tap();await expect(field.locator('u')).toHaveText('Seçili');
 await page.getByLabel('Yazı rengi',{exact:true}).focus();await page.getByLabel('Yazı rengi',{exact:true}).selectOption('var(--ink-red)');await expect(field.locator('span[style]')).toHaveText('Seçili');
 await page.getByLabel('Fosfor rengi',{exact:true}).focus();await page.getByLabel('Fosfor rengi',{exact:true}).selectOption('var(--mark-green)');await expect(field.locator('mark')).toHaveText('Seçili');
 await page.getByRole('button',{name:'Yazı biçimini temizle',exact:true}).tap();await expect(field.locator('strong,em,u,mark,span[style]')).toHaveCount(0);
 await page.getByRole('button',{name:'Yazmayı geri al',exact:true}).tap();await expect(field.locator('mark')).toHaveText('Seçili');
 await page.getByRole('button',{name:'Yazmayı yinele',exact:true}).tap();await expect(field.locator('mark')).toHaveCount(0);
 await expect(field).toContainText('Önce');await expect(field).toContainText('Seçili Sonra');await expect(page.getByRole('status')).toContainText('Bu cihaza kaydedildi');
 await page.reload();await expect(field).toContainText('Seçili Sonra');
});

test('touch opens editor pickers and table actions without losing selected content',async({page})=>{
 await page.goto('/');await page.getByRole('button',{name:/İlk notunu yaz/}).click();const field=page.getByLabel('Not içeriği',{exact:true});await field.fill('Önce Seçili Sonra');await expect(page.getByRole('status')).toContainText('Bu cihaza kaydedildi');await selectWord(page);
 await page.getByRole('button',{name:'Nota bağlantı ekle',exact:true}).tap();await expect(page.getByRole('dialog')).toBeVisible();await page.getByRole('button',{name:'Bağlantı penceresini kapat',exact:true}).click();await expect(field).toHaveText('Önce Seçili Sonra');
 await page.getByRole('button',{name:'Dosya yerleştir',exact:true}).tap();await expect(page.getByRole('dialog')).toBeVisible();await page.keyboard.press('Escape');
 await field.click();await page.getByLabel('Yazı biçimi',{exact:true}).selectOption('table');await field.locator('th p').first().click();await page.keyboard.insertText('Hücre');
 await page.getByRole('button',{name:'Satır ekle',exact:true}).tap();await expect(field.locator('tr')).toHaveCount(4);
 await page.getByRole('button',{name:'Tablo boyutu',exact:true}).tap();await expect(page.getByRole('dialog',{name:'Tablo boyutunu değiştir'})).toBeVisible();await page.getByRole('button',{name:'Vazgeç',exact:true}).click();await expect(field).toContainText('Hücre');
});

test('keyboard activation still formats a selection',async({page})=>{
 await page.goto('/');await page.getByRole('button',{name:/İlk notunu yaz/}).click();const field=page.getByLabel('Not içeriği',{exact:true});await field.fill('Önce Seçili Sonra');await expect(page.getByRole('status')).toContainText('Bu cihaza kaydedildi');await selectWord(page);
 const bold=page.getByRole('button',{name:'Kalın',exact:true});await bold.focus();await bold.press('Space');await expect(field.locator('strong')).toHaveText('Seçili');
});

test('a real touch swipe scrolls tools without formatting the selected text',async({page,context,browserName})=>{
 test.skip(browserName!=='chromium','Real touch-move injection uses Chromium CDP; WebKit tap coverage is separate.');
 await page.goto('/');await page.getByRole('button',{name:/İlk notunu yaz/}).click();const field=page.getByLabel('Not içeriği',{exact:true});await field.fill('Önce Seçili Sonra');await expect(page.getByRole('status')).toContainText('Bu cihaza kaydedildi');await selectWord(page);
 const before=await field.innerHTML(),box=(await page.getByRole('button',{name:'Kalın',exact:true}).boundingBox())!,x=box.x+box.width/2,y=box.y+box.height/2;
 const cdp=await context.newCDPSession(page);try{
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
  for(let distance=20;distance<=Math.min(160,x-8);distance+=20)await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x-distance,y}]});
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await expect.poll(()=>page.locator('.format-options').evaluate(el=>el.scrollLeft)).toBeGreaterThan(30);
  expect(await field.innerHTML()).toBe(before);
 }finally{await cdp.detach();}
});
