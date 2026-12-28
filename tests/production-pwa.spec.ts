import {inlineTools} from './helpers/format';
import { test,expect,type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
test.skip(!process.env.DEFTER_E2E_DATABASE_URL,'Requires the dedicated real PostgreSQL test URL');
const origin='https://127.0.0.1:8012';
async function login(page:Page,remember=false){
  await page.getByRole('button',{name:'Giriş yap',exact:true}).click();
  await page.getByLabel('Kullanıcı adı',{exact:true}).fill((process.env.DEFTER_E2E_USER??'e2e')+'-pwa');
  await page.getByLabel('Parola',{exact:true}).fill('test-only-password-123');
  if(remember)await page.getByLabel('Bu cihazda beni hatırla',{exact:true}).check();
  await page.getByRole('button',{name:'Oturum aç',exact:true}).click();
  await expect(page.locator('.sync-panel')).toContainText('Eşitlendi',{timeout:15000});
}
test('HTTPS production build: login, PWA offline reload, reconnect, two clients and logout',async({browser})=>{
  const a=await browser.newContext({ignoreHTTPSErrors:true});const b=await browser.newContext({ignoreHTTPSErrors:true});
  try{
    const A=await a.newPage(),B=await b.newPage();
    const response=await A.goto(origin);await B.goto(origin);
    expect(response?.headers()['strict-transport-security']).toContain('max-age');
    expect(response?.headers()['content-security-policy']).toContain("default-src 'self'");
    const health=await A.request.get(origin+'/health/ready');expect(health.status()).toBe(200);
    expect((await A.request.get(origin+'/docs')).status()).toBe(404);
    expect((await A.request.get(origin+'/api/v1/sync/pull')).status()).toBe(401);
    await login(A,true);await login(B);
    const cookie=(await a.cookies()).find(c=>c.name==='__Host-defter');expect(cookie?.httpOnly).toBe(true);expect(cookie?.secure).toBe(true);
    expect(cookie!.expires-Date.now()/1000).toBeGreaterThan(29.9*86400);
    expect(cookie!.expires-Date.now()/1000).toBeLessThan(30.1*86400);
    expect(await A.evaluate(()=>document.cookie)).not.toContain('defter');
    await A.evaluate(async()=>{await navigator.serviceWorker.ready;});
    await expect.poll(()=>A.evaluate(()=>!!navigator.serviceWorker.controller)).toBe(true);
    await a.setOffline(true);await A.reload();
    await expect(A.getByRole('button',{name:/Yeni not/}).first()).toBeVisible();
    await A.getByRole('button',{name:/Yeni not/}).first().click();
    await A.getByLabel('Not başlığı',{exact:true}).fill('PWA çevrimdışı not');
    await A.getByLabel('Not içeriği',{exact:true}).fill('Offline shell ve IndexedDB çalışıyor.');
    await A.getByLabel('Not içeriği',{exact:true}).press('ControlOrMeta+a');
    await inlineTools(A);await A.getByLabel('Yazı rengi',{exact:true}).selectOption('var(--ink-blue)');
    await inlineTools(A);await A.getByLabel('Fosfor rengi',{exact:true}).selectOption('var(--mark-yellow)');
    await expect(A.locator('.tiptap mark')).toHaveCSS('background-color','rgb(247, 229, 139)');
    await expect(A.locator('.tiptap span[style]')).toHaveCSS('color','rgb(36, 94, 157)');
    await expect(A.getByRole('status')).toContainText('Bu cihaza kaydedildi');
    await A.reload();await A.locator('.note-card').filter({hasText:'PWA çevrimdışı not'}).click();
    await expect(A.getByLabel('Not içeriği',{exact:true})).toHaveText('Offline shell ve IndexedDB çalışıyor.',{useInnerText:true});
    await a.setOffline(false);
    await expect(B.locator('.note-card').filter({hasText:'PWA çevrimdışı not'})).toBeVisible({timeout:20000});
    await B.locator('.note-card').filter({hasText:'PWA çevrimdışı not'}).click();
    await B.getByLabel('Not içeriği',{exact:true}).fill('İkinci cihazdan geri geldi.');
    await expect(A.getByLabel('Not içeriği',{exact:true})).toHaveText('İkinci cihazdan geri geldi.',{timeout:20000,useInnerText:true});
    const cached=await A.evaluate(async()=>{const urls=[];for(const key of await caches.keys())for(const req of await (await caches.open(key)).keys())urls.push(req.url);return urls;});
    expect(cached.some(url=>url.includes('/api/'))).toBe(false);
    const manifest=await (await A.request.get(origin+'/manifest.webmanifest')).json();expect(manifest.display).toBe('standalone');
    await A.getByRole('button',{name:'Hesap',exact:true}).click();await A.getByRole('button',{name:'Çıkış yap',exact:true}).click();
    await expect(A.locator('.access-gate')).toBeVisible();await expect(A.locator('.note-card')).toHaveCount(0);
    expect((await A.request.get(origin+'/api/v1/sync/pull')).status()).toBe(401);
  }finally{await a.close();await b.close();}
});

test('HTTPS offline backup UI roundtrip and copied notes sync to second client',async({browser})=>{
  const a=await browser.newContext({ignoreHTTPSErrors:true}),b=await browser.newContext({ignoreHTTPSErrors:true});
  try {
    const A=await a.newPage(),B=await b.newPage();await A.goto(origin);await B.goto(origin);await login(A);
    await A.evaluate(async()=>{await navigator.serviceWorker.ready;});
    await expect.poll(()=>A.evaluate(()=>!!navigator.serviceWorker.controller)).toBe(true);
    await a.setOffline(true);await A.reload();
    await A.getByRole('button',{name:'Yeni bir not yaz',exact:true}).click();
    await A.getByLabel('Not başlığı',{exact:true}).fill('Yedekten sync testi');
    await A.getByLabel('Not içeriği',{exact:true}).fill('İnternetsiz korunan içerik');
    await A.getByRole('button',{name:'Yerel yedek',exact:true}).click();
    await A.getByRole('button',{name:'Yedeği hazırla',exact:true}).click();
    const waiting=A.waitForEvent('download');await A.getByRole('button',{name:'Dosyayı indir',exact:true}).click();
    const file=await waiting,buffer=await readFile((await file.path())!);
    await A.getByLabel('Defter yedek dosyası',{exact:true}).setInputFiles({name:'backup.json',mimeType:'application/json',buffer});
    await A.getByRole('region',{name:'Yedek önizlemesi'}).locator('article').filter({hasText:'Yedekten sync testi'}).locator('input[type=checkbox]').check();
    await A.getByLabel('Seçtiklerimi yeni kopyalar olarak eklemek istiyorum.',{exact:true}).check();
    await A.getByRole('button',{name:'Seçilenleri kopyala',exact:true}).click();
    await expect(A.getByRole('dialog')).toContainText('1 yeni kopya eklendi.');
    await A.getByLabel('Yedek penceresini kapat').click();
    await expect(A.locator('.note-card').filter({hasText:'Yedekten sync testi'})).toHaveCount(2);
    await a.setOffline(false);await login(B);
    await expect(B.locator('.note-card').filter({hasText:'Yedekten sync testi'})).toHaveCount(2,{timeout:20000});
    for(const card of await B.locator('.note-card').filter({hasText:'Yedekten sync testi'}).all()){
      await card.click();await expect(B.getByLabel('Not içeriği',{exact:true})).toHaveText('İnternetsiz korunan içerik',{useInnerText:true});
    }
  }finally{await a.close();await b.close();}
});

test('production login gate, permanent delete UI and remote session revocation',async({browser})=>{
 const a=await browser.newContext({ignoreHTTPSErrors:true}),b=await browser.newContext({ignoreHTTPSErrors:true});
 try{
  const A=await a.newPage(),B=await b.newPage();await A.goto(origin);await B.goto(origin);
  await expect(A.locator('.access-gate')).toBeVisible();await expect(A.locator('.new-note')).toHaveCount(0);
  expect((await A.request.get(origin+'/api/v1/auth/sessions')).status()).toBe(401);
  await login(A);await login(B);await expect(A.getByRole('button',{name:/Klasörsüz/})).toHaveCount(0);
  await A.locator('.new-note').click();await A.getByLabel('Not başlığı',{exact:true}).fill('Kalıcı silme UI');await A.getByLabel('Not içeriği',{exact:true}).fill('Silinecek deneme');
  await expect(B.locator('.note-card').filter({hasText:'Kalıcı silme UI'})).toBeVisible({timeout:20000});
  await A.getByRole('button',{name:'Notu sil',exact:true}).click();await A.getByRole('button',{name:'Çöp kutusuna taşı',exact:true}).click();
  await A.getByRole('button',{name:'Kalıcı olarak sil',exact:true}).click();await A.getByRole('button',{name:'Vazgeç',exact:true}).click();await expect(A.getByRole('button',{name:'Geri al',exact:true})).toBeVisible();
  await A.getByRole('button',{name:'Kalıcı olarak sil',exact:true}).click();await A.getByRole('button',{name:'Evet, kalıcı olarak sil',exact:true}).click();
  await expect(A.getByLabel('Not başlığı',{exact:true})).toHaveCount(0,{timeout:20000});
  await B.getByRole('button',{name:/Çöp kutusu/}).click();await expect(B.locator('.note-card').filter({hasText:'Kalıcı silme UI'})).toHaveCount(0,{timeout:20000});
  // Find B by its public session ID, then terminate it through the visible UI.
  const bSessions=await (await B.request.get(origin+'/api/v1/auth/sessions')).json();const bid=bSessions.sessions.find((s:any)=>s.current).id;
  await A.getByRole('button',{name:'Hesap',exact:true}).click();await A.getByRole('button',{name:'Oturumları göster / yenile',exact:true}).click();
  const aSessions=await (await A.request.get(origin+'/api/v1/auth/sessions')).json();const position=aSessions.sessions.findIndex((s:any)=>s.id===bid);
  const item=A.getByRole('region',{name:'Hesap oturumları'}).locator('article').nth(position);
  await item.getByRole('button',{name:'Bu oturumu sonlandır',exact:true}).click();await item.getByRole('button',{name:'Evet, oturumu sonlandır',exact:true}).click();
  await expect.poll(async()=> (await B.request.get(origin+'/api/v1/sync/identity')).status()).toBe(401);
  await B.reload();await expect(B.locator('.access-gate')).toBeVisible();
  expect((await A.request.get(origin+'/api/v1/auth/me')).status()).toBe(200);
 }finally{await a.close();await b.close();}
});

test('PDF worker and assets work under CSP after offline production reload',async({browser})=>{
 const context=await browser.newContext({ignoreHTTPSErrors:true});try{
 const page=await context.newPage();await page.goto(origin);await login(page);await page.evaluate(async()=>{await navigator.serviceWorker.ready;});await expect.poll(()=>page.evaluate(()=>!!navigator.serviceWorker.controller)).toBe(true);
 await context.setOffline(true);await page.reload();await page.locator('.new-note').click();await page.getByLabel('Not başlığı',{exact:true}).fill('Offline PDF');await page.getByLabel('Not içeriği',{exact:true}).fill('PDF content');
 const {previewPdf}=await import('./helpers/pdf');await page.getByLabel('Dosya ekle').setInputFiles({name:'offline.pdf',mimeType:'application/pdf',buffer:previewPdf()});await expect(page.getByRole('img',{name:'offline.pdf, sayfa 1',exact:true})).toBeVisible();
 await page.reload();await page.locator('.note-card').filter({hasText:'Offline PDF'}).click();await page.setViewportSize({width:390,height:844});await expect(page.getByRole('img',{name:'offline.pdf, sayfa 1',exact:true})).toBeVisible();await page.getByLabel('Sonraki PDF sayfası').click();await expect(page.getByRole('img',{name:'offline.pdf, sayfa 2',exact:true})).toBeVisible();
 }finally{await context.close();}
});

