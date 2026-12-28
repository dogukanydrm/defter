import type {RichDocument} from './rich-text';
import {plainDocument,richTextIssue} from './rich-text';
const paragraph=(content:RichDocument[]=[]):RichDocument=>({type:'paragraph',content});
const ignored=new Set(['SCRIPT','STYLE','IFRAME','OBJECT','EMBED','SVG','MATH','IMG','VIDEO','AUDIO','LINK','META','TEMPLATE','NOSCRIPT','INPUT','BUTTON']);
// Parse in an inert template. Only newly constructed allowlisted JSON leaves here.
export function clipboardDocument(html:string,text:string):RichDocument{
 const plain=()=>plainDocument(text.replace(/\r\n?/g,'\n'));
 if(!html){
  const lines=text.replace(/\r\n?/g,'\n').replace(/\n$/,'').split('\n');
  if(lines.length>1&&lines.every(l=>l.includes('\t'))){const rows=lines.map(l=>l.split('\t'));if(rows.length<=500&&rows[0].length<=50&&rows.length*rows[0].length<=5000&&rows.every(r=>r.length===rows[0].length))return {type:'doc',content:[{type:'table',content:rows.map(r=>({type:'tableRow',content:r.map(t=>({type:'tableCell',content:[paragraph(t?[{type:'text',text:t}]:[])]}))}))}]};}
  const bullets=lines.map(l=>/^\s*[-*•]\s+(.+)$/.exec(l)),numbers=lines.map(l=>/^\s*(\d+)[.)]\s+(.+)$/.exec(l));
  if(lines.length>1&&(bullets.every(Boolean)||numbers.every(Boolean))){const ordered=numbers.every(Boolean);const start=ordered?Number(numbers[0]![1]):1;if(start>=1&&start<=1000000)return {type:'doc',content:[{type:ordered?'orderedList':'bulletList',...(ordered?{attrs:{start,type:null}}:{}),content:lines.map((_,i)=>({type:'listItem',content:[paragraph([{type:'text',text:ordered?numbers[i]![2]:bullets[i]![1]}])]}))}]};}
  return plain();
 }
 if(html.length>2000000)return plain();
 try{
  const template=document.createElement('template');template.innerHTML=html;
  let visited=0;
  function inline(node:Node,marks:RichDocument['marks']=[],depth=0):RichDocument[]{
   if(++visited>20000||depth>12)throw Error('Clipboard too complex');
   if(node.nodeType===Node.TEXT_NODE){const text=(node.textContent??'').replace(/[\r\n\t ]+/g,' ');return text?[{type:'text',text,...(marks.length?{marks}: {})}]:[];}
   if(!(node instanceof Element)||ignored.has(node.tagName))return [];
   if(node.tagName==='BR')return [{type:'hardBreak'}];
   const kind=({B:'bold',STRONG:'bold',I:'italic',EM:'italic',U:'underline',CODE:'code'} as Record<string,string>)[node.tagName];
   const next=kind&&!marks.some(m=>m.type===kind)?[...marks,{type:kind}]:marks;
   return Array.from(node.childNodes).flatMap(n=>inline(n,next,depth+1));
  }
  // HTML source indentation is collapsible whitespace, not note content.
  // Collapse across formatting boundaries too; preserve NBSP and explicit breaks.
  function spacing(nodes:RichDocument[],trimEdges:boolean):RichDocument[]{
   let space=trimEdges;
   const result:RichDocument[]=[];
   for(const node of nodes){
    if(node.type==='hardBreak'){
     const previous=result.at(-1);if(previous?.type==='text'){previous.text=previous.text!.replace(/ +$/,'');if(!previous.text)result.pop();}
     result.push(node);space=true;continue;
    }
    const text=space?node.text!.replace(/^ +/,''):node.text!;
    if(text){result.push({...node,text});space=text.endsWith(' ');}
   }
   if(trimEdges){const last=result.at(-1);if(last?.type==='text'){last.text=last.text!.replace(/ +$/,'');if(!last.text)result.pop();}}
   return result;
  }
  function blocks(parent:Node,depth=0):RichDocument[]{
   if(depth>8)throw Error('Clipboard too deep');
   const result:RichDocument[]=[];let pending:RichDocument[]=[];
   const flush=()=>{if(pending.some(n=>n.type!=='text'||n.text?.trim()))result.push(paragraph(spacing(pending,parent.nodeType!==Node.DOCUMENT_FRAGMENT_NODE)));pending=[];};
   for(const child of Array.from(parent.childNodes)){
    if(++visited>20000)throw Error('Clipboard too complex');
    if(!(child instanceof Element)){pending.push(...inline(child));continue;}
    const tag=child.tagName;if(ignored.has(tag))continue;
    if(tag==='TABLE'){
     flush();const rows=Array.from(child.querySelectorAll('tr')).filter(r=>r.closest('table')===child);if(!rows.length||rows.length>500)throw Error('Invalid table');
     // Merged cells cannot be represented safely by the current table schema.
     const cells=rows.map(r=>Array.from(r.children).filter(c=>['TD','TH'].includes(c.tagName)));
     if(cells.some(r=>r.some(c=>Number(c.getAttribute('colspan')??1)!==1||Number(c.getAttribute('rowspan')??1)!==1||c.querySelector('table'))))throw Error('Merged table');
     const width=Math.max(...cells.map(r=>r.length));if(!width||width>50||width*rows.length>5000)throw Error('Large table');
     result.push({type:'table',content:cells.map(row=>({type:'tableRow',content:Array.from({length:width},(_,i)=>{const c=row[i];const content=c?blocks(c,depth+1):[];return {type:c?.tagName==='TH'?'tableHeader':'tableCell',content:content.length?content.map(n=>n.type==='paragraph'?n:paragraph([{type:'text',text:flatten(n)}])):[paragraph()]};})}))});
    }else if(tag==='UL'||tag==='OL'){
     flush();const start=Number(child.getAttribute('start')??1);if(!Number.isSafeInteger(start)||start<1||start>1000000)throw Error('Invalid start');
     const items=Array.from(child.children).filter(c=>c.tagName==='LI').map(li=>{const contents=blocks(li,depth+1);const first:RichDocument[]=[];const nested:RichDocument[]=[];for(const n of contents){if(n.type==='bulletList'||n.type==='orderedList')nested.push(n);else{if(first.length)first.push({type:'hardBreak'});first.push(...(n.type==='paragraph'?n.content??[]:[{type:'text',text:flatten(n)}]));}}return {type:'listItem',content:[paragraph(first),...nested]};});
     if(items.length)result.push({type:tag==='UL'?'bulletList':'orderedList',...(tag==='OL'?{attrs:{start,type:null}}:{}),content:items});
    }else if(['DIV','SECTION','ARTICLE','MAIN','FIGURE','BODY'].includes(tag)){flush();result.push(...blocks(child,depth+1));}
    else if(['P','H1','H2','H3','H4','H5','H6','BLOCKQUOTE','PRE'].includes(tag)){
     flush();if(tag==='PRE'){const text=child.textContent??'';result.push({type:'codeBlock',attrs:{language:null},content:text?[{type:'text',text}]:[]});}
     else if(tag==='BLOCKQUOTE'){const content=blocks(child,depth+1);if(content.length)result.push({type:'blockquote',content});}
     else result.push(/^H/.test(tag)?{type:'heading',attrs:{level:Math.min(3,Number(tag[1]))},content:spacing(inline(child),true)}:paragraph(spacing(inline(child),true)));
    }else pending.push(...inline(child));
   }
   flush();return result;
  }
  function flatten(n:RichDocument):string{return n.type==='text'?n.text??'':n.type==='hardBreak'?'\n':(n.content??[]).map(flatten).join(n.type==='paragraph'?'':'\n');}
  const content=blocks(template.content);const doc={type:'doc',content:content.length?content:[paragraph()]};return richTextIssue(doc)?plain():doc;
 }catch{return plain();}
}
