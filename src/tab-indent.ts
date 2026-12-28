import type {EditorView} from '@tiptap/pm/view';
import {TextSelection,AllSelection} from '@tiptap/pm/state';
import {closeHistory} from '@tiptap/pm/history';
const escapeTab=new WeakSet<EditorView>();
const structural=new Set(['table','listItem','taskItem']);
export function handleIndent(view:EditorView,event:KeyboardEvent):boolean{
 if(event.key==='Escape'){escapeTab.add(view);return false;}
 const escape=escapeTab.delete(view);
 if(event.key!=='Tab'||event.ctrlKey||event.metaKey||event.altKey||event.isComposing||!view.editable||escape)return false;
 const {state}=view,{selection}=state;
 if(!(selection instanceof TextSelection)&&!(selection instanceof AllSelection))return false;
 let special=false;
 for(const pos of [selection.$from,selection.$to])for(let d=1;d<=pos.depth;d++)if(structural.has(pos.node(d).type.name))special=true;
 state.doc.nodesBetween(selection.from,selection.to,n=>{if(structural.has(n.type.name))special=true;});
 if(special)return false; // Keep native table navigation and list nesting.
 const tr=closeHistory(state.tr),marks=state.storedMarks??selection.$from.marks();
 if(selection.empty&&!event.shiftKey){tr.insertText('\t');}
 else{
  const starts:number[]=[];
  state.doc.descendants((node,pos)=>{
   if(!node.isTextblock)return;
   const begin=pos+1,end=begin+node.content.size;
   if(end<selection.from||begin>selection.to)return false;
   const lines=[begin];node.forEach((child,offset)=>{
    if(child.type.name==='hardBreak')lines.push(begin+offset+1);
    if(node.type.name==='codeBlock'&&child.isText)for(let i=0;i<child.text!.length;i++)if(child.text![i]==='\n')lines.push(begin+offset+i+1);
   });
   lines.forEach((start,i)=>{const next=lines[i+1]??end+1;if(selection.empty?start<=selection.from&&next>selection.from:start<selection.to&&next>selection.from)starts.push(start);});
   return false;
  });
  if(selection.empty&&event.shiftKey&&selection.from>0&&state.doc.textBetween(selection.from-1,selection.from)==='\t')tr.delete(selection.from-1,selection.from);
  else for(const start of starts.reverse()){
   if(event.shiftKey){if(state.doc.textBetween(start,start+1)==='\t')tr.delete(start,start+1);}
   else tr.insert(start,state.schema.text('\t',state.doc.resolve(start).marks()));
  }
 }
 if(tr.docChanged){if(selection.empty)tr.setStoredMarks(marks);view.dispatch(tr.scrollIntoView());view.dispatch(closeHistory(view.state.tr));}
 return true;
}
