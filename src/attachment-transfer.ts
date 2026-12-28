import type {Editor} from '@tiptap/core';
import type {ResolvedPos} from '@tiptap/pm/model';
import {Plugin} from '@tiptap/pm/state';
import {closeHistory} from '@tiptap/pm/history';
import {addAttachments} from './attachments';

export function placementAt(pos:ResolvedPos){
  if(pos.depth===0 || (pos.depth===1 && pos.parent.type.name==='paragraph')) return pos.pos;
  return pos.after(1);
}

export function placeAttachments(editor:Editor,position:number,ids:string[]){
  editor.view.dispatch(closeHistory(editor.state.tr));
  const blocks=ids.map(attachmentId=>({type:'attachment',attrs:{attachmentId}}));
  if(!editor.chain().focus().insertContentAt(position,[...blocks,{type:'paragraph'}]).run()){
    throw Error('Bu noktaya ek yerleştirilemedi.');
  }
  editor.view.dispatch(closeHistory(editor.state.tr));
}

function transferFiles(data:DataTransfer){
  if(data.files.length) return Array.from(data.files);
  return Array.from(data.items??[]).filter(item=>item.kind==='file')
    .map(item=>item.getAsFile()).filter((file):file is File=>file!==null);
}

export function attachmentTransfer(editor:Editor,noteId:string,report:(message:string)=>void){
  let busy=false;
  async function insert(files:File[],position:number){
    if(busy){report('Önceki dosya ekleniyor. Biraz sonra yeniden dene.');return;}
    busy=true;
    const original=editor.state.doc;
    report('');
    try{
      const rows=await addAttachments(noteId,files);
      if(editor.isDestroyed)return;
      if(!editor.isEditable || !editor.state.doc.eq(original)){
        report('Not değişti. Dosyalar not eklerine kaydedildi.');return;
      }
      placeAttachments(editor,position,rows.map(row=>row.id));
    }catch(error){
      if(!editor.isDestroyed)report(error instanceof Error?error.message:'Ek kaydedilemedi.');
    }finally{busy=false;}
  }
  return new Plugin({props:{handleDOMEvents:{
    paste(view,event){
      const data=event.clipboardData;
      if(!data)return false;
      const files=transferFiles(data);
      if(!files.length)return false;
      // Spreadsheets and lists may include a bitmap rendition alongside their HTML.
      if(/<(?:table|ul|ol)\b/i.test(data.getData('text/html')))return false;
      event.preventDefault();
      if(editor.isEditable)void insert(files,placementAt(view.state.selection.$from));
      return true;
    },
    dragover(_view,event){
      const data=event.dataTransfer;
      if(!data||!Array.from(data.types).includes('Files'))return false;
      event.preventDefault();data.dropEffect=editor.isEditable?'copy':'none';return true;
    },
    drop(view,event){
      const data=event.dataTransfer;
      if(!data)return false;
      const files=transferFiles(data);
      if(!files.length&&!Array.from(data.types).includes('Files'))return false;
      event.preventDefault();
      if(!editor.isEditable)return true;
      const hit=view.posAtCoords({left:event.clientX,top:event.clientY});
      if(!files.length||!hit){report('Dosyayı notun yazı alanına bırak.');return true;}
      void insert(files,placementAt(view.state.doc.resolve(hit.pos)));
      return true;
    }
  }}});
}
