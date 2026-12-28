import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from './db';
import { syncOnce, SyncHttpError, type SyncConfig } from './sync';
import { authRequest } from './auth';
import {syncAttachments} from './attachments';
import SessionsPanel from './SessionsPanel';

function load(): SyncConfig | null {
  sessionStorage.removeItem('defter-sync'); // retire JavaScript-readable legacy secrets
  try {return JSON.parse(localStorage.getItem('defter-session-config') ?? 'null');} catch {return null;}
}
function requiresLogin(config:SyncConfig|null) {
  return !!config && localStorage.getItem('defter-auth-required')===config.url;
}
export default function SyncPanel({loginScreen=false}:{loginScreen?:boolean}={}) {
  const [config,setConfig]=useState<SyncConfig|null>(load);
  const [open,setOpen]=useState(false);
  const [url,setUrl]=useState(config?.url ?? window.location.origin);
  const [username,setUsername]=useState('');
  const [password,setPassword]=useState('');
  const [rememberMe,setRememberMe]=useState(false);
  const [needsLogin,setNeedsLogin]=useState(()=>requiresLogin(config));
  const [authBusy,setAuthBusy]=useState(false);
  const [message,setMessage]=useState('');
  const [busy,setBusy]=useState(false);
  const [online,setOnline]=useState(navigator.onLine);
  const [trigger,setTrigger]=useState(0);
  const pending=useLiveQuery(async()=>(await db.outbox.count())+(await db.inFlight.count())+(await db.attachments.filter(a=>a.pending||(!a.deletedAt&&!a.blob)).count()),[],0);
  const conflicts=useLiveQuery(()=>db.notes.where('syncState').equals('conflict').count(),[],0);
  const blocked=useLiveQuery(()=>db.notes.filter(note=>!!note.syncError).count(),[],0);
  useEffect(()=>{
    const on=()=>setOnline(true),off=()=>setOnline(false);
    window.addEventListener('online',on);window.addEventListener('offline',off);
    return()=>{window.removeEventListener('online',on);window.removeEventListener('offline',off);};
  },[]);
  useEffect(()=>{
    // Only origin/preferences are shared here. Credentials remain in HttpOnly cookies.
    const changed=(e:StorageEvent)=>{
      if(e.key!=='defter-session-config'&&e.key!=='defter-auth-required'&&e.key!==null)return;
      const next=load();setConfig(next);setNeedsLogin(requiresLogin(next));setMessage('');
      if(next)setUrl(next.url);
    };
    window.addEventListener('storage',changed);
    return()=>window.removeEventListener('storage',changed);
  },[]);
  useEffect(()=>{
    if(!config || !online || needsLogin){setBusy(false);return;}
    let disposed=false;let timer:ReturnType<typeof setTimeout>;let failures=0;
    async function run(){
      if(disposed)return;setBusy(true);
      let unauthorized=false;
      try{await syncOnce(config!);await syncAttachments(config!);failures=0;if(!disposed)setMessage('');}
      catch(error){
        unauthorized=error instanceof SyncHttpError&&error.status===401;
        failures++;
        if(!disposed){
          if(unauthorized){localStorage.setItem('defter-auth-required',config!.url);setNeedsLogin(true);window.dispatchEvent(new Event('defter-auth-change'));}
          setMessage(unauthorized?'':error instanceof Error?error.message:'Bağlantı bekleniyor.');
        }
      }
      finally{if(!disposed){setBusy(false);if(!unauthorized)timer=setTimeout(run,Math.min(60000,failures?2000*2**Math.min(failures,5):5000));}}
    }
    void run();return()=>{disposed=true;clearTimeout(timer);};
  },[config,online,trigger,needsLogin]);
  const status=needsLogin?'Tekrar giriş gerekli':!online?'Çevrimdışı':blocked?'Not düzeltmesi gerekiyor':conflicts?'Çakışma var':message?'Bağlantı bekleniyor':busy&&pending?'Eşitleniyor':config?(pending?'Kaydedildi · eşitleme bekliyor':'Eşitlendi'):'Bu cihazda kayıtlı';
  const quiet=!open&&!needsLogin&&online&&!blocked&&!conflicts&&!message&&(!config||!pending);
  return <div className="sync-panel">
    <button className="text-button" onClick={()=>setOpen(!open)} aria-expanded={open} title={status}>{needsLogin?'Tekrar giriş yap':config?'Hesap':'Giriş yap'}</button>
    <p className={quiet?'status-visually-hidden':undefined} aria-live="polite">{status}</p>
    {needsLogin && <small role="alert">Oturumun sona erdi veya kapatıldı. Notların bu cihazda korunuyor; eşitlemenin sürmesi için tekrar giriş yap.</small>}
    {!!blocked && <small role="alert">{blocked} not eşitlenemedi. İlgili nottaki uyarıyı kontrol et; içeriği bu cihazda korunuyor.</small>}
    {message && <small>{message}</small>}
    {open && (loginScreen || !config || needsLogin) && <form onSubmit={async e=>{
      e.preventDefault();if(authBusy)return;setAuthBusy(true);setMessage('');
      try{
        const parsed=new URL(url);if(parsed.protocol!=='https:'&&!(parsed.protocol==='http:'&&['localhost','127.0.0.1'].includes(parsed.hostname)))throw new Error('HTTPS adresi gerekli.');
        const user=await authRequest(url,'login',{username,password,rememberMe});setPassword('');
        const binding=await db.metadata.get('syncBinding');
        if(binding && JSON.parse(binding.value)[2]!==user.userId){await authRequest(url,'logout',{});throw new Error('Bu tarayıcı başka hesaba bağlı. Ayrı tarayıcı profili kullan.');}
        const next={url:url.replace(/\/$/,'')};localStorage.setItem('defter-session-config',JSON.stringify(next));
        localStorage.removeItem('defter-auth-required');setNeedsLogin(false);setConfig(next);setOpen(false);setRememberMe(false);
        window.dispatchEvent(new Event('defter-auth-change'));
        if(navigator.storage?.persist)void navigator.storage.persist();
      }catch(error){setPassword('');setMessage(error instanceof Error?error.message:'Giriş yapılamadı.');}
      finally{setAuthBusy(false);}
    }}>
      {import.meta.env.DEV && <label>Sunucu adresi<input aria-label="Sync sunucu adresi" type="url" required value={url} onChange={e=>setUrl(e.target.value)}/></label>}
      <label>Kullanıcı adı veya e-posta<input aria-label="Kullanıcı adı" autoComplete="username" required value={username} onChange={e=>setUsername(e.target.value)}/></label>
      <label>Parola<input aria-label="Parola" type="password" autoComplete="current-password" required value={password} onChange={e=>setPassword(e.target.value)}/></label>
      <label className="remember-device"><input type="checkbox" checked={rememberMe} disabled={authBusy} onChange={e=>setRememberMe(e.target.checked)}/>Bu cihazda beni hatırla</label>
      <small>{rememberMe?'30 gün açık kalır. Yalnızca kendi cihazında seç.':'Normal giriş 7 gün geçerlidir.'}</small>
      <button className="text-button" type="submit" disabled={authBusy}>{authBusy?'Giriş yapılıyor…':'Oturum aç'}</button>
    </form>}
      {config && open && !loginScreen && <><button type="button" disabled={authBusy} onClick={async()=>{
        try{await authRequest(config.url,'logout',{});localStorage.removeItem('defter-session-config');localStorage.removeItem('defter-auth-required');setNeedsLogin(false);setConfig(null);setRememberMe(false);setBusy(false);setMessage('Çıkış yapıldı. Notların bu cihazda kalır.');window.dispatchEvent(new Event('defter-auth-change'));}
        catch{setMessage('Güvenli çıkış için bağlantı gerekli.');}
      }}>Çıkış yap</button><small>Çıkış, çevrimdışı notlarını cihazdan silmez.</small></>}
    {config&&open&&!needsLogin&&!loginScreen&&<SessionsPanel url={config.url}/>}
    {config && open && !needsLogin && !loginScreen && <button className="text-button" disabled={busy} onClick={()=>setTrigger(n=>n+1)}>Şimdi eşitle</button>}
  </div>;
}

