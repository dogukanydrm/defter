import {Extension} from '@tiptap/core';
import {Plugin,PluginKey,type EditorState} from '@tiptap/pm/state';
import type {Node} from '@tiptap/pm/model';
import {Decoration,DecorationSet} from '@tiptap/pm/view';
import {find} from 'linkifyjs';

export function webAddress(text:string):string|null {
  if(!/^https?:\/\//i.test(text)||/[\\\s\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(text))return null;
  try{
    const url=new URL(text);
    return url.hostname && !url.username && !url.password ? url.href : null;
  }catch{return null;}
}

type LinkRange={from:number;to:number;href:string};
const cached=new WeakMap<Node,LinkRange[]>();
function linksIn(block:Node):LinkRange[]{
  const known=cached.get(block);
  if(known)return known;
  const ranges:LinkRange[]=[];
  let text='',start=0;
  function flush(){
    if(/https?:\/\//i.test(text)){
      for(const match of find(text,'url')){
        const href=webAddress(match.value);
        if(href)ranges.push({from:start+match.start,to:start+match.end,href});
      }
    }
    text='';
  }
  block.forEach((child,offset)=>{
    if(!child.isText||child.marks.some(mark=>mark.type.name==='noteLink'||mark.type.name==='code')){
      flush();return;
    }
    if(!text)start=offset;
    text+=child.text;
  });
  flush();cached.set(block,ranges);return ranges;
}

function decorate(doc:Node){
  const decorations:Decoration[]=[];
  doc.descendants((node,pos)=>{
    if(!node.isTextblock)return;
    if(node.type.name!=='codeBlock'){
      for(const {from,to,href} of linksIn(node)){
        decorations.push(Decoration.inline(pos+1+from,pos+1+to,{
          nodeName:'a',href,class:'web-link',target:'_blank',rel:'noopener noreferrer',tabindex:'0',
          title:'Web bağlantısı (Alt+Enter)',
        },{href}));
      }
    }
    return false;
  });
  return DecorationSet.create(doc,decorations);
}

// Links are derived from visible text. Opening an existing note does not
// change its stored document, history, backup format or sync revision.
const key=new PluginKey<DecorationSet>('defterWebLinks');
export function addressAtCaret(state:EditorState):string|null{
  if(!state.selection.empty)return null;
  const pos=state.selection.head;
  return key.getState(state)?.find(pos,pos)[0]?.spec.href??null;
}
export const WebLinks=Extension.create({
  name:'defterWebLinks',
  addProseMirrorPlugins(){return [new Plugin({
    key,state:{init:(_,state)=>decorate(state.doc),apply:(tr,old)=>tr.docChanged?decorate(tr.doc):old},
    props:{decorations:state=>key.getState(state)},
  })];},
});
