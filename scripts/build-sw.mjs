import {readdir,writeFile,readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {precache} from './precache.mjs';
async function files(dir){const entries=await readdir(dir,{withFileTypes:true});return (await Promise.all(entries.map(async e=>e.isDirectory()?files(dir+'/'+e.name):[dir+'/'+e.name]))).flat();}
const assets=(await files('dist')).filter(p=>!p.endsWith('/sw.js'));
const hash=createHash('sha256').update(await readFile(new URL(import.meta.url))).update(precache.toString()),hashes={};for(const path of assets){const contents=await readFile(path);hash.update(path).update(contents);hashes['/'+path.slice(5)]=createHash('sha256').update(contents).digest('hex');}
hashes['/']=hashes['/index.html'];
const version='defter-shell-'+hash.digest('hex').slice(0,16);
const urls=['/',...assets.map(p=>'/'+p.slice(5))];
await writeFile('dist/sw.js',`const CACHE=${JSON.stringify(version)};const ASSETS=${JSON.stringify(urls)};
const precache=${precache.toString()};
self.addEventListener('install',event=>event.waitUntil(precache(CACHE,${JSON.stringify(hashes)})));
self.addEventListener('activate',event=>event.waitUntil((async()=>{for(const key of await caches.keys())if(key.startsWith('defter-shell-')&&key!==CACHE)await caches.delete(key);await self.clients.claim();})()));
self.addEventListener('fetch',event=>{const url=new URL(event.request.url);if(event.request.method!=='GET'||url.origin!==self.location.origin||url.pathname.startsWith('/api/')||url.pathname.startsWith('/health/'))return;
if(!ASSETS.includes(url.pathname))return;event.respondWith(caches.open(CACHE).then(async cache=>(await cache.match(url.pathname))||fetch(event.request)));});
self.addEventListener('push',event=>{let data;try{data=event.data.json();}catch{return;}if(!/^[a-f0-9]{64}$/.test(data.id)||!/^[a-f0-9-]{36}$/i.test(data.noteId))return;event.waitUntil(self.registration.showNotification('Defter · Hatırlatma',{body:'Planladığın bir görevin zamanı geldi.',tag:data.id,icon:'/icon-192.png',data:{noteId:data.noteId,taskId:data.taskId}}));});
self.addEventListener('notificationclick',event=>{event.notification.close();const data=event.notification.data;event.waitUntil((async()=>{const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});for(const client of windows){if(new URL(client.url).origin===self.location.origin){await client.focus();client.postMessage({type:'defter-reminder',...data});return;}}await self.clients.openWindow('/?reminderNote='+encodeURIComponent(data.noteId)+'&reminderTask='+encodeURIComponent(data.taskId));})());});
// No skipWaiting: a new shell activates only after old tabs close. No note data or API responses are cached.
`);
