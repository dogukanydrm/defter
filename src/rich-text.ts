import type {JSONContent} from '@tiptap/core';
export type RichDocument=JSONContent;
export const inkColors=[['Varsayılan',''],['Kırmızı','var(--ink-red)'],['Mavi','var(--ink-blue)'],['Yeşil','var(--ink-green)'],['Mor','var(--ink-purple)']] as const;
export const highlightColors=[['Yok',''],['Sarı','var(--mark-yellow)'],['Yeşil','var(--mark-green)'],['Mavi','var(--mark-blue)'],['Pembe','var(--mark-pink)']] as const;
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const keys=(v:Record<string,unknown>,allowed:string[])=>Object.keys(v).every(k=>allowed.includes(k));
export function richTextIssue(value:unknown,limits=true):string|undefined {
  let count=0;const taskIds=new Set<string>();
  function node(v:unknown,parent:string,depth:number):boolean{
    if(!record(v)||!keys(v,['type','content','text','attrs','marks'])||typeof v.type!=='string'||depth>12||++count>20000)return false;
    const type=v.type;
    const allowed=parent==='root'?['doc']:['doc','blockquote'].includes(parent)?['paragraph','heading','blockquote','codeBlock','taskList','table','bulletList','orderedList','attachment']:parent==='table'?['tableRow']:parent==='tableRow'?['tableCell','tableHeader']:['tableCell','tableHeader'].includes(parent)?['paragraph']:['bulletList','orderedList'].includes(parent)?['listItem']:parent==='listItem'?['paragraph','bulletList','orderedList']:parent==='taskList'?['taskItem']:parent==='taskItem'?['paragraph']:parent==='codeBlock'?['text']:['text','hardBreak'];
    if(!allowed.includes(type))return false;
    if(v.attrs!==undefined){if(!record(v.attrs))return false;
      if(type==='heading'){if(!keys(v.attrs,['level'])||![1,2,3].includes(v.attrs.level as number))return false;}
      else if(type==='paragraph'){if(!keys(v.attrs,['sectionStart'])||v.attrs.sectionStart!=null&&typeof v.attrs.sectionStart!=='boolean')return false;}
      else if(type==='attachment'){if(!keys(v.attrs,['attachmentId'])||typeof v.attrs.attachmentId!=='string'||!isNoteId(v.attrs.attachmentId))return false;}
      else if(type==='orderedList'){if(!keys(v.attrs,['start','type'])||!Number.isSafeInteger(v.attrs.start===undefined?1:v.attrs.start)||Number(v.attrs.start??1)<1||Number(v.attrs.start??1)>1000000||v.attrs.type!=null)return false;}
      else if(type==='taskItem'){if(!keys(v.attrs,['checked','taskId','dueAt','remindAt','snoozedUntil','repeat'])||typeof v.attrs.checked!=='boolean')return false;const a=v.attrs;if(a.snoozedUntil!=null&&(a.remindAt==null||a.snoozedUntil<=a.remindAt))return false;if(a.repeat!=null&&((a.repeat!=='daily'&&a.repeat!=='weekly')||a.dueAt==null))return false;if(a.taskId!=null){if(typeof a.taskId!=='string'||!isNoteId(a.taskId)||taskIds.has(a.taskId))return false;taskIds.add(a.taskId);}for(const k of ['dueAt','remindAt','snoozedUntil'])if(a[k]!=null&&(!Number.isSafeInteger(a[k])||Number(a[k])<1||Number(a[k])>253402300799000))return false;if(a.dueAt!=null&&!a.taskId||a.remindAt!=null&&(a.dueAt==null||Number(a.remindAt)>Number(a.dueAt)))return false;}
      else if(type==='tableCell'||type==='tableHeader'){if(!keys(v.attrs,['colspan','rowspan','colwidth','align'])||(v.attrs.colspan===undefined?1:v.attrs.colspan)!==1||(v.attrs.rowspan===undefined?1:v.attrs.rowspan)!==1||v.attrs.colwidth!=null||v.attrs.align!=null)return false;}
      else if(type==='codeBlock'){if(!keys(v.attrs,['language'])||v.attrs.language!==null&&v.attrs.language!==undefined)return false;}
      else if(Object.keys(v.attrs).length)return false;
    }else if(type==='heading'||type==='taskItem'||type==='attachment')return false;
    if(v.marks!==undefined){if(type!=='text'&&type!=='hardBreak'||parent==='codeBlock'||!Array.isArray(v.marks)||v.marks.length>7)return false;
      for(const m of v.marks){if(!record(m)||!keys(m,['type','attrs']))return false;
        if(['bold','italic','underline','code'].includes(m.type as string)){if(m.attrs!==undefined&&(!record(m.attrs)||Object.keys(m.attrs).length))return false;}
        else if(m.type==='textStyle'||m.type==='highlight'){if(!record(m.attrs)||!keys(m.attrs,['color']))return false;const colors=m.type==='textStyle'?inkColors:highlightColors;const color=m.attrs.color;if(color!==null&&!colors.some(c=>c[1]===color))return false;}
        else if(m.type==='noteLink'){if(!record(m.attrs)||!keys(m.attrs,['noteId'])||typeof m.attrs.noteId!=='string'||!isNoteId(m.attrs.noteId))return false;}
        else return false;
      }
    }
    if(type==='text')return typeof v.text==='string'&&v.text.length>0&&v.content===undefined;
    if(v.text!==undefined)return false;
    if(type==='hardBreak'||type==='attachment')return v.content===undefined;
    if(v.content===undefined)return ['paragraph','heading','codeBlock'].includes(type);
    if(type==='listItem'&&(!Array.isArray(v.content)||v.content[0]?.type!=='paragraph'))return false;
    if(type==='table'&&(!Array.isArray(v.content)||!v.content.length||v.content.some((row:any)=>!Array.isArray(row?.content)||row.content.length!==((v.content as any[])[0]?.content?.length))))return false;
    return Array.isArray(v.content)&&(!['doc','blockquote','taskList','taskItem','table','tableRow','tableCell','tableHeader','bulletList','orderedList','listItem'].includes(type)||v.content.length>0)&&v.content.every(c=>node(c,type,depth+1));
  }
  if(!node(value,'root',0))return 'Biçimli içerik desteklenen belge yapısına uymuyor.';
  if(limits&&new TextEncoder().encode(JSON.stringify(value)).length>3000000)return 'Biçimli içerik çok büyük. Metni ayrı notlara böl.';
}
export function plainDocument(body:string):RichDocument{return {type:'doc',content:body.split('\n').map(line=>({type:'paragraph',...(line?{content:[{type:'text',text:line}]}:{})}))};}
export function plainText(doc:RichDocument):string{
  if(doc.type==='text')return doc.text??'';
  if(doc.type==='hardBreak')return '\n';
  return (doc.content??[]).map(plainText).join(doc.type==='tableRow'?'\t':['doc','blockquote','taskList','taskItem','table','tableCell','tableHeader','bulletList','orderedList','listItem'].includes(doc.type??'')?'\n':'');
}

export const isNoteId=(id:string)=>/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id);

export function remapNoteLinks(doc:RichDocument|null|undefined,ids:Map<string,string>):RichDocument|null|undefined{
  if(!doc)return doc;
  const result=structuredClone(doc);
  function visit(node:RichDocument){if(node.marks)node.marks=node.marks.flatMap(mark=>mark.type!=='noteLink'?[mark]:ids.has(mark.attrs?.noteId)?[{...mark,attrs:{noteId:ids.get(mark.attrs!.noteId)}}]:[]);node.content?.forEach(visit);}
  visit(result);return result;
}

export function attachmentIds(doc:RichDocument|null|undefined):string[]{return !doc?[]:[...(doc.type==='attachment'?[doc.attrs!.attachmentId]:[]),...(doc.content??[]).flatMap(attachmentIds)];}
export function remapAttachments(doc:RichDocument|null|undefined,ids:Map<string,string>){if(!doc)return doc;const result=structuredClone(doc);function visit(n:RichDocument){if(n.type==='attachment')n.attrs={attachmentId:ids.get(n.attrs!.attachmentId)??n.attrs!.attachmentId};n.content?.forEach(visit);}visit(result);return result;}
