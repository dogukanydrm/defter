import {useId,useState} from 'react';
import {useLiveQuery} from 'dexie-react-hooks';
import {db,isNote} from './db';
import {foldSearch} from './search';
export default function TagEntry({selected,onAdd}:{selected:string[];onAdd:(tag:string)=>void}){
  const [value,setValue]=useState(''),[open,setOpen]=useState(false),[index,setIndex]=useState(0),id=useId();
  const known=useLiveQuery(async()=>[...new Set((await db.notes.toArray()).filter(n=>isNote(n)&&!n.deletedAt&&!n.purgedAt).flatMap(n=>n.tags))].sort((a,b)=>a.localeCompare(b,'tr')),[],[]);
  const text=value.trim().replace(/^#+/,'').toLocaleLowerCase('tr');
  const options=text?known.filter(t=>!selected.includes(t)&&foldSearch(t).startsWith(foldSearch(text))).slice(0,8):[];
  const shown=open&&options.length>0;
  function add(tag=text){if(tag&&!selected.includes(tag))onAdd(tag);setValue('');setOpen(false);setIndex(0);}
  return <form className="tag-entry" onSubmit={e=>{e.preventDefault();add(shown?options[Math.min(index,options.length-1)]:text);}}>
    <input aria-label="Etiket ekle" role="combobox" aria-autocomplete="list" aria-expanded={shown} aria-controls={shown?id:undefined} aria-activedescendant={shown?`${id}-${Math.min(index,options.length-1)}`:undefined} placeholder="+ Etiket ekle" maxLength={40} value={value} onFocus={()=>setOpen(true)} onChange={e=>{setValue(e.target.value);setOpen(true);setIndex(0);}} onBlur={()=>add()} onKeyDown={e=>{if(e.nativeEvent.isComposing)return;if(shown&&(e.key==='ArrowDown'||e.key==='ArrowUp')){e.preventDefault();setIndex(i=>(i+(e.key==='ArrowDown'?1:-1)+options.length)%options.length);}else if(e.key==='Escape'){e.preventDefault();e.stopPropagation();setOpen(false);}}}/>
    {shown&&<div className="tag-suggestions" role="listbox" aria-label="Etiket önerileri" id={id}>{options.map((tag,i)=><button type="button" role="option" aria-selected={i===index} key={tag} id={`${id}-${i}`} onPointerDown={e=>e.preventDefault()} onClick={()=>add(tag)}>#{tag}</button>)}</div>}
  </form>;
}
