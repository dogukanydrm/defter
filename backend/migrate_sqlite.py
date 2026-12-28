"""One-time copy to an empty migrated PostgreSQL DB. Source is preserved.
Usage: DEFTER_DATABASE_URL=<target> python migrate_sqlite.py path/to/source.db
Make a SQLite backup first; upgrade the source to current migrations first.
"""
import argparse
from sqlalchemy import create_engine,select,func,delete
from app.database import Base,get_engine
from app import models
parser=argparse.ArgumentParser();parser.add_argument('source');args=parser.parse_args()
source=create_engine('sqlite:///'+args.source);target=get_engine()
if target.dialect.name!='postgresql':raise SystemExit('Target must be PostgreSQL')
with source.connect() as src,target.begin() as dest:
    for table in Base.metadata.sorted_tables:
        if table.name!='sync_identity' and dest.scalar(select(func.count()).select_from(table)):
            raise SystemExit('Target is not empty; refusing to overwrite')
    dest.execute(delete(models.SyncIdentity))
    for table in Base.metadata.sorted_tables:
        rows=[dict(row._mapping) for row in src.execute(select(table))]
        if rows:dest.execute(table.insert(),rows)
print('Copied all rows, including server identity, history and receipts. Source unchanged.')
