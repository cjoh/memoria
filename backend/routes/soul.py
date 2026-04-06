"""
Soul editor and gateway health routes.

These features are optional and controlled by config:
  - Soul editor: available when HERMES_MODE=true or MEMORIA_SOUL_FILE is set
  - Gateway health: available when HERMES_MODE=true or MEMORIA_GATEWAY_URL is set
"""

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from pathlib import Path
import json, os, signal, subprocess, sys
import urllib.request

from config import (
    HERMES_MODE,
    MEMORIA_GATEWAY_URL,
    get_soul_path,
    get_hermes_state_path,
    get_hermes_pid_path,
    get_capabilities,
)

router = APIRouter()


# ── Capabilities ─────────────────────────────────────────────────────────────

@router.get("/capabilities")
def capabilities():
    """Expose which features are enabled in this deployment."""
    return get_capabilities()


# ── Soul editor ───────────────────────────────────────────────────────────────

class SoulUpdate(BaseModel):
    content: str


@router.get("/{profile}/soul")
def get_soul(profile: str):
    path = get_soul_path(profile)
    if path is None:
        raise HTTPException(
            status_code=404,
            detail="Soul editor not configured. Set HERMES_MODE=true or MEMORIA_SOUL_FILE."
        )
    if not path.exists():
        return {"content": "", "exists": False, "path": str(path)}
    return {"content": path.read_text(), "exists": True, "path": str(path)}


@router.put("/{profile}/soul")
def update_soul(profile: str, data: SoulUpdate):
    path = get_soul_path(profile)
    if path is None:
        raise HTTPException(
            status_code=404,
            detail="Soul editor not configured. Set HERMES_MODE=true or MEMORIA_SOUL_FILE."
        )
    if not path.parent.exists():
        raise HTTPException(404, detail=f"Profile directory not found: {path.parent}")
    path.write_text(data.content)
    return {"saved": True, "path": str(path)}


# ── Gateway health ────────────────────────────────────────────────────────────

def _hermes_gateway_state(profile: str) -> dict:
    """Read gateway state from Hermes state files."""
    state_path = get_hermes_state_path(profile)
    pid_path = get_hermes_pid_path(profile)

    result = {
        "running": False,
        "pid": None,
        "platforms": {},
        "gateway_state": "unknown",
        "source": "hermes",
    }

    # Try rich state file first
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

    # Fall back to pid file
    if pid_path and pid_path.exists():
        try:
            data = json.loads(pid_path.read_text())
            pid = data.get("pid")
            if pid:
                try:
                    os.kill(pid, 0)
                    result.update({
                        "running": True,
                        "pid": pid,
                        "gateway_state": "running",
                        "_argv": data.get("argv"),
                    })
                except (ProcessLookupError, PermissionError):
                    pass
        except Exception:
            pass

    return result


def _generic_gateway_state() -> dict:
    """Poll a generic health URL for gateway status."""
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
            "running": False,
            "gateway_state": "unreachable",
            "platforms": {},
            "error": str(e),
            "source": "url",
        }


@router.get("/{profile}/gateway")
def gateway_health(profile: str):
    caps = get_capabilities()
    if not caps["gateway_health"]:
        raise HTTPException(
            status_code=404,
            detail="Gateway monitoring not configured. Set HERMES_MODE=true or MEMORIA_GATEWAY_URL."
        )
    if HERMES_MODE:
        state = _hermes_gateway_state(profile)
    else:
        state = _generic_gateway_state()
    # Don't expose internal argv to the client
    state.pop("_argv", None)
    return state


@router.post("/{profile}/gateway/restart")
def gateway_restart(profile: str):
    if not HERMES_MODE:
        raise HTTPException(
            status_code=400,
            detail="Gateway restart is only available in Hermes mode."
        )

    # Read current state to get argv for restart
    state_path = get_hermes_state_path(profile)
    pid_path = get_hermes_pid_path(profile)
    argv = None

    if state_path and state_path.exists():
        try:
            data = json.loads(state_path.read_text())
            argv = data.get("argv")
            pid = data.get("pid")
            if pid:
                try:
                    os.kill(pid, signal.SIGTERM)
                except (ProcessLookupError, PermissionError):
                    pass
        except Exception:
            pass
    elif pid_path and pid_path.exists():
        try:
            data = json.loads(pid_path.read_text())
            argv = data.get("argv")
            pid = data.get("pid")
            if pid:
                try:
                    os.kill(pid, signal.SIGTERM)
                except (ProcessLookupError, PermissionError):
                    pass
        except Exception:
            pass

    # Build restart command
    if argv:
        cmd = list(argv)
    elif profile == "default":
        cmd = ["hermes", "gateway", "run", "--replace"]
    else:
        cmd = ["hermes", "--profile", profile, "gateway", "run", "--replace"]

    try:
        subprocess.Popen(
            cmd,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            start_new_session=True,
        )
        return {"restarted": True}
    except Exception as e:
        raise HTTPException(500, detail=f"Failed to restart gateway: {e}")
