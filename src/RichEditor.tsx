import {InlineAttachment,AttachmentPicker} from './InlineAttachment';
import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {EditorContent,useEditor,useEditorState} from '@tiptap/react';
import {handleIndent} from './tab-indent';
import {clipboardDocument} from './clipboard';
import {Slice,Fragment} from '@tiptap/pm/model';
import StarterKit from '@tiptap/starter-kit';
import {TextStyle,Color} from '@tiptap/extension-text-style';
import Highlight from '@tiptap/extension-highlight';
import {Table,TableRow,TableCell,TableHeader} from '@tiptap/extension-table';
import TableTools from './TableTools';
import {TaskList,TaskItem,ListItem} from '@tiptap/extension-list';
import {Plugin} from '@tiptap/pm/state';
import {completedTask} from './task-repeat';
import {closeHistory,isHistoryTransaction} from '@tiptap/pm/history';
import {Bold,Italic,Underline,Code,Undo2,Redo2,RemoveFormatting,Keyboard} from 'lucide-react';
import {plainDocument,plainText,richTextIssue,inkColors,highlightColors,type RichDocument} from './rich-text';
import './rich-editor.css';
import SlashMenu from './SlashMenu';
import FindInNote from './FindInNote';
import {FindExtension} from './find-extension';
import {HeadingFold} from './heading-fold';
import {NoteLink} from './note-link';
import {WebLinks,webAddress,addressAtCaret} from './web-links';
import NoteLinkPicker from './NoteLinkPicker';
import type {TaskTarget} from './tasks';
import {useMobileWriting} from './useMobileWriting';
import {useNotePosition} from './useNotePosition';

const documentJSON=(doc:RichDocument)=>JSON.stringify(doc,(key,value)=> {
  if(key==='attrs'&&value&&Object.keys(value).every(k=>k==='sectionStart'&&value[k]==null))return undefined;
  if(['sectionStart','taskId','dueAt','remindAt','snoozedUntil','repeat'].includes(key)&&value===null)return undefined;
  return value&&typeof value==='object'&&!Array.isArray(value)?Object.fromEntries(Object.entries(value).sort(([a],[b])=>a.localeCompare(b))):value;
});

// A checkbox click is a separate undo action, even immediately after typing.
const TaskItemWithHistory=TaskItem.extend({addAttributes(){return {...this.parent?.(),snoozedUntil:{default:null,rendered:false,keepOnSplit:false},repeat:{default:null,rendered:false,keepOnSplit:false},taskId:{default:null,rendered:false,keepOnSplit:false},dueAt:{default:null,rendered:false,keepOnSplit:false},remindAt:{default:null,rendered:false,keepOnSplit:false}};},addProseMirrorPlugins(){return [new Plugin({appendTransaction(transactions,oldState,newState){
  if(!transactions.some(t=>t.docChanged)||transactions.some(t=>isHistoryTransaction(t)||t.getMeta('addToHistory')===false))return;
  const previous=new Map<string,any>();oldState.doc.descendants(n=>{if(n.type.name==='taskItem'&&n.attrs.taskId)previous.set(n.attrs.taskId,n.attrs);});
  const tr=newState.tr;newState.doc.descendants((n,pos)=>{const old=previous.get(n.attrs.taskId);
   if(n.type.name==='taskItem'&&old&&!old.checked&&n.attrs.checked&&old.repeat&&old.repeat===n.attrs.repeat&&old.dueAt===n.attrs.dueAt){tr.setNodeMarkup(pos,undefined,completedTask({...n.attrs,checked:false},true));}
  });if(tr.docChanged)return tr;
 },filterTransaction(tr,state){
  if(tr.docChanged)tr.doc.descendants((node,pos)=>{if(node.type.name==='taskItem'){
    const old=pos<state.doc.content.size?state.doc.nodeAt(pos):null;
    if(old?.type===node.type&&old.attrs.checked!==node.attrs.checked)closeHistory(tr);
  }});
  return true;
}})];}});

