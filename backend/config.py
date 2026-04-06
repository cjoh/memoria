"""
Memoria configuration.

Mode is controlled by environment variables:

  HERMES_MODE=true        Enable Hermes-specific features (soul editor, gateway health,
                          profile discovery from ~/.hermes/profiles/).
                          Defaults to false.

  HERMES_HOME             Path to Hermes home directory.
                          Only used when HERMES_MODE=true.
                          Defaults to ~/.hermes.

  MEMORIA_DATA_DIR        Root directory for Memoria data in standalone mode.
                          Only used when HERMES_MODE=false.
                          Defaults to ~/.memoria.

  MEMORIA_SOUL_FILE       Path to the agent config/soul file to expose in the editor.
                          In Hermes mode this is auto-resolved per profile.
                          In standalone mode, set this to any markdown file you want
                          editable from the UI (e.g. /path/to/SOUL.md).
                          Defaults to empty (soul editor disabled in standalone mode).

  MEMORIA_GATEWAY_URL     URL of a JSON health endpoint for your agent's gateway.
                          In Hermes mode this is read from Hermes state files directly.
                          In standalone mode, if set, the UI polls this URL and shows
                          the gateway status panel.
                          Expected response: { "running": bool, "platforms": {...} }
                          Defaults to empty (gateway panel disabled in standalone mode).

  MEMORIA_PORT            Port to listen on. Defaults to 3300.
"""

import os
from pathlib import Path

# ── Mode ────────────────────────────────────────────────────────────────────

HERMES_MODE: bool = os.environ.get("HERMES_MODE", "false").lower() in ("1", "true", "yes")

# ── Hermes-specific paths (only relevant when HERMES_MODE=true) ──────────────

HERMES_HOME = Path(os.environ.get("HERMES_HOME", Path.home() / ".hermes"))
HERMES_PROFILES_ROOT = HERMES_HOME / "profiles"

# ── Standalone paths (only relevant when HERMES_MODE=false) ──────────────────

MEMORIA_DATA_DIR = Path(os.environ.get("MEMORIA_DATA_DIR", Path.home() / ".memoria"))

# ── Shared optional config ────────────────────────────────────────────────────

MEMORIA_SOUL_FILE: str = os.environ.get("MEMORIA_SOUL_FILE", "")
MEMORIA_GATEWAY_URL: str = os.environ.get("MEMORIA_GATEWAY_URL", "")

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
    """Return path to the .env / secrets file for a profile."""
    if HERMES_MODE:
        if profile == "default":
            return HERMES_HOME / ".env"
        return HERMES_PROFILES_ROOT / profile / ".env"
    else:
        if profile == "default":
            return MEMORIA_DATA_DIR / "secrets.env"
        return MEMORIA_DATA_DIR / "profiles" / profile / "secrets.env"


def get_soul_path(profile: str) -> Path | None:
    """
    Return the path to the soul/agent-config file for a profile, or None if
    the soul editor is not configured for this deployment.
    """
    if HERMES_MODE:
        if profile == "default":
            return HERMES_HOME / "SOUL.md"
        return HERMES_PROFILES_ROOT / profile / "SOUL.md"
    elif MEMORIA_SOUL_FILE:
        return Path(MEMORIA_SOUL_FILE)
    return None


def get_hermes_state_path(profile: str) -> Path | None:
    """Return path to Hermes gateway state JSON, or None if not in Hermes mode."""
    if not HERMES_MODE:
        return None
    if profile == "default":
        return HERMES_HOME / "gateway_state.json"
    return HERMES_PROFILES_ROOT / profile / "gateway_state.json"


def get_hermes_pid_path(profile: str) -> Path | None:
    """Return path to Hermes gateway PID file, or None if not in Hermes mode."""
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
    """Return a dict describing which features are available in this deployment."""
    return {
        "hermes_mode": HERMES_MODE,
        "soul_editor": HERMES_MODE or bool(MEMORIA_SOUL_FILE),
        "gateway_health": HERMES_MODE or bool(MEMORIA_GATEWAY_URL),
        "gateway_health_url": MEMORIA_GATEWAY_URL if not HERMES_MODE else None,
        "version": "0.2.0",
    }
