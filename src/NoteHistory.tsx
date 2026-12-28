import {useRef,useState} from 'react';
import {History,X} from 'lucide-react';
import {httpTransport,SyncHttpError} from './sync';
import type {RemoteNote} from './sync-contract';
import {copyHistory} from './note-history';
import './note-history.css';
type Page={versions:{version:number;savedAt:number;deleted:boolean}[];nextBefore:number|null};
export default function NoteHistory({noteId,beforeOpen,onCopy}:{noteId:string;beforeOpen:()=>Promise<boolean>;onCopy:(id:string)=>void}){
 const dialog=useRef<HTMLDialogElement>(null),generation=useRef(0),lock=useRef(false);
 const [versions,setVersions]=useState<Page['versions']>([]),[next,setNext]=useState<number|null>(null),[snapshot,setSnapshot]=useState<RemoteNote|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 function transport(){const config=JSON.parse(localStorage.getItem('defter-session-config')??'null');if(!config)throw new Error('Sürüm geçmişi için giriş yapmalısın.');return httpTransport(config);}
 async function action(work:()=>Promise<void>){if(lock.current)return;lock.current=true;setBusy(true);setError('');try{await work();}catch(e){setError(e instanceof SyncHttpError&&e.status===404?'Bu notun sürüm geçmişine ulaşılamadı. Not henüz eşitlenmemiş veya kalıcı silinmiş olabilir.':e instanceof TypeError||!navigator.onLine?'Geçmiş için internet bağlantısı gerekiyor. Bağlantın gelince Yenile’ye bas.':e instanceof Error?e.message:'Geçmiş yüklenemedi. Bağlantını kontrol edip tekrar dene.');}finally{lock.current=false;setBusy(false);}}
 async function load(more=false){const attempt=++generation.current;const data=await transport()(`notes/${noteId}/history${more&&next?`?before=${next}`:''}`) as Page;if(attempt!==generation.current)return;setVersions(v=>more?[...v,...data.versions]:data.versions);setNext(data.nextBefore);}
 async function open(){await action(async()=>{dialog.current?.showModal();setVersions([]);setSnapshot(null);setNext(null);if(!await beforeOpen())throw new Error('Önce notun kayıt hatasını düzelt.');await load();});}
 return <><button className="history-open" aria-label="Not geçmişi" title="Not geçmişi" onClick={()=>void open()}><History size={16}/><span className="history-label">Geçmiş</span></button>
 <dialog ref={dialog} className="appearance-dialog note-history" aria-labelledby="history-title" onCancel={e=>{if(busy)e.preventDefault();}} onClose={()=>{generation.current++;setSnapshot(null);}}>
  <header><h2 id="history-title">Not geçmişi</h2><button className="icon" disabled={busy} aria-label="Geçmişi kapat" onClick={()=>dialog.current?.close()}><X size={20}/></button></header>
  <p>Sunucuya eşitlenen sürümler. Geri getirme yeni bir kopya oluşturur; mevcut not korunur.</p>
  <button disabled={busy} onClick={()=>void action(async()=>{setSnapshot(null);await load();})}>Yenile</button>
  {busy&&<p role="status">İşlem sürüyor…</p>}{error&&<p role="alert">{error}</p>}
  <div className="history-versions">{versions.map(v=><button disabled={busy} key={v.version} aria-pressed={snapshot?.serverVersion===v.version} onClick={()=>void action(async()=>{setSnapshot(null);setSnapshot(await transport()(`notes/${noteId}/history/${v.version}`) as RemoteNote);})}>Sürüm {v.version} · {new Date(v.savedAt).toLocaleString('tr-TR')}{v.deleted?' · Silinmiş':''}</button>)}</div>
  {!busy&&!error&&!versions.length&&<p>Bu notun sunucu geçmişi henüz yok. Önce eşitlemenin tamamlanmasını bekle.</p>}
  {next&&<button disabled={busy} onClick={()=>void action(()=>load(true))}>Daha eski sürümler</button>}
  {snapshot&&<section className="history-preview" aria-label="Sürüm önizlemesi"><h3>{snapshot.payload.title||'Başlıksız not'}</h3><p>Metin önizlemesi — yazı biçimleri kopyada korunur.</p><pre>{snapshot.payload.body||'Boş not'}</pre><button className="start-note" disabled={busy} onClick={()=>void action(async()=>{const fresh=await transport()(`notes/${noteId}/history/${snapshot.serverVersion}`) as RemoteNote;const copy=await copyHistory(noteId,fresh.payload);dialog.current?.close();onCopy(copy.id);})}>Bu sürümü kopya olarak geri getir</button></section>}
 </dialog></>;
}
