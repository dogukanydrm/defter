"""Interactive user bootstrap/reset; never accepts passwords in command arguments."""
import argparse,getpass
from uuid import UUID,uuid4
from sqlalchemy import select,delete
from sqlalchemy.orm import Session
from app.database import get_engine
from app.models import User,Account,AuthSession
from app.auth import hasher
from app.config import get_settings
parser=argparse.ArgumentParser()
parser.add_argument('username');parser.add_argument('--owner-id',type=UUID,help='Preserve an existing legacy account UUID')
parser.add_argument('--reset-password',action='store_true')
args=parser.parse_args()
password=getpass.getpass('Password (at least 12 characters): ')
if len(password)<12 or password!=getpass.getpass('Repeat password: '):raise SystemExit('Password mismatch or too short')
with Session(get_engine()) as s,s.begin():
    username=args.username.strip().casefold();user=s.scalar(select(User).where(User.username==username))
    if user and not args.reset_password:raise SystemExit('User exists. Use --reset-password explicitly.')
    if not user:
        owner=args.owner_id or get_settings().owner_id or uuid4()
        if not s.get(Account,owner):s.add(Account(id=owner,cursor=0));s.flush()
        user=User(id=owner,username=username,password_hash=hasher.hash(password));s.add(user)
    else:
        user.password_hash=hasher.hash(password);s.execute(delete(AuthSession).where(AuthSession.user_id==user.id))
print('Account ready; password was not logged.')
