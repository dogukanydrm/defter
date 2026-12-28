# Development setup

Start with a new checkout. The [demo](../README.md#try-the-demo) is the shortest path to a populated notebook. It creates a new local database and generates a different password on every run.

## macOS and Linux

Use Python 3.12, Node 24.22.1 or a newer 24.x release, and npm. Run these commands from the project root.

~~~sh
npm ci
npm run build
python3.12 -m venv backend/.venv
backend/.venv/bin/python -m pip install -r backend/requirements.lock.txt
backend/.venv/bin/python backend/demo.py
~~~

The demo listens on a random loopback port. Use the address printed by the running process. If you change the frontend, rebuild before restarting the demo.

## Persistent development database

Use a dedicated PostgreSQL 17 instance. For Docker Compose, first complete the Node and Python dependency installation above. On Windows, open a PowerShell terminal in the project root.

~~~powershell
cd backend
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
~~~

Only create .env if it does not already exist. Replace both CHANGE_ME placeholders in your private .env with the same randomly generated, URL-safe password. The Compose database is bound to 127.0.0.1 on port 5432. If that port is occupied, change both the host port in compose.yaml and the URL in .env. Keep the PostgreSQL container port at 5432.

~~~powershell
docker compose -p defter_dev up -d --wait postgres
.venv/Scripts/python.exe -m alembic upgrade head
.venv/Scripts/python.exe bootstrap.py writer
.venv/Scripts/python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
~~~

Choose a password of at least 12 characters at the prompt. From a second terminal in the project root, run **npm run dev**. Open http://127.0.0.1:5173. Vite forwards API requests to port 8000. Use the same hostname throughout. A different hostname or port means a separate browser storage area.

The development server does not register the production service worker. Use the compiled demo to exercise offline reload. The database owner in this Compose file is for local development. A network deployment needs separate runtime credentials, HTTPS and a configured trusted reverse proxy.

## Checks

Activate the backend virtual environment so the Python command uses the installed dependencies. Stop the development server if it occupies port 5173. Run the following from the root of a clean test checkout without private environment files or external database settings.

~~~powershell
backend/.venv/Scripts/Activate.ps1
npm run build
node --test scripts/precache.test.mjs
Push-Location backend
python -m pytest -q
Pop-Location
npm test -- tests/sync-integration.spec.ts tests/local-backup.spec.ts tests/sync-model.spec.ts tests/sync-validation.spec.ts tests/office.spec.ts --grep-invert "production Office|Office inline placement|failed Office"
~~~

Playwright starts Vite and a disposable API on loopback ports 5173 and 8011. Windows uses Microsoft Edge. On other platforms install Playwright Chromium with **npx playwright install chromium**. The browser suite includes special scenarios requiring a dedicated PostgreSQL database, local TLS or an Office service. Never use a personal database for tests.

## What to keep private

Keep .env files, user profiles, browser exports, credentials, database dumps, deployment logs and real screenshots outside the repository. Device JSON exports include unencrypted note content. For a public walkthrough, use only the included demo.
