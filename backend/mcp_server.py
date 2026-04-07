#!/usr/bin/env python3
"""
Memoria MCP Server

Exposes Memoria's artifact library and workspace file browser as MCP tools.
Runs as a stdio subprocess — compatible with Hermes, Claude Desktop, and any
MCP-capable agent.

All reads go directly to the filesystem (fast, no HTTP, no approval needed).
All writes go directly to the filesystem too — no Memoria web server required.

Usage (stdio):
  python3 mcp_server.py

Config for Hermes (~/.hermes/config.yaml):
  mcp_servers:
    memoria:
      command: "/path/to/venv/bin/python"
      args: ["/path/to/memoria/backend/mcp_server.py"]
      env:
        HERMES_MODE: "true"          # auto-detected if ~/.hermes exists
        HERMES_HOME: "~/.hermes"     # optional override

Config for Claude Desktop:
  {
    "mcpServers": {
      "memoria": {
        "command": "/path/to/venv/bin/python",
        "args": ["/path/to/memoria/backend/mcp_server.py"],
        "env": { "MEMORIA_WORKSPACE": "/path/to/agent/home" }
      }
    }
  }
"""

import sys, os

# Ensure backend/ is on the path so we can import config and storage helpers
sys.path.insert(0, os.path.dirname(__file__))

import uuid, re, json
import frontmatter
from datetime import datetime
from pathlib import Path
from mcp.server.fastmcp import FastMCP

from config import (
    HERMES_MODE,
    get_profiles,
    get_wiki_root,
    get_workspace_root,
    WORKSPACE_SKIP_DIRS,
)

mcp = FastMCP(
    name="memoria",
    instructions=(
        "Memoria gives you access to a persistent, structured knowledge base. "
        "Use search to recall facts before asking the user to repeat themselves. "
        "Use write to save anything worth remembering. "
        "Use workspace tools to read and edit agent configuration files."
    ),
)

# ── Helpers ───────────────────────────────────────────────────────────────────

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
    return re.sub(r"[^a-z0-9]+", "-", title.lower()).strip("-")[:60]


def _load_artifact(path: Path, profile: str) -> dict | None:
    try:
        post = frontmatter.load(str(path))
        meta = post.metadata
        dir_name = path.parent.name
        inferred_type = next((k for k, v in TYPE_TO_DIR.items() if v == dir_name), "note")
        return {
            "id": meta.get("id", path.stem),
            "type": meta.get("type", inferred_type),
            "title": meta.get("title", path.stem),
            "tags": meta.get("tags", []),
            "created": str(meta.get("created", "")),
            "updated": str(meta.get("updated", "")),
            "profile": profile,
            "content": post.content,
            "filename": str(path),
        }
    except Exception:
        return None


def _all_artifacts(profile: str, type_filter: str | None = None) -> list[dict]:
    try:
        root = get_wiki_root(profile)
    except ValueError:
        return []
    dirs = [TYPE_TO_DIR[type_filter]] if type_filter and type_filter in TYPE_TO_DIR else list(TYPE_TO_DIR.values())
    results = []
    for d in dirs:
        folder = root / d
        if not folder.exists():
            continue
        for f in sorted(folder.glob("*.md"), key=lambda x: x.stat().st_mtime, reverse=True):
            a = _load_artifact(f, profile)
            if a:
                results.append(a)
    return results


def _resolve_profile(profile: str) -> str:
    profiles = get_profiles()
    if profile not in profiles:
        available = ", ".join(profiles.keys())
        raise ValueError(f"Unknown profile '{profile}'. Available: {available}")
    return profile


# ── Artifact tools ────────────────────────────────────────────────────────────

