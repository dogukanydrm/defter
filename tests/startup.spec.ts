import {test,expect} from '@playwright/test';
import {writeFile} from 'node:fs/promises';
test.skip(!process.env.DEFTER_E2E_DATABASE_URL,'Requires production HTTPS test server');
test('cold login shell measurement without service-worker downloads',async({browser})=>{
 const samples=[];
 for(let i=0;i<3;i++){
  const context=await browser.newContext({ignoreHTTPSErrors:true,serviceWorkers:'block'});
  try{
   const page=await context.newPage();await page.goto('https://127.0.0.1:8012');
   await expect(page.getByRole('button',{name:'Giriş yap',exact:true})).toBeVisible();
   samples.push(await page.evaluate(()=>({readyMs:performance.now(),scripts:performance.getEntriesByType('resource').filter((r:any)=>/\.(m?js)$/.test(new URL(r.name).pathname)).map((r:any)=>({url:new URL(r.name).pathname,bytes:r.decodedBodySize}))})));
  }finally{await context.close();}
 }
 for(const sample of samples){expect(sample.scripts.length).toBeGreaterThan(0);expect(sample.scripts.some(s=>/\/(App|RichEditor|editor-vendor)-/.test(s.url))).toBe(false);expect(sample.scripts.reduce((sum,s)=>sum+s.bytes,0)).toBeLessThan(400000);}
 await writeFile('../../work/startup-measurement.json',JSON.stringify(samples,null,2));
});