export default function RichEditor({body,richText,readOnly,onChange,initialSearch='',taskTarget,noteId,onOpenNote}:{noteId:string;onOpenNote:(id:string)=>void;taskTarget?:TaskTarget;initialSearch?:string;body:string;richText?:RichDocument|null;readOnly:boolean;onChange:(patch:{body:string;richText:RichDocument})=>void}) {
  const [address,setAddress]=useState<string|null>(null);
  const openAddress=useRef<HTMLAnchorElement>(null);
  const [transferError,setTransferError]=useState('');
  const save=useRef(onChange);save.current=onChange;
  const content=richText??plainDocument(body);
  const invalid=richTextIssue(content,false);
  const editor=useEditor({
    extensions:[InlineAttachment.configure({noteId,onTransferError:setTransferError}),ListItem.extend({content:'paragraph (paragraph | bulletList | orderedList)*'}),Table.configure({resizable:false,renderWrapper:true,cellMinWidth:120}),TableRow,TableCell.extend({content:"paragraph+"}),TableHeader.extend({content:"paragraph+"}),NoteLink,WebLinks,FindExtension,HeadingFold,StarterKit.configure({codeBlock:{exitOnTripleEnter:false},heading:{levels:[1,2,3]},bulletList:{keepMarks:true},orderedList:{keepMarks:true},listItem:false,horizontalRule:false,strike:false,link:false,trailingNode:false}),TextStyle,Color,Highlight.configure({multicolor:true}),TaskList,TaskItemWithHistory.configure({nested:false,HTMLAttributes:{'data-type':'taskItem'},a11y:{checkboxLabel:node=>`Görev: ${node.textContent||'Boş madde'}`}})],
    content:invalid?plainDocument(''):content,editable:!readOnly&&!invalid,
    injectCSS:false,enableInputRules:false,enablePasteRules:false,
    editorProps:{attributes:{role:'textbox','aria-label':'Not içeriği','aria-multiline':'true','aria-description':'Tab girinti ekler, Shift+Tab kaldırır. Editörden çıkmak için Escape ardından Tab kullan.','aria-readonly':String(readOnly||!!invalid),spellcheck:'false'},
      handlePaste:(_view,event)=>{event.preventDefault();const text=event.clipboardData?.getData('text/plain')??'';if((text||event.clipboardData?.getData('text/html'))&&editor){editor.view.dispatch(closeHistory(editor.state.tr));if(editor.isActive('codeBlock'))editor.view.dispatch(editor.state.tr.insertText(text));else {const document=clipboardDocument(event.clipboardData?.getData('text/html')??'',text);if(document.content?.every(n=>n.type==='paragraph')){const fragment=Fragment.fromArray(document.content.map(n=>editor.schema.nodeFromJSON(n)));editor.view.dispatch(editor.state.tr.replaceSelection(Slice.maxOpen(fragment)).scrollIntoView());}else editor.commands.insertContent(document.content!);}editor.view.dispatch(closeHistory(editor.state.tr));}return true;},
      handleKeyDown:handleIndent,
      handleDrop:()=>true},
    onUpdate:({editor})=>{setAddress(null);const document=editor.getJSON();save.current({body:plainText(document),richText:document});},
  });
  useEffect(()=>{
    if(!editor)return;
    // Native change can arrive on a detached node after a focus/render cycle.
    // Capture click (including keyboard activation) while its document position is valid.
    const change=(event:Event)=>{
      const input=event.target as HTMLInputElement;
      if(editor.isDestroyed||input.type!=='checkbox'||!editor.isEditable)return;
      const root=editor.view.dom;
      const item=input.closest('li[data-type="taskItem"]');if(!item||!root.contains(item))return;
      let position:number|undefined;
      editor.state.doc.descendants((node,pos)=>{if(node.type.name==='taskItem'&&node.attrs.repeat&&editor.view.nodeDOM(pos)===item)position=pos;});
      if(position===undefined)return;
      const node=editor.state.doc.nodeAt(position)!;
      event.preventDefault();event.stopPropagation();
      editor.view.dispatch(closeHistory(editor.state.tr.setNodeMarkup(position,undefined,completedTask(node.attrs,input.checked))));
    };
    document.addEventListener('click',change,true);
    return ()=>document.removeEventListener('click',change,true);
  },[editor]);
  useMobileWriting(editor,readOnly);
  useNotePosition(editor,noteId,!!taskTarget||!!initialSearch);
  const state=useEditorState({editor,selector:({editor:e})=>({bold:e?.isActive('bold'),italic:e?.isActive('italic'),underline:e?.isActive('underline'),code:e?.isActive('code'),
    block:e?.isActive('bulletList')?'bullet':e?.isActive('orderedList')?'numbered':e?.isActive('taskList')?'tasks':e?.isActive('codeBlock')?'code':e?.isActive('blockquote')?'quote':e?.isActive('heading',{level:1})?'h1':e?.isActive('heading',{level:2})?'h2':e?.isActive('heading',{level:3})?'h3':'p',
    color:e?.getAttributes('textStyle').color??'',highlight:e?.getAttributes('highlight').color??'',undo:e?.can().undo(),redo:e?.can().redo()})});
  // Reconcile before paint: a delayed passive effect can otherwise replace a
  // newer keystroke with the preceding React render's document.
  useLayoutEffect(()=>{if(!editor||editor.isDestroyed)return;if(editor.isEditable!==(!readOnly&&!invalid))editor.setEditable(!readOnly&&!invalid,false);
    if(!invalid&&documentJSON(editor.getJSON())!==documentJSON(content)){
      const {from,to}=editor.state.selection;
      editor.chain().setMeta('addToHistory',false).setContent(content,{emitUpdate:false}).run();
      editor.commands.setTextSelection({from:Math.min(from,editor.state.doc.content.size),to:Math.min(to,editor.state.doc.content.size)});
    }
  },[editor,body,richText,readOnly,invalid]);
  useEffect(()=>{
    if(!editor||editor.isDestroyed||!taskTarget||documentJSON(editor.getJSON())!==documentJSON(taskTarget.document))return;
    let node=editor.state.doc,pos=0;
    for(let depth=0;depth<taskTarget.path.length;depth++){
      const index=taskTarget.path[depth];if(index<0||index>=node.childCount)return;
      for(let i=0;i<index;i++)pos+=node.child(i).nodeSize;
      node=node.child(index);if(depth<taskTarget.path.length-1)pos++;
    }
    if(node.type.name!=='taskItem')return;
    editor.commands.setTextSelection(pos+2);editor.commands.focus(undefined,{scrollIntoView:false});
    const frame=requestAnimationFrame(()=>{if(!editor.isDestroyed)(editor.view.nodeDOM(pos) as HTMLElement|null)?.scrollIntoView({block:'center'});});
    return ()=>cancelAnimationFrame(frame);
  },[editor,taskTarget,richText]);
  if(invalid)return <div className="rich-fallback"><p role="alert">{invalid} İçerik korunuyor; yerel yedek alabilirsin.</p><textarea aria-label="Not içeriği" value={body} readOnly/></div>;
  if(!editor)return null;
  function block(value:string){
    // A native select can fire before ProseMirror handles selectionchange.
    // Resolve the visible selection before focusing the editor again.
    const selection=window.getSelection(),view=editor!.view;
    if(selection?.anchorNode&&selection.focusNode&&view.dom.contains(selection.anchorNode)&&view.dom.contains(selection.focusNode)){
      const anchor=view.posAtDOM(selection.anchorNode,selection.anchorOffset),head=view.posAtDOM(selection.focusNode,selection.focusOffset);
      editor!.commands.setTextSelection({from:Math.min(anchor,head),to:Math.max(anchor,head)});
    }
    if(value==='sectionJoin'){editor!.chain().focus().updateAttributes('paragraph',{sectionStart:null}).run();return;}
    if(value==='sectionEnd'){
      const e=editor!;const {$from}=e.state.selection;
      if($from.depth===1&&$from.parent.type.name==='paragraph'){e.chain().focus().updateAttributes('paragraph',{sectionStart:true}).run();}
      else {e.chain().focus().insertContentAt($from.depth?$from.after(1):e.state.selection.to,{type:'paragraph',attrs:{sectionStart:true}}).run();}
      return;
    }
    if(value==='bullet'){editor!.chain().focus().toggleBulletList().run();return;}
    if(value==='numbered'){editor!.chain().focus().toggleOrderedList().run();return;}
    if(value==='table'){if(!editor!.isActive('table'))editor!.chain().focus().insertTable({rows:3,cols:3,withHeaderRow:true}).run();return;}
    if(value==='tasks'){if(!editor!.isActive('taskList'))editor!.chain().focus().clearNodes().toggleTaskList().run();return;}
    if(value==='code'){
      const {$from,$to}=editor!.state.selection;
      const range=$from.blockRange($to);if(!range)return;
      const text=editor!.state.doc.textBetween(range.start,range.end,'\n',node=>node.type.name==='hardBreak'?'\n':'');
      editor!.chain().focus().insertContentAt({from:range.start,to:range.end},{type:'codeBlock',attrs:{language:null},...(text?{content:[{type:'text',text}]}:{})}).run();
      return;
    }
    const chain=editor!.chain().focus().clearNodes();
    if(value==='quote')chain.setParagraph().toggleBlockquote().run();
    else if(value.startsWith('h'))chain.setHeading({level:Number(value[1]) as 1|2|3}).run();
    else chain.setParagraph().run();
  }
  function clearFormatting(){
    if(!editor)return;
    const {empty,$from,$to}=editor.state.selection;
    // A partial selection must never normalize its entire containing block.
    // At a caret, reset only marks for future typing, not neighboring text.
    const wholeBlocks=!empty&&$from.parentOffset===0&&$to.parentOffset===$to.parent.content.size;
    const chain=editor.chain().focus();
    if(empty)chain.command(({tr})=>{tr.setStoredMarks([]);return true;}).run();
    else if(wholeBlocks)chain.unsetAllMarks().clearNodes().run();
    else chain.unsetAllMarks().run();
  }
  const disabled=readOnly;
  function slashCommand(value:string,range:{from:number;to:number}){
    if(!editor||!editor.isEditable)return;
    const chain=editor.chain().focus().command(({tr})=>{closeHistory(tr);return true;}).deleteRange(range).clearNodes();
    if(value==='bullet')chain.toggleBulletList().run();
    else if(value==='numbered')chain.toggleOrderedList().run();
    else if(value==='table')chain.insertTable({rows:3,cols:3,withHeaderRow:true}).run();
    else if(value==='tasks')chain.toggleTaskList().run();
    else if(value==='code')chain.setCodeBlock().run();
    else if(value==='quote')chain.setParagraph().toggleBlockquote().run();
    else if(value.startsWith('h'))chain.setHeading({level:Number(value[1]) as 1|2|3}).run();
    else chain.setParagraph().run();
  }
  return <div className="rich-editor" onKeyDownCapture={event=>{
    if(event.key==='Escape'&&address){setAddress(null);editor.commands.focus();event.preventDefault();event.stopPropagation();return;}
    if(event.key!=='Enter'||event.nativeEvent.isComposing)return;
    const href=event.target instanceof HTMLAnchorElement&&event.target.matches('.web-link')
      ?webAddress(event.target.href)
      :event.altKey&&event.target===editor.view.dom?addressAtCaret(editor.state):null;
    if(href){
      event.preventDefault();event.stopPropagation();setAddress(href);
      requestAnimationFrame(()=>openAddress.current?.focus());
    }
  }} onClick={event=>{
    const target=event.target as Element;
    if(target.closest('.web-link-actions'))return;
    const external=target.closest<HTMLAnchorElement>('a.web-link');
    if(external){
      if(event.ctrlKey||event.metaKey||event.shiftKey)return;
      event.preventDefault();setAddress(webAddress(external.href));return;
    }
    setAddress(null);
    const link=target.closest<HTMLAnchorElement>('a[data-note-id]');
    if(link){event.preventDefault();onOpenNote(link.dataset.noteId!);}
  }}>
    {transferError&&<div className="error" role="alert">{transferError}<button type="button" onClick={()=>setTransferError('')}>Kapat</button></div>}
    <div className="editor-tools">
    {/* Prevent mouse focus changes, not pointerdown: cancelling a touch pointer
        suppresses the subsequent click in WebKit. Native clicks also preserve
        keyboard activation and let toolbar swipes remain scroll gestures. */}
    {!readOnly&&<div className="format-toolbar" role="toolbar" aria-label="Yazı biçimlendirme">
      <div className="format-history" role="group" aria-label="Geri al ve yinele">
        <button aria-label="Yazmayı geri al" title="Geri al (Ctrl+Z)" disabled={!state?.undo} onMouseDown={e=>e.preventDefault()} onClick={()=>editor.chain().focus().undo().run()}><Undo2 size={17}/></button>
        <button aria-label="Yazmayı yinele" title="Yinele (Ctrl+Shift+Z)" disabled={!state?.redo} onMouseDown={e=>e.preventDefault()} onClick={()=>editor.chain().focus().redo().run()}><Redo2 size={17}/></button>
      </div>
      <div className="format-options">
        <button aria-label="Kalın" title="Kalın (Ctrl+B)" aria-pressed={!!state?.bold} onMouseDown={e=>e.preventDefault()} onClick={()=>editor.chain().focus().toggleBold().run()}><Bold size={17}/></button>
        <button aria-label="İtalik" title="İtalik (Ctrl+I)" aria-pressed={!!state?.italic} onMouseDown={e=>e.preventDefault()} onClick={()=>editor.chain().focus().toggleItalic().run()}><Italic size={17}/></button>
        <button aria-label="Altı çizili" title="Altı çizili (Ctrl+U)" aria-pressed={!!state?.underline} onMouseDown={e=>e.preventDefault()} onClick={()=>editor.chain().focus().toggleUnderline().run()}><Underline size={17}/></button>
        <select title="Başlık, alıntı ve kod biçimleri paragrafın tamamına uygulanır" aria-label="Yazı biçimi" value={state?.block??'p'} onChange={e=>block(e.target.value)}><option value="p">Metin</option><option value="h1">Başlık</option><option value="h2">Alt başlık</option><option value="h3">Küçük başlık</option><option value="quote">Alıntı</option><option value="code">Kod bloğu</option><option value="bullet">Madde işaretli liste</option><option value="numbered">Numaralı liste</option><option value="tasks">Görev listesi</option><option value="table">Tablo ekle</option><option value="sectionEnd">Başlık kapsamından çık</option><option value="sectionJoin">Başlık kapsamına dahil et</option></select>
        <label>Fosfor<select aria-label="Fosfor rengi" value={state?.highlight??''} onChange={e=>{if(e.target.value)editor.chain().focus().setHighlight({color:e.target.value}).run();else editor.chain().focus().unsetHighlight().run();}}>{highlightColors.map(([label,color])=><option key={label} value={color}>{label}</option>)}</select></label>
        <label>Yazı<select aria-label="Yazı rengi" value={state?.color??''} onChange={e=>{if(e.target.value)editor.chain().focus().setColor(e.target.value).run();else editor.chain().focus().unsetColor().run();}}>{inkColors.map(([label,color])=><option key={label} value={color}>{label}</option>)}</select></label>
        <button aria-label="Satır içi kod" title="Satır içi kod" aria-pressed={!!state?.code} onMouseDown={e=>e.preventDefault()} onClick={()=>editor.chain().focus().toggleCode().run()}><Code size={17}/></button>
        <button aria-label="Yazı biçimini temizle" title="Seçili yazının biçimini temizle" onMouseDown={e=>e.preventDefault()} onClick={clearFormatting}><RemoveFormatting size={17}/></button>
        <NoteLinkPicker editor={editor} noteId={noteId}/><AttachmentPicker editor={editor} noteId={noteId}/>
      </div>
      <button className="hide-keyboard" aria-label="Klavyeyi kapat" title="Klavyeyi kapat" onClick={()=>editor.commands.blur()}><Keyboard size={19}/></button>
    </div>}
    <FindInNote editor={editor} initialQuery={initialSearch}/>
    </div>
    {address&&<div className="web-link-actions" role="group" aria-label="Web bağlantısı">
      <a ref={openAddress} href={address} target="_blank" rel="noopener noreferrer">Bağlantıyı aç ↗ <span>{new URL(address).host}</span></a>
      <button type="button" aria-label="Web bağlantısını kapat" onClick={()=>{setAddress(null);editor.commands.focus();}}>Kapat</button>
    </div>}
    {!readOnly&&<TableTools editor={editor}/>}
    <EditorContent editor={editor} className={disabled?'rich-content read-only':'rich-content'}/>
    <SlashMenu editor={editor} readOnly={readOnly} onCommand={slashCommand}/>
  </div>;
}
