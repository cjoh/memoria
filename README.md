# Memoria

A local-first wiki and knowledge base for AI agents.

Memoria gives your agent a persistent, searchable, human-readable memory — organized as typed artifacts (notes, decisions, people, procedures) with a clean web UI for browsing, editing, and managing what your agent knows.

---

## What it does

- **Wiki** — structured artifact library with full-text search and type filtering
- **Briefings** — dated log entries, one per session or event
- **Secrets** — manage agent environment variables through the UI
- **Soul editor** — edit your agent's persona/config file directly in the browser
- **Gateway health** — live status of your agent's messaging gateway with one-click restart

All data is stored as plain markdown files on disk. No database required. Easy to inspect, back up, and version control separately.

---

## Quick start

**Requirements:** Python 3.11+, Node 18+

```bash
git clone https://github.com/cjoh/memoria
cd memoria

# Backend
python3 -m venv venv
source venv/bin/activate
pip install -e .

# Frontend
cd frontend
npm install
npm run build
cd ..

# Run
./start.sh
```

Open http://localhost:3300

---

## Configuration

Copy `.env.example` to `.env` and edit as needed. All variables are optional.

| Variable | Default | Description |
|---|---|---|
| `MEMORIA_PORT` | `3300` | Port to listen on |
| `MEMORIA_DATA_DIR` | `~/.memoria` | Where wiki data is stored |
| `MEMORIA_SOUL_FILE` | _(unset)_ | Path to agent persona file (enables Soul tab) |
| `MEMORIA_GATEWAY_URL` | _(unset)_ | Health endpoint URL for gateway monitoring |
| `HERMES_MODE` | `false` | Enable Hermes-specific features (see below) |
| `HERMES_HOME` | `~/.hermes` | Hermes home directory |

---

## Hermes mode

If you're running [Hermes](https://github.com/heffrey78/hermes), set `HERMES_MODE=true`:

```bash
HERMES_MODE=true ./start.sh
```

Hermes mode enables:
- Automatic profile discovery from `~/.hermes/profiles/`
- Per-profile soul file editing (`SOUL.md`)
- Native gateway health monitoring and restart (reads Hermes state files directly)

---

## Data storage

In standalone mode, data lives in `~/.memoria/`:

```
~/.memoria/
  wiki/
    notes/
    decisions/
    people/
    procedures/
    briefings/
    diagrams/
    audio/
    presentations/
  profiles/
    <name>/wiki/    ← additional profiles
  secrets.env
```

In Hermes mode, data lives alongside your Hermes installation in `~/.hermes/wiki/`.

---

## Adding profiles

Create a directory under `~/.memoria/profiles/<name>/wiki/` — it will appear in the profile switcher automatically on next load.

---

## Gateway health endpoint

If you're not using Hermes but want the gateway monitoring panel, expose a health endpoint from your agent that returns:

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

Artifacts are stored as markdown files with YAML frontmatter:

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
