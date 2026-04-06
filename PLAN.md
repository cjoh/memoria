# Memoria Implementation Plan

> **For Hermes:** Use subagent-driven-development skill to implement this plan task-by-task.

**Goal:** A web app that serves as the soul, memory, and knowledge base for all Hermes profiles — wiki, briefings, secrets manager, and artifact library in one place.

**Architecture:** FastAPI backend with file-based storage rooted in each profile's wiki directory. React frontend served statically. Single app, profile-aware, accessible over Tailscale.

**Tech Stack:** Python 3.11, FastAPI, Uvicorn, React 18, Vite, TailwindCSS, markdown-it

**Runs on:** Mac Mini, port 3300. Tailscale URL: https://ebbys-mac-mini.tabby-mahi.ts.net:3443/memoria/ (or new port)

**Repo:** ~/projects/memoria/

---

## Data Model

### Profile
Each Hermes profile maps to a wiki root:
- default → ~/.hermes/wiki/
- meghan → ~/.hermes/profiles/meghan/wiki/
- rocky → ~/.hermes/profiles/rocky/wiki/

### Artifact Types
| Type | Subfolder | Format |
|------|-----------|--------|
| Note | notes/ | .md |
| Briefing | briefings/ | .md (filename: YYYY-MM-DD-HH.md) |
| Decision | decisions/ | .md (YAML frontmatter) |
| Person | people/ | .md (YAML frontmatter) |
| Procedure | procedures/ | .md |
| Diagram | diagrams/ | .json (Excalidraw) |
| Audio | audio/ | .mp3 + .md transcript |
| Presentation | presentations/ | .md (slide markdown) |

### Artifact frontmatter (all types)
```yaml
---
id: uuid
type: note|briefing|decision|person|procedure|diagram|audio|presentation
title: string
created: ISO8601
updated: ISO8601
tags: []
profile: string
---
```

### Secret (from .env)
```json
{ "key": "TELEGRAM_BOT_TOKEN", "value": "...", "masked": true }
```

---

## Directory Structure

```
~/projects/memoria/
├── backend/
│   ├── main.py
│   ├── config.py          # Profile discovery, path resolution
│   ├── models.py          # Pydantic schemas
│   ├── storage.py         # File I/O layer
│   ├── routes/
│   │   ├── artifacts.py   # CRUD for all artifact types
│   │   ├── briefings.py   # Briefing-specific (calendar, date query)
│   │   ├── profiles.py    # Profile listing + switching
│   │   └── secrets.py     # .env read/write
│   └── requirements.txt
├── frontend/
│   ├── index.html
│   ├── vite.config.ts
│   ├── tailwind.config.js
│   ├── src/
│   │   ├── main.tsx
│   │   ├── App.tsx
│   │   ├── api.ts          # API client
│   │   ├── pages/
│   │   │   ├── WikiPage.tsx
│   │   │   ├── BriefingsPage.tsx
│   │   │   ├── SecretsPage.tsx
│   │   │   └── ArtifactPage.tsx
│   │   └── components/
│   │       ├── Sidebar.tsx
│   │       ├── ProfileSwitcher.tsx
│   │       ├── ArtifactCard.tsx
│   │       ├── MarkdownViewer.tsx
│   │       ├── CalendarView.tsx
│   │       └── SecretRow.tsx
│   └── package.json
├── start.sh               # Launch script
└── PLAN.md
```

---

## Task 1: Project scaffold + backend skeleton

**Objective:** Repo structure, FastAPI app running, health check endpoint.

**Files:**
- Create: `backend/requirements.txt`
- Create: `backend/main.py`
- Create: `backend/config.py`

**requirements.txt:**
```
fastapi==0.115.0
uvicorn[standard]==0.30.0
python-frontmatter==1.1.0
pydantic==2.7.0
python-dotenv==1.0.1
aiofiles==23.2.1
```

