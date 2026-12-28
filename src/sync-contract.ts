import type { NoteContent, OutboxEntry } from './db';

export interface Mutation {
  mutationId: string;
  deviceId: string;
  localRevision: number;
  baseVersion: number;
  payload: NoteContent;
  restore?: boolean;
  logicalTime?: number;
}
export interface PushRequest { supportsSnoozes?:boolean; supportsRepeats?:boolean; supportsInlineAttachments?:boolean; supportsSchedules?:boolean; supportsTasks?:boolean; protocolVersion: 1; mutations: Mutation[] }
export interface RemoteNote { purgedAt?:number|null; payload: NoteContent; serverVersion: number; updatedBy: string; cursor: number; serverUpdatedAt: number; mutationId: string; deleteVersion: number; logicalTime?: number }
export interface Acknowledgement { mutationId: string; localRevision: number; note: RemoteNote; won: boolean; conflict: boolean }
export interface PushResponse { accepted: Acknowledgement[] }
export interface PullResponse { changes: RemoteNote[]; nextCursor: number; hasMore: boolean }

export function toMutation(entry: OutboxEntry): Mutation {
  const { mutationId, deviceId, localRevision, baseVersion, payload } = entry;
  return { mutationId, deviceId, localRevision, baseVersion, payload: structuredClone(payload), restore: entry.restore ?? false, ...(entry.logicalTime === undefined ? {} : {logicalTime:entry.logicalTime}) };
}
