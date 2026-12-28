"""Office identification and private, bounded PDF conversion client."""
import io
import os
import zipfile
import urllib.request
import urllib.error
from fastapi import HTTPException

OFFICE={
 'doc':'application/msword',
 'docx':'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
 'ppt':'application/vnd.ms-powerpoint',
 'pptx':'application/vnd.openxmlformats-officedocument.presentationml.presentation',
}
MAX_PREVIEW=10*1024*1024

def office_mime(data):
    if data.startswith(b'PK\x03\x04'):
        try:
            with zipfile.ZipFile(io.BytesIO(data)) as z:
                items=z.infolist();names={i.filename for i in items}
                if len(items)>3000 or sum(i.file_size for i in items)>64*1024*1024 or any(i.flag_bits&1 or i.compress_type not in (0,8) for i in items):raise ValueError()
                if '[Content_Types].xml' not in names or any('vbaproject' in n.lower() for n in names):raise ValueError()
                if 'word/document.xml' in names and 'ppt/presentation.xml' not in names:return OFFICE['docx']
                if 'ppt/presentation.xml' in names and 'word/document.xml' not in names:return OFFICE['pptx']
        except (zipfile.BadZipFile,ValueError):pass
    if data.startswith(bytes.fromhex('d0cf11e0a1b11ae1')):
        if 'EncryptedPackage'.encode('utf-16le') in data:return None
        if 'WordDocument'.encode('utf-16le') in data:return OFFICE['doc']
        if 'PowerPoint Document'.encode('utf-16le') in data:return OFFICE['ppt']
    return None

def convert_office(data,mime):
    endpoint=os.environ.get('DEFTER_OFFICE_URL','')
    if not endpoint:raise HTTPException(503,'Office preview service unavailable')
    extension=next((ext for ext,value in OFFICE.items() if value==mime),None)
    if not extension:raise HTTPException(415,'Not an Office document')
    request=urllib.request.Request(endpoint.rstrip('/')+'/convert/'+extension,data=data,method='POST',headers={'Content-Type':'application/octet-stream'})
    try:
        with urllib.request.urlopen(request,timeout=75) as response:pdf=response.read(MAX_PREVIEW+1)
    except urllib.error.HTTPError as e:
        raise HTTPException(422 if e.code==422 else 503,'Preview unavailable') from None
    except (OSError,TimeoutError):raise HTTPException(503,'Preview service unavailable') from None
    if len(pdf)>MAX_PREVIEW or not pdf.startswith(b'%PDF-'):raise HTTPException(422,'Preview exceeds limit or is invalid')
    return pdf
