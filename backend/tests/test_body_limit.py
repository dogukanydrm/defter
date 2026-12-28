import asyncio
import pytest
from fastapi.testclient import TestClient
from app.body_limit import RequestBodyLimit, MAX_REQUEST_BYTES
from app.main import app


def run_stream(chunks, headers=(), limit=8):
    reads = []
    output = []
    received = []

    async def receive():
        index = len(reads)
        reads.append(index)
        return {'type': 'http.request', 'body': chunks[index], 'more_body': index < len(chunks) - 1}

    async def endpoint(scope, receive, send):
        while True:
            message = await receive()
            received.append(message['body'])
            if not message.get('more_body'):
                break
        await send({'type': 'http.response.start', 'status': 200, 'headers': []})
        await send({'type': 'http.response.body', 'body': b''})

    async def send(message):
        output.append(message)

    asyncio.run(RequestBodyLimit(endpoint, limit)({'type': 'http', 'headers': headers}, receive, send))
    return output[0]['status'], reads, received


@pytest.mark.parametrize('headers', [[], [(b'content-length', b'1')]])
def test_stream_stops_at_limit_before_endpoint_or_remaining_chunks(headers):
    status, reads, received = run_stream([b'1234', b'56789', b'unread'], headers)
    assert status == 413 and len(reads) == 2 and received == []


def test_exact_limit_preserves_upload_content():
    assert run_stream([b'1234', b'5678']) == (200, [0, 1], [b'12345678'])


@pytest.mark.parametrize('length', [b'-1', b'abc', b'', b'9' * 100])
def test_invalid_length_rejected_without_reading(length):
    assert run_stream([b''], [(b'content-length', length)]) == (400, [], [])


def test_declared_oversize_rejected_without_reading():
    assert run_stream([b''], [(b'content-length', b'9')]) == (413, [], [])


def test_chunked_login_rejected_before_json_validation():
    with TestClient(app) as client:
        response = client.post('/api/v1/auth/login', content=iter([b'x' * (MAX_REQUEST_BYTES + 1)]),
                               headers={'Content-Type': 'application/json'})
        assert response.request.headers.get('content-length') is None
        assert response.status_code == 413
        assert response.headers['X-Content-Type-Options'] == 'nosniff'