@mcp.tool()
def search(query: str, profile: str = "default", limit: int = 10) -> str:
    """
    Search Memoria artifacts by keyword. Searches title, content, and tags.
    Use this at the start of any conversation to recall relevant context.

    Args:
        query:   Search keywords (e.g. "tripp medicaid florida")
        profile: Profile to search (default: "default")
        limit:   Max results to return (default: 10)
    """
    _resolve_profile(profile)
    q = query.lower()
    terms = q.split()
    results = []

    for a in _all_artifacts(profile):
        score = 0
        title_lower = a["title"].lower()
        content_lower = a["content"].lower()
        tags_lower = " ".join(a["tags"]).lower()

        for term in terms:
            if term in title_lower:
                score += 3
            if term in tags_lower:
                score += 2
            if term in content_lower:
                score += 1

        if score > 0:
            results.append((score, a))

    results.sort(key=lambda x: -x[0])
    top = [a for _, a in results[:limit]]

    if not top:
        return f"No artifacts found matching '{query}' in profile '{profile}'."

    lines = [f"Found {len(top)} artifact(s) matching '{query}':\n"]
    for a in top:
        tags = ", ".join(a["tags"]) if a["tags"] else "no tags"
        lines.append(f"[{a['id'][:8]}] {a['type'].upper()}: {a['title']}")
        lines.append(f"  Tags: {tags} | Updated: {a['updated'][:10]}")
        lines.append(f"  {a['content'][:200].strip()}{'...' if len(a['content']) > 200 else ''}")
        lines.append("")
    return "\n".join(lines)


@mcp.tool()
def list_artifacts(profile: str = "default", type: str = None) -> str:
    """
    List artifacts in Memoria, optionally filtered by type.

    Args:
        profile: Profile to list (default: "default")
        type:    Filter by type: note, decision, person, procedure, briefing,
                 diagram, audio, presentation. Omit for all.
    """
    _resolve_profile(profile)
    artifacts = _all_artifacts(profile, type)
    if not artifacts:
        label = f"type '{type}'" if type else "any type"
        return f"No artifacts found for profile '{profile}' with {label}."

    lines = [f"{len(artifacts)} artifact(s) in '{profile}'" + (f" [{type}]" if type else "") + ":\n"]
    for a in artifacts:
        tags = ", ".join(a["tags"]) if a["tags"] else ""
        lines.append(f"[{a['id'][:8]}] {a['type']}: {a['title']}" + (f" [{tags}]" if tags else ""))
    return "\n".join(lines)


@mcp.tool()
def get_artifact(artifact_id: str, profile: str = "default") -> str:
    """
    Get the full content of a specific artifact by ID.

    Args:
        artifact_id: Artifact ID or ID prefix (first 8 chars)
        profile:     Profile to search in (default: "default")
    """
    _resolve_profile(profile)
    for a in _all_artifacts(profile):
        if a["id"].startswith(artifact_id) or a["id"] == artifact_id:
            return json.dumps(a, indent=2, default=str)
    return f"Artifact '{artifact_id}' not found in profile '{profile}'."


@mcp.tool()
def write(
    title: str,
    content: str,
    type: str = "note",
    tags: list[str] = None,
    profile: str = "default",
) -> str:
    """
    Write a new artifact to Memoria. Use for decisions, people, notes,
    procedures, and anything worth remembering across sessions.

    Args:
        title:   Artifact title (descriptive, e.g. "Clay's Florida Relocation Decision")
        content: Markdown content
        type:    Artifact type: note, decision, person, procedure, briefing,
                 diagram, audio, presentation (default: note)
        tags:    List of lowercase tags (e.g. ["clay", "florida", "relocation"])
        profile: Profile to write to (default: "default")
    """
    _resolve_profile(profile)
    if type not in TYPE_TO_DIR:
        return f"Unknown type '{type}'. Valid: {', '.join(TYPE_TO_DIR.keys())}"

    tags = tags or []
    artifact_id = str(uuid.uuid4())
    now = datetime.utcnow()

    root = get_wiki_root(profile)
    folder = root / TYPE_TO_DIR[type]
    folder.mkdir(parents=True, exist_ok=True)
    filename = folder / f"{slugify(title)}-{artifact_id[:8]}.md"

    post = frontmatter.Post(content, **{
        "id": artifact_id,
        "type": type,
        "title": title,
        "created": now.isoformat(),
        "updated": now.isoformat(),
        "tags": tags,
        "profile": profile,
    })
    filename.write_text(frontmatter.dumps(post))

    return f"Written: [{artifact_id[:8]}] {type}: {title}"


