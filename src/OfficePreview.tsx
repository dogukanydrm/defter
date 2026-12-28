import {lazy,Suspense,useEffect,useState} from 'react';
import {db,type LocalAttachment} from './db';
const PdfPreview=lazy(()=>import('./PdfPreview'));
export default function OfficePreview({file}:{file:LocalAttachment}){
 const [attempt,setAttempt]=useState(0),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
 useEffect(()=>{const retry=()=>setAttempt(n=>n+1);window.addEventListener('online',retry);return()=>window.removeEventListener('online',retry);},[]);
 useEffect(()=>{
  if(file.previewBlob)return;
  if(file.pending){setMessage('Önizleme dosya eşitlendikten sonra hazırlanacak.');return;}
  if(!navigator.onLine){setMessage('İlk önizleme için internete bağlan.');return;}
  let config;try{config=JSON.parse(localStorage.getItem('defter-session-config')??'null');}catch{/* Login will supply config. */}
  if(!config?.url){setMessage('Önizleme için hesabına giriş yap ve eşitle.');return;}
  const controller=new AbortController(),timeout=setTimeout(()=>{controller.abort();setBusy(false);setMessage('Önizleme zaman aşımına uğradı. Yeniden deneyebilirsin.');},80000);let retryTimer:ReturnType<typeof setTimeout>|undefined;
  setBusy(true);setMessage('Belge önizlemesi hazırlanıyor…');
  void (async()=>{
   const binding=(await db.metadata.get('syncBinding'))?.value;
   const r=await fetch(config.url.replace(/\/$/,'')+'/api/v1/attachments/'+file.id+'/preview',{method:'POST',credentials:'include',cache:'no-store',headers:{'X-Defter-CSRF':'1',...(config.token?{Authorization:'Bearer '+config.token}:{})},signal:controller.signal});
   if(r.status===503){retryTimer=setTimeout(()=>setAttempt(n=>n+1),15000);throw Error('Önizleme sırası bekleniyor. Otomatik yeniden denenecek.');}
   if(r.status===401||r.status===403)throw Error('Önizleme için yeniden giriş yap.');
   if(!r.ok)throw Error('Bu belge için önizleme hazırlanamadı. Orijinal dosyayı indirerek açabilirsin.');
   const blob=await r.blob();if(blob.size>10*1024*1024||!(await blob.slice(0,5).text()).startsWith('%PDF-'))throw Error('Önizleme verisi doğrulanamadı.');
   if(controller.signal.aborted)return;
   await db.transaction('rw',db.attachments,db.metadata,async()=>{const current=await db.attachments.get(file.id);if(current&&!current.deletedAt&&current.sha256===file.sha256&&(await db.metadata.get('syncBinding'))?.value===binding)await db.attachments.update(file.id,{previewBlob:new Blob([blob],{type:'application/pdf'})});});
  })().catch(e=>{if(!controller.signal.aborted)setMessage(e instanceof Error?e.message:'Önizleme hazırlanamadı.');}).finally(()=>{clearTimeout(timeout);if(!controller.signal.aborted)setBusy(false);});
  return()=>{controller.abort();clearTimeout(timeout);clearTimeout(retryTimer);};
 },[file.id,file.sha256,file.pending,file.previewBlob,attempt]);
 return file.previewBlob?<><small>Belge önizlemesi · çevrimdışı hazır</small><Suspense fallback={<p>Belge açılıyor…</p>}><PdfPreview blob={file.previewBlob} name={file.name}/></Suspense></>:<div><p role="status">{message}</p>{!busy&&<button type="button" onClick={()=>setAttempt(n=>n+1)}>Önizlemeyi yeniden dene</button>}</div>;
}
