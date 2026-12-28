import { useEffect, useRef, useState } from 'react';
import { Download, X } from 'lucide-react';
import { exportLocalBackup, inspectLocalBackup, importLocalCopies, type BackupPreview } from './local-backup';
import { noteIssue } from './note-limits';
import './backup.css';

export default function BackupPanel({beforeOpen}:{beforeOpen:()=>Promise<boolean>}) {
  const dialog=useRef<HTMLDialogElement>(null);
  const [open,setOpen]=useState(false),[busy,setBusy]=useState(false);
  const [file,setFile]=useState<File|null>(null),[preview,setPreview]=useState<BackupPreview|null>(null);
  const [selected,setSelected]=useState<Set<string>>(new Set()),[confirmed,setConfirmed]=useState(false);
  const [message,setMessage]=useState(''),[error,setError]=useState(''),[filter,setFilter]=useState('');
  const [limit,setLimit]=useState(50);
  useEffect(()=>{if(open)dialog.current?.showModal();else dialog.current?.close();},[open]);
  async function perform(action:()=>Promise<void>) {
    setBusy(true);setError('');setMessage('');
    try {await action();} catch(e){setError(e instanceof Error?e.message:'İşlem tamamlanamadı. Tekrar dene.');}
    finally {setBusy(false);}
  }
  function close(){if(!busy){setOpen(false);setFile(null);setPreview(null);setSelected(new Set());setConfirmed(false);setMessage('');setError('');}}
  const filtered=preview?.candidates.filter(c=>`${c.note.title} ${c.note.body}`.toLocaleLowerCase('tr').includes(filter.toLocaleLowerCase('tr'))) ?? [];
  return <>
    <button className="nav-item" onClick={async()=>{if(await beforeOpen())setOpen(true);}}><Download size={17}/>Yedekle ve geri yükle</button>
    <dialog ref={dialog} className="backup-dialog" aria-labelledby="backup-title" onCancel={e=>{e.preventDefault();close();}}>
      <header><h2 id="backup-title">Yedekle ve geri yükle</h2><button className="icon" aria-label="Yedek penceresini kapat" disabled={busy} onClick={close}><X size={20}/></button></header>
      <p>Notları, klasörleri ve ekleri bir JSON dosyasına kaydet. Sürüm geçmişi bu dosyaya dahil edilmez.</p>
      <p className="backup-hint">Dosya şifrelenmemiş not içerir. Güvendiğin bir konuma kaydet; paylaşırken alıcıyı kontrol et.</p>
      <div className="backup-actions">
        <button className="start-note" disabled={busy} onClick={()=>void perform(async()=>{setFile(null);setFile(await exportLocalBackup());setMessage('Yedek hazır. İndir veya paylaşarak Dosyalar’a kaydet.');})}>Yedeği hazırla</button>
        {file && <>
          <button disabled={busy} onClick={()=>{const url=URL.createObjectURL(file);const a=document.createElement('a');a.href=url;a.download=file.name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);setMessage('Kaydetme isteği açıldı. Dosyanın kaydedildiğini Dosyalar / İndirilenler’den kontrol et.');}}>Dosyayı indir</button>
          {navigator.canShare?.({files:[file]}) && <button disabled={busy} onClick={()=>void perform(async()=>{
            try {await navigator.share({files:[file],title:'Defter yerel yedeği'});setMessage('Paylaşım tamamlandı. Dosyalar’a kaydettiğini kontrol et.');}
            catch(e){if(e instanceof DOMException && e.name==='AbortError'){setMessage('Paylaşım iptal edildi. Hazır dosyayı yeniden kaydedebilirsin.');return;}throw e;}
          })}>Paylaş / Dosyalar’a kaydet</button>}
        </>}
      </div>
      <hr/><h3>Yedekten kopya al</h3>
      <p>Dosya önce bu cihazda incelenir. Mevcut notlar değişmez; seçtiklerin yeni not olarak eklenir.</p>
      <label>Defter yedek dosyası<input aria-label="Defter yedek dosyası" type="file" accept=".json,application/json" disabled={busy} onChange={e=>{
        const input=e.currentTarget, chosen=input.files?.[0];input.value='';if(!chosen)return;
        setPreview(null);setSelected(new Set());setConfirmed(false);setFilter('');setLimit(50);
        void perform(async()=>{setPreview(await inspectLocalBackup(chosen));});
      }}/></label>
      {preview && <section aria-label="Yedek önizlemesi">
        <p>{new Date(preview.exportedAt).toLocaleString('tr-TR')} · {preview.candidates.length} farklı içerik · {selected.size} seçili</p>
        <p className="backup-hint">Klasör yapısını korumak için notlarla birlikte ilgili klasörleri de seç. Seçilmeyen klasörlerdeki notlar Klasörsüz olarak alınır. Aynı notun farklı sürümleri ayrı görünür. Silinen içerikler çöp kutusuna kopyalanır. Daha önce bu cihazda alınan aynı kopyalar atlanır.</p>
        <button type="button" disabled={busy} onClick={()=>{setSelected(new Set(preview.candidates.map(c=>c.key)));setConfirmed(false);}}>Tümünü seç</button>
        <button type="button" disabled={busy} onClick={()=>{setSelected(new Set());setConfirmed(false);}}>Seçimi temizle</button>
        <input className="backup-search" aria-label="Yedekte ara" placeholder="Yedekte ara…" value={filter} onChange={e=>{setFilter(e.target.value);setLimit(50);}}/>
        <div className="backup-candidates">{filtered.slice(0,limit).map(c=><article key={c.key}>
          <label><input type="checkbox" disabled={busy} checked={selected.has(c.key)} onChange={e=>{const checked=e.target.checked;setConfirmed(false);setSelected(old=>{const next=new Set(old);if(checked)next.add(c.key);else next.delete(c.key);return next;});}}/>
            <span>{c.note.title || 'Başlıksız not'}<small>{c.note.kind==='group'?'Grup · ':c.note.kind==='folder'?'Klasör · ':''}{c.sources.join(' · ')}{c.note.deletedAt!==null?' · Silinmiş':''}{c.note.pinned?' · Sabit':''}</small></span></label>
          <details><summary>İçeriği incele</summary><p>{c.note.tags.join(', ')}</p><pre>{c.note.body}</pre></details>
          {noteIssue(c.note) && <p className="backup-hint">{noteIssue(c.note)}</p>}
        </article>)}</div>
        {filtered.length>limit && <button onClick={()=>setLimit(limit+50)}>Daha fazla göster</button>}
        <label className="backup-confirm"><input type="checkbox" checked={confirmed} disabled={busy||!selected.size} onChange={e=>setConfirmed(e.target.checked)}/>Seçtiklerimi yeni kopyalar olarak eklemek istiyorum.</label>
        <button className="start-note" disabled={busy||!confirmed||!selected.size} onClick={()=>void perform(async()=>{
          const result=await importLocalCopies(preview.candidates.filter(c=>selected.has(c.key)));
          setMessage(`${result.added} yeni kopya eklendi. ${result.skipped} daha önce alınmış kopya atlandı.`);setSelected(new Set());setConfirmed(false);
        })}>Seçilenleri kopyala</button>
      </section>}
      {busy && <p role="status">İşleniyor…</p>}{message && <p role="status">{message}</p>}{error && <p role="alert" className="backup-error">{error}</p>}
    </dialog>
  </>;
}
