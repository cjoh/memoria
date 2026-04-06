from pydantic import BaseModel, Field
from typing import Optional, List
from datetime import datetime
import uuid

ARTIFACT_TYPES = [
    "note", "briefing", "decision", "person",
    "procedure", "diagram", "audio", "presentation"
]

class ArtifactMeta(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    type: str
    title: str
    created: datetime = Field(default_factory=datetime.utcnow)
    updated: datetime = Field(default_factory=datetime.utcnow)
    tags: List[str] = []
    profile: str

class Artifact(ArtifactMeta):
    content: str = ""
    filename: str = ""

class ArtifactCreate(BaseModel):
    type: str
    title: str
    content: str = ""
    tags: List[str] = []

class ArtifactUpdate(BaseModel):
    title: Optional[str] = None
    content: Optional[str] = None
    tags: Optional[List[str]] = None

class Secret(BaseModel):
    key: str
    value: str
    masked: bool = True

class SecretUpdate(BaseModel):
    value: str

class SecretCreate(BaseModel):
    key: str
    value: str
