import {useEffect,useState} from 'react';
async function request(path:string,options:RequestInit={}){const response=await fetch('/api/v1/reminders/'+path,{...options,credentials:'include',headers:{'Content-Type':'application/json','X-Defter-CSRF':'1'},signal:AbortSignal.timeout(15000)});if(!response.ok)throw Error(response.status===401?'Bildirimler için yeniden giriş yap.':'Bildirim ayarı kaydedilemedi. Bağlantını kontrol edip tekrar dene.');return response.json();}
export default function PushSettings(){
 const [config,setConfig]=useState<{available:boolean;publicKey:string;enabled:boolean}|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 useEffect(()=>{let active=true;const refresh=()=>void request('config').then(c=>{if(active)setConfig(c);}).catch(()=>{if(active)setConfig(null);});refresh();window.addEventListener('online',refresh);return()=>{active=false;window.removeEventListener('online',refresh);};},[]);
 const supported='Notification' in window&&'serviceWorker' in navigator&&'PushManager' in window;
 async function change(){setBusy(true);setError('');try{
  if(!config)return;
  if(config.enabled){await request('subscription',{method:'DELETE'});const reg=await navigator.serviceWorker.ready;await(await reg.pushManager.getSubscription())?.unsubscribe();setConfig({...config,enabled:false});return;}
  if(await Notification.requestPermission()!=='granted')throw Error('Bildirim izni verilmedi. Cihaz ayarlarından izin verebilirsin.');
  const reg=await Promise.race([navigator.serviceWorker.ready,new Promise<never>((_,reject)=>setTimeout(()=>reject(Error('Uygulama hazırlanıyor. Biraz sonra tekrar dene.')),15000))]);
  let sub=await reg.pushManager.getSubscription();if(!sub){const key=Uint8Array.from(atob(config.publicKey.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key});}
  await request('subscription',{method:'POST',body:JSON.stringify(sub.toJSON())});setConfig({...config,enabled:true});
 }catch(e){setError(e instanceof Error?e.message:'Bildirim açılamadı.');}finally{setBusy(false);}}
 return <div className="push-settings">{supported&&config?.available?<button disabled={busy} onClick={()=>void change()}>{config.enabled?'Bu cihazda bildirimleri kapat':'Bu cihazda bildirimleri aç'}</button>:<small>{supported?'Bildirim ayarı için bağlantı ve açık oturum gerekir.':'iPhone’da Defter’i ana ekrana ekleyip oradan açarak bildirimleri etkinleştir.'}</small>}{config?.enabled&&<small>Bu oturum açık kaldığı sürece bildirim gelir; çıkış yapmak veya oturum süresinin dolması bildirimleri durdurur.</small>}{error&&<p role="alert">{error}</p>}</div>;
}
