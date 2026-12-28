import {useLayoutEffect} from 'react';
import type {Editor} from '@tiptap/core';
import {readWorkspace,savePosition} from './workspace-state';

export function useNotePosition(editor:Editor|null,noteId:string,hasTarget:boolean){
  useLayoutEffect(()=>{
    if(!editor||editor.isDestroyed)return;
    const content=editor.view.dom.closest<HTMLElement>('.rich-content');
    const paper=editor.view.dom.closest<HTMLElement>('.paper');
    if(!content||!paper)return;
    const saved=readWorkspace().positions.find(([id])=>id===noteId)?.[1];
    let ready=false,timer=0;
    const flush=()=>{clearTimeout(timer);if(ready)savePosition(noteId,{content:content.scrollTop,paper:paper.scrollTop});};
    const scroll=()=>{if(ready){clearTimeout(timer);timer=window.setTimeout(flush,180);}};
    // The lazy editor and its stylesheet must be mounted before measuring. An
    // explicit search/task target owns scrolling instead of the remembered offset.
    const frame=requestAnimationFrame(()=>{
      if(saved&&!hasTarget){content.scrollTop=saved.content;paper.scrollTop=saved.paper;}
      ready=true;
    });
    const hide=()=>{if(document.visibilityState==='hidden')flush();};
    content.addEventListener('scroll',scroll,{passive:true});paper.addEventListener('scroll',scroll,{passive:true});
    window.addEventListener('pagehide',flush);document.addEventListener('visibilitychange',hide);
    return ()=>{
      cancelAnimationFrame(frame);flush();
      content.removeEventListener('scroll',scroll);paper.removeEventListener('scroll',scroll);
      window.removeEventListener('pagehide',flush);document.removeEventListener('visibilitychange',hide);
    };
  },[editor,noteId,hasTarget]);
}
