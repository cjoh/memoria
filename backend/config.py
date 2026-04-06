"""
Memoria configuration.

Environment variables:

  HERMES_MODE=true        Enable Hermes-specific features (profile discovery,
                          gateway health via state files). Defaults to false.
                          Auto-detected if HERMES_HOME exists on disk.

  HERMES_HOME             Path to Hermes home directory.
                          Defaults to ~/.hermes.

  MEMORIA_DATA_DIR        Root directory for Memoria data in standalone mode.
                          Defaults to ~/.memoria.

  MEMORIA_WORKSPACE       Path to agent workspace to expose in the Files browser.
                          Memoria will discover all .md files here recursively.
                          In Hermes mode this is auto-set per profile.
                          Examples:
                            MEMORIA_WORKSPACE=~/.openclaw
                            MEMORIA_WORKSPACE=~/my-agent

  MEMORIA_GATEWAY_URL     URL of a JSON health endpoint for your agent gateway.
                          In Hermes mode this is read from Hermes state files.
                          Expected: { "running": bool, "platforms": { ... } }

  MEMORIA_PORT            Port to listen on. Defaults to 3300.
"""

import os
from pathlib import Path

# ── Paths ─────────────────────────────────────────────────────────────────────

HERMES_HOME = Path(os.environ.get("HERMES_HOME", Path.home() / ".hermes"))
HERMES_PROFILES_ROOT = HERMES_HOME / "profiles"
MEMORIA_DATA_DIR = Path(os.environ.get("MEMORIA_DATA_DIR", Path.home() / ".memoria"))

# ── Mode ──────────────────────────────────────────────────────────────────────
# Explicit env var, or auto-detect if HERMES_HOME exists
_hermes_env = os.environ.get("HERMES_MODE", "").lower()
if _hermes_env in ("1", "true", "yes"):
    HERMES_MODE = True
elif _hermes_env in ("0", "false", "no"):
    HERMES_MODE = False
else:
    HERMES_MODE = HERMES_HOME.exists()

# ── Optional config ───────────────────────────────────────────────────────────
MEMORIA_WORKSPACE: str = os.environ.get("MEMORIA_WORKSPACE", "")
MEMORIA_GATEWAY_URL: str = os.environ.get("MEMORIA_GATEWAY_URL", "")

# Directories to never walk when discovering workspace files
WORKSPACE_SKIP_DIRS = {
    "wiki", "profiles", "venv", "node_modules", ".git",
    "__pycache__", "logs", "sandboxes", "dist", "build",
    "cron", "sessions", "cache", "tmp", "temp",
}

ARTIFACT_DIRS = [
    "notes", "briefings", "decisions", "people",
    "procedures", "diagrams", "audio", "presentations"
]


# ── Profile resolution ────────────────────────────────────────────────────────

def get_profiles() -> dict[str, Path]:
    """Return mapping of profile name → wiki root directory."""
    if HERMES_MODE:
        profiles: dict[str, Path] = {"default": HERMES_HOME / "wiki"}
        if HERMES_PROFILES_ROOT.exists():
            for p in sorted(HERMES_PROFILES_ROOT.iterdir()):
                if p.is_dir() and not p.name.startswith("."):
                    profiles[p.name] = p / "wiki"
        return profiles
    else:
        profiles = {"default": MEMORIA_DATA_DIR / "wiki"}
        profiles_root = MEMORIA_DATA_DIR / "profiles"
        if profiles_root.exists():
            for p in sorted(profiles_root.iterdir()):
                if p.is_dir() and not p.name.startswith("."):
                    profiles[p.name] = p / "wiki"
        return profiles


def get_wiki_root(profile: str) -> Path:
    profiles = get_profiles()
    if profile not in profiles:
        raise ValueError(f"Unknown profile: {profile!r}")
    root = profiles[profile]
    root.mkdir(parents=True, exist_ok=True)
    return root


def get_env_path(profile: str) -> Path:
    if HERMES_MODE:
        if profile == "default":
            return HERMES_HOME / ".env"
        return HERMES_PROFILES_ROOT / profile / ".env"
    else:
        if profile == "default":
            return MEMORIA_DATA_DIR / "secrets.env"
        return MEMORIA_DATA_DIR / "profiles" / profile / "secrets.env"


def get_workspace_root(profile: str) -> Path | None:
    """
    Return the workspace root for a profile — the directory Memoria will
    crawl for markdown files to expose in the Files browser.

    In Hermes mode: auto-resolved per profile.
    In standalone mode: MEMORIA_WORKSPACE env var, or None if not set.
    """
    if HERMES_MODE:
        if profile == "default":
            return HERMES_HOME
        path = HERMES_PROFILES_ROOT / profile
        return path if path.exists() else None
    elif MEMORIA_WORKSPACE:
        return Path(MEMORIA_WORKSPACE).expanduser()
    return None


def get_hermes_state_path(profile: str) -> Path | None:
    if not HERMES_MODE:
        return None
    if profile == "default":
        return HERMES_HOME / "gateway_state.json"
    return HERMES_PROFILES_ROOT / profile / "gateway_state.json"


def get_hermes_pid_path(profile: str) -> Path | None:
    if not HERMES_MODE:
        return None
    if profile == "default":
        return HERMES_HOME / "gateway.pid"
    return HERMES_PROFILES_ROOT / profile / "gateway.pid"


def ensure_wiki_dirs(profile: str):
    root = get_wiki_root(profile)
    for d in ARTIFACT_DIRS:
        (root / d).mkdir(exist_ok=True)


def get_capabilities() -> dict:
    return {
        "hermes_mode": HERMES_MODE,
        "workspace": True,  # always available when workspace root is resolvable
        "gateway_health": HERMES_MODE or bool(MEMORIA_GATEWAY_URL),
        "gateway_health_url": MEMORIA_GATEWAY_URL if not HERMES_MODE else None,
        "version": "0.3.0",
    }
