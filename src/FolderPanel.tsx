import {useEffect,useRef,useState} from 'react';
import {Folder,Plus,X,Pin,ChevronRight,ChevronDown,Layers} from 'lucide-react';
import {patchNote,type Note} from './db';
import {folderTree,saveFolder,saveGroup,liveContainer,sortFolders} from './folder-tree';
import {dismissConflict} from './recovery';
import {readWorkspace,saveWorkspace} from './workspace-state';
export default function FolderPanel({canDrop,onDropNotes,folders,groups,notes,view,navigate,beforeOpen}:{canDrop:()=>boolean;onDropNotes:(folderId:string)=>void;folders:Note[];groups:Note[];notes:Note[];view:string;navigate:(view:'all'|`folder:${string}`)=>void;beforeOpen:()=>Promise<boolean>}) {
  const [dropTarget,setDropTarget]=useState<string|null>(null);
  useEffect(()=>{const clear=()=>setDropTarget(null);window.addEventListener('dragend',clear);return()=>window.removeEventListener('dragend',clear);},[]);
  const dialog=useRef<HTMLDialogElement>(null);
  const [target,setTarget]=useState<Note|null>(null),[mode,setMode]=useState<'folder'|'group'>('folder'),[name,setName]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false),[deleting,setDeleting]=useState(false);
  const [groupId,setGroupId]=useState<string|null>(null),[pinned,setPinned]=useState(false),[collapsed,setCollapsed]=useState<Set<string>>(()=>new Set(readWorkspace().collapsed));
  useEffect(()=>saveWorkspace({collapsed:[...collapsed].slice(-200)}),[collapsed]);
  const liveGroups=groups.filter(liveContainer).sort(sortFolders),rows=folderTree(folders,groups);
  async function open(folder:Note|null,kind:'folder'|'group'='folder',group:string|null=null){if(!await beforeOpen())return;setTarget(folder);setMode(kind);setGroupId(folder?rows.find(r=>r.note.id===folder.id)?.parentId??null:group);setPinned(folder?.pinned??false);setName(folder?.title??'');setError('');setDeleting(false);dialog.current?.showModal();}
  async function perform(remove=false){
    setBusy(true);setError('');
    try{
      if(remove&&target){await patchNote(target.id,{deletedAt:Date.now()});if(mode==='folder')navigate('all');}
      else if(mode==='group')await saveGroup(target?.id??null,name);
      else {const folder=await saveFolder(target?.id??null,name,groupId,pinned);if(!target){setCollapsed(s=>{const next=new Set(s);if(groupId)next.delete(groupId);return next;});navigate(`folder:${folder.id}`);}}
      dialog.current?.close();
    }catch(e){setError(e instanceof Error?e.message:'Kaydedilemedi. Tekrar dene.');}finally{setBusy(false);}
  }
  function folderRow(f:Note){return <div className={`folder-row ${dropTarget===f.id?'drop-target':''}`} key={f.id} onDragOver={e=>{if(canDrop()){e.preventDefault();e.dataTransfer.dropEffect='move';setDropTarget(f.id);}}} onDragLeave={()=>setDropTarget(null)} onDrop={e=>{if(canDrop()){e.preventDefault();onDropNotes(f.id);}setDropTarget(null);}}><button className={`nav-item ${view===`folder:${f.id}`?'active':''}`} onClick={()=>navigate(`folder:${f.id}`)}><Folder size={16}/><b>{f.title}</b>{f.pinned&&<Pin size={12} aria-label="Sabitlenmiş klasör"/>}<span>{notes.filter(n=>n.folderId===f.id).length}</span></button><button className="icon" aria-label={`${f.title} klasörünü yönet`} onClick={()=>void open(f)}>⋯</button></div>;}
  return <section className="folders" aria-label="Klasörler">
    <div className="section-label">KLASÖRLER<div className="folder-create-actions"><button className="icon" aria-label="Klasör grubu oluştur" title="Klasör grubu oluştur" onClick={()=>void open(null,'group')}><Layers size={16}/></button><button className="icon" aria-label="Klasör oluştur" title="Klasör oluştur" onClick={()=>void open(null)}><Plus size={17}/></button></div></div>
    {rows.filter(r=>!r.parentId).map(r=>folderRow(r.note))}
    {liveGroups.map(g=>{const members=rows.filter(r=>r.parentId===g.id);return <section className="folder-group" key={g.id} aria-label={`${g.title} grubu`}><div className="folder-group-heading"><button className="group-toggle" aria-expanded={!collapsed.has(g.id)} onClick={()=>setCollapsed(s=>{const next=new Set(s);if(next.has(g.id))next.delete(g.id);else next.add(g.id);return next;})}>{collapsed.has(g.id)?<ChevronRight size={14}/>:<ChevronDown size={14}/>}<span>{g.title}</span></button><button className="icon" aria-label={`${g.title} grubuna klasör ekle`} onClick={()=>void open(null,'folder',g.id)}><Plus size={14}/></button><button className="icon" aria-label={`${g.title} grubunu yönet`} onClick={()=>void open(g,'group')}>⋯</button></div>{!collapsed.has(g.id)&&<div className="folder-group-members">{members.map(r=>folderRow(r.note))}{!members.length&&<p className="group-empty">Henüz klasör yok.</p>}</div>}</section>;})}
    {[...folders,...groups].filter(f=>f.syncError||f.syncState==='conflict').map(f=><p className="folder-warning" key={f.id}>{f.title}: {f.syncError||'Başka cihazdaki değişiklik korundu.'}{!f.syncError&&<button onClick={()=>void dismissConflict(f.id)}>Anladım</button>}</p>)}
    <dialog className="appearance-dialog folder-dialog" ref={dialog} aria-labelledby="folder-title" onCancel={e=>{if(busy)e.preventDefault();}}>
      <header><h2 id="folder-title">{mode==='group'?(target?'Grubu düzenle':'Yeni klasör grubu'):(target?'Klasörü düzenle':'Yeni klasör')}</h2><button className="icon" disabled={busy} aria-label="Klasör penceresini kapat" onClick={()=>dialog.current?.close()}><X size={20}/></button></header>
      {mode==='group'&&<p>Grup, klasörlerini bir başlık altında toplar. Notlar klasörlerde kalır.</p>}
      <form onSubmit={e=>{e.preventDefault();void perform();}}><label>{mode==='group'?'Grup adı':'Klasör adı'}<input autoComplete="off" autoFocus value={name} onChange={e=>setName(e.target.value)} maxLength={80}/></label>{mode==='folder'&&<><label>Grup<select aria-label="Klasör grubu" value={groupId??''} onChange={e=>setGroupId(e.target.value||null)}><option value="">Grup yok</option>{liveGroups.map(g=><option key={g.id} value={g.id}>{g.title}</option>)}</select></label><label className="folder-pin"><input type="checkbox" checked={pinned} onChange={e=>setPinned(e.target.checked)}/>Klasörü sabitle</label></>}<button className="start-note" disabled={busy||!name.trim()}>{target?'Kaydet':'Oluştur'}</button></form>
      {target&&<><button className="text-button" disabled={busy} onClick={()=>setDeleting(true)}>{mode==='group'?'Grubu sil':'Klasörü sil'}</button>{deleting&&<div className="folder-warning"><p>{mode==='group'?'Yalnızca grup başlığı silinecek. Klasörler ve içlerindeki notlar korunacak.':'Yalnızca klasör silinecek. İçindeki notlar Tüm notlar bölümünde kalacak.'}</p><button disabled={busy} onClick={()=>void perform(true)}>{mode==='group'?'Evet, grubu sil':'Evet, klasörü sil'}</button></div>}</>}
      {error&&<p role="alert">{error}</p>}
    </dialog>
  </section>;
}
