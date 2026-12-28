"""Allowlisted editor JSON. Never render stored HTML or arbitrary CSS."""
import json
import re
INK={'var(--ink-red)','var(--ink-blue)','var(--ink-green)','var(--ink-purple)','',None}
MARK={'var(--mark-yellow)','var(--mark-green)','var(--mark-blue)','var(--mark-pink)','',None}
def validate_rich(value):
    count=0
    task_ids=set()
    def node(v,parent,depth):
        nonlocal count
        count+=1
        if not isinstance(v,dict) or set(v)-{'type','content','text','attrs','marks'} or depth>12 or count>20000:return False
        kind=v.get('type')
        allowed=['doc'] if parent=='root' else ['paragraph','heading','blockquote','codeBlock','taskList','table','bulletList','orderedList','attachment'] if parent in ('doc','blockquote') else ['tableRow'] if parent=='table' else ['tableCell','tableHeader'] if parent=='tableRow' else ['paragraph'] if parent in ('tableCell','tableHeader') else ['listItem'] if parent in ('bulletList','orderedList') else ['paragraph','bulletList','orderedList'] if parent=='listItem' else ['taskItem'] if parent=='taskList' else ['paragraph'] if parent=='taskItem' else ['text'] if parent=='codeBlock' else ['text','hardBreak']
        if kind not in allowed:return False
        attrs=v.get('attrs',{})
        if not isinstance(attrs,dict):return False
        if kind=='heading':
            if set(attrs)-{'level'} or type(attrs.get('level'))!=int or attrs['level'] not in (1,2,3):return False
        elif kind=='paragraph':
            if set(attrs)-{'sectionStart'} or attrs.get('sectionStart') is not None and type(attrs['sectionStart'])!=bool:return False
        elif kind=='attachment':
            if set(attrs)!={'attachmentId'} or not isinstance(attrs.get('attachmentId'),str) or not re.fullmatch(r'[0-9a-fA-F]{8}-(?:[0-9a-fA-F]{4}-){3}[0-9a-fA-F]{12}',attrs['attachmentId']):return False
        elif kind=='orderedList':
            if set(attrs)-{'start','type'} or type(attrs.get('start',1))!=int or not 1<=attrs.get('start',1)<=1000000 or attrs.get('type') is not None:return False
        elif kind=='taskItem':
            if set(attrs)-{'checked','taskId','dueAt','remindAt','snoozedUntil','repeat'} or type(attrs.get('checked'))!=bool:return False
            if attrs.get('repeat') is not None and (attrs['repeat'] not in ('daily','weekly') or attrs.get('dueAt') is None):return False
            tid=attrs.get('taskId');due=attrs.get('dueAt');remind=attrs.get('remindAt')
            if tid is not None:
                if not isinstance(tid,str) or not re.fullmatch(r'[0-9a-fA-F]{8}-(?:[0-9a-fA-F]{4}-){3}[0-9a-fA-F]{12}',tid) or tid in task_ids:return False
                task_ids.add(tid)
            if any(v is not None and (type(v)!=int or not 1<=v<=253402300799000) for v in (due,remind,attrs.get('snoozedUntil'))):return False
            if attrs.get('snoozedUntil') is not None and (remind is None or attrs['snoozedUntil']<=remind):return False
            if due is not None and tid is None or remind is not None and (due is None or remind>due):return False
        elif kind in ('tableCell','tableHeader'):
            if set(attrs)-{'colspan','rowspan','colwidth','align'} or type(attrs.get('colspan',1))!=int or attrs.get('colspan',1)!=1 or type(attrs.get('rowspan',1))!=int or attrs.get('rowspan',1)!=1 or attrs.get('colwidth') is not None or attrs.get('align') is not None:return False
        elif kind=='codeBlock':
            if set(attrs)-{'language'} or attrs.get('language') is not None:return False
        elif attrs:return False
        if 'marks' in v:
            marks=v['marks']
            if kind not in ('text','hardBreak') or parent=='codeBlock' or not isinstance(marks,list) or len(marks)>7:return False
            for m in marks:
                if not isinstance(m,dict) or set(m)-{'type','attrs'}:return False
                t=m.get('type');a=m.get('attrs',{})
                if not isinstance(a,dict):return False
                if t in ('bold','italic','underline','code'):
                    if a:return False
                elif t in ('textStyle','highlight'):
                    if 'attrs' not in m or set(a)-{'color'} or not isinstance(a.get('color'),(str,type(None))) or a.get('color') not in (INK if t=='textStyle' else MARK):return False
                elif t=='noteLink':
                    if set(a)!={'noteId'} or not isinstance(a['noteId'],str) or not re.fullmatch(r'[0-9a-fA-F]{8}-(?:[0-9a-fA-F]{4}-){3}[0-9a-fA-F]{12}',a['noteId']):return False
                else:return False
        if kind=='text':return isinstance(v.get('text'),str) and bool(v['text']) and 'content' not in v
        if 'text' in v:return False
        if kind in ('hardBreak','attachment'):return 'content' not in v
        if 'content' not in v:return kind in ('paragraph','heading','codeBlock')
        children=v['content']
        if kind=='listItem' and (not isinstance(children,list) or not children or not isinstance(children[0],dict) or children[0].get('type')!='paragraph'):return False
        if kind=='table' and (not isinstance(children,list) or not children or any(not isinstance(row,dict) or not isinstance(row.get('content'),list) or len(row['content'])!=len(children[0].get('content',[])) for row in children)):return False
        return isinstance(children,list) and (bool(children) or kind not in ('doc','blockquote','taskList','taskItem','table','tableRow','tableCell','tableHeader','bulletList','orderedList','listItem')) and all(node(c,kind,depth+1) for c in children)
    if not node(value,'root',0):raise ValueError('Unsupported rich text structure')
    if len(json.dumps(value,ensure_ascii=False,separators=(',',':')).encode())>3000000:raise ValueError('Rich text too large')
    return value

