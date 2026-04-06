import frontmatter
import aiofiles
from pathlib import Path
from datetime import datetime
from models import Artifact, ArtifactCreate
from config import get_wiki_root, ensure_wiki_dirs
import uuid, re

TYPE_TO_DIR = {
    "note": "notes",
    "briefing": "briefings",
    "decision": "decisions",
    "person": "people",
    "procedure": "procedures",
    "diagram": "diagrams",
    "audio": "audio",
    "presentation": "presentations",
}

def slugify(title: str) -> str:
    return re.sub(r'[^a-z0-9]+', '-', title.lower()).strip('-')[:60]

def artifact_dir(profile: str, artifact_type: str) -> Path:
    ensure_wiki_dirs(profile)
    return get_wiki_root(profile) / TYPE_TO_DIR[artifact_type]

def _load_artifact(f: Path, profile: str) -> Artifact | None:
    try:
        post = frontmatter.load(str(f))
        meta = post.metadata
        # Detect type from directory name if not in frontmatter
        dir_name = f.parent.name
        inferred_type = next(
            (k for k, v in TYPE_TO_DIR.items() if v == dir_name), "note"
        )
        return Artifact(
            id=meta.get("id", str(f.stem)),
            type=meta.get("type", inferred_type),
            title=meta.get("title", f.stem),
            created=meta.get("created", datetime.utcnow()),
            updated=meta.get("updated", datetime.utcnow()),
            tags=meta.get("tags", []),
            profile=profile,
            content=post.content,
            filename=str(f),
        )
    except Exception:
        return None

async def list_artifacts(profile: str, artifact_type: str = None) -> list[Artifact]:
    root = get_wiki_root(profile)
    dirs = [TYPE_TO_DIR[artifact_type]] if artifact_type else list(TYPE_TO_DIR.values())
    results = []
    for d in dirs:
        folder = root / d
        if not folder.exists():
            continue
        for f in sorted(folder.glob("*.md"), key=lambda x: x.stat().st_mtime, reverse=True):
            artifact = _load_artifact(f, profile)
            if artifact:
                results.append(artifact)
    return results

async def get_artifact(profile: str, artifact_id: str) -> Artifact | None:
    artifacts = await list_artifacts(profile)
    return next((a for a in artifacts if a.id == artifact_id), None)

async def create_artifact(profile: str, data: ArtifactCreate) -> Artifact:
    artifact_id = str(uuid.uuid4())
    now = datetime.utcnow()
    folder = artifact_dir(profile, data.type)
    filename = folder / f"{slugify(data.title)}-{artifact_id[:8]}.md"
    post = frontmatter.Post(data.content, **{
        "id": artifact_id,
        "type": data.type,
        "title": data.title,
        "created": now.isoformat(),
        "updated": now.isoformat(),
        "tags": data.tags,
        "profile": profile,
    })
    async with aiofiles.open(filename, "w") as f:
        await f.write(frontmatter.dumps(post))
    return Artifact(
        id=artifact_id, type=data.type, title=data.title,
        created=now, updated=now, tags=data.tags, profile=profile,
        content=data.content, filename=str(filename)
    )

async def update_artifact(profile: str, artifact_id: str, updates: dict) -> Artifact | None:
    artifact = await get_artifact(profile, artifact_id)
    if not artifact:
        return None
    post = frontmatter.load(artifact.filename)
    if "title" in updates:
        post.metadata["title"] = updates["title"]
    if "content" in updates:
        post.content = updates["content"]
    if "tags" in updates:
        post.metadata["tags"] = updates["tags"]
    post.metadata["updated"] = datetime.utcnow().isoformat()
    async with aiofiles.open(artifact.filename, "w") as f:
        await f.write(frontmatter.dumps(post))
    return await get_artifact(profile, artifact_id)

async def delete_artifact(profile: str, artifact_id: str) -> bool:
    artifact = await get_artifact(profile, artifact_id)
    if not artifact:
        return False
    Path(artifact.filename).unlink()
    return True
