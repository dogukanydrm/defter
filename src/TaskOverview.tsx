import {useRef,useState} from 'react';
import {CheckCheck,ChevronRight,Search,X} from 'lucide-react';
import {foldSearch,SearchHighlight} from './search';
import {setTaskChecked,type TaskEntry} from './tasks';
import TaskSchedule,{localDate} from './TaskSchedule';
import TaskCalendar from './TaskCalendar';
import PushSettings from './PushSettings';
import {taskSchedule} from './tasks';
import './schedules.css';
import type {Note} from './db';

export default function TaskOverview({tasks,loading,beforeChange,openNote}:{tasks:TaskEntry[];loading:boolean;beforeChange:()=>Promise<boolean>;openNote:(note:Note,task?:TaskEntry)=>void}){
  const [calendar,setCalendar]=useState(false),[day,setDay]=useState(()=>localDate(Date.now()));
  const [mode,setMode]=useState<'open'|'done'|'all'>('open'),[query,setQuery]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const locked=useRef(false),needle=foldSearch(query.trim());
  const filtered=tasks.filter(t=>(!calendar||(taskSchedule(t).dueAt!=null&&localDate(taskSchedule(t).dueAt!)===day))&&(mode==='all'||t.checked===(mode==='done'))&&(!needle||foldSearch(`${t.text} ${t.note.title}`).includes(needle)));
  const groups=new Map<string,TaskEntry[]>();for(const task of filtered){const group=groups.get(task.note.id);if(group)group.push(task);else groups.set(task.note.id,[task]);}
  async function toggle(task:TaskEntry,checked:boolean){
    if(locked.current)return;locked.current=true;setBusy(true);setError('');
    try{if(!await beforeChange())throw new Error('Önce açık notun kayıt hatasını düzelt.');await setTaskChecked(task,checked);}
    catch(e){setError(e instanceof Error?e.message:'Görev kaydedilemedi. Tekrar dene.');}
    finally{locked.current=false;setBusy(false);}
  }
  return <div className={`task-overview${calendar?' is-calendar':''}`}>
    <div className="task-modes"><button aria-pressed={!calendar} onClick={()=>setCalendar(false)}>Liste</button><button aria-pressed={calendar} onClick={()=>setCalendar(true)}>Takvim</button></div>{calendar&&<TaskCalendar tasks={tasks} onSelect={setDay}/>}<div className="task-modes" role="group" aria-label="Görev durumu">{([['open','Açık'],['done','Tamamlanan'],['all','Tümü']] as const).map(([value,label])=><button key={value} aria-pressed={mode===value} onClick={()=>setMode(value)}>{label}</button>)}</div>
    <label className="search"><Search size={17}/><input aria-label="Görevlerde ara" placeholder="Görevlerde ara…" maxLength={200} value={query} onChange={e=>setQuery(e.target.value)}/>{query&&<button className="icon" aria-label="Görev aramasını temizle" onClick={()=>setQuery('')}><X size={16}/></button>}</label>
    <div className="list-caption"><span>{mode==='done'?'TAMAMLANAN GÖREVLER':'NOTLARINDAKİ GÖREVLER'}</span><span>{filtered.length} görev</span></div>
    {error&&<p className="task-error" role="alert">{error}<button aria-label="Görev uyarısını kapat" onClick={()=>setError('')}><X size={15}/></button></p>}
    <div className="task-groups">{loading?<p className="list-empty">Görevlerin açılıyor…</p>:!filtered.length?<div className="list-empty"><CheckCheck size={26}/><p>{needle?'Eşleşen görev bulunamadı.':mode==='open'?'Açık görev yok.':mode==='done'?'Henüz tamamlanan görev yok.':'Henüz görev yok.'}</p>{!tasks.length&&<small>Bir notta /todo yazarak yapılacaklar listesi oluşturabilirsin.</small>}</div>:[...groups].map(([id,items])=>{
      const note=items[0].note,title=note.title.trim()||'Başlıksız not';return <section className="task-group" key={id} aria-label={`${title} görevleri`}>
        <h2><button onClick={()=>openNote(note)} aria-label={`${title} notunu aç`}><SearchHighlight text={title} query={query}/><ChevronRight size={14}/></button></h2>
        {note.syncState==='conflict'&&<button className="task-conflict" onClick={()=>openNote(note)}>Çakışma var · notu incele</button>}
        {items.map(task=><div className={`task-row ${task.checked?'is-complete':''}`} key={task.path.join('.')}>
          <label className="task-checkbox"><input type="checkbox" checked={task.checked} disabled={busy} aria-label={`${task.text} — ${title}`} onChange={e=>void toggle(task,e.target.checked)}/></label>
          <button className="task-text" aria-label={`${task.text} görevini notta aç`} onClick={()=>openNote(note,task)}><SearchHighlight text={task.text} query={query}/></button><TaskSchedule task={task} beforeChange={beforeChange}/>
        </div>)}
      </section>;
    })}</div>
    <PushSettings/><p className="task-footnote">Görevler kendi notlarında saklanır.</p>
  </div>;
}
