import {useEffect,useId,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import type {Editor} from '@tiptap/core';

const commands=[
  {value:'h1',label:'Başlık',hint:'Büyük başlık',search:'heading h1'},
  {value:'h2',label:'Alt başlık',hint:'Bölüm başlığı',search:'heading h2 orta'},
  {value:'h3',label:'Küçük başlık',hint:'Alt bölüm başlığı',search:'heading h3'},
  {value:'tasks',label:'Yapılacaklar listesi',hint:'İşaretlenebilir maddeler',search:'todo task görev checkbox liste'},
  {value:'bullet',label:'Madde işaretli liste',hint:'Maddeler',search:'bullet list'},
  {value:'numbered',label:'Numaralı liste',hint:'Sıralı maddeler',search:'number ordered list'},
  {value:'table',label:'Tablo',hint:'3 × 3 basit tablo',search:'table hücre satır sütun'},
  {value:'quote',label:'Alıntı',hint:'Alıntı bloğu',search:'quote'},
  {value:'code',label:'Kod bloğu',hint:'Birden fazla satır kod',search:'code'},
  {value:'p',label:'Normal metin',hint:'Yazmaya devam et',search:'paragraph paragraf'},
];
const normalize=(text:string)=>text.toLocaleLowerCase('tr').replaceAll('ı','i').normalize('NFD').replace(/[\u0300-\u036f]/g,'');
type Menu={from:number;to:number;query:string;items:typeof commands;active:number;left:number;top:number;height:number};

export default function SlashMenu({editor,readOnly,onCommand}:{editor:Editor;readOnly:boolean;onCommand:(value:string,range:{from:number;to:number})=>void}){
  const id=useId(),[menu,setMenu]=useState<Menu|null>(null),current=useRef<Menu|null>(null),dismissed=useRef('');
  const command=useRef(onCommand);command.current=onCommand;
  const popup=useRef<HTMLDivElement>(null);
  function set(next:Menu|null){current.current=next;setMenu(next);}
  function choose(index:number){const m=current.current;if(!m?.items[index])return;set(null);dismissed.current='';command.current(m.items[index].value,{from:m.from,to:m.to});}
  const chooseRef=useRef(choose);chooseRef.current=choose;
  useEffect(()=>{
    if(editor.isDestroyed)return;
    const dom=editor.view.dom;
    function update(){
      if(editor.isDestroyed)return;
      const {selection}=editor.state,{$from}=selection;
      // Only a fresh top-level paragraph is a command, never code, URLs or task text.
      const query=selection.empty&&$from.depth===1&&$from.parent.type.name==='paragraph'&&$from.parentOffset===$from.parent.content.size
        ? /^\/([^\s/]{0,40})$/.exec($from.parent.textContent)?.[1] : undefined;
      if(readOnly||!editor.isEditable||!editor.isFocused||editor.view.composing||query===undefined){dismissed.current='';set(null);return;}
      const from=$from.start(),signature=`${from}:${query}`;
      if(dismissed.current===signature){set(null);return;}
      const items=commands.filter(c=>normalize(`${c.label} ${c.search}`).includes(normalize(query)));
      if(!items.length){set(null);return;}
      const viewport=window.visualViewport,top=viewport?.offsetTop??0,left=viewport?.offsetLeft??0;
      const width=viewport?.width??innerWidth,height=viewport?.height??innerHeight,rect=editor.view.coordsAtPos(selection.from);
      const below=top+height-rect.bottom-16,above=rect.top-top-16,wanted=Math.min(300,items.length*48+32);
      const upwards=below<wanted&&above>below,maxHeight=Math.max(60,Math.min(wanted,upwards?above:below));
      const previous=current.current;
      set({from,to:selection.from,query,items,active:previous?.query===query?Math.min(previous.active,items.length-1):0,
        left:Math.max(left+12,Math.min(rect.left,left+width-Math.min(280,width-24)-12)),
        top:Math.max(top+8,upwards?rect.top-maxHeight-8:rect.bottom+8),height:maxHeight});
    }
    function key(event:KeyboardEvent){
      const m=current.current;if(!m||event.isComposing||editor.view.composing)return;
      if(event.key==='Escape'){dismissed.current=`${m.from}:${m.query}`;set(null);}
      else if(event.key==='ArrowDown'||event.key==='ArrowUp'){set({...m,active:(m.active+(event.key==='ArrowDown'?1:-1)+m.items.length)%m.items.length});}
      else if(event.key==='Enter')chooseRef.current(m.active);
      else if(event.key==='Tab'){dismissed.current=`${m.from}:${m.query}`;set(null);return;}
      else return;
      event.preventDefault();event.stopPropagation();
    }
    editor.on('transaction',update);editor.on('focus',update);editor.on('blur',update);
    dom.addEventListener('keydown',key,true);window.addEventListener('resize',update);window.addEventListener('scroll',update,true);
    window.visualViewport?.addEventListener('resize',update);window.visualViewport?.addEventListener('scroll',update);
    update();
    return ()=>{editor.off('transaction',update);editor.off('focus',update);editor.off('blur',update);dom.removeEventListener('keydown',key,true);window.removeEventListener('resize',update);window.removeEventListener('scroll',update,true);window.visualViewport?.removeEventListener('resize',update);window.visualViewport?.removeEventListener('scroll',update);};
  },[editor,readOnly]);
  useEffect(()=>{
    if(editor.isDestroyed)return;const dom=editor.view.dom;
    if(menu){dom.setAttribute('aria-controls',id);dom.setAttribute('aria-activedescendant',`${id}-${menu.active}`);popup.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({block:'nearest'});}
    else{dom.removeAttribute('aria-controls');dom.removeAttribute('aria-activedescendant');}
    return ()=>{dom.removeAttribute('aria-controls');dom.removeAttribute('aria-activedescendant');};
  },[editor,id,menu?.active,menu?.query]);
  if(!menu||readOnly)return null;
  return createPortal(<div ref={popup} className="slash-menu" style={{left:menu.left,top:menu.top,maxHeight:menu.height}}>
    <div className="slash-hint">Biçim seç · ↑ ↓ Enter · Esc kapatır</div>
    <div id={id} role="listbox" aria-label="Yazı komutları">{menu.items.map((item,index)=><button type="button" role="option" id={`${id}-${index}`} aria-selected={index===menu.active} key={item.value} tabIndex={-1} onPointerDown={e=>e.preventDefault()} onClick={()=>choose(index)}><strong>{item.label}</strong><span>{item.hint}</span></button>)}</div>
  </div>,document.body);
}
