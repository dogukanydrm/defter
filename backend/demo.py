"""Run an isolated, loopback-only portfolio demo with synthetic data."""
import json
import os
from pathlib import Path
import secrets
import socket
import tempfile
import time
from uuid import uuid4

import uvicorn
from sqlalchemy.orm import Session

ROOT = Path(__file__).resolve().parent


def seed(engine, password):
    from app.auth import hasher
    from app.models import Account, User
    from app.rich_text import plain_text
    from app.schemas import PushRequest
    from app.sync import push_changes

    owner, device = uuid4(), uuid4()
    with Session(engine) as session, session.begin():
        session.add(Account(id=owner, cursor=0))
        session.flush()
        session.add(User(id=owner, username="demo", password_hash=hasher.hash(password)))

    def add(title, text="", *, folder=None, kind="note", pinned=False, tags=None, doc=None):
        uid = uuid4()
        now = int(time.time() * 1000)
        payload = dict(id=uid, title=title, kind=kind, folderId=folder,
                       body=plain_text(doc) if doc else text, richText=doc,
                       tags=tags or [], pinned=pinned, inbox=False,
                       createdAt=now, updatedAt=now, deletedAt=None)
        request = PushRequest(mutations=[dict(mutationId=uuid4(), deviceId=device,
                              localRevision=1, baseVersion=0, payload=payload)])
        push_changes(engine, owner, request)
        return uid

    travel = add("Travel", kind="folder")
    reading = add("Reading list", kind="folder")
    studio = add("Design", kind="folder")
    add("Books for the road", "Short stories and essays about cities.", folder=reading)
    add("Sketchbook", "Study the lettering on street signs.", folder=studio)
    add("Photo walk", "The pier, the market and the side streets.", folder=travel)
    add("Weekend packing list", "Camera, spare battery and a raincoat.", folder=travel)
    add("Ferry times", "Meet at the pier before the first ferry.", folder=travel)

    def block(text, level=None):
        node = {"type": "paragraph", "content": [{"type": "text", "text": text}]}
        if level:
            node.update(type="heading", attrs={"level": level})
        return node

    add("A day in Istanbul", folder=travel, pinned=True, tags=["route", "istanbul"],
        doc={"type": "doc", "content": [
            block("One ferry, two shores and a long walk. Let the side streets decide the route."),
            block("Morning · Karaköy", 2),
            block("09:00   Meet at the pier for breakfast"),
            block("10:30   Take a photo walk up to Galata"),
            block("Afternoon · Kadıköy", 2),
            block("13:00   Take the ferry across the Bosphorus"),
            block("14:30   Browse used books and stop for coffee"),
            block("Evening · Moda", 2),
            block("Watch the sunset by the water.")
        ]})


def main():
    if not (ROOT.parent / "dist/index.html").is_file():
        raise SystemExit("Run npm ci and npm run build from the project root first.")
    for name in list(os.environ):
        if name.startswith(("DEFTER_", "RENDER_")):
            del os.environ[name]
    with tempfile.TemporaryDirectory(prefix="defter-demo-") as folder, socket.socket() as sock:
        os.chdir(folder)  # Keep the developer's .env out of this process.
        sock.bind(("127.0.0.1", 0))
        origin = f"http://127.0.0.1:{sock.getsockname()[1]}"
        os.environ.update(DEFTER_DATABASE_URL="sqlite:///demo.db",
                          DEFTER_APP_ORIGIN=origin, DEFTER_CORS_ORIGINS=json.dumps([origin]),
                          DEFTER_STATIC_DIR=str(ROOT.parent / "dist"),
                          DEFTER_ALLOW_LEGACY_TOKEN="false")
        from app.database import Base, get_engine
        from app.models import SyncIdentity
        from app.main import app

        engine = get_engine()
        Base.metadata.create_all(engine)
        try:
            with Session(engine) as session, session.begin():
                session.add(SyncIdentity(id=1, server_id=uuid4()))
            password = secrets.token_urlsafe(16)
            seed(engine, password)
            print(origin, "demo", password, flush=True)
            server = uvicorn.Server(uvicorn.Config(app, access_log=False, log_level="warning"))
            server.run(sockets=[sock])
        finally:
            engine.dispose()
            os.chdir(ROOT)


if __name__ == "__main__":
    main()
