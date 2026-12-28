import {useLayoutEffect,useRef} from 'react';
export default function NoteTitle({value,readOnly,onChange}:{value:string;readOnly:boolean;onChange:(value:string)=>void}){
 const ref=useRef<HTMLTextAreaElement>(null);
 function resize(){const el=ref.current;if(!el)return;el.style.height='0px';el.style.height=el.scrollHeight+'px';}
 useLayoutEffect(resize,[value]);
 useLayoutEffect(()=>{const el=ref.current;if(!el)return;let width=-1;const observer=new ResizeObserver(([entry])=>{if(entry.contentRect.width!==width){width=entry.contentRect.width;resize();}});observer.observe(el);return()=>observer.disconnect();},[]);
 return <textarea ref={ref} rows={1} className="title-input" aria-label="Not başlığı" placeholder="Başlıksız not" value={value} readOnly={readOnly} onChange={e=>onChange(e.target.value.replace(/[\r\n]+/g,' '))} onKeyDown={e=>{if(e.key==='Enter'&&!e.nativeEvent.isComposing){e.preventDefault();e.currentTarget.closest('.paper')?.querySelector<HTMLElement>('.tiptap')?.focus();}}}/>;
}
