import {useRef,useState} from 'react';
import {useLiveQuery} from 'dexie-react-hooks';
import type {Editor} from '@tiptap/core';
import {Link,X} from 'lucide-react';
import {db,isNote} from './db';
import {foldSearch} from './search';
export default function NoteLinkPicker({editor,noteId}:{editor:Editor;noteId:string}){
  const dialog=useRef<HTMLDialogElement>(null),selection=useRef({from:0,to:0,document:''});
  const [query,setQuery]=useState(''),[error,setError]=useState('');
  const notes=useLiveQuery(()=>db.notes.filter(n=>isNote(n)&&!n.deletedAt&&!n.purgedAt&&n.id!==noteId).toArray(),[noteId],[]);
  const choices=notes.filter(n=>foldSearch(n.title).includes(foldSearch(query.trim()))).sort((a,b)=>b.updatedAt-a.updatedAt).slice(0,50);
  function open(){selection.current={from:editor.state.selection.from,to:editor.state.selection.to,document:JSON.stringify(editor.getJSON())};setQuery('');setError('');dialog.current?.showModal();}
  function apply(id:string|null){
    if(editor.isDestroyed||!editor.isEditable||JSON.stringify(editor.getJSON())!==selection.current.document){setError('Not değişti. Pencereyi kapatıp metni yeniden seç.');return;}
    const {from,to}=selection.current,chain=editor.chain().focus().setTextSelection({from,to});
    if(id===null)chain.extendMarkRange('noteLink').unsetMark('noteLink').run();
    else {const target=notes.find(n=>n.id===id);if(!target){setError('Not artık bulunamadı.');return;}if(from!==to)chain.setMark('noteLink',{noteId:id}).run();else chain.insertContent({type:'text',text:target.title.trim()||'Başlıksız not',marks:[{type:'noteLink',attrs:{noteId:id}}]}).run();}
    dialog.current?.close();
  }
  return <><button aria-label="Nota bağlantı ekle" title="Nota bağlantı ekle" onMouseDown={e=>e.preventDefault()} onClick={open}><Link size={17}/></button>
    <dialog ref={dialog} className="appearance-dialog note-link-dialog" aria-labelledby="note-link-title"><header><h2 id="note-link-title">Nota bağlantı</h2><button type="button" className="icon" aria-label="Bağlantı penceresini kapat" onClick={()=>dialog.current?.close()}><X size={20}/></button></header>
      <p>Seçili metne bağlantı ekle veya not başlığını yazıya yerleştir.</p><input aria-label="Bağlanacak notu ara" placeholder="Not başlığında ara…" value={query} onChange={e=>setQuery(e.target.value)}/>
      <div className="link-choices">{choices.map(n=><button key={n.id} onClick={()=>apply(n.id)}>{n.title.trim()||'Başlıksız not'}</button>)}{!choices.length&&<p>Uygun not bulunamadı.</p>}</div>
      <button onClick={()=>apply(null)}>Seçili bağlantıyı kaldır</button>{error&&<p role="alert">{error}</p>}
    </dialog></>;
}
