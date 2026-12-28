"""Same-origin production server. Runs migrations under a PostgreSQL advisory lock."""
import os
from app.database import get_engine
from alembic import command
from alembic.config import Config
from sqlalchemy import text
engine=get_engine()
with engine.connect() as lock:
    if engine.dialect.name=='postgresql':lock.execute(text('SELECT pg_advisory_lock(824735196)'))
    try:command.upgrade(Config('alembic.ini'),'head')
    finally:
        if engine.dialect.name=='postgresql':lock.execute(text('SELECT pg_advisory_unlock(824735196)'))
import uvicorn
uvicorn.run('app.main:app',host='0.0.0.0',port=int(os.environ.get('PORT','8000')),proxy_headers=True,forwarded_allow_ips=os.environ.get('FORWARDED_ALLOW_IPS','127.0.0.1'),access_log=False)
