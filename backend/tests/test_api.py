from uuid import uuid4
import pytest
from fastapi.testclient import TestClient
from sqlalchemy.exc import OperationalError
from app.config import get_settings
from app.main import app

def headers():
    return {'Authorization':'Bearer test-only-long-token'}

def mutation():
    return {'mutationId':str(uuid4()),'deviceId':str(uuid4()),'localRevision':1,'baseVersion':0,
            'payload':{'id':str(uuid4()),'title':'Not','body':'Merhaba','tags':['kişisel'],
                       'pinned':False,'inbox':True,'createdAt':100,'updatedAt':100,'deletedAt':None}}

def test_live_and_openapi(client):
    assert client.get('/health/live').json() == {'status':'ok','syncEnabled':True}
    schema=client.get('/openapi.json').json()
    assert '/api/v1/sync/push' in schema['paths']
    assert '/api/v1/auth/login' in schema['paths']

def test_auth_fails_closed(client,monkeypatch):
    assert client.get('/api/v1/sync/pull').status_code == 401
    assert client.get('/api/v1/sync/pull',headers={'Authorization':'Bearer wrong'}).status_code == 401
    monkeypatch.setenv('DEFTER_API_TOKEN','')
    get_settings.cache_clear()
    assert client.get('/api/v1/sync/pull',headers=headers()).status_code == 401

def test_transport_persists_and_pulls(client):
    assert client.get('/api/v1/sync/pull',headers=headers()).json()['changes'] == []
    assert client.post('/api/v1/sync/push',headers=headers(),json={'mutations':[mutation()]}).status_code == 200
    assert len(client.get('/api/v1/sync/pull',headers=headers()).json()['changes']) == 1

def test_contract_validation(client):
    assert client.get('/api/v1/sync/pull?cursor=-1',headers=headers()).status_code == 422
    assert client.get('/api/v1/sync/pull?limit=101',headers=headers()).status_code == 422
    bad=mutation(); bad['ownerId']=str(uuid4())
    assert client.post('/api/v1/sync/push',headers=headers(),json={'mutations':[bad]}).status_code == 422
    assert client.post('/api/v1/sync/push',headers=headers(),json={'mutations':[]}).status_code == 422

def test_readiness_failure_does_not_leak_credentials(client,monkeypatch):
    def broken():
        raise OperationalError('secret connection string',{},Exception('unavailable'))
    monkeypatch.setattr('app.main.get_engine',broken)
    response=client.get('/health/ready')
    assert response.status_code == 503
    assert 'secret' not in response.text
