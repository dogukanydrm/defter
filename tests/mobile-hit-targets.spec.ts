import {test, expect, type Locator} from '@playwright/test';

test.use({viewport:{width:320,height:568},hasTouch:true});

async function checkTargets(controls:Locator) {
  const boxes = await controls.evaluateAll(buttons => buttons.map(button => {
    const {left, top, right, bottom, width, height} = button.getBoundingClientRect();
    const hit = document.elementFromPoint(left + 2, top + 2);
    return {left, top, right, bottom, width, height, reachable:button.contains(hit)};
  }));
  expect(boxes.length).toBeGreaterThan(0);
  for (const [i, box] of boxes.entries()) {
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(box.reachable).toBe(true);
    for (const other of boxes.slice(i+1)) {
      expect(box.right <= other.left || other.right <= box.left || box.bottom <= other.top || other.bottom <= box.top).toBe(true);
    }
  }
}

test('mobile note and find controls provide separate touch targets', async ({page}) => {
  await page.goto('/');
  await page.getByRole('button',{name:/İlk notunu yaz/}).click();
  const field = page.getByLabel('Not içeriği',{exact:true});
  await field.fill('Bir kelime, iki kelime');
  await expect(page.getByRole('status')).toContainText('Bu cihaza kaydedildi');
  for (const width of [320,390]) {
    await page.setViewportSize({width,height:667});
    await checkTargets(page.locator('.editor-toolbar .icon:visible'));
    await page.getByLabel('Not içinde ara',{exact:true}).tap();
    await page.getByLabel('Not metninde ara',{exact:true}).fill('kelime');
    const count = page.getByLabel('Not içi eşleşmeler',{exact:true});
    await expect(count).toHaveText('1 / 2');
    await checkTargets(page.locator('.find-expanded .icon'));
    await page.getByLabel('Sonraki eşleşme').tap();await expect(count).toHaveText('2 / 2');
    await page.getByLabel('Önceki eşleşme').tap();await expect(count).toHaveText('1 / 2');
    await page.getByLabel('Not içi aramayı kapat').tap();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  }
  await page.getByLabel('Notu sabitle',{exact:true}).tap();
  await page.getByLabel('Sabitlemeyi kaldır',{exact:true}).tap();
  await page.getByLabel('Odak modunu aç',{exact:true}).tap();
  await page.getByLabel('Odak modundan çık',{exact:true}).tap();
  await page.locator('.editor-toolbar .quick-open').tap();
  await expect(page.getByRole('combobox',{name:'Geçilecek notu ara'})).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByLabel('Notu sil',{exact:true}).tap();
  await expect(page.getByRole('button',{name:'Çöp kutusuna taşı',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Vazgeç',exact:true}).tap();
  await page.getByLabel('Not listesine dön',{exact:true}).tap();
  await expect(page.locator('.note-card')).toHaveCount(1);
});
