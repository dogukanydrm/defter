"""Destructive fixture control, restricted to uniquely named localhost test DBs."""
import json
import os
from pathlib import Path
import re
import subprocess
import sys
from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))


def main():
    url = make_url(os.environ['DEFTER_E2E_DATABASE_URL'])
    if url.host != '127.0.0.1' or url.port != 55432 or not re.fullmatch(r'defter_recovery_[a-f0-9]{32}', url.database or ''):
        raise SystemExit('Refusing: only the isolated localhost recovery fixture is allowed.')
    folder = Path(os.environ['DEFTER_RECOVERY_ARTIFACTS']).resolve()
    folder.mkdir(parents=True, exist_ok=True)
    dump = folder / 'before-disaster.dump'
    env = {**os.environ, 'PGHOST': url.host, 'PGPORT': str(url.port), 'PGUSER': url.username,
           'PGPASSWORD': url.password, 'PGDATABASE': url.database}
    binary = Path(os.environ.get('DEFTER_PG_BIN', 'C:/Program Files/PostgreSQL/17/bin'))
    action = sys.argv[1]
    if action in ('backup', 'restore'):
        command = ([str(binary/'pg_dump'), '-Fc', '--no-owner', '--no-acl', '-f', str(dump)] if action == 'backup'
                   else [str(binary/'pg_restore'), '--dbname', url.database, '--clean', '--if-exists',
                         '--no-owner', '--no-acl', '--single-transaction', str(dump)])
        subprocess.run(command, env=env, check=True, capture_output=True)
        print(json.dumps({'action': action, 'ok': True}))
        return
    engine = create_engine(url)
    try:
        if action == 'prepare':
            from prepare_restored_database import prepare_restored_database
            prepare_restored_database(engine)
            print(json.dumps({'action': action, 'ok': True}))
        elif action == 'counts':
            with engine.connect() as c:
                print(json.dumps({table: c.execute(text('SELECT count(*) FROM '+table)).scalar()
                                  for table in ('notes','note_changes','mutation_receipts','auth_sessions')}))
        else:
            raise SystemExit('Unknown action')
    finally:
        engine.dispose()


if __name__ == '__main__':
    main()
