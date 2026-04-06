from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles
from fastapi.middleware.cors import CORSMiddleware
from pathlib import Path
from routes import artifacts, briefings, profiles, secrets, soul
from config import get_capabilities

app = FastAPI(title="Memoria", version="0.2.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(profiles.router, prefix="/api/profiles", tags=["profiles"])
app.include_router(artifacts.router, prefix="/api/artifacts", tags=["artifacts"])
app.include_router(briefings.router, prefix="/api/briefings", tags=["briefings"])
app.include_router(secrets.router, prefix="/api/secrets", tags=["secrets"])
app.include_router(soul.router, prefix="/api/soul", tags=["soul"])

@app.get("/api/health")
def health():
    caps = get_capabilities()
    return {"status": "ok", "app": "memoria", "version": caps["version"]}


@app.get("/api/capabilities")
def capabilities():
    return get_capabilities()

# Serve frontend after build
frontend_dist = Path(__file__).parent.parent / "frontend" / "dist"
if frontend_dist.exists():
    app.mount("/", StaticFiles(directory=str(frontend_dist), html=True), name="static")
