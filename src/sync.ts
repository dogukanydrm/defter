import { contentOf, db, createNote, patchNote, type DefterDB, type Note, type OutboxEntry } from './db';
import { toMutation, type Acknowledgement, type PullResponse, type PushResponse, type RemoteNote } from './sync-contract';
import { noteIssue } from './note-limits';

export class SyncHttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export interface SyncConfig { url: string; token?: string }
export type Transport = (path: string, body?: unknown) => Promise<unknown>;
export function httpTransport(config: SyncConfig): Transport {
  return async (path, body) => {
    const response = await fetch(config.url.replace(/\/$/, '') + '/api/v1/sync/' + path, {
      method: body ? 'POST' : 'GET', credentials:'include', headers: { ...(config.token ? {Authorization:`Bearer ${config.token}`} : {}), ...(body ? {'Content-Type':'application/json','X-Defter-CSRF':'1'} : {}) },
      body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(15000), cache:'no-store',
    });
    if (!response.ok) throw new SyncHttpError(response.status, `Eşitleme başarısız (${response.status}). ${response.status === 426 ? 'Yeni sürüm gerekli. Defter pencerelerini kapatıp yeniden aç; verilerini silme.' : response.status === 401 ? 'Oturumun sona ermiş olabilir. Hesap bölümünden tekrar giriş yap; yerel notların korunuyor.' : 'Yerel notların ve bekleyen değişikliklerin korunuyor.'}`);
    return response.json();
  };
}

function asLocal(remote: RemoteNote, previous?: Note): Note {
  return {...remote.payload, purgedAt:remote.purgedAt, serverVersion:remote.serverVersion, serverUpdatedAt:remote.serverUpdatedAt,
    updatedBy:remote.updatedBy, localRevision:previous?.localRevision ?? 0,
    logicalTime:remote.logicalTime || remote.serverVersion,
    syncState:previous?.syncState === 'conflict' ? 'conflict' : 'synced'};
}
async function eraseLocal(database:DefterDB,remote:RemoteNote){
  const id=remote.payload.id;
  await database.attachments.where('noteId').equals(id).delete();
  await database.outbox.delete(id);await database.inFlight.delete(id);
  await database.conflicts.where('noteId').equals(id).delete();
  await database.rejected.filter(r=>r.entry.noteId===id).delete();
  await database.migrationBackupV1.delete(id);
  await database.notes.put({...asLocal(remote),syncState:'synced'});
}
async function claim(database: DefterDB): Promise<OutboxEntry | undefined> {
  return database.transaction('rw',database.outbox,database.inFlight,database.notes,async()=>{
    const retry = await database.inFlight.toCollection().first();
    if (retry) return retry;
    let entry: OutboxEntry | undefined;
    for (const candidate of await database.outbox.orderBy('queuedAt').toArray()) {
      const issue=noteIssue(candidate.payload);
      if (issue) { await database.notes.update(candidate.noteId,{syncError:issue}); continue; }
      entry=candidate; break;
    }
    if (!entry) return;
    await database.inFlight.put(entry);
    await database.outbox.delete(entry.noteId);
    return entry;
  });
}
async function acknowledge(database: DefterDB, sent: OutboxEntry, ack: Acknowledgement) {
  if (ack.mutationId !== sent.mutationId || ack.localRevision !== sent.localRevision || ack.note.payload.id !== sent.noteId) throw new Error('Geçersiz eşitleme yanıtı; değişiklik korundu.');
  await database.transaction('rw',database.tables,async()=>{
    if(ack.note.purgedAt){await eraseLocal(database,ack.note);return;}
    const flight = await database.inFlight.get(sent.noteId);
    if (flight?.mutationId !== sent.mutationId) return;
    const local = await database.notes.get(sent.noteId);
    const newer = await database.outbox.get(sent.noteId);
    if (!ack.won) await database.conflicts.put({id:sent.mutationId,noteId:sent.noteId,payload:sent.payload,savedAt:Date.now()});
    if (!newer && (!local || local.serverVersion <= ack.note.serverVersion)) {
      const merged = asLocal(ack.note,local);
      if (!ack.won) merged.syncState = 'conflict';
      await database.notes.put(merged);
    }
    // Do not rebase queued edits across a deletion boundary; their original
    // baseVersion is what prevents stale edits from resurrecting a tombstone.
    await database.inFlight.delete(sent.noteId);
  });
}
async function applyPage(database: DefterDB, page: PullResponse, cursor: number) {
  if (!Number.isSafeInteger(page.nextCursor) || page.nextCursor < cursor || (page.hasMore && page.nextCursor === cursor)) throw new Error('Geçersiz eşitleme imleci.');
  await database.transaction('rw',database.tables,async()=>{
    for (const remote of page.changes) {
      if(remote.purgedAt){await eraseLocal(database,remote);continue;}
      const local = await database.notes.get(remote.payload.id);
      if(local?.purgedAt)continue;
      if (local?.syncError || await database.outbox.get(remote.payload.id) || await database.inFlight.get(remote.payload.id)) continue;
      if (!local || remote.serverVersion > local.serverVersion) await database.notes.put(asLocal(remote,local));
    }
    await database.metadata.put({key:'pullCursor',value:String(page.nextCursor)});
  });
}

