from fastapi import APIRouter, HTTPException
from models import ArtifactCreate, ArtifactUpdate
from storage import list_artifacts, get_artifact, create_artifact, update_artifact, delete_artifact

router = APIRouter()

@router.get("/{profile}")
async def get_artifacts(profile: str, type: str = None):
    return await list_artifacts(profile, type)

@router.get("/{profile}/search")
async def search_artifacts_route(profile: str, q: str = ""):
    """Full-text search across all artifacts."""
    if not q or len(q) < 2:
        return []
    all_artifacts = await list_artifacts(profile)
    q_lower = q.lower()
    results = []
    for a in all_artifacts:
        score = 0
        if q_lower in a.title.lower():
            score += 3
        if q_lower in a.content.lower():
            score += 1
        if any(q_lower in t.lower() for t in a.tags):
            score += 2
        if score > 0:
            results.append((score, a))
    results.sort(key=lambda x: -x[0])
    return [a for _, a in results]

@router.get("/{profile}/{artifact_id}")
async def get_one(profile: str, artifact_id: str):
    a = await get_artifact(profile, artifact_id)
    if not a:
        raise HTTPException(404, detail="Artifact not found")
    return a

@router.post("/{profile}")
async def create(profile: str, data: ArtifactCreate):
    return await create_artifact(profile, data)

@router.patch("/{profile}/{artifact_id}")
async def update(profile: str, artifact_id: str, data: ArtifactUpdate):
    result = await update_artifact(profile, artifact_id, data.model_dump(exclude_none=True))
    if not result:
        raise HTTPException(404, detail="Artifact not found")
    return result

@router.delete("/{profile}/{artifact_id}")
async def delete(profile: str, artifact_id: str):
    ok = await delete_artifact(profile, artifact_id)
    if not ok:
        raise HTTPException(404, detail="Artifact not found")
    return {"deleted": True}


