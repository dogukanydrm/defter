import {Extension} from '@tiptap/core';
import {Plugin,PluginKey} from '@tiptap/pm/state';
import {Decoration,DecorationSet} from '@tiptap/pm/view';
import type {Node} from '@tiptap/pm/model';
import {searchMatches,type Match} from './search';
type FindState={query:string;active:number;matches:Match[];truncated:boolean;decorations:DecorationSet};
export const findKey=new PluginKey<FindState>('defter-find');
function find(doc:Node,query:string){const matches:Match[]=[];
  if(query.trim())doc.descendants((node,pos)=>{
    if(matches.length>1000)return false;
    if(!node.isTextblock)return;
    // Inline marks do not break a phrase; hardBreak occupies one document position.
    for(const m of searchMatches(node.textBetween(0,node.content.size,'','\n'),query,1001-matches.length))matches.push({from:pos+1+m.from,to:pos+1+m.to});
    return false;
  });
  return {matches:matches.slice(0,1000),truncated:matches.length>1000};
}
export const FindExtension=Extension.create({name:'defterFind',addProseMirrorPlugins(){return [new Plugin<FindState>({key:findKey,
  state:{init:()=>({query:'',active:0,matches:[],truncated:false,decorations:DecorationSet.empty}),apply(tr,old){
    const meta=tr.getMeta(findKey) as {query?:string;active?:number}|undefined;
    if(!tr.docChanged&&!meta)return old;
    const query=meta?.query??old.query,changed=query!==old.query;
    const result=tr.docChanged||changed?find(tr.doc,query):old;
    const active=Math.max(0,Math.min(changed?0:meta?.active??old.active,result.matches.length-1));
    return {query,active,matches:result.matches,truncated:result.truncated,decorations:DecorationSet.create(tr.doc,result.matches.map((m,i)=>Decoration.inline(m.from,m.to,{class:i===active?'find-hit find-hit-active':'find-hit'})))};
  }},props:{decorations:state=>findKey.getState(state)?.decorations??DecorationSet.empty}
})];}});
