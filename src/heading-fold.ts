import {Extension} from '@tiptap/core';
import type {Node} from '@tiptap/pm/model';
import {Plugin,PluginKey,TextSelection} from '@tiptap/pm/state';
import {Decoration,DecorationSet} from '@tiptap/pm/view';
import type {EditorView} from '@tiptap/pm/view';

type Section={pos:number;from:number;to:number;label:string};
export function headingSections(doc:Node):Section[]{
  const blocks:{node:Node;pos:number}[]=[];
  doc.forEach((node,pos)=>blocks.push({node,pos}));
  return blocks.flatMap(({node,pos},i)=>{
    if(node.type.name!=='heading')return [];
    let end=i+1;
    while(end<blocks.length&&!blocks[end].node.attrs.sectionStart&&!(blocks[end].node.type.name==='heading'&&blocks[end].node.attrs.level<=node.attrs.level))end++;
    const from=pos+node.nodeSize,to=blocks[end]?.pos??doc.content.size;
    return from<to?[{pos,from,to,label:node.textContent||'Adsız başlık'}]:[];
  });
}
export const foldKey=new PluginKey<Set<number>>('defter-heading-fold');
export function revealHeadingPosition(view:EditorView,pos:number){
  if(foldKey.getState(view.state)?.size)view.dispatch(view.state.tr.setMeta(foldKey,{reveal:pos}));
}
export const HeadingFold=Extension.create({
  name:'headingFold',
  addGlobalAttributes(){return [{types:['paragraph'],attributes:{sectionStart:{default:null,keepOnSplit:false,parseHTML:element=>element.getAttribute('data-section-start')==='true'?true:null,renderHTML:attrs=>attrs.sectionStart?{'data-section-start':'true'}:{}}}}];},
  addProseMirrorPlugins(){return [new Plugin({
    key:foldKey,
    state:{init:()=>new Set<number>(),apply(tr,old){
      // Positions are view state, never document attributes. Remote edits, undo and
      // local typing reopen sections rather than attaching folds to changed text.
      if(tr.docChanged)return new Set<number>();
      const next=new Set(old),meta=tr.getMeta(foldKey);
      if(meta?.clear)return new Set<number>();
      if(typeof meta?.toggle==='number')next.has(meta.toggle)?next.delete(meta.toggle):next.add(meta.toggle);
      for(const s of headingSections(tr.doc)){
        if(typeof meta?.reveal==='number'&&meta.reveal>=s.from&&meta.reveal<s.to)next.delete(s.pos);
        if(tr.selectionSet&&tr.selection.from<s.to&&tr.selection.to>=s.from)next.delete(s.pos);
      }
      return next;
    }},
    props:{
      decorations(state){
        const folded=foldKey.getState(state)!;const decorations:Decoration[]=[];
        const sections=headingSections(state.doc);
        for(const s of sections){
          decorations.push(Decoration.widget(s.pos+1,view=>{
            const button=document.createElement('button');button.type='button';button.className='heading-fold-toggle';button.contentEditable='false';
            const collapsed=folded.has(s.pos);button.textContent=collapsed?'▸':'▾';
            button.setAttribute('aria-expanded',String(!collapsed));button.setAttribute('aria-label',`${s.label}: bölümü ${collapsed?'aç':'katla'}`);
            button.title=collapsed?'Bölümü aç':'Bölümü katla';
            button.addEventListener('mousedown',e=>e.preventDefault());
            button.addEventListener('click',e=>{e.preventDefault();
              let tr=view.state.tr;
              if(!collapsed&&tr.selection.from<s.to&&tr.selection.to>=s.from)tr=tr.setSelection(TextSelection.create(tr.doc,s.pos+1));
              view.dispatch(tr.setMeta(foldKey,{toggle:s.pos}));
            });return button;
          },{side:-1,stopEvent:()=>true,ignoreSelection:true}));
        }
        const hidden=sections.filter(s=>folded.has(s.pos));let index=0;
        state.doc.forEach((node,pos)=>{
          while(index<hidden.length&&hidden[index].to<=pos)index++;
          if(index<hidden.length&&pos>=hidden[index].from)decorations.push(Decoration.node(pos,pos+node.nodeSize,{class:'heading-fold-hidden'}));
        });
        return DecorationSet.create(state.doc,decorations);
      },
      handleKeyDown(view,event){
        if((event.key==='Backspace'||event.key==='Delete')&&foldKey.getState(view.state)?.size){
          view.dispatch(view.state.tr.setMeta(foldKey,{clear:true}));return true;
        }return false;
      },
      handleDOMEvents:{beforeinput(view,event){
        if((event as InputEvent).inputType.startsWith('delete')&&foldKey.getState(view.state)?.size){
          event.preventDefault();view.dispatch(view.state.tr.setMeta(foldKey,{clear:true}));return true;
        }return false;
      }},
    },
  })];},
});
