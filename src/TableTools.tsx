import {closeHistory} from '@tiptap/pm/history';
import {TextSelection} from '@tiptap/pm/state';
import type {Editor} from '@tiptap/core';
import {useEditorState} from '@tiptap/react';
import {useRef,useState} from 'react';
function currentTable(editor:Editor){const {$from}=editor.state.selection;for(let d=$from.depth;d>0;d--)if($from.node(d).type.name==='table')return {node:$from.node(d),pos:$from.before(d)};return null;}
export default function TableTools({editor}:{editor:Editor}){
 const active=useEditorState({editor,selector:({editor:e})=>{const table=currentTable(e);return table?{rows:table.node.childCount,cols:table.node.firstChild!.childCount}:null;}});
 const dialog=useRef<HTMLDialogElement>(null),[rows,setRows]=useState('3'),[cols,setCols]=useState('3'),[error,setError]=useState('');
 if(!active)return null;
 const countRows=Number(rows),countCols=Number(cols),valid=Number.isInteger(countRows)&&Number.isInteger(countCols)&&countRows>=1&&countRows<=500&&countCols>=1&&countCols<=50&&countRows*countCols<=5000;
 const shrinking=countRows<active.rows||countCols<active.cols;
 function open(){setRows(String(active!.rows));setCols(String(active!.cols));setError('');dialog.current?.showModal();}
 function resize(){
  const table=currentTable(editor);if(!valid||!table||!editor.isEditable)return;
  const {node,pos}=table,schema=editor.schema;
  const newRows=Array.from({length:countRows},(_,r)=>{
   const old=r<node.childCount?node.child(r):null;
   const cells=Array.from({length:countCols},(_,c)=>c<(old?.childCount??0)?old!.child(c):(old?.lastChild?.type??schema.nodes.tableCell).createAndFill()!);
   return schema.nodes.tableRow.create(old?.attrs,cells);
  });
  const replacement=node.type.create(node.attrs,newRows);
  if(!replacement.eq(node)){
   const tr=closeHistory(editor.state.tr).replaceWith(pos,pos+node.nodeSize,replacement);
   tr.setSelection(TextSelection.near(tr.doc.resolve(pos+1)));
   editor.view.dispatch(tr.scrollIntoView());editor.view.dispatch(closeHistory(editor.state.tr));
  }
  dialog.current?.close();editor.commands.focus();
 }
 const actions:[string,string,()=>void][]=[
  ['Üste satır ekle','Seçili satırın üstüne ekle',()=>{editor.chain().focus().addRowBefore().run();}],
  ['Satır ekle','Seçili satırın altına ekle',()=>{editor.chain().focus().addRowAfter().run();}],
  ['Sola sütun ekle','Seçili sütunun soluna ekle',()=>{editor.chain().focus().addColumnBefore().run();}],
  ['Sütun ekle','Seçili sütunun sağına ekle',()=>{editor.chain().focus().addColumnAfter().run();}],
  ['Satırı sil','Seçili satırı sil',()=>{editor.chain().focus().deleteRow().run();}],
  ['Sütunu sil','Seçili sütunu sil',()=>{editor.chain().focus().deleteColumn().run();}],
  ['Tabloyu sil','Tablonun tamamını sil',()=>{editor.chain().focus().deleteTable().run();}],
  ['Tablonun altına yaz','Tablonun altındaki yeni paragrafta yaz',()=>{const table=currentTable(editor);if(table){const end=table.pos+table.node.nodeSize;editor.chain().focus().insertContentAt(end,{type:'paragraph'}).setTextSelection(end+1).run();}}]];
 return <><div className="table-tools" role="toolbar" aria-label="Tablo düzenleme">
  <button onMouseDown={e=>e.preventDefault()} onClick={open} aria-label="Tablo boyutu">{active.rows} satır × {active.cols} sütun</button>
  {actions.map(([label,title,run])=><button key={label} title={title} onMouseDown={e=>e.preventDefault()} onClick={()=>{editor.view.dispatch(closeHistory(editor.state.tr));run();editor.view.dispatch(closeHistory(editor.state.tr));}}>{label}</button>)}
 </div><dialog ref={dialog} className="table-size-dialog" aria-label="Tablo boyutunu değiştir" onCancel={()=>editor.commands.focus()}>
 <form onSubmit={e=>{e.preventDefault();if(!valid){setError('1–500 satır, 1–50 sütun ve en fazla 5.000 hücre seç.');return;}resize();}}>
 <h2>Tablo boyutu</h2><div className="table-size-fields"><label>Satır sayısı<input type="number" min="1" max="500" required value={rows} onChange={e=>setRows(e.target.value)}/></label><label>Sütun sayısı<input type="number" min="1" max="50" required value={cols} onChange={e=>setCols(e.target.value)}/></label></div>
 <p>Yeni satırlar alta, yeni sütunlar sağa eklenir. En fazla 5.000 hücre kullanabilirsin.</p>
 {shrinking&&<p role="alert">Tablo küçültülünce altta ve sağda kalan hücreler içerikleriyle silinir. Geri al ile geri getirebilirsin.</p>}
 {error&&<p role="alert">{error}</p>}<div className="table-size-actions"><button type="button" onClick={()=>{dialog.current?.close();editor.commands.focus();}}>Vazgeç</button><button type="submit" disabled={!valid}>Boyutu uygula</button></div>
 </form></dialog></>;
}
