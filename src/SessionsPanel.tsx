import {useState} from 'react';
import {authRequest} from './auth';
type Session={id:string;current:boolean;createdAt:number|null;lastSeenAt:number|null;expiresAt:number;device:string;ip:string};
const date=(value:number|null)=>value?new Date(value*1000).toLocaleString('tr-TR'):'Bilinmiyor';
export default function SessionsPanel({url}:{url:string}){
  const [rows,setRows]=useState<Session[]|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[confirm,setConfirm]=useState<string|null>(null);
  async function load(){setBusy(true);setError('');try{setRows((await authRequest<{sessions:Session[]}>(url,'sessions')).sessions);}catch(e){setError(e instanceof Error?e.message:'Oturumlar açılamadı.');}finally{setBusy(false);}}
  return <section className="sessions-panel" aria-label="Hesap oturumları"><button type="button" disabled={busy} onClick={()=>void load()}>Oturumları göster / yenile</button>
    {rows&&<><p>Bu liste hesabına giriş yapmış oturumları gösterir; siteyi ziyaret eden herkesi değil. Cihaz bilgisi tarayıcının bildirimidir.</p>{rows.map(row=><article key={row.id}><strong>{row.current?'Bu cihaz':'Diğer oturum'}</strong><p>{row.device}</p><small>IP: {row.ip||'Bilinmiyor'}<br/>Giriş: {date(row.createdAt)}<br/>Son erişim: {date(row.lastSeenAt)}<br/>Bitiş: {date(row.expiresAt)}</small>{!row.current&&<button type="button" disabled={busy} onClick={()=>setConfirm(row.id)}>Bu oturumu sonlandır</button>}{confirm===row.id&&<div><p>Bu cihazın sunucu erişimi kapanacak. Offline kopyalar uzaktan silinmez.</p><button type="button" disabled={busy} onClick={async()=>{setBusy(true);try{await authRequest(url,`sessions/${row.id}/revoke`,{});setConfirm(null);await load();}catch(e){setError(e instanceof Error?e.message:'Sonlandırılamadı.');}finally{setBusy(false);}}}>Evet, oturumu sonlandır</button><button type="button" onClick={()=>setConfirm(null)}>Vazgeç</button></div>}</article>)}</>}
    {error&&<p role="alert">{error}</p>}
  </section>;
}