export async function syncOnce(config: SyncConfig, database = db, transport = httpTransport(config)) {
  if (!navigator.locks) throw new Error('Eşitleme için HTTPS veya localhost üzerinden aç.');
  // Web Locks serialize foreground/background loops across tabs of this origin.
  return navigator.locks.request(`defter-sync:${database.name}`,async()=>{
    const identity = await transport('identity') as {ownerId:string;serverId:string;protocolVersion:number};
    if (!identity.ownerId || !identity.serverId || identity.protocolVersion !== 1) throw new Error('Uyumsuz sunucu.');
    const binding = JSON.stringify([config.url.replace(/\/$/,''),identity.serverId,identity.ownerId]);
    await database.transaction('rw',database.metadata,async()=>{
      const previous = await database.metadata.get('syncBinding');
      if (previous && JSON.stringify(JSON.parse(previous.value).slice(1)) !== JSON.stringify([identity.serverId,identity.ownerId])) throw new Error('Bu defter başka bir hesap veya sunucuya bağlı. Ayrı tarayıcı profili kullan.');
      await database.metadata.put({key:'syncBinding',value:binding});
    });
    for (let i=0;i<100;i++) {
      const entry = await claim(database);
      if (!entry) break;
      let response: PushResponse;
      try { response = await transport('push',{protocolVersion:1,supportsSections:true,supportsSnoozes:true,supportsRepeats:true,supportsInlineAttachments:true,supportsSchedules:true,supportsLists:true,supportsTables:true,supportsTasks:true,supportsGroups:true,supportsOrganization:true,mutations:[toMutation(entry)]}) as PushResponse; }
      catch(error) {
        // Only a definitive validation rejection permits retiring an immutable request.
        // Network failures/5xx keep exactly the same mutation for an idempotent retry.
        if (!(error instanceof SyncHttpError) || error.status !== 422) throw error;
        const reason=noteIssue(entry.payload) ?? 'Sunucu bu değişikliği kabul etmedi. Notu düzenleyip tekrar dene.';
        await database.transaction('rw',database.rejected,database.inFlight,database.notes,database.outbox,async()=>{
          await database.rejected.put({mutationId:entry.mutationId,entry,reason});
          await database.inFlight.delete(entry.noteId);
          if (!await database.outbox.get(entry.noteId)) await database.notes.update(entry.noteId,{syncError:reason});
        });
        continue;
      }
      if (response.accepted?.length !== 1) throw new Error('Eksik eşitleme yanıtı.');
      await acknowledge(database,entry,response.accepted[0]);
    }
    // Bounded pages keep background work finite. Cursor commits with the notes.
    for(let i=0;i<100;i++) {
      const cursor = Number((await database.metadata.get('pullCursor'))?.value ?? 0);
      const page = await transport(`pull?cursor=${cursor}&limit=100&includeFolders=true&includeRichText=true&includePurged=true&includeSections=true&includeSnoozes=true&includeRepeats=true&includeInlineAttachments=true&includeSchedules=true&includeLists=true&includeTables=true&includeTasks=true&includeGroups=true&includeOrganization=true`) as PullResponse;
      await applyPage(database,page,cursor);
      if (!page.hasMore) break;
    }
    await database.metadata.put({key:'lastSyncedAt',value:String(Date.now())});
  });
}

export async function permanentlyDelete(id:string,config:SyncConfig,database=db){
  if(!navigator.onLine)throw new Error('Kalıcı silme için internet bağlantısı gerekli.');
  // Drain immutable requests before erasure; serialize against background sync.
  await syncOnce(config,database);
  await navigator.locks.request(`defter-sync:${database.name}`,async()=>{
    const current=await database.notes.get(id);
    if(!current?.deletedAt||current.purgedAt)throw new Error('Önce notu çöp kutusuna taşı.');
    const remote=await httpTransport(config)(`notes/${id}/purge`,{}) as RemoteNote;
    if(remote.payload.id!==id||!remote.purgedAt)throw new Error('Silme doğrulanamadı; tekrar dene.');
    await database.transaction('rw',database.tables,()=>eraseLocal(database,remote));
  });
}

export async function dismissConflict(id: string, database = db) {
  await database.transaction('rw',database.notes,database.outbox,database.inFlight,async()=>{
    if (await database.outbox.get(id) || await database.inFlight.get(id)) return;
    await database.notes.update(id,{syncState:'synced'});
  });
}
export async function recoverConflict(id: string, database = db) {
  // Recovery deliberately creates a new note, never resurrects the deleted ID.
  const copies = await database.conflicts.where('noteId').equals(id).sortBy('savedAt');
  const latest = copies.at(-1); if (!latest) return;
  const note = await createNote(database);
  const {title,body,tags,pinned,inbox,folderId,richText} = contentOf({...latest.payload,localRevision:0,serverVersion:0,updatedBy:'',syncState:'conflict'});
  await patchNote(note.id,{title:`${title || 'Not'} (kurtarılan)`,body,tags,pinned,inbox,folderId,richText},database);
  return note.id;
}
