# Memoria

A local-first wiki and knowledge base for AI agents.

Memoria gives your agent a persistent, searchable, human-readable memory — organized as typed artifacts (notes, decisions, people, procedures) with a clean web UI for browsing, editing, and managing what your agent knows.

All data is stored as plain markdown files on disk. No database required.

---

## Install via your agent

The fastest way to install Memoria is to paste this prompt directly into your AI agent:

---

> **Paste this into your agent:**
>
> ```
> Please install Memoria — a local wiki and knowledge base for AI agents.
>
> Repo: https://github.com/cjoh/memoria
>
> Steps:
> 1. Check prerequisites: Python 3.11+, Node 18+, git. Tell me if any are missing.
> 2. Run the installer:
>    bash <(curl -fsSL https://raw.githubusercontent.com/cjoh/memoria/main/install.sh)
>    If ~/.hermes exists on this machine, add --hermes to the command.
> 3. Verify it's running at http://localhost:3300
> 4. Tell me the URL and what features are enabled.
>
> If anything fails, show me the error and suggest a fix.
> ```

---

That's it. The installer handles Python venv, frontend build, and auto-start service setup on macOS (launchd) and Linux (systemd).

---

## What it does

- **Wiki** — structured artifact library (notes, decisions, people, procedures, diagrams) with full-text search and type filtering
- **Briefings** — dated session log, one entry per agent run or event
- **Secrets** — manage agent environment variables through the UI
- **Soul editor** *(optional)* — edit your agent's persona/config file in the browser
- **Gateway health** *(optional)* — live status of your agent's messaging gateway with one-click restart

---

## Manual install

```bash
git clone https://github.com/cjoh/memoria
cd memoria
bash install.sh
```

**With Hermes:**
```bash
bash install.sh --hermes
```

**All options:**
```
--dir PATH        Install directory (default: ~/projects/memoria)
--port PORT       Port to run on (default: 3300)
--hermes          Enable Hermes mode (auto-detected if ~/.hermes exists)
--hermes-home     Hermes home directory (default: ~/.hermes)
--soul-file PATH  Path to agent persona file — enables Soul tab
--gateway-url URL Health endpoint for gateway monitoring — enables Gateway panel
--no-autostart    Skip auto-start service setup
```

---

## Configuration

Copy `.env.example` to `.env` and edit. All variables are optional — Memoria works out of the box with no config.

| Variable | Default | Description |
|---|---|---|
| `MEMORIA_PORT` | `3300` | Port to listen on |
| `MEMORIA_DATA_DIR` | `~/.memoria` | Where wiki data is stored |
| `MEMORIA_SOUL_FILE` | *(unset)* | Path to agent persona file — enables Soul tab |
| `MEMORIA_GATEWAY_URL` | *(unset)* | Health endpoint URL — enables gateway panel |
| `HERMES_MODE` | `false` | Enable Hermes integration (see below) |
| `HERMES_HOME` | `~/.hermes` | Hermes home directory |

---

## Hermes mode

If you're running [Hermes](https://github.com/heffrey78/hermes), the installer auto-detects it. Or set explicitly:

```bash
HERMES_MODE=true ./start.sh
```

Hermes mode enables:
- Automatic profile discovery from `~/.hermes/profiles/`
- Per-profile soul file editing (`SOUL.md`)
- Native gateway health monitoring (reads Hermes state files)
- One-click gateway restart from the UI

---

## Data storage

**Standalone mode** — data lives in `~/.memoria/`:
```
~/.memoria/
  wiki/
    notes/       decisions/    people/
    procedures/  briefings/    diagrams/
    audio/       presentations/
  profiles/<name>/wiki/
  secrets.env
```

**Hermes mode** — data lives alongside your Hermes installation:
```
~/.hermes/
  wiki/           ← default profile
  profiles/
    <name>/wiki/  ← additional profiles
```

---

## MCP Server

Memoria ships a native MCP server so any MCP-compatible agent gets `memoria_search`, `memoria_write`, and workspace tools as first-class native tools — no HTTP approval, no subprocess wrapping.

### Tools

| Tool | Description |
|---|---|
| `search` | Full-text search across all artifacts |
| `list_artifacts` | List artifacts, optionally filtered by type |
| `get_artifact` | Read a specific artifact by ID |
| `write` | Create a new artifact |
| `update` | Update an existing artifact |
| `delete` | Delete an artifact |
| `workspace_files` | List all .md files in the agent workspace |
| `workspace_read` | Read any workspace markdown file |
| `workspace_write` | Write any workspace markdown file |
| `list_profiles` | List available profiles |

### Hermes

Add to `~/.hermes/config.yaml`:

```yaml
mcp_servers:
  memoria:
    command: "/path/to/memoria/venv/bin/python"
    args: ["/path/to/memoria/backend/mcp_server.py"]
    env:
      HERMES_MODE: "true"
```

Restart Hermes. Tools appear as `mcp_memoria_search`, `mcp_memoria_write`, etc.

### Claude Desktop

Add to `~/Library/Application Support/Claude/claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "memoria": {
      "command": "/path/to/memoria/venv/bin/python",
      "args": ["/path/to/memoria/backend/mcp_server.py"],
      "env": {
        "MEMORIA_WORKSPACE": "/path/to/your/agent/home"
      }
    }
  }
}
```

### OpenClaw

```json
{
  "mcpServers": {
    "memoria": {
      "command": "/path/to/memoria/venv/bin/python",
      "args": ["/path/to/memoria/backend/mcp_server.py"],
      "env": {
        "MEMORIA_WORKSPACE": "~/.openclaw"
      }
    }
  }
}
```

---

## Agent integration (direct API)

To write to Memoria from your agent's code:

```python
import urllib.request, json

def memoria_write(profile, type_, title, content, tags=None):
    data = json.dumps({
        "type": type_, "title": title,
        "content": content, "tags": tags or [],
    }).encode()
    req = urllib.request.Request(
        f"http://localhost:3300/api/artifacts/{profile}",
        data=data, headers={"Content-Type": "application/json"}
    )
    with urllib.request.urlopen(req) as r:
        return json.loads(r.read())

def memoria_search(profile, query):
    import urllib.parse
    q = urllib.parse.quote(query)
    with urllib.request.urlopen(
        f"http://localhost:3300/api/artifacts/{profile}/search?q={q}"
    ) as r:
        return json.loads(r.read())
```

---

## Gateway health endpoint

To use the gateway monitoring panel without Hermes, expose a health endpoint from your agent:

```json
{
  "running": true,
  "platforms": {
    "telegram": { "state": "connected" }
  }
}
```

Then set `MEMORIA_GATEWAY_URL=http://localhost:8080/health`.

---

## Artifact format

All artifacts are plain markdown with YAML frontmatter — readable and portable:

```markdown
---
id: abc123
type: note
title: My Note
tags: [recovery, coachscale]
created: 2026-04-06T10:00:00
updated: 2026-04-06T10:00:00
profile: default
---

Content goes here.
```

---

## License

MIT — see [LICENSE](LICENSE).
