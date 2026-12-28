import {useEffect,useRef,useState} from 'react';
import {Palette,X} from 'lucide-react';
import {readAppearance,saveAppearance,type Appearance} from './appearance';
import type {SidebarSections} from './sidebar-preferences';
export default function AppearancePanel({sections,onSectionsChange}:{sections:SidebarSections;onSectionsChange:(value:SidebarSections)=>boolean}){
  const dialog=useRef<HTMLDialogElement>(null);
  const [value,setValue]=useState(readAppearance);
  const [error,setError]=useState(false);
  useEffect(()=>{const refresh=()=>setValue(readAppearance());window.addEventListener('storage',refresh);return()=>window.removeEventListener('storage',refresh);},[]);
  function change(patch:Partial<Appearance>){const next={...value,...patch};setValue(next);setError(!saveAppearance(next));}
  return <><button className="nav-item" onClick={()=>dialog.current?.showModal()}><Palette size={17}/>Görünüm</button>
    <dialog ref={dialog} className="appearance-dialog" aria-labelledby="appearance-title">
      <header><h2 id="appearance-title">Görünüm</h2><button className="icon" aria-label="Görünümü kapat" onClick={()=>dialog.current?.close()}><X size={20}/></button></header>
      <fieldset><legend>Tema</legend><div className="appearance-options">{([['system','Sistem'],['light','Açık'],['dark','Koyu']] as const).map(([mode,label])=><label key={mode}><input type="radio" name="mode" checked={value.mode===mode} onChange={()=>change({mode})}/>{label}</label>)}</div></fieldset>
      <fieldset><legend>Renk</legend><div className="appearance-options">{([['sage','Adaçayı'],['sand','Kum'],['blue','Mürekkep'],['rose','Gül']] as const).map(([palette,label])=><label key={palette}><input type="radio" name="palette" checked={value.palette===palette} onChange={()=>change({palette})}/><span className={`swatch ${palette}`}/>{label}</label>)}</div></fieldset>
      <fieldset><legend>Sayfa yerleşimi</legend><label><input type="checkbox" checked={value.centered} onChange={e=>change({centered:e.target.checked})}/> Not sayfasını ortala</label></fieldset>
      <fieldset><legend>Görünür bölümler</legend><div className="sidebar-options">{([['inbox','Gelen kutusu'],['tags','Etiketler'],['pinned','Sabitlenenler'],['tasks','Yapılacaklar']] as const).map(([key,label])=><label key={key}><input type="checkbox" checked={sections[key]} onChange={e=>setError(!onSectionsChange({...sections,[key]:e.target.checked}))}/>{label}</label>)}</div><p>Gizlediğin bölümler ve araçları görünmez; notların ve etiketlerin korunur.</p></fieldset>
      <p>Seçimin bu cihazda hatırlanır. Sistem seçeneği cihazının açık/koyu ayarını izler.</p>
      {error&&<p role="alert">Tercihin kaydedilemedi. Bu oturumda uygulanır.</p>}
    </dialog></>;
}