**config.py:**
```python
import os
from pathlib import Path

HERMES_HOME = Path(os.environ.get("HERMES_HOME", Path.home() / ".hermes"))
PROFILES_ROOT = Path.home() / ".hermes" / "profiles"

def get_profiles() -> dict[str, Path]:
    """Return all profiles and their wiki roots."""
    profiles = {
        "default": HERMES_HOME / "wiki",
    }
    if PROFILES_ROOT.exists():
        for p in PROFILES_ROOT.iterdir():
            if p.is_dir():
                profiles[p.name] = p / "wiki"
    return profiles

def get_wiki_root(profile: str) -> Path:
    profiles = get_profiles()
    if profile not in profiles:
        raise ValueError(f"Unknown profile: {profile}")
    root = profiles[profile]
    root.mkdir(parents=True, exist_ok=True)
    return root

def get_env_path(profile: str) -> Path:
    if profile == "default":
        return HERMES_HOME / ".env"
    return PROFILES_ROOT / profile / ".env"

ARTIFACT_DIRS = ["notes", "briefings", "decisions", "people", "procedures", "diagrams", "audio", "presentations"]

def ensure_wiki_dirs(profile: str):
    root = get_wiki_root(profile)
    for d in ARTIFACT_DIRS:
        (root / d).mkdir(exist_ok=True)
```

**main.py:**
```python
from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles
from fastapi.middleware.cors import CORSMiddleware
from pathlib import Path
from routes import artifacts, briefings, profiles, secrets

app = FastAPI(title="Memoria", version="0.1.0")

app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])

app.include_router(profiles.router, prefix="/api/profiles")
app.include_router(artifacts.router, prefix="/api/artifacts")
app.include_router(briefings.router, prefix="/api/briefings")
app.include_router(secrets.router, prefix="/api/secrets")

@app.get("/api/health")
def health():
    return {"status": "ok", "app": "memoria"}

# Serve frontend (added after build)
frontend_dist = Path(__file__).parent.parent / "frontend" / "dist"
if frontend_dist.exists():
    app.mount("/", StaticFiles(directory=str(frontend_dist), html=True), name="static")
```

**Verify:**
```bash
cd ~/projects/memoria/backend
pip install -r requirements.txt
uvicorn main:app --port 3300 --reload
curl http://localhost:3300/api/health
# Expected: {"status":"ok","app":"memoria"}
```

---

## Task 2: Storage layer

**Objective:** Read/write artifacts to disk with frontmatter parsing.

**Files:**
- Create: `backend/models.py`
- Create: `backend/storage.py`

**models.py:**
```python
from pydantic import BaseModel, Field
from typing import Optional, List
from datetime import datetime
import uuid

ARTIFACT_TYPES = ["note", "briefing", "decision", "person", "procedure", "diagram", "audio", "presentation"]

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
```

**storage.py:**
```python
import frontmatter
import aiofiles
from pathlib import Path
from datetime import datetime
from models import Artifact, ArtifactCreate, ArtifactMeta
from config import get_wiki_root, ensure_wiki_dirs
import uuid, re

TYPE_TO_DIR = {
    "note": "notes", "briefing": "briefings", "decision": "decisions",
    "person": "people", "procedure": "procedures", "diagram": "diagrams",
    "audio": "audio", "presentation": "presentations",
}

def slugify(title: str) -> str:
    return re.sub(r'[^a-z0-9]+', '-', title.lower()).strip('-')[:60]

def artifact_dir(profile: str, artifact_type: str) -> Path:
    ensure_wiki_dirs(profile)
    return get_wiki_root(profile) / TYPE_TO_DIR[artifact_type]

async def list_artifacts(profile: str, artifact_type: str = None) -> list[Artifact]:
    root = get_wiki_root(profile)
    dirs = [TYPE_TO_DIR[artifact_type]] if artifact_type else list(TYPE_TO_DIR.values())
    results = []
    for d in dirs:
        folder = root / d
        if not folder.exists():
            continue
        for f in sorted(folder.glob("*.md"), key=lambda x: x.stat().st_mtime, reverse=True):
            try:
                post = frontmatter.load(str(f))
                meta = post.metadata
                results.append(Artifact(
                    id=meta.get("id", str(f.stem)),
                    type=meta.get("type", d.rstrip("s")),
                    title=meta.get("title", f.stem),
                    created=meta.get("created", datetime.utcnow()),
                    updated=meta.get("updated", datetime.utcnow()),
                    tags=meta.get("tags", []),
                    profile=profile,
                    content=post.content,
                    filename=str(f),
                ))
            except Exception:
                continue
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
        "id": artifact_id, "type": data.type, "title": data.title,
        "created": now.isoformat(), "updated": now.isoformat(),
        "tags": data.tags, "profile": profile,
    })
    async with aiofiles.open(filename, "w") as f:
        await f.write(frontmatter.dumps(post))
    return Artifact(id=artifact_id, type=data.type, title=data.title,
                    created=now, updated=now, tags=data.tags, profile=profile,
                    content=data.content, filename=str(filename))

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
```

