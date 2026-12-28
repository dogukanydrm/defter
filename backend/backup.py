"""pg_dump/pg_restore with secrets passed through environment, never argv."""
import argparse,os,shutil,subprocess
from pathlib import Path
from sqlalchemy import inspect
from app.database import get_engine
parser=argparse.ArgumentParser();parser.add_argument('file');parser.add_argument('--restore-to-empty',action='store_true');args=parser.parse_args()
engine=get_engine();url=engine.url
if engine.dialect.name!='postgresql':raise SystemExit('PostgreSQL required')
env={**os.environ,'PGHOST':url.host or 'localhost','PGPORT':str(url.port or 5432),'PGUSER':url.username or '',
     'PGPASSWORD':url.password or '', 'PGDATABASE':url.database or ''}
if 'sslmode' in url.query:env['PGSSLMODE']=url.query['sslmode']
exe=shutil.which('pg_restore' if args.restore_to_empty else 'pg_dump')
if not exe:raise SystemExit('Install PostgreSQL client tools (same or newer major version).')
if args.restore_to_empty:
    if inspect(engine).get_table_names():raise SystemExit('Target is not empty; restore refused.')
    command=[exe,'--no-owner','--no-acl','--single-transaction','--dbname',url.database,args.file]
else:
    if Path(args.file).exists():raise SystemExit('Output exists; choose a new backup filename.')
    command=[exe,'--format=custom','--no-owner','--no-acl','--file',args.file]
subprocess.run(command,env=env,check=True)
print('Restore completed.' if args.restore_to_empty else 'Backup completed. Store an encrypted copy off this computer.')
