import contextlib,os,socket,subprocess,sys,time
from uuid import uuid4
import httpx
from test_auth import user
from test_api import mutation

def test_actual_server_process_restart_preserves_session_cursor_and_receipt(engine):
    name='process-'+str(uuid4());user(engine,name)
    with socket.socket() as sock:sock.bind(('127.0.0.1',0));port=sock.getsockname()[1]
    origin=f'http://127.0.0.1:{port}'
    env={**os.environ,'DEFTER_DATABASE_URL':engine.url.render_as_string(hide_password=False),
        'DEFTER_ENVIRONMENT':'development','DEFTER_ALLOW_LEGACY_TOKEN':'false','DEFTER_APP_ORIGIN':origin,
        'DEFTER_CORS_ORIGINS':'["'+origin+'"]','DEFTER_ALLOWED_HOSTS':'["127.0.0.1"]'}
    @contextlib.contextmanager
    def server():
        process=subprocess.Popen([sys.executable,'-m','uvicorn','app.main:app','--host','127.0.0.1','--port',str(port),'--no-access-log'],env=env,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
        try:
            for _ in range(100):
                try:
                    if httpx.get(origin+'/health/live').status_code==200:break
                except httpx.TransportError:pass
                time.sleep(.1)
            else:raise AssertionError('Test server failed to start')
            yield
        finally:process.terminate();process.wait(timeout=10)
    headers={'Origin':origin,'X-Defter-CSRF':'1'}
    with httpx.Client(base_url=origin,headers=headers) as c:
        with server():
            assert c.post('/api/v1/auth/login',json={'username':name,'password':'safe-test-password-123'}).status_code==200
            body={'mutations':[mutation()]};ack=c.post('/api/v1/sync/push',json=body).json()
        with server():
            assert c.get('/api/v1/auth/me').status_code==200
            assert c.post('/api/v1/sync/push',json=body).json()==ack
            assert c.get('/api/v1/sync/pull').json()['nextCursor']==1
