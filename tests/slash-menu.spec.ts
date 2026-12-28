import {test,expect} from '@playwright/test';
test.use({hasTouch:true});

test('slash menu filters Turkish commands, selects with keyboard and undo restores the literal query',async({page})=>{
  await page.goto('/');await page.locator('.new-note').click();const field=page.getByLabel('Not içeriği',{exact:true});
  await field.pressSequentially('/bas');await expect(page.getByRole('listbox',{name:'Yazı komutları'})).toBeVisible();
  await expect(page.getByRole('option',{name:'Başlık Büyük başlık',exact:true})).toHaveAttribute('aria-selected','true');
  await field.press('ArrowDown');await field.press('Enter');await expect(page.locator('.tiptap h2')).toHaveCount(1);await expect(page.getByRole('listbox')).toHaveCount(0);
  await page.getByRole('button',{name:'Yazmayı geri al',exact:true}).click();await expect(field).toHaveText('/bas');
  await field.press('Escape');await expect(page.getByRole('listbox')).toHaveCount(0);await expect(field).toHaveText('/bas');
  await field.press('End');await field.pressSequentially('lik');await field.press('Enter');await expect(page.locator('.tiptap h1')).toHaveCount(1);
  await field.pressSequentially('Günün planı');await expect(page.getByRole('status')).toContainText('Bu cihaza kaydedildi');await page.reload();await page.locator('.note-card').first().click();await expect(page.locator('.tiptap h1')).toHaveText('Günün planı');
});

test('slash never intercepts paths, ordinary text, code, task content or readonly notes',async({page})=>{
  await page.goto('/');await page.locator('.new-note').click();const field=page.getByLabel('Not içeriği',{exact:true});
  for(const text of ['https://example.test/a','metin /kod','/usr/bin','/eşleşmeyen']){await field.fill(text);await expect(page.getByRole('listbox')).toHaveCount(0);}
  await field.fill('/');await expect(page.getByRole('listbox')).toBeVisible();await field.press('Escape');await field.press('Enter');await expect(field).toContainText('/');await expect(page.getByRole('listbox')).toHaveCount(0);
  await field.fill('/kod');await field.press('Enter');await expect(page.locator('.tiptap pre')).toHaveCount(1);await field.pressSequentially('/');await expect(page.getByRole('listbox')).toHaveCount(0);
  await page.getByLabel('Yazı biçimi',{exact:true}).selectOption('tasks');await field.fill('/');await expect(page.getByRole('listbox')).toHaveCount(0);
  await page.getByLabel('Yazı biçimi',{exact:true}).selectOption('p');await field.fill('/');await page.getByRole('button',{name:'Notu sil',exact:true}).click();await page.getByRole('button',{name:'Çöp kutusuna taşı',exact:true}).click();await expect(field).toHaveAttribute('aria-readonly','true');await expect(page.getByRole('listbox')).toHaveCount(0);
});

test('mobile pointer selection creates tasks and quote with a bounded popup',async({page})=>{
  await page.setViewportSize({width:390,height:650});await page.goto('/');await page.getByRole('button',{name:/İlk notunu yaz/}).click();const field=page.getByLabel('Not içeriği',{exact:true});
  await field.pressSequentially('/todo');const popup=page.locator('.slash-menu');await expect(popup).toBeVisible();const bounds=await popup.boundingBox();expect(bounds!.x).toBeGreaterThanOrEqual(0);expect(bounds!.x+bounds!.width).toBeLessThanOrEqual(390);expect(bounds!.y+bounds!.height).toBeLessThanOrEqual(650);
  await popup.getByRole('option',{name:/Yapılacaklar listesi/}).tap();await field.pressSequentially('Bir iş');await expect(page.getByRole('checkbox',{name:'Görev: Bir iş',exact:true})).toBeVisible();await field.press('Enter');await field.press('Enter');await field.pressSequentially('/quote');await popup.getByRole('option',{name:/Alıntı/}).tap();await field.pressSequentially('Bir düşünce');await expect(page.locator('.tiptap blockquote')).toHaveText('Bir düşünce');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
