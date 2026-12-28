import {useEffect} from 'react';
import type {Editor} from '@tiptap/core';

// VisualViewport shrinks for the iOS keyboard while the layout viewport may not.
// Change only presentation; selection, document and sync state stay untouched.
export function useMobileWriting(editor:Editor|null,readOnly:boolean){
  useEffect(()=>{
    if(!editor||readOnly)return;
    const activeEditor=editor;
    let detach=()=>{};
    function attach(){
      detach();
      if(activeEditor.isDestroyed)return;
      const dom=activeEditor.view.dom;
      const viewport=window.visualViewport,panel=dom.closest<HTMLElement>('.editor-panel');
      if(!viewport||!panel)return;
      const mobile=matchMedia('(max-width:600px)');
      let frame=0,caret=false,baseline=Math.max(innerHeight,viewport.height),width=innerWidth;
      function reset(){panel!.classList.remove('mobile-writing');panel!.style.removeProperty('--writing-height');panel!.style.removeProperty('--writing-top');}
      function update(){
        frame=0;if(activeEditor.isDestroyed)return;
        if(innerWidth!==width){width=innerWidth;baseline=Math.max(innerHeight,viewport!.height);}
        const focused=document.activeElement;
        const writing=focused===activeEditor.view.dom||!!(focused&&panel!.querySelector('.format-toolbar')?.contains(focused));
        // Pinch zoom is not a keyboard. Browser chrome alone must not compact the editor.
        if(!writing||!mobile.matches||Math.abs(viewport!.scale-1)>.05){reset();caret=false;return;}
        baseline=Math.max(baseline,innerHeight,viewport!.height);
        const active=baseline-viewport!.height>120;
        if(!active){reset();caret=false;return;}
        panel!.style.setProperty('--writing-height',`${viewport!.height}px`);
        panel!.style.setProperty('--writing-top',`${viewport!.offsetTop}px`);
        panel!.classList.add('mobile-writing');
        if(caret&&activeEditor.isFocused&&!activeEditor.view.composing&&activeEditor.state.selection.empty){
          const scroller=panel!.querySelector<HTMLElement>('.rich-content');
          if(scroller){
            const rect=activeEditor.view.coordsAtPos(activeEditor.state.selection.head),bounds=scroller.getBoundingClientRect();
            const top=Math.max(bounds.top,viewport!.offsetTop)+12,bottom=Math.min(bounds.bottom,viewport!.offsetTop+viewport!.height)-12;
            if(rect.bottom>bottom)scroller.scrollTop+=rect.bottom-bottom;
            else if(rect.top<top)scroller.scrollTop-=top-rect.top;
          }
        }
        caret=false;
      }
      function schedule(ensure=false){caret=caret||ensure;if(!frame)frame=requestAnimationFrame(update);}
      const resize=()=>schedule(true),scroll=()=>schedule(),selection=()=>schedule(true),focus=()=>schedule(true);
      viewport.addEventListener('resize',resize);viewport.addEventListener('scroll',scroll);
      window.addEventListener('resize',resize);panel.addEventListener('focusin',focus);panel.addEventListener('focusout',focus);
      activeEditor.on('selectionUpdate',selection);activeEditor.on('update',selection);activeEditor.view.dom.addEventListener('compositionend',selection);
      schedule(true);
      detach=()=>{cancelAnimationFrame(frame);reset();viewport.removeEventListener('resize',resize);viewport.removeEventListener('scroll',scroll);window.removeEventListener('resize',resize);panel.removeEventListener('focusin',focus);panel.removeEventListener('focusout',focus);activeEditor.off('selectionUpdate',selection);activeEditor.off('update',selection);dom.removeEventListener('compositionend',selection);};
    }
    const unmount=()=>detach();
    activeEditor.on('mount',attach);activeEditor.on('unmount',unmount);attach();
    return ()=>{activeEditor.off('mount',attach);activeEditor.off('unmount',unmount);detach();};
  },[editor,readOnly]);
}
