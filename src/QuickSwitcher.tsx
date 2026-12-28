import {useEffect,useId,useRef,useState,useMemo} from 'react';
import {Search,X} from 'lucide-react';
import type {Note} from './db';
import {foldSearch,SearchHighlight,searchSnippet} from './search';
import './quick-switcher.css';

export default function QuickSwitcher({notes,request,onChoose}:{notes:Note[];request:number;onChoose:(id:string)=>Promise<void>}){
 const dialog=useRef<HTMLDialogElement>(null),input=useRef<HTMLInputElement>(null),id=useId();
 const [query,setQuery]=useState(''),[index,setIndex]=useState(0),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const [isOpen,setIsOpen]=useState(false);
 const needle=foldSearch(query.trim());
 const choices=useMemo(()=>!isOpen?[]:notes.filter(n=>!needle||foldSearch(`${n.title}\n${n.body}\n${n.tags.join(' ')}`).includes(needle)).sort((a,b)=>{
  const score=(n:Note)=>needle?(foldSearch(n.title).startsWith(needle)?2:foldSearch(n.title).includes(needle)?1:0):0;
  return score(b)-score(a)||b.updatedAt-a.updatedAt||a.id.localeCompare(b.id);
 }).slice(0,40),[notes,needle,isOpen]);
 const active=Math.min(index,Math.max(0,choices.length-1));
 function open(){if(document.querySelector('dialog[open]'))return;setQuery('');setIndex(0);setError('');setIsOpen(true);dialog.current?.showModal();input.current?.focus();}
 useEffect(()=>{if(request)open();},[request]);
 useEffect(()=>{
  const key=(e:KeyboardEvent)=>{if((e.ctrlKey||e.metaKey)&&!e.altKey&&!e.shiftKey&&e.key.toLowerCase()==='k'&&!e.isComposing){if(document.querySelector('dialog[open]')!==dialog.current&&document.querySelector('dialog[open]'))return;e.preventDefault();if(!e.repeat)open();}};
  window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key);
 });
 useEffect(()=>{dialog.current?.querySelector('[aria-selected=true]')?.scrollIntoView({block:'nearest'});},[active,query]);
 async function choose(noteId:string){if(busy)return;setBusy(true);setError('');try{await onChoose(noteId);dialog.current?.close();}catch(e){setError(e instanceof Error?e.message:'Not açılamadı. Tekrar dene.');}finally{setBusy(false);}}
 return <dialog ref={dialog} className="appearance-dialog quick-switcher" aria-labelledby={`${id}-title`} onClose={()=>setIsOpen(false)} onCancel={e=>{if(busy)e.preventDefault();}}>
  <header><h2 id={`${id}-title`}>Nota geç</h2><button className="icon" aria-label="Hızlı geçişi kapat" disabled={busy} onClick={()=>dialog.current?.close()}><X size={20}/></button></header>
  <label className="quick-search"><Search size={18}/><input ref={input} role="combobox" aria-label="Geçilecek notu ara" aria-expanded="true" aria-autocomplete="list" aria-controls={`${id}-list`} aria-activedescendant={choices.length?`${id}-${choices[active].id}`:undefined} placeholder="Başlık, içerik veya etiket…" maxLength={200} value={query} disabled={busy} onChange={e=>{setQuery(e.target.value);setIndex(0);setError('');}} onKeyDown={e=>{if(e.nativeEvent.isComposing)return;if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();if(choices.length)setIndex((active+(e.key==='ArrowDown'?1:-1)+choices.length)%choices.length);}else if(e.key==='Enter'){e.preventDefault();if(choices[active])void choose(choices[active].id);}}}/></label>
  <div className="quick-results" role="listbox" aria-label="Not sonuçları" id={`${id}-list`}>{choices.map((n,i)=><button type="button" tabIndex={-1} role="option" id={`${id}-${n.id}`} aria-selected={i===active} key={n.id} disabled={busy} onPointerDown={e=>e.preventDefault()} onClick={()=>void choose(n.id)}><strong><SearchHighlight text={n.title.trim()||'Başlıksız not'} query={query}/></strong><span><SearchHighlight text={searchSnippet(n.body,query).slice(0,240)||'Boş not'} query={query}/></span></button>)}</div>
  {!choices.length&&<p role="status">{notes.length?'Eşleşen not bulunamadı.':'Henüz açık bir notun yok.'}</p>}
  <p className="quick-hint">{needle?'En fazla 40 sonuç':'Son düzenlenen notlar'} · ↑ ↓ seç · Enter aç · Esc kapat</p>
  {error&&<p role="alert">{error}</p>}
 </dialog>;
}
