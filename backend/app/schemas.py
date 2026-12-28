from typing import Annotated, Literal
from uuid import UUID
from .rich_text import validate_rich, plain_text
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

Counter = Annotated[int, Field(ge=0, le=9007199254740991)]
class WireModel(BaseModel):
    model_config = ConfigDict(extra='forbid')

class NoteContent(WireModel):
    richText: dict | None = None
    @field_validator('richText')
    @classmethod
    def rich_document(cls, value):
        return validate_rich(value) if value is not None else None
    @model_validator(mode='after')
    def rich_plain_text(self):
        if self.richText is not None and (self.kind!='note' or plain_text(self.richText)!=self.body):
            raise ValueError('Rich text and body must match on a note')
        return self

    kind: Literal['note','folder','group'] = 'note'
    folderId: UUID | None = None
    id: UUID
    title: str = Field(max_length=10000)
    body: str = Field(max_length=2000000)
    tags: list[Annotated[str, Field(min_length=1, max_length=40)]] = Field(max_length=100)
    pinned: bool
    inbox: bool
    createdAt: Counter
    updatedAt: Counter
    deletedAt: Counter | None

class Mutation(WireModel):
    mutationId: UUID
    deviceId: UUID
    localRevision: int = Field(ge=1)
    baseVersion: Counter
    payload: NoteContent
    restore: bool = False
    logicalTime: Counter | None = None

class PushRequest(WireModel):
    supportsSections: bool = Field(default=False,strict=True)
    supportsSnoozes: bool = Field(default=False,strict=True)
    supportsRepeats: bool = Field(default=False,strict=True)
    supportsInlineAttachments: bool = Field(default=False,strict=True)
    supportsSchedules: bool = Field(default=False,strict=True)
    supportsLists: bool = Field(default=False,strict=True)
    supportsTables: bool = Field(default=False,strict=True)
    supportsGroups: bool = Field(default=False,strict=True)
    supportsOrganization: bool = Field(default=False,strict=True)
    supportsTasks: bool = Field(default=False,strict=True)
    protocolVersion: int = Field(default=1, ge=1, le=1)
    mutations: list[Mutation] = Field(min_length=1, max_length=100)

class RemoteNote(WireModel):
    purgedAt: Counter | None = None
    payload: NoteContent
    serverVersion: int = Field(ge=1)
    updatedBy: UUID
    cursor: Counter
    serverUpdatedAt: Counter = 0
    mutationId: UUID = UUID(int=0)
    deleteVersion: Counter = 0
    logicalTime: Counter = 0

class Acknowledgement(WireModel):
    mutationId: UUID
    localRevision: int = Field(ge=1)
    note: RemoteNote
    won: bool
    conflict: bool

class PushResponse(WireModel):
    accepted: list[Acknowledgement]

class PullResponse(WireModel):
    changes: list[RemoteNote]
    nextCursor: Counter
    hasMore: bool
