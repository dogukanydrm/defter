"""Disposable real HTTP server for browser integration tests; never uses .env data."""
import os
import sys
import tempfile
from uuid import uuid4
from pathlib import Path
root = Path(__file__).resolve().parents[1]
sys.path.insert(0,str(root))
os.chdir(root)

with tempfile.TemporaryDirectory(prefix='defter-sync-e2e-') as temporary:
    os.environ['DEFTER_DATABASE_URL']=os.environ.get('DEFTER_E2E_DATABASE_URL') or 'sqlite:///'+str(Path(temporary)/'sync.db')
    production='--pwa' in sys.argv
    os.environ['DEFTER_ALLOW_LEGACY_TOKEN']='false' if production else 'true'
    os.environ['DEFTER_API_TOKEN']='defter-e2e-only-token'
    os.environ['DEFTER_OWNER_ID']=str(uuid4())
    os.environ['DEFTER_ENVIRONMENT']='production' if production else 'development'
    origin='https://127.0.0.1:8012' if production else 'http://127.0.0.1:5173'
    os.environ['DEFTER_APP_ORIGIN']=origin
    os.environ['DEFTER_CORS_ORIGINS']='["'+origin+'"]'
    os.environ['DEFTER_ALLOWED_HOSTS']='["127.0.0.1","localhost"]'
    from alembic import command
    from alembic.config import Config
    command.upgrade(Config(str(root/'alembic.ini')),'head')
    from app.database import get_engine
    from app.models import User,Account
    from app.auth import hasher
    from sqlalchemy.orm import Session
    from uuid import UUID
    with Session(get_engine()) as s,s.begin():
        owner=UUID(os.environ['DEFTER_OWNER_ID'])
        if not s.get(Account,owner):s.add(Account(id=owner,cursor=0));s.flush()
        name=os.environ.get('DEFTER_E2E_USER','e2e')+('-pwa' if production else '')
        if not s.get(User,owner):s.add(User(id=owner,username=name,password_hash=hasher.hash('test-only-password-123')))
    import uvicorn
    if production:
        import trustme
        ca=trustme.CA();cert=ca.issue_cert('127.0.0.1','localhost')
        key=Path(temporary)/'key.pem';chain=Path(temporary)/'chain.pem'
        cert.private_key_pem.write_to_path(key);cert.cert_chain_pems[0].write_to_path(chain)
        uvicorn.run('app.main:app',host='127.0.0.1',port=8012,ssl_keyfile=str(key),ssl_certfile=str(chain),log_level='warning',access_log=False)
    else:uvicorn.run('app.main:app',host='127.0.0.1',port=8011,log_level='warning')
