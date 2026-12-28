import {test} from 'node:test';
import assert from 'node:assert/strict';
import {precache} from './precache.mjs';
function storage(){const data=new Map();return {data,async keys(){return [...data.keys()]},async open(name){if(!data.has(name))data.set(name,new Map());const items=data.get(name);return {async match(url){return items.get(url)?.clone()},async put(url,res){items.set(url,res.clone())}}}};}
test('unchanged assets are reused, changed content and missing cached assets are fetched',async()=>{
 const caches=storage(),calls=[];const fetcher=async(url,options)=>{assert.equal(options.cache,'reload');calls.push(url);return new Response(url)};
 const hashes={'/':'html-1','/editor.js':'editor-1','/font.bin':'font-1'};
 await precache('defter-shell-a',hashes,caches,fetcher);assert.equal(calls.length,3);calls.length=0;
 caches.data.get('defter-shell-a').delete('/font.bin');
 await precache('defter-shell-b',{...hashes,'/':'html-2'},caches,fetcher);
 assert.deepEqual(calls.sort(),['/','/font.bin']);assert.equal(await (await (await caches.open('defter-shell-b')).match('/editor.js')).text(),'/editor.js');
 assert.ok(caches.data.has('defter-shell-a'));
 calls.length=0;await precache('defter-shell-c',{...hashes,'/':'html-2'},caches,fetcher);assert.deepEqual(calls,[]);
});
test('cold installation limits concurrency and ignores malformed old metadata',async()=>{
 const caches=storage();await (await caches.open('defter-shell-invalid')).put('/__defter_shell_hashes__',new Response('null'));
 let active=0,max=0,count=0;
 const hashes=Object.fromEntries(Array.from({length:25},(_,i)=>['/asset'+i,'hash'+i]));
 await precache('defter-shell-new',hashes,caches,async()=>{active++;max=Math.max(max,active);await new Promise(r=>setTimeout(r,1));active--;count++;return new Response('asset')});
 assert.equal(count,25);assert.equal(max,6);
});
test('legacy cache upgrades fetch everything and network failure leaves the old shell intact',async()=>{
 const caches=storage();const old=await caches.open('defter-shell-old');await old.put('/',new Response('old'));
 await assert.rejects(precache('defter-shell-new',{'/':'new'},caches,async()=>new Response('failure',{status:503})));
 assert.equal(await (await old.match('/')).text(),'old');assert.equal(await (await caches.open('defter-shell-new')).match('/__defter_shell_hashes__'),undefined);
 await precache('defter-shell-new',{'/':'new'},caches,async()=>new Response('new'));
 assert.equal(await (await (await caches.open('defter-shell-new')).match('/')).text(),'new');
});
