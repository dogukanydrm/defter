import {attachmentIds} from './rich-text';
import { useEffect, useRef, useState, useMemo, lazy, Suspense, type RefObject } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowLeft, BookOpen, Check, ChevronRight, Hash, Inbox, Menu, Pin, Plus, Search, ListTodo, Trash2, Undo2, X, Feather, Maximize2, Minimize2 } from 'lucide-react';
import { createNote, db, patchNote, isFolder, isNote, effectiveFolder, type Note } from './db';
const RichEditor=lazy(()=>import('./RichEditor'));
import SyncPanel from './SyncPanel';
import BackupPanel from './BackupPanel';
import FolderPanel from './FolderPanel';
import {folderTree} from './folder-tree';
import NoteTitle from './NoteTitle';
import AppearancePanel from './AppearancePanel';
import {readSidebar,saveSidebar,sidebarKey,type SidebarSections} from './sidebar-preferences';
import { dismissConflict, recoverConflict, permanentlyDelete } from './sync';
import { noteIssue } from './note-limits';
import {foldSearch,SearchHighlight,searchSnippet} from './search';
import TagEntry from './TagEntry';
import QuickSwitcher from './QuickSwitcher';
import Attachments from './AttachmentPanel';
import NoteHistory from './NoteHistory';
import {organizeNotes,type BulkPatch} from './organize-notes';
import './bulk-notes.css';
import {readWorkspace,saveWorkspace} from './workspace-state';
import TaskOverview from './TaskOverview';
import {collectTasks,taskSchedule,type TaskEntry,type TaskTarget} from './tasks';