---

## Task 3: API routes

**Objective:** All four route modules wired up and working.

**Files:**
- Create: `backend/routes/__init__.py`
- Create: `backend/routes/profiles.py`
- Create: `backend/routes/artifacts.py`
- Create: `backend/routes/briefings.py`
- Create: `backend/routes/secrets.py`

**routes/profiles.py:**
```python
from fastapi import APIRouter
from config import get_profiles, ensure_wiki_dirs

router = APIRouter()

@router.get("/")
def list_profiles():
    profiles = get_profiles()
    return [{"name": name, "wiki_root": str(path)} for name, path in profiles.items()]
```

**routes/artifacts.py:**
```python
from fastapi import APIRouter, HTTPException
from models import ArtifactCreate, ArtifactUpdate
from storage import list_artifacts, get_artifact, create_artifact, update_artifact, delete_artifact

router = APIRouter()

@router.get("/{profile}")
async def get_artifacts(profile: str, type: str = None):
    return await list_artifacts(profile, type)

@router.get("/{profile}/{artifact_id}")
async def get_one(profile: str, artifact_id: str):
    a = await get_artifact(profile, artifact_id)
    if not a:
        raise HTTPException(404)
    return a

@router.post("/{profile}")
async def create(profile: str, data: ArtifactCreate):
    return await create_artifact(profile, data)

@router.patch("/{profile}/{artifact_id}")
async def update(profile: str, artifact_id: str, data: ArtifactUpdate):
    result = await update_artifact(profile, artifact_id, data.model_dump(exclude_none=True))
    if not result:
        raise HTTPException(404)
    return result

@router.delete("/{profile}/{artifact_id}")
async def delete(profile: str, artifact_id: str):
    ok = await delete_artifact(profile, artifact_id)
    if not ok:
        raise HTTPException(404)
    return {"deleted": True}
```

**routes/briefings.py:**
```python
from fastapi import APIRouter
from config import get_wiki_root, ensure_wiki_dirs
from pathlib import Path
import frontmatter, re
from datetime import datetime

router = APIRouter()

@router.get("/{profile}/calendar")
def briefing_calendar(profile: str):
    """Return all briefing dates for calendar view."""
    ensure_wiki_dirs(profile)
    folder = get_wiki_root(profile) / "briefings"
    dates = []
    for f in folder.glob("*.md"):
        m = re.match(r'(\d{4}-\d{2}-\d{2})', f.stem)
        if m:
            dates.append(m.group(1))
    return sorted(set(dates), reverse=True)

@router.get("/{profile}/date/{date}")
def briefings_for_date(profile: str, date: str):
    """Return all briefings for a given date (YYYY-MM-DD)."""
    folder = get_wiki_root(profile) / "briefings"
    results = []
    for f in sorted(folder.glob(f"{date}*.md")):
        post = frontmatter.load(str(f))
        results.append({
            "filename": f.name,
            "title": post.metadata.get("title", f.stem),
            "created": post.metadata.get("created"),
            "content": post.content,
        })
    return results
```

