"""Run from project root with a localhost PostgreSQL admin URL in the environment.

Creates/drops ONLY a random defter_recovery_<uuid> DB. No production credentials,
backups or notes are used. Retains synthetic dump and client exports for inspection.
"""
import os
from pathlib import Path
import subprocess
import sys
from uuid import uuid4
from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url

url = make_url(os.environ['DEFTER_RECOVERY_ADMIN_URL'])
if url.host != '127.0.0.1' or url.port != 55432 or not url.drivername.startswith('postgresql'):
    raise SystemExit('Only localhost PostgreSQL on port 55432 is allowed.')
name = 'defter_recovery_' + uuid4().hex
folder = Path(os.environ['DEFTER_RECOVERY_ARTIFACTS']).resolve() / name
folder.mkdir(parents=True)
admin = create_engine(url, isolation_level='AUTOCOMMIT')
with admin.connect() as c:
    c.execute(text('CREATE DATABASE '+name))
try:
    env = {**os.environ, 'DEFTER_E2E_DATABASE_URL': url.set(database=name).render_as_string(hide_password=False),
           'DEFTER_RECOVERY_ARTIFACTS': str(folder), 'DEFTER_E2E_USER':'e2e'}
    result = subprocess.run([os.environ.get('DEFTER_NODE','node'), 'node_modules/@playwright/test/cli.js',
                             'test', '--config=playwright.recovery.config.ts'], env=env)
    print('Synthetic recovery artifacts: '+str(folder), flush=True)
finally:
    with admin.connect() as c:
        c.execute(text('DROP DATABASE '+name+' WITH (FORCE)'))
    admin.dispose()
sys.exit(result.returncode)
