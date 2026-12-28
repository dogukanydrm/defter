import type {RichDocument} from './rich-text';
import Dexie, { type EntityTable } from 'dexie';

export interface NoteContent {
  richText?: RichDocument | null;
  kind?: 'note' | 'folder' | 'group'; folderId?: string | null;
  id: string; title: string; body: string; tags: string[]; pinned: boolean;
  inbox: boolean; deletedAt: number | null; createdAt: number; updatedAt: number;
}
export interface Note extends NoteContent {
  purgedAt?: number | null;
  localRevision: number;
  serverVersion: number;
  updatedBy: string;
  syncState: 'pending' | 'synced' | 'conflict';
  serverUpdatedAt?: number;
  logicalTime?: number;
  syncError?: string;
}
export interface OutboxEntry {
  noteId: string; mutationId: string; deviceId: string; localRevision: number;
  baseVersion: number; queuedAt: number; payload: NoteContent;
  restore?: boolean;
  logicalTime?: number;
}
export interface ConflictCopy { id: string; noteId: string; payload: NoteContent; savedAt: number }
interface Metadata { key: string; value: string }
interface MigrationBackup { id: string; note: NoteContent }
export type NotePatch = Partial<Pick<NoteContent, 'title' | 'body' | 'tags' | 'pinned' | 'inbox' | 'deletedAt' | 'folderId' | 'richText'>>;
export function contentOf(note: Note): NoteContent {
  const { id, title, body, tags, pinned, inbox, deletedAt, createdAt, updatedAt } = note;
  return { id, title, body, tags: [...tags], pinned, inbox, deletedAt, createdAt, updatedAt,
    ...(note.richText!==undefined?{richText:note.richText}:{}), ...(note.kind ? {kind:note.kind} : {}), ...(note.folderId !== undefined ? {folderId:note.folderId} : {}) };
}
function entryOf(note: Note): OutboxEntry {
  return { noteId: note.id, mutationId: crypto.randomUUID(), deviceId: note.updatedBy,
    localRevision: note.localRevision, baseVersion: note.serverVersion,
    queuedAt: Date.now(), payload: contentOf(note), logicalTime: note.logicalTime };
}
export interface LocalAttachment {id:string;noteId:string;name:string;mime:string;size:number;sha256:string;blob?:Blob;previewBlob?:Blob;deletedAt:number|null;pending:boolean;cursor?:number}
export class DefterDB extends Dexie {
  attachments!: EntityTable<LocalAttachment,'id'>;
  notes!: EntityTable<Note, 'id'>;
  outbox!: EntityTable<OutboxEntry, 'noteId'>;
  metadata!: EntityTable<Metadata, 'key'>;
  migrationBackupV1!: EntityTable<MigrationBackup, 'id'>;
  inFlight!: EntityTable<OutboxEntry, 'noteId'>;
  conflicts!: EntityTable<ConflictCopy, 'id'>;
  rejected!: EntityTable<{mutationId:string; entry:OutboxEntry; reason:string}, 'mutationId'>;
  constructor(name = 'defter-local') {
    super(name);
    this.version(1).stores({ notes: 'id, updatedAt, *tags' });
    this.version(2).stores({ notes: 'id, updatedAt, *tags, syncState',
      outbox: 'noteId, &mutationId, queuedAt', metadata: 'key', migrationBackupV1: 'id' })
      .upgrade(async tx => {
        const deviceId = crypto.randomUUID();
        await tx.table('metadata').bulkPut([{ key: 'deviceId', value: deviceId }, { key: 'pullCursor', value: '0' }]);
        const previous = await tx.table<NoteContent>('notes').toArray();
        // Backup and migration are atomic: any failure rolls everything back.
        for (const original of previous) {
          await tx.table('migrationBackupV1').put({ id: original.id, note: original });
          const note: Note = { ...original, localRevision: 1, serverVersion: 0, updatedBy: deviceId, syncState: 'pending' };
          await tx.table('notes').put(note);
          await tx.table('outbox').put(entryOf(note));
        }
      });
    this.version(3).stores({ inFlight:'noteId, &mutationId', conflicts:'id, noteId' });
    this.version(4).stores({}).upgrade(async tx=>{
      await tx.table('notes').toCollection().modify(note=>{note.logicalTime=Math.max(note.serverVersion,note.localRevision,1);});
      for (const entry of await tx.table('outbox').toArray()) {
        const note=await tx.table('notes').get(entry.noteId);
        await tx.table('outbox').put({...entry,logicalTime:note.logicalTime});
      }
      // Never rewrite immutable inFlight: old mutation hashes must remain valid.
    });
    this.version(5).stores({rejected:'mutationId, entry.noteId'});
    this.version(6).stores({attachments:'id, noteId'});
    this.on('populate', async tx => {
      await tx.table('metadata').bulkPut([{key:'deviceId', value:crypto.randomUUID()}, {key:'pullCursor',value:'0'}]);
    });
  }
}
export const db = new DefterDB();
async function deviceId(database: DefterDB) {
  const item = await database.metadata.get('deviceId');
  if (!item) throw new Error('Missing device identity');
  return item.value;
}
export async function createNote(database = db, initial: {kind?:'folder'|'group'; title?:string; folderId?:string|null; pinned?:boolean} = {}) {
  return database.transaction('rw', database.notes, database.outbox, database.metadata, async () => {
    const now = Date.now();
    const note: Note = { id: crypto.randomUUID(), title: '', body: '', tags: [], pinned: false,
      inbox: true, deletedAt: null, createdAt: now, updatedAt: now, localRevision: 1,
      serverVersion: 0, updatedBy: await deviceId(database), syncState: 'synced',logicalTime:1, ...initial };
    await database.notes.add(note);

    return note;
  });
}
export async function patchNote(id: string, patch: NotePatch, database = db) {
  return database.transaction('rw', database.notes, database.outbox, database.metadata, async () => {
    const previous = await database.notes.get(id);
    if (!previous) throw new Error('Note does not exist');
    if(previous.purgedAt)throw new Error('Bu not kalıcı olarak silindi.');
    const allowed: NotePatch = {};
    for (const key of ['title','body','tags','pinned','inbox','deletedAt','folderId','richText'] as const) {
      if (patch[key] !== undefined) Object.assign(allowed, { [key]: patch[key] });
    }
    // Explicit plain-body callers must not retain a stale formatted document.
    if(allowed.body!==undefined&&allowed.body!==previous.body&&allowed.richText===undefined)allowed.richText=null;
    const note: Note = { ...previous, ...allowed, updatedAt: Math.max(Date.now(), previous.updatedAt + 1),
      localRevision: previous.localRevision + 1, updatedBy: await deviceId(database),
      logicalTime:(previous.logicalTime ?? previous.serverVersion)+1,
      syncState: 'synced', syncError: undefined };
    await database.notes.put(note);
    if(isNote(previous) && (previous.body || previous.title || previous.richText)){
      const prefix='history:'+id+':';
      await database.metadata.put({key:prefix+String(previous.localRevision).padStart(12,'0'),value:JSON.stringify(previous)});
      const keys=await database.metadata.where('key').startsWith(prefix).primaryKeys();
      if(keys.length>30)await database.metadata.bulkDelete(keys.slice(0,-30));
    }
    return note;
  });
}

export const isNote = (note: NoteContent) => !note.kind || note.kind === 'note';
export const isFolder = (note: NoteContent) => note.kind === 'folder';
export function effectiveFolder(note:NoteContent, folders:NoteContent[]) {return folders.some(f=>f.id===note.folderId&&!f.deletedAt)?note.folderId:null;}
export async function createFolder(title:string,database=db){
  const name=title.trim();if(!name||[...name].length>80)throw new Error('Klasör adı 1–80 karakter olmalı.');
  return createNote(database,{kind:'folder',title:name});
}
