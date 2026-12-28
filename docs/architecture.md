# How Defter handles a lost connection

Suppose a phone sends an edit and loses its connection before the reply arrives. A second request could duplicate the change. Defter keeps the in-flight mutation and retries it with the same identifier. The server can match the identifier and request to a stored receipt.

~~~mermaid
flowchart LR
    E[React and Tiptap] -->|save locally| L[(IndexedDB)]
    L --> Q[Outbox]
    Q --> T[In-flight request]
    T -->|push| A[FastAPI]
    A -->|receipt and version| P[(PostgreSQL)]
    P -->|change history| A
    A -->|pull by cursor| L
    L -->|export| J[Device JSON]
    P -->|pg_dump| B[Server backup]
~~~

## Three safeguards

1. **Local writes.** [db.ts](../src/db.ts) stores edits and pending mutations in one transaction. When delivery becomes uncertain, [sync.ts](../src/sync.ts) keeps the original request distinct from subsequent editing.
2. **Ordering and retries.** [sync.py](../backend/app/sync.py) allocates cursors while holding the account lock and recognizes previously handled mutations. A client follows every page until hasMore is false. When concurrent edits conflict, review the preserved copies before choosing a version.
3. **Recovery.** A server restore can move history backwards while a device still holds later edits. A cursor alone cannot establish whether the device is talking to the same history. The client compares the account and server identity before synchronizing.

## Two recovery sources

| Source | Contains | Does not cover |
| --- | --- | --- |
| Device JSON | Local notes, pending and in-flight operations, preserved conflicts and available active attachments | Other devices' unsent edits, the full server history or passwords |
| Database dump | Stored accounts, note versions, change history, attachment bytes and mutation receipts | Device-only changes, cluster-wide roles and infrastructure secrets |

Before a restore, preserve each device separately. Restore into a new isolated database with clients disconnected. Verify the schema, counts, content and attachment hashes before changing anything. Only on the restored target, use [prepare_restored_database.py](../backend/prepare_restored_database.py) to renew the identity and revoke sessions. Never run that script during a normal restart. Use a fresh browser profile to pull the restored state. Compare device exports and selectively recover missing versions as new copies.

## Boundaries

A device export is not encrypted. Its SHA-256 digest detects accidental changes but cannot authenticate the sender. Browser storage can be cleared or evicted. Local-first writes and device backups complement a separate database backup.
