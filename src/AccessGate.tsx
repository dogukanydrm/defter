import {useEffect,useState,type ReactNode} from 'react';
import SyncPanel from './SyncPanel';
import {db} from './db';

export default function AccessGate({children}:{children:ReactNode}){
  const [access,setAccess]=useState<'checking'|'open'|'locked'>('checking');
  useEffect(()=>{
    let disposed=false,sequence=0;
    async function check(){
      const attempt=++sequence;
      let result:'open'|'locked'='locked';
      try{
        const response=await fetch('/api/v1/auth/me',{credentials:'include',cache:'no-store',signal:AbortSignal.timeout(8000)});
        if(response.status>=500)throw new Error('Server unavailable');
        if(response.ok){
          const user=await response.json(),binding=await db.metadata.get('syncBinding');
          result=!binding||JSON.parse(binding.value)[2]===user.userId?'open':'locked';
        }else if(response.status===401){localStorage.setItem('defter-auth-required',location.origin);}
      }catch{
        // Previously configured personal devices retain offline access. This is
        // a UI gate, not encryption; server authorization always uses the cookie.
        if(localStorage.getItem('defter-session-config')&&!localStorage.getItem('defter-auth-required'))result='open';
      }
      if(!disposed&&attempt===sequence)setAccess(result);
    }
    void check();const timer=setInterval(check,60000);
    const changed=()=>void check();
    const storage=(e:StorageEvent)=>{if(!e.key||e.key==='defter-session-config'||e.key==='defter-auth-required')void check();};
    window.addEventListener('defter-auth-change',changed);window.addEventListener('storage',storage);
    window.addEventListener('online',changed);window.addEventListener('focus',changed);
    return()=>{disposed=true;clearInterval(timer);window.removeEventListener('defter-auth-change',changed);window.removeEventListener('storage',storage);window.removeEventListener('online',changed);window.removeEventListener('focus',changed);};
  },[]);
  if(access==='open')return children;
  return <main className="access-gate"><section><h1>defter.</h1><p>Kişisel notların için giriş yap.</p>{access==='checking'?<p>Oturum kontrol ediliyor…</p>:<SyncPanel loginScreen/>}<small>Herkese açık hesap oluşturma yok. Daha önce giriş yaptığın cihazda çevrimdışı kullanım devam eder.</small></section></main>;
}
