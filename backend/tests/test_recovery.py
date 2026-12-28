from uuid import uuid4
from prepare_restored_database import prepare_restored_database
from test_auth import user, login, H
from test_api import mutation


def test_recovery_rotates_identity_revokes_sessions_preserves_sync(client, engine):
    name='recovery-'+str(uuid4())
    user(engine,name)
    assert login(client,name).status_code==200
    before=client.get('/api/v1/sync/identity').json()
    change=mutation()
    ack=client.post('/api/v1/sync/push',headers=H,json={'mutations':[change]}).json()
    page=client.get('/api/v1/sync/pull').json()
    prepare_restored_database(engine)
    assert client.get('/api/v1/sync/identity').status_code==401
    assert login(client,name).status_code==200
    after=client.get('/api/v1/sync/identity').json()
    assert after['serverId']!=before['serverId']
    assert after['ownerId']==before['ownerId']
    assert client.get('/api/v1/sync/pull').json()==page
    assert client.post('/api/v1/sync/push',headers=H,json={'mutations':[change]}).json()==ack


def test_identity_and_session_changes_are_atomic(client, engine, monkeypatch):
    name='recovery-rollback-'+str(uuid4());user(engine,name)
    assert login(client,name).status_code==200
    before=client.get('/api/v1/sync/identity').json()
    # Failure after changing identity in memory must roll back the entire operation.
    import prepare_restored_database as recovery
    def fail(*args):
        raise RuntimeError('simulated failure')
    monkeypatch.setattr(recovery,'delete',fail)
    import pytest
    with pytest.raises(RuntimeError):recovery.prepare_restored_database(engine)
    assert client.get('/api/v1/sync/identity').json()==before