**routes/secrets.py:**
```python
from fastapi import APIRouter, HTTPException
from config import get_env_path
from models import SecretUpdate
import re

router = APIRouter()

def parse_env(path) -> list[dict]:
    secrets = []
    if not path.exists():
        return secrets
    for line in path.read_text().splitlines():
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        if "=" in line:
            key, _, value = line.partition("=")
            secrets.append({"key": key.strip(), "value": value.strip(), "masked": True})
    return secrets

def write_env(path, secrets: list[dict]):
    lines = []
    for s in secrets:
        lines.append(f"{s['key']}={s['value']}")
    path.write_text("\n".join(lines) + "\n")

@router.get("/{profile}")
def list_secrets(profile: str):
    return parse_env(get_env_path(profile))

@router.put("/{profile}/{key}")
def update_secret(profile: str, key: str, data: SecretUpdate):
    path = get_env_path(profile)
    secrets = parse_env(path)
    found = False
    for s in secrets:
        if s["key"] == key:
            s["value"] = data.value
            found = True
    if not found:
        secrets.append({"key": key, "value": data.value, "masked": True})
    write_env(path, secrets)
    return {"updated": key}

@router.delete("/{profile}/{key}")
def delete_secret(profile: str, key: str):
    path = get_env_path(profile)
    secrets = [s for s in parse_env(path) if s["key"] != key]
    write_env(path, secrets)
    return {"deleted": key}
```

---

## Task 4: Frontend scaffold

**Objective:** React app with Vite + Tailwind, talking to the backend.

**Files:**
- Create: `frontend/package.json`
- Create: `frontend/vite.config.ts`
- Create: `frontend/tailwind.config.js`
- Create: `frontend/index.html`
- Create: `frontend/src/main.tsx`
- Create: `frontend/src/App.tsx`
- Create: `frontend/src/api.ts`

**package.json:**
```json
{
  "name": "memoria-frontend",
  "version": "0.1.0",
  "scripts": {
    "dev": "vite --port 3301",
    "build": "vite build",
    "preview": "vite preview"
  },
  "dependencies": {
    "react": "^18.3.0",
    "react-dom": "^18.3.0",
    "react-router-dom": "^6.23.0",
    "markdown-it": "^14.1.0",
    "lucide-react": "^0.395.0"
  },
  "devDependencies": {
    "@types/react": "^18.3.0",
    "@types/react-dom": "^18.3.0",
    "@vitejs/plugin-react": "^4.3.0",
    "autoprefixer": "^10.4.19",
    "postcss": "^8.4.38",
    "tailwindcss": "^3.4.4",
    "typescript": "^5.4.5",
    "vite": "^5.3.0"
  }
}
```

**api.ts:**
```typescript
const BASE = "/api";

export const api = {
  profiles: {
    list: () => fetch(`${BASE}/profiles/`).then(r => r.json()),
  },
  artifacts: {
    list: (profile: string, type?: string) =>
      fetch(`${BASE}/artifacts/${profile}${type ? `?type=${type}` : ""}`).then(r => r.json()),
    get: (profile: string, id: string) =>
      fetch(`${BASE}/artifacts/${profile}/${id}`).then(r => r.json()),
    create: (profile: string, data: object) =>
      fetch(`${BASE}/artifacts/${profile}`, { method: "POST", headers: {"Content-Type":"application/json"}, body: JSON.stringify(data) }).then(r => r.json()),
    update: (profile: string, id: string, data: object) =>
      fetch(`${BASE}/artifacts/${profile}/${id}`, { method: "PATCH", headers: {"Content-Type":"application/json"}, body: JSON.stringify(data) }).then(r => r.json()),
    delete: (profile: string, id: string) =>
      fetch(`${BASE}/artifacts/${profile}/${id}`, { method: "DELETE" }).then(r => r.json()),
  },
  briefings: {
    calendar: (profile: string) =>
      fetch(`${BASE}/briefings/${profile}/calendar`).then(r => r.json()),
    forDate: (profile: string, date: string) =>
      fetch(`${BASE}/briefings/${profile}/date/${date}`).then(r => r.json()),
  },
  secrets: {
    list: (profile: string) => fetch(`${BASE}/secrets/${profile}`).then(r => r.json()),
    update: (profile: string, key: string, value: string) =>
      fetch(`${BASE}/secrets/${profile}/${key}`, { method: "PUT", headers: {"Content-Type":"application/json"}, body: JSON.stringify({value}) }).then(r => r.json()),
    delete: (profile: string, key: string) =>
      fetch(`${BASE}/secrets/${profile}/${key}`, { method: "DELETE" }).then(r => r.json()),
  },
};
```

