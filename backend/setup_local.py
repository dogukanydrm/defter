"""Opt-in local SQLite setup. Never overwrites an existing .env or prints secrets."""
from pathlib import Path
from uuid import uuid4
import os

root = Path(__file__).resolve().parent
os.chdir(root)
settings = root / '.env'
if not settings.exists():
    settings.write_text(
        'DEFTER_DATABASE_URL=sqlite:///./defter-dev.db\n'
        'DEFTER_ALLOW_LEGACY_TOKEN=false\n'
        f'DEFTER_OWNER_ID={uuid4()}\n'
        'DEFTER_CORS_ORIGINS=["http://127.0.0.1:5173"]\n',encoding='utf-8')
from alembic import command
from alembic.config import Config
command.upgrade(Config('alembic.ini'),'head')
print('SQLite development backend ready. Create an account with: python bootstrap.py USERNAME')
