"""Bound HTTP input before JSON parsing or endpoint side effects."""
from starlette.responses import JSONResponse

MAX_REQUEST_BYTES = 8_000_000


class RequestBodyLimit:
    def __init__(self, app, max_bytes=MAX_REQUEST_BYTES):
        self.app = app
        self.max_bytes = max_bytes

    async def __call__(self, scope, receive, send):
        if scope['type'] != 'http':
            return await self.app(scope, receive, send)
        # Attachment PUTs have their own bounded binary budget; JSON keeps 8 MB.
        max_bytes = 25 * 1024 * 1024 if scope.get('method') == 'PUT' and scope.get('path', '').startswith('/api/v1/attachments/') else self.max_bytes
        lengths = [value for name, value in scope.get('headers', []) if name.lower() == b'content-length']
        if lengths and (len(lengths) != 1 or not lengths[0].isdigit() or len(lengths[0]) > 20):
            return await JSONResponse({'detail': 'Invalid content length'}, status_code=400)(scope, receive, send)
        if lengths and int(lengths[0]) > max_bytes:
            return await JSONResponse({'detail': 'Request too large'}, status_code=413)(scope, receive, send)

        # Never trust the declared length: chunked HTTP/1.1 and HTTP/2 can omit it.
        # Buffer bounded bytes, not a list whose overhead grows with tiny chunks.
        body = bytearray()
        size = 0
        while True:
            message = await receive()
            if message['type'] == 'http.disconnect':
                return
            size += len(message.get('body', b''))
            if size > max_bytes:
                return await JSONResponse({'detail': 'Request too large'}, status_code=413)(scope, receive, send)
            body.extend(message.get('body', b''))
            if not message.get('more_body', False):
                break

        payload = bytes(body)
        del body
        delivered = False

        async def replay():
            nonlocal delivered
            if delivered:
                return await receive()
            delivered = True
            return {'type': 'http.request', 'body': payload, 'more_body': False}

        await self.app(scope, replay, send)