def plain_text(doc):
    if doc['type']=='text':return doc['text']
    if doc['type']=='hardBreak':return '\n'
    return ('\t' if doc['type']=='tableRow' else '\n' if doc['type'] in ('doc','blockquote','taskList','taskItem','table','tableCell','tableHeader','bulletList','orderedList','listItem') else '').join(plain_text(c) for c in doc.get('content',[]))


def has_tasks(doc):
    return bool(doc) and (doc.get('type')=='taskList' or any(has_tasks(child) for child in doc.get('content',[])))


def has_links(doc):
    return bool(doc) and (any(m.get('type')=='noteLink' for m in doc.get('marks',[])) or any(has_links(c) for c in doc.get('content',[])))

def has_tables(doc):
    return bool(doc) and (doc.get('type')=='table' or any(has_tables(c) for c in doc.get('content',[])))


def has_lists(doc):
    return bool(doc) and (doc.get('type') in ('bulletList','orderedList') or any(has_lists(c) for c in doc.get('content',[])))


def has_schedules(doc):
    return bool(doc) and ("taskId" in doc.get("attrs",{}) or any(has_schedules(c) for c in doc.get("content",[])))

def has_inline_attachments(doc):
    return bool(doc) and (doc.get("type")=="attachment" or any(has_inline_attachments(c) for c in doc.get("content",[])))

def has_repeats(doc):
    return bool(doc) and (doc.get('attrs',{}).get('repeat') is not None or any(has_repeats(c) for c in doc.get('content',[])))


def has_snoozes(doc):
    return bool(doc) and (doc.get('attrs',{}).get('snoozedUntil') is not None or any(has_snoozes(c) for c in doc.get('content',[])))


def has_sections(doc):
    return bool(doc) and (doc.get('attrs',{}).get('sectionStart') is True or any(has_sections(c) for c in doc.get('content',[])))
