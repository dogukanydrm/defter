# Defter

**Write offline, sync across devices, and recover earlier versions of a note.**

Defter is a personal notebook with a Turkish interface. You can draft a note on a train, add a file while offline and pick up the same note on another device after reconnecting. The editor saves to the browser first. A Python API synchronizes changes and keeps version history.

[Quick start](#try-the-demo) · [Architecture and recovery](docs/architecture.md) · [Development setup](docs/setup.md) · [Türkçe](README.tr.md)

![Defter on desktop showing a sample itinerary, notebook navigation, search and collapsible headings](docs/desktop.png)

*Screenshot labels are translated into English. The interface is in Turkish.*

## Try the demo

Use **Node 24.22.1 or a newer 24.x release**, npm and **Python 3.12**. From a fresh checkout on Windows, run these commands in PowerShell.

~~~powershell
npm ci
npm run build
py -3.12 -m venv backend/.venv
backend/.venv/Scripts/python.exe -m pip install -r backend/requirements.lock.txt
backend/.venv/Scripts/python.exe backend/demo.py
~~~

The terminal prints a local address, the username and a temporary demo password for this run. Open the address in a **fresh private browser window**. Select **Giriş yap**, enter the credentials and choose **Oturum aç**. The demo uses a temporary SQLite database and sample notes. No cloud account or API key is required. [macOS and Linux commands](docs/setup.md#macos-and-linux)

1. Open **A day in Istanbul** and collapse a section using the arrow beside a heading.
2. After the initial sync, switch the browser to offline mode. Edit the note, reconnect and wait for the sync indicator.
3. Open a second browser profile at the same address and sign in. Compare the text and inspect **Geçmiş** (History).
4. Open **Yerel yedek** (Local backup) and preview an export. A preview does not import any notes.

Press Ctrl+C to end the demo. The temporary server database is discarded on normal exit. Browser data can persist independently. Close every private window after the walkthrough and use fictional content only.

## What happens to an edit?

| Situation | Defter's behavior |
| --- | --- |
| The connection drops during typing | A local transaction saves the note and queues the change in IndexedDB. |
| A successful upload loses its response | The client retries the same mutation. The server recognizes its receipt. |
| Two devices edit independently | The sync rules choose a winning version and preserve a conflict copy where applicable. |
| A database is rolled back | The recovery procedure rotates the server identity. Previously paired clients stop before sending stale changes. |

## Project map

- **Client** — React, TypeScript, Vite, Tiptap and Dexie. See [local writes](src/db.ts), [sync](src/sync.ts) and [device backups](src/local-backup.ts).
- **Server** — FastAPI, SQLAlchemy, Alembic, PostgreSQL and Argon2. See [sync logic](backend/app/sync.py) and [session handling](backend/app/auth.py).
- **Quality checks** — [Python tests](backend/tests), [browser scenarios](tests) and [service worker tests](scripts/precache.test.mjs).

## Scope

This is a self-hostable portfolio snapshot. The demo covers notes, local saves, sync and history. It does not configure remote notifications, the external Office conversion service or a hosted deployment. Uploaded documents and exported JSON may contain private information. Use a separate database for tests.

[Mobile layout](docs/mobile.png) · [Verification notes](docs/verification.md)