---

## Task 5: Frontend UI — Sidebar + Profile Switcher

**Objective:** App shell with left sidebar, profile switcher, and route placeholders.

**Design language:**
- Dark theme: bg-gray-950 body, bg-gray-900 sidebar, bg-gray-800 cards
- Accent: indigo-500
- Text: gray-100 primary, gray-400 secondary
- Sidebar width: 240px fixed
- No rounded corners on main panels — clean, editorial

**Sidebar sections:**
- Profile switcher at top (dropdown)
- Nav: Wiki, Briefings, Secrets
- Artifact type quick filters (Notes, Decisions, People, etc.)

---

## Task 6: Frontend UI — Wiki page

**Objective:** Artifact browser with type filter, search, create button, markdown viewer.

**Features:**
- Grid of artifact cards (title, type badge, date, tag pills)
- Click to open full artifact in markdown viewer
- Create button → modal with type selector + title + content editor
- Type filter tabs at top
- Basic text search (client-side)

---

## Task 7: Frontend UI — Briefings page

**Objective:** Calendar view of briefing dates + day detail view.

**Features:**
- List of dated briefings (newest first)
- Click date to see all briefings for that day
- Briefings render as full markdown
- Grouped by date with time stamps

---

## Task 8: Frontend UI — Secrets page

**Objective:** Per-profile .env viewer/editor.

**Features:**
- Table: key | value (masked) | actions
- Eye icon toggles reveal for individual secrets
- Edit inline (click value → input → save)
- Add new secret button
- Delete with confirm
- Warning banner: "Changes write directly to .env and take effect on gateway restart"

---

## Task 9: Launch script + launchd service

**Objective:** Memoria starts on boot, runs alongside the briefing service.

**start.sh:**
```bash
#!/bin/bash
cd ~/projects/memoria/backend
source ~/.hermes/hermes-agent/venv/bin/activate
exec uvicorn main:app --host 0.0.0.0 --port 3300
```

**Launchd plist:** `~/Library/LaunchAgents/ai.memoria.plist`
```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>Label</key><string>ai.memoria</string>
    <key>ProgramArguments</key>
    <array>
        <string>/bin/bash</string>
        <string>/Users/ebby/projects/memoria/start.sh</string>
    </array>
    <key>RunAtLoad</key><true/>
    <key>KeepAlive</key><true/>
    <key>StandardOutPath</key><string>/Users/ebby/projects/memoria/logs/memoria.log</string>
    <key>StandardErrorPath</key><string>/Users/ebby/projects/memoria/logs/memoria.error.log</string>
</dict>
</plist>
```

---

## Task 10: Briefing integration

**Objective:** Daily briefing cron writes to wiki/briefings/ in addition to delivering via messaging.

**Modify:** `~/.openclaw/workspace/clay-daily-briefing/` briefing generator to write output as a dated markdown artifact with frontmatter to the default profile's wiki/briefings/ folder.

**Filename format:** `YYYY-MM-DD-HH.md` (one per scheduled run)

---

## Verification Checklist

- [ ] `curl http://localhost:3300/api/health` → `{"status":"ok"}`
- [ ] `curl http://localhost:3300/api/profiles/` → lists default, meghan, rocky
- [ ] Create a note via POST, retrieve it via GET
- [ ] Briefings calendar returns dates
- [ ] Secrets list returns .env keys (masked)
- [ ] Frontend loads at http://localhost:3300
- [ ] Profile switcher changes active profile
- [ ] Accessible via Tailscale URL

---

## Future (not in this build)

- Agent write-back tool (I can write artifacts from any conversation)
- Full-text search (SQLite FTS or Tantivy)
- Artifact relationships / graph view
- Audio artifact playback
- Excalidraw diagram viewer
- Presentation renderer (reveal.js)
- Shared space between profiles
