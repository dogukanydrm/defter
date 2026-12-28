import {useEffect,useRef,useState} from 'react';
import type {Editor} from '@tiptap/core';
import {Search,ChevronUp,ChevronDown,X} from 'lucide-react';
import {findKey} from './find-extension';
import {revealHeadingPosition} from './heading-fold';

export default function FindInNote({editor,initialQuery=''}:{editor:Editor;initialQuery?:string}){
  const [open,setOpen]=useState(!!initialQuery),[query,setQuery]=useState(initialQuery);
  const [summary,setSummary]=useState({active:0,count:0,truncated:false}),input=useRef<HTMLInputElement>(null);
  const frame=useRef(0);
  function scroll(){const found=findKey.getState(editor.state);const hit=found?.matches[found.active];if(hit)revealHeadingPosition(editor.view,hit.from);cancelAnimationFrame(frame.current);frame.current=requestAnimationFrame(()=>{if(!editor.isDestroyed)editor.view.dom.querySelector('.find-hit-active')?.scrollIntoView({block:'center'});});}
  function focus(){setOpen(true);requestAnimationFrame(()=>{input.current?.focus();input.current?.select();});}
  function close(){setOpen(false);editor.commands.focus();}
  function step(delta:number){const state=findKey.getState(editor.state);if(!state?.matches.length)return;editor.view.dispatch(editor.state.tr.setMeta(findKey,{active:(state.active+delta+state.matches.length)%state.matches.length}));scroll();}
  useEffect(()=>{
    function update(){const state=findKey.getState(editor.state);if(state)setSummary({active:state.active,count:state.matches.length,truncated:state.truncated});}
    function key(e:KeyboardEvent){if((e.ctrlKey||e.metaKey)&&!e.altKey&&e.key.toLowerCase()==='f'&&document.activeElement?.closest('.editor-panel')){e.preventDefault();focus();}}
    editor.on('transaction',update);window.addEventListener('keydown',key);update();
    return ()=>{editor.off('transaction',update);window.removeEventListener('keydown',key);cancelAnimationFrame(frame.current);};
  },[editor]);
  useEffect(()=>{if(editor.isDestroyed)return;editor.view.dispatch(editor.state.tr.setMeta(findKey,{query:open?query:''}));if(open)scroll();},[editor,open,query]);
  return <div className={`note-find ${open?'find-expanded':'find-collapsed'}`} role="group" aria-label="Not içi arama">{!open?<button className="find-open" aria-label="Not içinde ara" aria-expanded={false} onClick={focus} title="Not içinde ara (Ctrl+F)"><Search size={17}/></button>:<>
    <Search size={16}/><input ref={input} aria-label="Not metninde ara" placeholder="Not metninde ara…" value={query} maxLength={200} onChange={e=>setQuery(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&!e.nativeEvent.isComposing){e.preventDefault();step(e.shiftKey?-1:1);}else if(e.key==='Escape'){e.preventDefault();close();}}}/>
    <span className="find-count" aria-live="polite" aria-label="Not içi eşleşmeler">{query.trim()?`${summary.count?summary.active+1:0} / ${summary.count}${summary.truncated?'+':''}`:'Ara'}</span>
    <button className="icon" aria-label="Önceki eşleşme" disabled={!summary.count} onClick={()=>step(-1)}><ChevronUp size={17}/></button><button className="icon" aria-label="Sonraki eşleşme" disabled={!summary.count} onClick={()=>step(1)}><ChevronDown size={17}/></button><button className="icon" aria-label="Not içi aramayı kapat" onClick={close}><X size={17}/></button>
  </>}</div>;
}
