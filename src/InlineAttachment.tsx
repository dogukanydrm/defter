import {attachmentAccept} from './office-files';
import {Node} from '@tiptap/core';
import {NodeViewWrapper,ReactNodeViewRenderer,type NodeViewProps,type Editor} from '@tiptap/react';
import {useRef,useState} from 'react';
import {useLiveQuery} from 'dexie-react-hooks';
import {Paperclip} from 'lucide-react';
import {db} from './db';
import {FileCard} from './AttachmentPanel';
import {addAttachments} from './attachments';
import {attachmentIds} from './rich-text';
import {attachmentTransfer,placementAt,placeAttachments} from './attachment-transfer';
import {closeHistory} from '@tiptap/pm/history';

function AttachmentView({node,extension,editor,deleteNode}:NodeViewProps){
 const noteId=extension.options.noteId as string,id=node.attrs.attachmentId as string;
 const file=useLiveQuery(()=>db.attachments.get(id),[id]);
 // A copied/crafted reference must never expose an attachment from another note.
 const available=file&&file.noteId===noteId&&!file.deletedAt;
 return <NodeViewWrapper as="section" className="inline-attachment attachments" contentEditable={false}>
  {available?<ul><FileCard file={file} readOnly/></ul>:<p>Ek henüz bu cihazda yok veya kaldırılmış. Eşitleme tamamlandığında yeniden görünebilir.</p>}
  {editor.isEditable&&<button className="inline-remove" type="button" onClick={()=>{if(!editor.isEditable)return;editor.view.dispatch(closeHistory(editor.state.tr));deleteNode();editor.view.dispatch(closeHistory(editor.state.tr));}}>Metinden çıkar</button>}
 </NodeViewWrapper>;
}

export const InlineAttachment=Node.create({name:'attachment',group:'block',atom:true,selectable:true,draggable:false,
 addOptions(){return {noteId:'',onTransferError:(_message:string)=>{}};},addAttributes(){return {attachmentId:{default:null,rendered:false}};},
 // Clipboard imports deliberately do not recreate file references.
 addProseMirrorPlugins(){return [attachmentTransfer(this.editor,this.options.noteId,this.options.onTransferError)];},
 parseHTML(){return [];},renderHTML(){return ['div',{'data-defter-attachment':'true'},'Ek'];},
 addNodeView(){return ReactNodeViewRenderer(AttachmentView);},
});

export function AttachmentPicker({editor,noteId}:{editor:Editor;noteId:string}){
 const dialog=useRef<HTMLDialogElement>(null),snapshot=useRef(''),position=useRef(0);
 const [error,setError]=useState(''),[busy,setBusy]=useState(false);
 const files=useLiveQuery(()=>db.attachments.where('noteId').equals(noteId).filter(a=>!a.deletedAt).toArray(),[noteId],[]);
 const placed=new Set(attachmentIds(editor.getJSON()));
 function open(){setError('');snapshot.current=JSON.stringify(editor.getJSON());const {$from}=editor.state.selection;
  // Insert within a plain paragraph, or after the surrounding top-level block.
  position.current=placementAt($from);
  dialog.current?.showModal();}
 function insert(id:string){
  if(editor.isDestroyed||!editor.isEditable||JSON.stringify(editor.getJSON())!==snapshot.current)throw Error('Not değişti. Eki yerleştireceğin noktayı yeniden seç.');
  placeAttachments(editor,position.current,[id]);
  dialog.current?.close();
 }
 async function choose(id:string){try{const file=await db.attachments.get(id);if(!file||file.deletedAt||file.noteId!==noteId)throw Error('Ek artık mevcut değil.');insert(id);}catch(e){setError(e instanceof Error?e.message:'Ek yerleştirilemedi.');}}
 return <><button className="icon" title="Dosya yerleştir" aria-label="Dosya yerleştir" onMouseDown={e=>e.preventDefault()} onClick={open}><Paperclip size={16}/></button>
 <dialog ref={dialog} className="schedule-dialog" aria-label="Eki metne yerleştir" onCancel={e=>{if(busy)e.preventDefault();}}>
 <h2>Eki metne yerleştir</h2><p>İmlecin olduğu paragrafın arasına, diğer bloklarda bloğun altına yerleşir. Metinden çıkarmak dosyayı silmez.</p>
 <label>Fotoğraf, PDF, Word veya PowerPoint<input aria-label="Metne yerleştirilecek dosya" type="file" multiple accept={attachmentAccept} disabled={busy} onChange={async e=>{const selected=Array.from(e.target.files??[]);e.target.value='';if(!selected.length)return;setBusy(true);setError('');try{const rows=await addAttachments(noteId,selected);if(editor.isDestroyed||!editor.isEditable||JSON.stringify(editor.getJSON())!==snapshot.current)throw Error('Not değişti. Kaydedilen ekleri yeniden yerleştirebilirsin.');placeAttachments(editor,position.current,rows.map(row=>row.id));dialog.current?.close();}catch(e){setError(e instanceof Error?e.message:'Ek kaydedilemedi.');}finally{setBusy(false);}}}/></label>
 <div>{files.filter(f=>!placed.has(f.id)).map(file=><button key={file.id} disabled={busy} onClick={()=>void choose(file.id)}>{file.name}</button>)}</div>
 {error&&<p role="alert">{error}</p>}<button disabled={busy} onClick={()=>dialog.current?.close()}>Kapat</button>
 </dialog></>;
}
