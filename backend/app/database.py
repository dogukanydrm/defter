from functools import lru_cache
from sqlalchemy import create_engine
from sqlalchemy.orm import DeclarativeBase
from .config import get_settings

class Base(DeclarativeBase):
    pass

@lru_cache
def get_engine():
    url = get_settings().database_url
    if url.startswith('postgresql://'): url = url.replace('postgresql://','postgresql+psycopg://',1)
    args = {'check_same_thread': False, 'timeout': 30} if url.startswith('sqlite') else {'connect_timeout': 3}
    return create_engine(url, pool_pre_ping=True, connect_args=args)