type View = 'all' | 'inbox' | 'pinned' | 'trash' | 'tasks' | `tag:${string}` | `folder:${string}`;
const titles: Record<string, string> = { all: 'Tüm notlar', inbox: 'Gelen kutusu', pinned: 'Sabitlenenler', trash: 'Çöp kutusu', tasks:'Yapılacaklar' };
const date = (time: number) => new Date(time).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' });
export default function App() {
  const leave = useRef<() => Promise<boolean>>(async () => true);
  const [view, setView] = useState<View>('all');
  const [sections,setSections]=useState(readSidebar);
  function changeSections(next:SidebarSections){setSections(next);return saveSidebar(next);}
  useEffect(()=>{const refresh=(e:StorageEvent)=>{if(e.key===sidebarKey||e.key===null)setSections(readSidebar());};window.addEventListener('storage',refresh);return()=>window.removeEventListener('storage',refresh);},[]);
  useEffect(()=>{if((view==='inbox'||view==='pinned'||view==='tasks')&&!sections[view])setView('all');},[sections,view]);
  const [quickRequest,setQuickRequest]=useState(0);
  const openQuick=()=>setQuickRequest(n=>n+1);
  const [query, setQuery] = useState('');
  const [showFilters,setShowFilters]=useState(false),[folderFilter,setFolderFilter]=useState(''),[tagFilter,setTagFilter]=useState('');
  useEffect(()=>{if(!sections.tags){setTagFilter('');if(view.startsWith('tag:'))setView('all');}},[sections.tags,view]);
  const [selected, setSelected] = useState<string | null>(null);
  const [restored,setRestored]=useState(false);
  const [taskTarget,setTaskTarget]=useState<TaskTarget|null>(null);
  const [menu, setMenu] = useState(false);
  const [linkHistory,setLinkHistory]=useState<string[]>([]);
  const [focusNoteId,setFocusNoteId]=useState<string|null>(null);
  const [error, setError] = useState('');
  const [bulkMode,setBulkMode]=useState(false),[checked,setChecked]=useState<Set<string>>(()=>new Set()),[bulkFolder,setBulkFolder]=useState(''),[bulkBusy,setBulkBusy]=useState(false),[bulkMessage,setBulkMessage]=useState(''),[bulkError,setBulkError]=useState('');
  const dragging=useRef<string[]>([]),bulkLock=useRef(false);
  const records = useLiveQuery(() => db.notes.toArray().catch(() => { setError('Notların açılamadı. Tarayıcının yerel depolamaya izin verdiğinden emin ol ve sayfayı yenile.'); return [] as Note[]; }), []);
  const tasks=useMemo(()=>collectTasks(records??[]),[records]);
  const folders=useMemo(()=>(records??[]).filter(isFolder),[records]);
  const groups=useMemo(()=>(records??[]).filter(n=>n.kind==='group'),[records]);
  const notes=useMemo(()=>records?.filter(n=>isNote(n)&&!n.purgedAt),[records]);
  const active = useMemo(()=>(notes ?? []).filter(n => !n.deletedAt),[notes]);
  const tags = useMemo(()=>[...new Set(active.flatMap(n => n.tags))].sort((a,b) => a.localeCompare(b, 'tr')),[active]);
  const scopeFolder=view.startsWith('folder:')?view.slice(7):folderFilter,scopeTag=sections.tags?(view.startsWith('tag:')?view.slice(4):tagFilter):'';
  const filterTags=[...new Set([...(view==='trash'?(notes??[]).filter(n=>n.deletedAt).flatMap(n=>n.tags):tags),...(scopeTag?[scopeTag]:[])])].sort((a,b)=>a.localeCompare(b,'tr'));
  const needle=foldSearch(query.trim());
  const filtered = useMemo(()=>(notes ?? []).filter(n => {
    if(scopeFolder && effectiveFolder(n,folders)!==scopeFolder)return false;
    if(scopeTag && !n.tags.includes(scopeTag))return false;
    if (view === 'trash' ? !n.deletedAt : n.deletedAt) return false;
    if (view === 'inbox' && !n.inbox || view === 'pinned' && !n.pinned || view.startsWith('tag:') && !n.tags.includes(view.slice(4))) return false;
    return !needle||foldSearch(`${n.title} ${n.body} ${n.tags.join(' ')}`).includes(needle);
  }).sort((a,b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt - a.updatedAt),[notes,folders,scopeFolder,scopeTag,view,needle]);
  const chosen=filtered.filter(n=>!n.deletedAt&&checked.has(n.id)).map(n=>n.id);
  useEffect(()=>{setChecked(new Set());setBulkMessage('');setBulkError('');if(view==='trash'||view==='tasks')setBulkMode(false);},[view,query,folderFilter,tagFilter]);
  async function runBulk(ids:string[],patch:BulkPatch){
    if(bulkLock.current)return;bulkLock.current=true;setBulkBusy(true);setBulkError('');setBulkMessage('');
    try{if(!await leave.current())throw new Error('Önce açık notun kayıt hatasını düzelt.');const count=await organizeNotes(ids,patch);setBulkMessage(count?`${count} not güncellendi.`:'Notlar zaten bu durumda.');setChecked(new Set());setBulkMode(false);setSelected(null);}
    catch(e){setBulkError(e instanceof Error?e.message:'Notlar güncellenemedi.');}finally{bulkLock.current=false;setBulkBusy(false);}
  }
  const note = notes?.find(n => n.id === selected);
  const focused=!!note&&focusNoteId===note.id;
  useEffect(()=>{
    if(records===undefined||restored)return;
    const id=readWorkspace().selected;
    if(records.some(n=>n.id===id&&isNote(n)&&!n.deletedAt&&!n.purgedAt))setSelected(id);
    setRestored(true);
  },[records,restored]);
  useEffect(()=>{
    if(restored)saveWorkspace({selected:note&&!note.deletedAt&&!note.purgedAt?note.id:null});
  },[restored,note?.id,note?.deletedAt,note?.purgedAt]);
  useEffect(()=>{if(focusNoteId&&note?.id!==focusNoteId)setFocusNoteId(null);},[focusNoteId,note?.id]);
  useEffect(()=>{
    if(!focused)return;
    const escape=(e:KeyboardEvent)=>{
      if(e.key!=='Escape'||e.defaultPrevented||e.isComposing||document.querySelector('dialog[open],.delete-confirm,.slash-menu')||document.activeElement?.tagName==='SELECT'||(e.target instanceof Element&&e.target.closest('.note-find')))return;
      // Run before the editor's own Escape binding, but leave open controls alone.
      e.preventDefault();e.stopPropagation();setFocusNoteId(null);
    };
    window.addEventListener('keydown',escape,true);return()=>window.removeEventListener('keydown',escape,true);
  },[focused]);
  const heading = titles[view] ?? (view.startsWith('folder:') ? folders.find(f=>f.id===view.slice(7)&&!f.deletedAt)?.title ?? 'Tüm notlar' : view.slice(4));
  useEffect(()=>{if(records&&view.startsWith('folder:')&&view!=='folder:unfiled'&&folders.some(f=>f.id===view.slice(7)&&!!f.deletedAt))setView('all');},[records,view]);
  useEffect(()=>{if(records&&folderFilter&&!folders.some(f=>f.id===folderFilter&&!f.deletedAt))setFolderFilter('');},[records,folderFilter]);
  async function chooseQuick(id:string){
    if(!await leave.current())throw new Error('Önce açık notun kayıt hatasını düzelt.');
    const target=await db.notes.get(id);
    if(!target||!isNote(target)||target.deletedAt||target.purgedAt)throw new Error('Bu not artık mevcut değil.');
    setBulkMode(false);setChecked(new Set());setView('all');setQuery('');setFolderFilter('');setTagFilter('');setShowFilters(false);setTaskTarget(null);setLinkHistory([]);setMenu(false);setSelected(id);if(focused)setFocusNoteId(id);
  }
  async function openLinked(id:string,back=false){
    if(!await leave.current())return;
    const target=await db.notes.get(id);if(!target||!isNote(target)||target.deletedAt||target.purgedAt){setError('Bağlantının hedefi bu cihazda yok veya silinmiş. Eşitlemeyi bekleyip tekrar deneyebilirsin.');return;}
    setBulkMode(false);setChecked(new Set());setError('');setTaskTarget(null);setLinkHistory(h=>back?h.slice(0,-1):selected?[...h,selected]:h);setSelected(id);if(focused)setFocusNoteId(id);
  }
  async function navigate(next: View) { if (!await leave.current()) return; setBulkMode(false);setChecked(new Set());setView(next);setLinkHistory([]);setTaskTarget(null);setFolderFilter('');setTagFilter('');setShowFilters(false); setSelected(null); setMenu(false); }
  async function openTask(note:Note,task?:TaskEntry){if(!await leave.current())return;setLinkHistory([]);setSelected(note.id);setTaskTarget(task?{noteId:note.id,path:task.path,document:note.richText!}:null);}
  const [reminder,setReminder]=useState(()=>{const q=new URLSearchParams(location.search);return q.get('reminderNote')?{noteId:q.get('reminderNote')!,taskId:q.get('reminderTask')}:null;});
  useEffect(()=>{const receive=(e:MessageEvent)=>{if(e.data?.type==='defter-reminder'&&typeof e.data.noteId==='string')setReminder({noteId:e.data.noteId,taskId:e.data.taskId});};navigator.serviceWorker?.addEventListener('message',receive);return()=>navigator.serviceWorker?.removeEventListener('message',receive);},[]);
  useEffect(()=>{if(!reminder)return;const target=active.find(n=>n.id===reminder.noteId);if(!target)return;const task=tasks.find(t=>t.note.id===target.id&&taskSchedule(t).taskId===reminder.taskId);void openTask(target,task);setReminder(null);history.replaceState(null,'',location.pathname);},[reminder,records]);

  async function add() {
    if (!await leave.current()) return;
    try { const folderId=view.startsWith('folder:')&&view!=='folder:unfiled'?view.slice(7):null; const n = await createNote(db,{folderId}); setBulkMode(false);setChecked(new Set());setQuery('');setLinkHistory([]);setTaskTarget(null);setFolderFilter('');setTagFilter(''); if(!view.startsWith('folder:'))setView('all'); setSelected(n.id); setMenu(false); }
    catch { setError('Yeni not oluşturulamadı. Depolama alanını kontrol edip tekrar dene.'); }
  }
  return <div className={`app ${selected ? 'has-selection' : ''} ${focused?'focus-mode':''}`}>
    <QuickSwitcher notes={active} request={quickRequest} onChoose={chooseQuick}/>
    {menu && <button className="scrim" aria-label="Menüyü kapat" onClick={() => setMenu(false)} />}
    <aside className={`sidebar ${menu ? 'open' : ''}`}>
      <div className="brand"><BookOpen size={27}/><span>defter<span className="brand-dot">.</span></span><button className="mobile icon" aria-label="Menüyü kapat" onClick={() => setMenu(false)}><X size={20}/></button></div>
      <div className="notebook-label">KİŞİSEL ALANIN</div>
      <button className="new-note" onClick={add}><Plus size={19}/> Yeni not <span>＋</span></button>
      <nav aria-label="Not görünümleri">
        {([{id:'all', label:'Tüm notlar', icon:BookOpen, count:active.length}, {id:'inbox',label:'Gelen kutusu',icon:Inbox,count:active.filter(n=>n.inbox).length}, {id:'pinned',label:'Sabitlenenler',icon:Pin,count:active.filter(n=>n.pinned).length},{id:'tasks',label:'Yapılacaklar',icon:ListTodo,count:tasks.filter(t=>!t.checked).length}] as const).filter(item=>item.id==='all'||sections[item.id]).map(item => <button key={item.id} className={`nav-item ${view === item.id ? 'active' : ''}`} onClick={() => navigate(item.id)} aria-current={view === item.id ? 'page' : undefined}><item.icon size={18}/>{item.label}<span>{item.count}</span></button>)}
      </nav>
      <FolderPanel canDrop={()=>dragging.current.length>0&&!bulkLock.current} onDropNotes={folderId=>{const ids=[...dragging.current];dragging.current=[];void runBulk(ids,{folderId});}} groups={groups} folders={folders} notes={active} view={view} navigate={next=>void navigate(next)} beforeOpen={()=>leave.current()}/>{sections.tags&&<><div className="section-label">ETİKETLER <Hash size={13}/></div>
      <div className="tag-nav">{tags.length ? tags.map(tag => <button key={tag} onClick={() => navigate(`tag:${tag}`)} className={`nav-item ${view === `tag:${tag}` ? 'active' : ''}`}><Hash size={16}/>{tag}<span>{active.filter(n=>n.tags.includes(tag)).length}</span></button>) : <p className="tag-hint">Bir nota etiket eklediğinde<br/>burada görünür.</p>}</div></>}
      <div className="sidebar-bottom"><AppearancePanel sections={sections} onSectionsChange={changeSections}/><SyncPanel/><BackupPanel beforeOpen={()=>leave.current()}/><button className={`nav-item ${view === 'trash' ? 'active' : ''}`} onClick={()=>navigate('trash')}><Trash2 size={17}/>Çöp kutusu<span>{(notes??[]).filter(n=>n.deletedAt).length || ''}</span></button></div>
    </aside>
    <section className="note-list" aria-label="Not listesi">
      <header className="list-header"><div><button className="mobile icon" aria-label="Menüyü aç" onClick={()=>setMenu(true)}><Menu size={21}/></button><h1>{heading}</h1><span className="count">{view==='tasks'?tasks.filter(t=>!t.checked).length:filtered.length}</span><button className="icon quick-open" aria-label="Hızlı not geçişi" title="Nota geç (Ctrl+K / ⌘K)" onClick={openQuick}><Search size={18}/></button></div>{(view==='tasks'||view==='inbox'||view==='trash')&&<p>{view==='tasks'?'Notlarından toplanan yapılacaklar.':view==='inbox'?'Daha sonra düzenleyeceklerin.':'Silinen notlarını geri alabilirsin.'}</p>}</header>
      {view==='tasks'?<TaskOverview tasks={tasks} loading={records===undefined} beforeChange={()=>leave.current()} openNote={(note,task)=>void openTask(note,task)}/>:<>
      <label className="search"><Search size={17}/><input aria-label="Notlarda ara" placeholder="Notlarda ara…" maxLength={200} value={query} onChange={e=>setQuery(e.target.value)}/>{query && <button className="icon" aria-label="Aramayı temizle" onClick={()=>setQuery('')}><X size={16}/></button>}</label>
      <div className="search-filter-bar"><button aria-expanded={showFilters} aria-controls="search-filters" onClick={()=>setShowFilters(v=>!v)}>Filtreler{scopeFolder||scopeTag?' · Etkin':''}</button>{(scopeFolder||scopeTag)&&<button onClick={()=>{setFolderFilter('');setTagFilter('');if(view.startsWith('folder:')||view.startsWith('tag:'))setView('all');}}>Filtreleri temizle</button>}</div>
      {showFilters&&<div className="search-filters" id="search-filters"><label>Klasör<select aria-label="Arama klasörü" value={scopeFolder} onChange={e=>{setFolderFilter(e.target.value);if(view.startsWith('folder:'))setView('all');}}><option value="">Tüm klasörler</option>{folderTree(folders,groups).map(r=><option key={r.note.id} value={r.note.id}>{r.label}</option>)}</select></label>{sections.tags&&<label>Etiket<select aria-label="Arama etiketi" value={scopeTag} onChange={e=>{setTagFilter(e.target.value);if(view.startsWith('tag:'))setView('all');}}><option value="">Tüm etiketler</option>{filterTags.map(t=><option key={t} value={t}>{t}</option>)}</select></label>}</div>}
      {view!=='trash'&&<div className="bulk-notes">
        <div className="bulk-heading"><button disabled={bulkBusy} aria-pressed={bulkMode} onClick={async()=>{if(!bulkMode&&!await leave.current()){setBulkError('Önce açık notun kayıt hatasını düzelt.');return;}setBulkMode(!bulkMode);setChecked(new Set());setBulkError('');setBulkMessage('');if(!bulkMode)setSelected(null);}}>{bulkMode?'Seçimi bitir':'Notları seç'}</button>{bulkMode&&<span>{chosen.length} seçili</span>}</div>
        {bulkMode&&<><button disabled={bulkBusy||!filtered.length} onClick={()=>setChecked(new Set(chosen.length===filtered.length?[]:filtered.map(n=>n.id)))}>{chosen.length===filtered.length&&filtered.length?'Seçimi temizle':'Görünenleri seç'}</button><div className="bulk-move"><select aria-label="Seçili notların hedef klasörü" value={bulkFolder} disabled={bulkBusy} onChange={e=>setBulkFolder(e.target.value)}><option value="">Klasörden çıkar</option>{folderTree(folders,groups).map(r=><option key={r.note.id} value={r.note.id}>{r.label}</option>)}</select><button disabled={bulkBusy||!chosen.length} onClick={()=>void runBulk(chosen,{folderId:bulkFolder||null})}>Taşı</button></div><div className="bulk-pin"><button disabled={bulkBusy||!chosen.length} onClick={()=>void runBulk(chosen,{pinned:true})}>Sabitle</button><button disabled={bulkBusy||!chosen.length} onClick={()=>void runBulk(chosen,{pinned:false})}>Sabitlemeyi kaldır</button></div></>}
        {bulkMessage&&<p role="status">{bulkMessage}</p>}{bulkError&&<p role="alert">{bulkError}</p>}
      </div>}
      <div className="list-caption"><span>{query ? 'ARAMA SONUÇLARI' : 'SON DÜZENLENEN'}</span><span>{filtered.length} not</span></div>
      <div className="note-cards">{notes === undefined ? <p className="list-empty">Notların açılıyor…</p> : filtered.length ? filtered.map(n => <div className="note-row" key={n.id}>{bulkMode&&view!=='trash'&&<label className="note-check"><input type="checkbox" aria-label={`${n.title.trim()||'Başlıksız not'} notunu seç`} checked={checked.has(n.id)} disabled={bulkBusy} onChange={e=>setChecked(previous=>{const next=new Set(previous);if(e.target.checked)next.add(n.id);else next.delete(n.id);return next;})}/></label>}<button disabled={bulkBusy} draggable={!bulkBusy&&view!=='trash'} onDragStart={e=>{dragging.current=bulkMode&&checked.has(n.id)?chosen:[n.id];e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('application/x-defter-notes','internal');}} onDragEnd={()=>{dragging.current=[];}} className={`note-card ${selected === n.id ? 'selected' : ''}`} onClick={async()=>{if(bulkMode){setChecked(previous=>{const next=new Set(previous);if(next.has(n.id))next.delete(n.id);else next.add(n.id);return next;});return;}if(await leave.current()){setLinkHistory([]);setSelected(n.id);setTaskTarget(null);}}}><div className="card-title"><strong><SearchHighlight text={n.title.trim() || 'Başlıksız not'} query={query}/></strong>{n.pinned && <Pin size={14}/>}</div><p><SearchHighlight text={searchSnippet(n.body,query)||'İçerik yok'} query={query}/></p><div className="card-meta"><span>{date(n.updatedAt)}</span>{sections.tags && n.tags[0] && <span className="mini-tag"><SearchHighlight text={n.tags.find(t=>needle&&foldSearch(t).includes(needle))??n.tags[0]} query={query}/></span>}{sections.inbox && n.inbox && <Inbox size={13}/>}</div></button></div>) : <div className="list-empty"><Feather size={26}/><p>{query ? 'Eşleşen not bulunamadı.' : 'Burada henüz bir not yok.'}</p>{!query && view !== 'trash' && <button className="text-button" onClick={add}>İlk notunu yaz <ChevronRight size={15}/></button>}</div>}</div>
      </>}
    </section>
    <main className="editor-panel">
      {error && <div role="alert" className="error">{error}<button onClick={()=>setError('')} aria-label="Uyarıyı kapat"><X size={16}/></button></div>}
      {note ? <Editor sections={sections} historyCopy={id=>void chooseQuick(id)} openQuick={openQuick} key={note.id} openLinked={id=>void openLinked(id)} previousLink={linkHistory.length?()=>void openLinked(linkHistory[linkHistory.length-1],true):undefined} focused={focused} toggleFocus={()=>{setMenu(false);setFocusNoteId(focused?null:note.id);}} note={note} folders={folders} groups={groups} initialSearch={view==='tasks'?'':query.trim()} taskTarget={taskTarget?.noteId===note.id?taskTarget:undefined} leave={leave} back={async()=>{if(await leave.current()){setLinkHistory([]);setSelected(null);}}}/> : <div className="blank-page"><div className="blank-icon"><Feather size={35} strokeWidth={1.2}/></div><h2>{view==='tasks'?'Yapılacaklar':'Notların'}</h2><p>{view==='tasks'?'Bir görevi işaretle veya bulunduğu notu aç.':'Bir not seç veya yeni not oluştur.'}</p>{view!=='tasks'&&<button className="start-note" onClick={add}><Plus size={17}/> Yeni bir not yaz</button>}</div>}
    </main>
  </div>;
}

function Editor({sections,historyCopy,openQuick,note, back, leave, folders,groups,initialSearch,taskTarget,focused,toggleFocus,openLinked,previousLink}: {sections:SidebarSections;historyCopy:(id:string)=>void;openQuick:()=>void;openLinked:(id:string)=>void;previousLink?:()=>void;focused:boolean;toggleFocus:()=>void;taskTarget?:TaskTarget;initialSearch:string;folders:Note[]; groups:Note[]; note: Note; back: ()=>void; leave: RefObject<() => Promise<boolean>>}) {
  const [draft, setDraft] = useState(note);
  const [pending, setPending] = useState(0);
  const [failed, setFailed] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmPurge,setConfirmPurge]=useState(false),[purging,setPurging]=useState(false),[purgeError,setPurgeError]=useState('');
  const dirty = useRef<Partial<Note>>({});
  const serial = useRef(Promise.resolve());
  const failure = useRef(false);
  useEffect(()=> { if (!pending && !failed) setDraft(current=>{
    // A new edit may arrive after this effect's render but before it runs.
    if(Object.keys(dirty.current).length||failure.current)return current;
    return note.serverVersion!==current.serverVersion||note.localRevision>current.localRevision||note.syncState==='conflict'?note:current;
  }); }, [note, pending, failed, draft.serverVersion, draft.localRevision]);
  useEffect(()=> { leave.current = async () => { await serial.current; return !failure.current; }; return () => { leave.current = async () => true; }; }, [leave]);
  useEffect(()=> { const warn = (e: BeforeUnloadEvent) => { if (pending || failed) e.preventDefault(); }; window.addEventListener('beforeunload',warn); return ()=>window.removeEventListener('beforeunload',warn); }, [pending, failed]);
  function save(patch: Parameters<typeof patchNote>[1]) {
    setDraft(current=>({...current,...patch}));
    dirty.current = {...dirty.current, ...patch};
    setPending(n=>n+1);
    const snapshot = { ...dirty.current };
    serial.current = serial.current.then(async()=> {
      try { const saved=await patchNote(note.id, snapshot); setDraft(current=>({...current,localRevision:Math.max(current.localRevision,saved.localRevision)})); failure.current = false; setFailed(false); for (const key of Object.keys(snapshot) as (keyof typeof snapshot)[]) { if (dirty.current[key] === snapshot[key]) delete dirty.current[key]; } }
      catch { failure.current = true; setFailed(true); }
      finally { setPending(n=>n-1); }
    });
  }

  const words = draft.body.trim() ? draft.body.trim().split(/\s+/).length : 0;
  const syncIssue = noteIssue(draft) ?? note.syncError;
  return <>
    {syncIssue && <div className="error" role="alert">{syncIssue} İçerik bu cihazda korunuyor; bu not henüz eşitlenmedi. Diğer notlar eşitlenmeye devam eder.</div>}
    <header className="editor-toolbar"><div className="save-status" role="status"><button className="mobile icon" aria-label="Not listesine dön" onClick={back}><ArrowLeft size={20}/></button>{failed ? 'Kaydedilemedi' : pending ? 'Kaydediliyor…' : <span className="saved-indicator" title="Bu cihaza kaydedildi" tabIndex={0}><Check size={15} aria-hidden="true"/><span className="status-visually-hidden">Bu cihaza kaydedildi</span></span>}</div><div className="editor-actions"><button className="icon quick-open" aria-label="Hızlı not geçişi" title="Nota geç (Ctrl+K / ⌘K)" onMouseDown={e=>e.preventDefault()} onClick={openQuick}><Search size={18}/></button>{previousLink&&<button className="icon" aria-label="Önceki nota dön" onClick={previousLink}><ArrowLeft size={18}/></button>}<button className="icon focus-toggle" aria-label={focused?'Odak modundan çık':'Odak modunu aç'} title={focused?'Odak modundan çık (Esc)':'Odak modu'} aria-pressed={focused} onMouseDown={e=>e.preventDefault()} onClick={toggleFocus}>{focused?<Minimize2 size={18}/>:<Maximize2 size={18}/>}</button>{draft.deletedAt ? <><button className="tool-button" onClick={()=>save({deletedAt:null})}><Undo2 size={17}/> Geri al</button><button className="tool-button" onClick={()=>setConfirmPurge(true)}>Kalıcı olarak sil</button></> : <><button className={`icon ${draft.pinned?'is-on':''}`} aria-label={draft.pinned?'Sabitlemeyi kaldır':'Notu sabitle'} title={draft.pinned?'Sabitlemeyi kaldır':'Notu sabitle'} onClick={()=>save({pinned:!draft.pinned})}><Pin size={18}/></button>{sections.inbox&&<button className={`icon ${draft.inbox?'is-on':''}`} aria-label={draft.inbox?'Gelen kutusundan çıkar':'Gelen kutusuna taşı'} title={draft.inbox?'Gelen kutusundan çıkar':'Gelen kutusuna taşı'} onClick={()=>save({inbox:!draft.inbox})}><Inbox size={18}/></button>}<span className="separator"/><button className="icon" aria-label="Notu sil" title="Notu sil" onClick={()=>setConfirmDelete(true)}><Trash2 size={18}/></button></>}</div></header>
    {note.syncState === 'conflict' && <div className="error">Başka cihazdaki sürüm korundu. Senin değişikliğinin kopyası saklandı.<button onClick={()=>void recoverConflict(note.id)}>Kopyayı yeni not olarak kurtar</button><button onClick={()=>void dismissConflict(note.id)}>Anladım</button></div>}{failed && <div className="error" role="alert">Değişiklikler kaydedilemedi. Bu nottan ayrılmadan tekrar dene.<button onClick={()=>save(dirty.current)}>Tekrar dene</button></div>}
    {confirmPurge&&<div className="delete-confirm" role="alert"><p>Bu not ve uygulamadaki geçmiş kopyaları kalıcı olarak silinsin mi? Geri alınamaz. Diğer cihazlara bağlandıklarında uygulanır; önceki yedekler saklama süresince kalabilir. İnternet ve giriş gereklidir.</p><button disabled={purging} onClick={async()=>{setPurging(true);setPurgeError('');try{await serial.current;if(failure.current)throw new Error('Önce kayıt hatasını düzelt.');const config=JSON.parse(localStorage.getItem('defter-session-config')??'null');if(!config)throw new Error('Kalıcı silmek için önce giriş yap.');await permanentlyDelete(note.id,config);back();}catch(e){setPurgeError(e instanceof Error?e.message:'Silinemedi.');}finally{setPurging(false);}}}>Evet, kalıcı olarak sil</button><button disabled={purging} onClick={()=>setConfirmPurge(false)}>Vazgeç</button>{purgeError&&<p>{purgeError}</p>}</div>}
    {confirmDelete && <div className="delete-confirm" role="alert">Not çöp kutusuna taşınsın mı?<button onClick={()=>{save({deletedAt:Date.now()});setConfirmDelete(false);}}>Çöp kutusuna taşı</button><button onClick={()=>setConfirmDelete(false)}>Vazgeç</button></div>}
    <div className="paper">
      <div className="note-heading">
        <div className="paper-date">
          <time>{new Date(draft.createdAt).toLocaleDateString('tr-TR',{day:'numeric',month:'long',year:'numeric'})}</time>
          <span className={draft.deletedAt || (sections.inbox && draft.inbox) ? 'note-kind' : 'note-kind personal'}><span> / </span>{draft.deletedAt ? 'Çöp kutusu' : sections.inbox && draft.inbox ? 'Gelen kutusu' : 'Kişisel not'}</span>
          <NoteHistory noteId={note.id} beforeOpen={()=>leave.current()} onCopy={historyCopy}/>
        </div>
        <NoteTitle value={draft.title} readOnly={!!draft.deletedAt} onChange={title=>save({title})}/>
        <div className="note-metadata">
          <label className="folder-select"><span>Klasör</span>
            <select aria-label="Not klasörü" value={effectiveFolder(draft,folders)??''} disabled={!!draft.deletedAt} onChange={e=>save({folderId:e.target.value||null})}>
              <option value="">Klasör seçilmedi</option>
              {folderTree(folders,groups).map(r=><option key={r.note.id} value={r.note.id}>{r.label}</option>)}
            </select>
          </label>
          {sections.tags&&<div className="editor-tags">{draft.tags.map(t=><span className="tag-chip" key={t}><Hash size={12}/>{t}{!draft.deletedAt && <button aria-label={`${t} etiketini kaldır`} onClick={()=>save({tags:draft.tags.filter(v=>v!==t)})}><X size={12}/></button>}</span>)}{!draft.deletedAt && <TagEntry selected={draft.tags} onAdd={tag=>save({tags:[...draft.tags,tag]})}/>}</div>}
        </div>
      </div>
      <div className="paper-rule"/><Suspense fallback={<p>Yazı alanı açılıyor…</p>}><RichEditor noteId={note.id} onOpenNote={openLinked} taskTarget={taskTarget} initialSearch={initialSearch} body={draft.body} richText={draft.richText} readOnly={!!draft.deletedAt} onChange={save}/></Suspense><Attachments placed={attachmentIds(draft.richText)} noteId={note.id} readOnly={!!draft.deletedAt} beforeAdd={()=>leave.current()}/></div>
    <footer className="editor-footer"><span>{words} kelime <span>·</span> {draft.body.length} karakter</span><span className="footer-brand">DEFTER <span className="edition">/ 01</span></span></footer>
  </>;
}
