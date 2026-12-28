import {test,expect} from '@playwright/test';
import {readFile,writeFile,unlink} from 'node:fs/promises';
test.skip(!process.env.DEFTER_E2E_DATABASE_URL,'Requires production HTTPS test server');
test('new worker reuses every unchanged asset without fetch and retains offline shell',async({browser})=>{
 const context=await browser.newContext({ignoreHTTPSErrors:true}),file='dist/sw-reuse-test.js';
 try{
  const page=await context.newPage();await page.goto('https://127.0.0.1:8012');
  await expect.poll(()=>page.evaluate(()=>!!navigator.serviceWorker.controller),{timeout:30000}).toBe(true);
  const original=await readFile('dist/sw.js','utf8');
  const source=original.replace(/const CACHE="([^"]+)";/,'const CACHE="$1-reuse-test";');
  // Installation would fail on ANY network fetch. Only cached content may satisfy it.
  await writeFile(file,"self.fetch=()=>Promise.reject(new Error('Unexpected network fetch'));\n"+source);
  await page.evaluate(async()=>{await navigator.serviceWorker.register('/sw-reuse-test.js',{scope:'/'});});
  await expect.poll(()=>page.evaluate(async()=>!!(await navigator.serviceWorker.getRegistration())?.waiting),{timeout:30000}).toBe(true);
  expect(await page.evaluate(()=>navigator.serviceWorker.controller?.scriptURL)).toContain('/sw.js');
  // The fixture uses a different script URL; do not let the unchanged app
  // immediately register /sw.js again and start an unintended downgrade.
  await context.addInitScript(()=>{navigator.serviceWorker.register=async()=>{const r=await navigator.serviceWorker.getRegistration();if(!r)throw Error('Missing test registration');return r;};});
  await page.close();const next=await context.newPage();await next.goto('https://127.0.0.1:8012');
  await expect.poll(()=>next.evaluate(()=>navigator.serviceWorker.controller?.scriptURL)).toContain('/sw-reuse-test.js');
  await context.setOffline(true);await next.reload();await expect(next.locator('.access-gate')).toBeVisible();
  const keys=await next.evaluate(()=>caches.keys());expect(keys.filter(k=>k.startsWith('defter-shell-'))).toHaveLength(1);expect(keys[0]).toContain('-reuse-test');
 }finally{await context.close();await unlink(file).catch(()=>{});}
});
