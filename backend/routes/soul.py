"""
Workspace file browser and gateway health routes.

Workspace: Memoria crawls all .md files in the configured workspace root
and exposes them for reading and editing. Works with any agent that stores
config/memory as markdown files (Hermes, OpenClaw, custom agents).

Gateway health: optional, available in Hermes mode or via MEMORIA_GATEWAY_URL.
"""

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel
from pathlib import Path
import json, os, signal, subprocess
import urllib.request

from config import (
    HERMES_MODE,
    MEMORIA_GATEWAY_URL,
    WORKSPACE_SKIP_DIRS,
    get_workspace_root,
    get_hermes_state_path,
    get_hermes_pid_path,
    get_capabilities,
)

router = APIRouter()


# ── Capabilities ──────────────────────────────────────────────────────────────

@router.get("/capabilities")
def capabilities():
    return get_capabilities()


# ── Workspace file discovery ──────────────────────────────────────────────────

def _safe_path(workspace: Path, rel: str) -> Path:
    """Resolve a relative path within workspace, rejecting traversal attempts."""
    target = (workspace / rel).resolve()
    if not str(target).startswith(str(workspace.resolve())):
        raise HTTPException(400, detail="Path outside workspace")
    return target


def _discover_files(root: Path) -> list[dict]:
    """
    Recursively discover all .md files under root.
    Returns list of { path, name, size, dir } sorted by path.
    Skips hidden directories and WORKSPACE_SKIP_DIRS.
    """
    files = []
    try:
        for entry in sorted(root.rglob("*.md")):
            # Skip hidden paths and blocked dirs
            parts = entry.relative_to(root).parts
            skip = False
            for part in parts:
                if part.startswith(".") or part in WORKSPACE_SKIP_DIRS:
                    skip = True
                    break
            if skip:
                continue
            rel = str(entry.relative_to(root))
            parent = str(entry.parent.relative_to(root)) if entry.parent != root else ""
            files.append({
                "path": rel,
                "name": entry.name,
                "dir": parent,
                "size": entry.stat().st_size,
            })
    except PermissionError:
        pass
    return files


@router.get("/{profile}/files")
def list_workspace_files(profile: str):
    """Return all .md files discoverable in the workspace for this profile."""
    workspace = get_workspace_root(profile)
    if workspace is None or not workspace.exists():
        return {"workspace": None, "files": [], "configured": False}
    files = _discover_files(workspace)
    return {
        "workspace": str(workspace),
        "files": files,
        "configured": True,
    }


@router.get("/{profile}/file")
def get_workspace_file(profile: str, path: str = Query(...)):
    """Read a workspace file by relative path."""
    workspace = get_workspace_root(profile)
    if workspace is None:
        raise HTTPException(404, detail="Workspace not configured")
    target = _safe_path(workspace, path)
    if not target.exists():
        raise HTTPException(404, detail=f"File not found: {path}")
    if not target.suffix == ".md":
        raise HTTPException(400, detail="Only .md files are accessible")
    return {"path": path, "content": target.read_text(), "exists": True}


class FileUpdate(BaseModel):
    content: str


@router.put("/{profile}/file")
def update_workspace_file(profile: str, path: str = Query(...), data: FileUpdate = ...):
    """Write a workspace file by relative path."""
    workspace = get_workspace_root(profile)
    if workspace is None:
        raise HTTPException(404, detail="Workspace not configured")
    target = _safe_path(workspace, path)
    if not target.suffix == ".md":
        raise HTTPException(400, detail="Only .md files are writable")
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(data.content)
    return {"saved": True, "path": path}


# ── Gateway health ────────────────────────────────────────────────────────────

def _hermes_gateway_state(profile: str) -> dict:
    state_path = get_hermes_state_path(profile)
    pid_path = get_hermes_pid_path(profile)
    result = {
        "running": False, "pid": None, "platforms": {},
        "gateway_state": "unknown", "source": "hermes",
    }
    if state_path and state_path.exists():
        try:
            data = json.loads(state_path.read_text())
            pid = data.get("pid")
            alive = False
            if pid:
                try:
                    os.kill(pid, 0)
                    alive = True
                except (ProcessLookupError, PermissionError):
                    pass
            result.update({
                "running": alive,
                "pid": pid if alive else None,
                "platforms": data.get("platforms", {}),
                "gateway_state": data.get("gateway_state", "unknown") if alive else "stopped",
                "_argv": data.get("argv"),
            })
            return result
        except Exception:
            pass
    if pid_path and pid_path.exists():
        try:
            data = json.loads(pid_path.read_text())
            pid = data.get("pid")
            if pid:
                try:
                    os.kill(pid, 0)
                    result.update({
                        "running": True, "pid": pid,
                        "gateway_state": "running", "_argv": data.get("argv"),
                    })
                except (ProcessLookupError, PermissionError):
                    pass
        except Exception:
            pass
    return result


def _generic_gateway_state() -> dict:
    if not MEMORIA_GATEWAY_URL:
        return {"running": False, "gateway_state": "not_configured", "platforms": {}}
    try:
        with urllib.request.urlopen(MEMORIA_GATEWAY_URL, timeout=3) as r:
            data = json.loads(r.read())
            return {
                "running": data.get("running", False),
                "gateway_state": "running" if data.get("running") else "stopped",
                "platforms": data.get("platforms", {}),
                "pid": data.get("pid"),
                "source": "url",
            }
    except Exception as e:
        return {
            "running": False, "gateway_state": "unreachable",
            "platforms": {}, "error": str(e), "source": "url",
        }


@router.get("/{profile}/gateway")
def gateway_health(profile: str):
    caps = get_capabilities()
    if not caps["gateway_health"]:
        raise HTTPException(404, detail="Gateway monitoring not configured.")
    state = _hermes_gateway_state(profile) if HERMES_MODE else _generic_gateway_state()
    state.pop("_argv", None)
    return state


@router.post("/{profile}/gateway/restart")
def gateway_restart(profile: str):
    if not HERMES_MODE:
        raise HTTPException(400, detail="Gateway restart is only available in Hermes mode.")
    state_path = get_hermes_state_path(profile)
    pid_path = get_hermes_pid_path(profile)
    argv = None
    for path in [state_path, pid_path]:
        if path and path.exists():
            try:
                data = json.loads(path.read_text())
                argv = data.get("argv")
                pid = data.get("pid")
                if pid:
                    try:
                        os.kill(pid, signal.SIGTERM)
                    except (ProcessLookupError, PermissionError):
                        pass
                break
            except Exception:
                pass
    cmd = list(argv) if argv else (
        ["hermes", "gateway", "run", "--replace"] if profile == "default"
        else ["hermes", "--profile", profile, "gateway", "run", "--replace"]
    )
    try:
        subprocess.Popen(cmd, stdout=subprocess.DEVNULL,
                         stderr=subprocess.DEVNULL, start_new_session=True)
        return {"restarted": True}
    except Exception as e:
        raise HTTPException(500, detail=f"Failed to restart gateway: {e}")
