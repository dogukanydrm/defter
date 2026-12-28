import {useRef,useState} from 'react';
import {History,X} from 'lucide-react';
import {historyFor} from './desktop-history';
import type {NoteContent} from './db';
import {copyHistory} from './note-history';
import './note-history.css';
type Page={versions:{version:number;savedAt:number;deleted:boolean}[];nextBefore:number|null};
export default function NoteHistory({noteId,beforeOpen,onCopy}:{noteId:string;beforeOpen:()=>Promise<boolean>;onCopy:(id:string)=>void}){
 const dialog=useRef<HTMLDialogElement>(null),generation=useRef(0),lock=useRef(false);
 const [versions,setVersions]=useState<Page['versions']>([]),[next,setNext]=useState<number|null>(null),[snapshot,setSnapshot]=useState<{serverVersion:number;payload:NoteContent}|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 async function action(work:()=>Promise<void>){if(lock.current)return;lock.current=true;setBusy(true);setError('');try{await work();}catch(e){setError(e instanceof Error?e.message:'Geçmiş açılamadı.');}finally{lock.current=false;setBusy(false);}}
 async function load(_more=false){
   const rows=await historyFor(noteId);
   setVersions(rows.map(n=>({version:n.localRevision,savedAt:n.updatedAt,deleted:!!n.deletedAt})));
   setNext(null);
 }
 async function open(){await action(async()=>{dialog.current?.showModal();setVersions([]);setSnapshot(null);setNext(null);if(!await beforeOpen())throw new Error('Önce notun kayıt hatasını düzelt.');await load();});}
 return <><button className="history-open" aria-label="Not geçmişi" title="Not geçmişi" onClick={()=>void open()}><History size={16}/><span className="history-label">Geçmiş</span></button>
 <dialog ref={dialog} className="appearance-dialog note-history" aria-labelledby="history-title" onCancel={e=>{if(busy)e.preventDefault();}} onClose={()=>{generation.current++;setSnapshot(null);}}>
  <header><h2 id="history-title">Not geçmişi</h2><button className="icon" disabled={busy} aria-label="Geçmişi kapat" onClick={()=>dialog.current?.close()}><X size={20}/></button></header>
  <p>Son 30 kayıt. Geri getirme yeni bir kopya oluşturur; mevcut not korunur.</p>
  <button disabled={busy} onClick={()=>void action(async()=>{setSnapshot(null);await load();})}>Yenile</button>
  {busy&&<p role="status">İşlem sürüyor…</p>}{error&&<p role="alert">{error}</p>}
  <div className="history-versions">{versions.map(v=><button disabled={busy} key={v.version} aria-pressed={snapshot?.serverVersion===v.version} onClick={()=>void action(async()=>{setSnapshot(null);const row=(await historyFor(noteId)).find(n=>n.localRevision===v.version);
      if(!row)throw Error('Sürüm artık mevcut değil.');
      setSnapshot({serverVersion:v.version,payload:row});})}>Sürüm {v.version} · {new Date(v.savedAt).toLocaleString('tr-TR')}{v.deleted?' · Silinmiş':''}</button>)}</div>
  {!busy&&!error&&!versions.length&&<p>Henüz önceki bir sürüm yok.</p>}
  {next&&<button disabled={busy} onClick={()=>void action(()=>load(true))}>Daha eski sürümler</button>}
  {snapshot&&<section className="history-preview" aria-label="Sürüm önizlemesi"><h3>{snapshot.payload.title||'Başlıksız not'}</h3><p>Metin önizlemesi — yazı biçimleri kopyada korunur.</p><pre>{snapshot.payload.body||'Boş not'}</pre><button className="start-note" disabled={busy} onClick={()=>void action(async()=>{const copy=await copyHistory(noteId,snapshot.payload);dialog.current?.close();onCopy(copy.id);})}>Bu sürümü kopya olarak geri getir</button></section>}
 </dialog></>;
}
