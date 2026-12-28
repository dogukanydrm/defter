from uuid import UUID, uuid4
from sqlalchemy import BigInteger, Boolean, ForeignKey, Integer, String, Text, Uuid, JSON, LargeBinary
from sqlalchemy.orm import Mapped, mapped_column
from .database import Base

class Account(Base):
    __tablename__ = 'accounts'
    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True)
    rich_text_enabled: Mapped[bool] = mapped_column(Boolean, default=False, server_default='false')
    organization_enabled: Mapped[bool] = mapped_column(Boolean, default=False, server_default='false')
    sections_enabled: Mapped[bool] = mapped_column(Boolean, default=False, server_default='false')
    snoozes_enabled: Mapped[bool] = mapped_column(Boolean, default=False, server_default='false')
    repeats_enabled: Mapped[bool] = mapped_column(Boolean, default=False, server_default='false')
    inline_attachments_enabled: Mapped[bool] = mapped_column(Boolean, default=False, server_default='false')
    schedules_enabled: Mapped[bool] = mapped_column(Boolean, default=False, server_default='false')
    lists_enabled: Mapped[bool] = mapped_column(Boolean, default=False, server_default='false')
    tables_enabled: Mapped[bool] = mapped_column(Boolean, default=False, server_default='false')
    groups_enabled: Mapped[bool] = mapped_column(Boolean, default=False, server_default='false')
    tasks_enabled: Mapped[bool] = mapped_column(Boolean, default=False, server_default='false')
    # Allocate cursors while holding this row FOR UPDATE: sequence IDs alone
    # are unsafe cursors because transactions can commit out of order.
    cursor: Mapped[int] = mapped_column(BigInteger, default=0)
    attachment_cursor: Mapped[int] = mapped_column(BigInteger, default=0, server_default='0')

class ServerNote(Base):
    __tablename__ = 'notes'
    owner_id: Mapped[UUID] = mapped_column(ForeignKey('accounts.id'), primary_key=True)
    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True)
    purged_at: Mapped[int | None] = mapped_column(BigInteger, nullable=True)
    rich_text: Mapped[dict | None] = mapped_column(JSON(none_as_null=True), nullable=True)
    kind: Mapped[str] = mapped_column(String(10), default='note', server_default='note')
    folder_id: Mapped[UUID | None] = mapped_column(Uuid, nullable=True)
    title: Mapped[str] = mapped_column(Text)
    body: Mapped[str] = mapped_column(Text)
    tags: Mapped[list[str]] = mapped_column(JSON)
    pinned: Mapped[bool] = mapped_column(Boolean)
    inbox: Mapped[bool] = mapped_column(Boolean)
    created_at: Mapped[int] = mapped_column(BigInteger)
    updated_at: Mapped[int] = mapped_column(BigInteger)
    deleted_at: Mapped[int | None] = mapped_column(BigInteger, nullable=True)
    version: Mapped[int] = mapped_column(Integer)
    updated_by: Mapped[UUID] = mapped_column(Uuid)
    winning_mutation: Mapped[UUID] = mapped_column(Uuid)
    server_updated_at: Mapped[int] = mapped_column(BigInteger)
    cursor: Mapped[int] = mapped_column(BigInteger)
    delete_version: Mapped[int] = mapped_column(Integer, default=0)
    logical_time: Mapped[int] = mapped_column(BigInteger, default=0)

class NoteChange(Base):
    __tablename__ = 'note_changes'
    owner_id: Mapped[UUID] = mapped_column(ForeignKey('accounts.id'), primary_key=True)
    cursor: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    note_id: Mapped[UUID] = mapped_column(Uuid, index=True)
    version: Mapped[int] = mapped_column(Integer)
    snapshot: Mapped[dict] = mapped_column(JSON)

class MutationReceipt(Base):
    __tablename__ = 'mutation_receipts'
    owner_id: Mapped[UUID] = mapped_column(ForeignKey('accounts.id'), primary_key=True)
    mutation_id: Mapped[UUID] = mapped_column(Uuid, primary_key=True)
    request_hash: Mapped[str] = mapped_column(String(64))
    response: Mapped[dict] = mapped_column(JSON)
    request: Mapped[dict] = mapped_column(JSON)

class SyncIdentity(Base):
    __tablename__ = 'sync_identity'
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    server_id: Mapped[UUID] = mapped_column(Uuid)

class User(Base):
    __tablename__ = 'users'
    id: Mapped[UUID] = mapped_column(ForeignKey('accounts.id'), primary_key=True)
    username: Mapped[str] = mapped_column(String(254), unique=True)
    password_hash: Mapped[str] = mapped_column(Text)

class AuthSession(Base):
    __tablename__ = 'auth_sessions'
    token_hash: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[UUID] = mapped_column(ForeignKey('users.id'), index=True)
    expires_at: Mapped[int] = mapped_column(BigInteger, index=True)
    public_id: Mapped[UUID | None] = mapped_column(Uuid,default=uuid4,nullable=True,unique=True,index=True)
    created_at: Mapped[int | None] = mapped_column(BigInteger,nullable=True)
    last_seen_at: Mapped[int | None] = mapped_column(BigInteger,nullable=True)
    user_agent: Mapped[str | None] = mapped_column(String(300),nullable=True)
    ip_address: Mapped[str | None] = mapped_column(String(64),nullable=True)

class LoginAttempt(Base):
    __tablename__ = 'login_attempts'
    key: Mapped[str] = mapped_column(String(64), primary_key=True)
    window_start: Mapped[int] = mapped_column(BigInteger)
    count: Mapped[int] = mapped_column(Integer)

class Attachment(Base):
    __tablename__ = 'attachments'
    owner_id: Mapped[UUID] = mapped_column(ForeignKey('accounts.id'), primary_key=True)
    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True)
    note_id: Mapped[UUID] = mapped_column(Uuid, index=True)
    name: Mapped[str] = mapped_column(String(180))
    mime: Mapped[str] = mapped_column(String(128))
    size: Mapped[int] = mapped_column(Integer)
    sha256: Mapped[str] = mapped_column(String(64))
    data: Mapped[bytes | None] = mapped_column(LargeBinary, nullable=True)
    preview_data: Mapped[bytes | None] = mapped_column(LargeBinary, nullable=True, deferred=True)
    deleted_at: Mapped[int | None] = mapped_column(BigInteger, nullable=True)
    cursor: Mapped[int] = mapped_column(BigInteger, index=True)


class PushSubscription(Base):
    __tablename__='push_subscriptions'
    id: Mapped[str]=mapped_column(String(64),primary_key=True)
    owner_id: Mapped[UUID]=mapped_column(ForeignKey('accounts.id'),index=True)
    session_hash: Mapped[str]=mapped_column(String(64),index=True)
    endpoint: Mapped[str]=mapped_column(Text)
    keys: Mapped[dict]=mapped_column(JSON)

class ReminderDelivery(Base):
    __tablename__='reminder_deliveries'
    id: Mapped[str]=mapped_column(String(64),primary_key=True)
    owner_id: Mapped[UUID]=mapped_column(ForeignKey('accounts.id'),index=True)
    sent_at: Mapped[int | None]=mapped_column(BigInteger,nullable=True)
    attempts: Mapped[int]=mapped_column(Integer,default=0)
    retry_at: Mapped[int]=mapped_column(BigInteger,default=0)
