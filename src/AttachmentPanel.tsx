import {attachmentAccept,isOffice} from './office-files';
import {lazy,Suspense,useEffect,useState} from 'react';
const PdfPreview=lazy(()=>import('./PdfPreview'));
import OfficePreview from './OfficePreview';
import {useLiveQuery} from 'dexie-react-hooks';
import {Paperclip,Download,Trash2} from 'lucide-react';
import {db,type LocalAttachment} from './db';
import {addAttachments,removeAttachment} from './attachments';
import './attachments.css';
export function FileCard({file,readOnly}:{file:LocalAttachment;readOnly:boolean}){
 const [url,setUrl]=useState(''),[error,setError]=useState(''),[confirm,setConfirm]=useState(false);
 useEffect(()=>{if(!file.blob){setUrl('');return;}const next=URL.createObjectURL(file.blob);setUrl(next);return()=>URL.revokeObjectURL(next);},[file.blob]);
 return <li>{url&&file.mime.startsWith('image/')&&<div className="attachment-preview"><img src={url} alt={file.name} loading="lazy"/></div>}{file.blob&&file.mime==='application/pdf'&&<div className="attachment-preview"><Suspense fallback={<p>PDF açılıyor…</p>}><PdfPreview blob={file.blob} name={file.name}/></Suspense></div>}{isOffice(file.mime)&&<div className="attachment-preview"><Suspense fallback={<p>Belge açılıyor…</p>}><OfficePreview file={file}/></Suspense></div>}<div className="attachment-info"><strong>{file.name}</strong><small>{Math.ceil(file.size/1024)} KB · {file.pending?'Gönderim bekliyor':url?'Çevrimdışı hazır':'İndirme bekliyor'}</small></div>{url&&<a href={url} download={file.name} aria-label={file.name+' indir'}><Download size={17}/></a>}{!readOnly&&<button aria-label={file.name+' ekini kaldır'} onClick={()=>setConfirm(true)}><Trash2 size={17}/></button>}{confirm&&<div role="alert">Ek tüm cihazlardan kaldırılacak.<button onClick={async()=>{try{await removeAttachment(file.id);}catch{setError('Ek kaldırılamadı. Tekrar dene.');}}}>Eki kalıcı kaldır</button><button onClick={()=>setConfirm(false)}>Vazgeç</button></div>}{error&&<p role="alert">{error}</p>}</li>;
}
export default function Attachments({noteId,readOnly,beforeAdd,placed=[]}:{noteId:string;readOnly:boolean;beforeAdd:()=>Promise<boolean>;placed?:string[]}){
 const files=useLiveQuery(()=>db.attachments.where('noteId').equals(noteId).filter(a=>!a.deletedAt).toArray(),[noteId],[]);
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 return <section className="attachments" aria-label="Not ekleri"><div className="attachment-heading">{!readOnly&&<label className="attachment-add"><Paperclip size={15}/>Dosya ekle<input aria-label="Dosya ekle" type="file" multiple accept={attachmentAccept} disabled={busy} onChange={async e=>{const selected=Array.from(e.target.files??[]);e.target.value='';if(!selected.length)return;setBusy(true);setError('');try{if(!await beforeAdd())throw Error('Önce notun kayıt hatasını düzelt.');await addAttachments(noteId,selected);}catch(e){setError(e instanceof Error?e.message:'Ek kaydedilemedi.');}finally{setBusy(false);}}}/></label>}{!!files.length&&<small>{files.length} ek</small>}</div>{busy&&<p role="status">Ek cihaza kaydediliyor…</p>}{error&&<p role="alert">{error}</p>}<ul>{files.filter(file=>!placed.includes(file.id)).map(file=><FileCard key={file.id} file={file} readOnly={readOnly}/>)}</ul></section>;
}
