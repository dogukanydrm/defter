"""Offline recovery step ONLY, after restore and before admitting any clients.

Normal restarts/deployments must never run this. Revokes sessions and changes the
sync epoch atomically so old IndexedDB stores cannot push to a rolled-back server.
"""
import argparse
from uuid import uuid4
from sqlalchemy import delete, select
from sqlalchemy.orm import Session
from app.database import get_engine
from app.models import AuthSession, SyncIdentity


def prepare_restored_database(engine):
    with Session(engine) as session, session.begin():
        identity = session.scalar(select(SyncIdentity).where(SyncIdentity.id == 1).with_for_update())
        if identity is None:
            raise RuntimeError('Missing sync identity; verify migrations before recovery.')
        identity.server_id = uuid4()
        session.execute(delete(AuthSession))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--confirm-restored-database', required=True)
    args = parser.parse_args()
    engine = get_engine()
    if engine.url.database != args.confirm_restored_database:
        parser.error('Database name does not match; nothing changed.')
    prepare_restored_database(engine)
    print('New sync identity saved and sessions revoked. Preserve all old client stores.')
