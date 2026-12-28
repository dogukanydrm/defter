// Every asset is still required before activation, including the offline PDF viewer.
export async function precache(cacheName,hashes,storage=caches,request=fetch){
 const manifest='/__defter_shell_hashes__';
 const target=await storage.open(cacheName),previous=[];
 for(const name of await storage.keys()){
  if(name===cacheName||!name.startsWith('defter-shell-'))continue;
  const cache=await storage.open(name);
  try{const response=await cache.match(manifest);if(response){const saved=await response.json();if(saved&&typeof saved==='object'&&!Array.isArray(saved))previous.push({cache,hashes:saved});}}catch{/* Older shells have no reusable manifest. */}
 }
 const entries=Object.entries(hashes);let next=0;
 async function worker(){
  while(next<entries.length){
   const [url,hash]=entries[next++];let response;
   for(const old of previous)if(old.hashes[url]===hash){response=await old.cache.match(url);if(response)break;}
   if(!response){response=await request(url,{cache:'reload'});if(!response.ok)throw new Error('Shell asset unavailable');}
   await target.put(url,response);
  }
 }
 await Promise.all(Array.from({length:Math.min(6,entries.length)},worker));
 await target.put(manifest,new Response(JSON.stringify(hashes),{headers:{'Content-Type':'application/json'}}));
}