@mcp.tool()
def update(
    artifact_id: str,
    content: str = None,
    title: str = None,
    tags: list[str] = None,
    profile: str = "default",
) -> str:
    """
    Update an existing artifact by ID. Provide only the fields to change.

    Args:
        artifact_id: Artifact ID or prefix
        content:     New markdown content (optional)
        title:       New title (optional)
        tags:        New tags list (optional)
        profile:     Profile (default: "default")
    """
    _resolve_profile(profile)
    artifact = next(
        (a for a in _all_artifacts(profile) if a["id"].startswith(artifact_id)),
        None
    )
    if not artifact:
        return f"Artifact '{artifact_id}' not found in profile '{profile}'."

    post = frontmatter.load(artifact["filename"])
    if title is not None:
        post.metadata["title"] = title
    if content is not None:
        post.content = content
    if tags is not None:
        post.metadata["tags"] = tags
    post.metadata["updated"] = datetime.utcnow().isoformat()

    Path(artifact["filename"]).write_text(frontmatter.dumps(post))
    return f"Updated: [{artifact_id[:8]}] {post.metadata.get('title')}"


@mcp.tool()
def delete(artifact_id: str, profile: str = "default") -> str:
    """
    Delete an artifact by ID.

    Args:
        artifact_id: Artifact ID or prefix
        profile:     Profile (default: "default")
    """
    _resolve_profile(profile)
    artifact = next(
        (a for a in _all_artifacts(profile) if a["id"].startswith(artifact_id)),
        None
    )
    if not artifact:
        return f"Artifact '{artifact_id}' not found."
    Path(artifact["filename"]).unlink()
    return f"Deleted: {artifact['title']}"


# ── Workspace tools ───────────────────────────────────────────────────────────

@mcp.tool()
def workspace_files(profile: str = "default") -> str:
    """
    List all markdown files in the agent workspace for this profile.
    In Hermes mode, the workspace is ~/.hermes (or the profile directory).
    Set MEMORIA_WORKSPACE to point at any agent directory (e.g. ~/.openclaw).

    Args:
        profile: Profile to list workspace for (default: "default")
    """
    workspace = get_workspace_root(profile)
    if workspace is None or not workspace.exists():
        return "No workspace configured. Set MEMORIA_WORKSPACE or HERMES_MODE=true."

    files = []
    for entry in sorted(workspace.rglob("*.md")):
        parts = entry.relative_to(workspace).parts
        skip = any(p.startswith(".") or p in WORKSPACE_SKIP_DIRS for p in parts)
        if not skip:
            files.append(str(entry.relative_to(workspace)))

    if not files:
        return f"No .md files found in workspace: {workspace}"

    return f"Workspace: {workspace}\n{len(files)} files:\n" + "\n".join(files[:100])


@mcp.tool()
def workspace_read(path: str, profile: str = "default") -> str:
    """
    Read a markdown file from the agent workspace by relative path.
    Use to read SOUL.md, IDENTITY.md, memory logs, or any agent config file.

    Args:
        path:    Relative path within the workspace (e.g. "SOUL.md", "memory/2026-04-06.md")
        profile: Profile (default: "default")
    """
    workspace = get_workspace_root(profile)
    if workspace is None:
        return "No workspace configured."

    target = (workspace / path).resolve()
    if not str(target).startswith(str(workspace.resolve())):
        return "Error: path is outside workspace."
    if not target.exists():
        return f"File not found: {path}"
    if target.suffix != ".md":
        return "Only .md files are readable."

    return target.read_text()


@mcp.tool()
def workspace_write(path: str, content: str, profile: str = "default") -> str:
    """
    Write or update a markdown file in the agent workspace.
    Use to edit SOUL.md, IDENTITY.md, or other agent config files.

    Args:
        path:    Relative path within the workspace (e.g. "SOUL.md")
        content: Full file content to write
        profile: Profile (default: "default")
    """
    workspace = get_workspace_root(profile)
    if workspace is None:
        return "No workspace configured."

    target = (workspace / path).resolve()
    if not str(target).startswith(str(workspace.resolve())):
        return "Error: path is outside workspace."
    if target.suffix != ".md":
        return "Only .md files are writable."

    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(content)
    return f"Written: {path}"


# ── Profiles tool ─────────────────────────────────────────────────────────────

@mcp.tool()
def list_profiles() -> str:
    """List all available Memoria profiles."""
    profiles = get_profiles()
    lines = [f"{len(profiles)} profile(s):"]
    for name, path in profiles.items():
        lines.append(f"  {name}: {path}")
    return "\n".join(lines)


# ── Entry point ───────────────────────────────────────────────────────────────

if __name__ == "__main__":
    mcp.run(transport="stdio")
