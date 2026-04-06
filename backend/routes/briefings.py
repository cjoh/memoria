from fastapi import APIRouter
from config import get_wiki_root, ensure_wiki_dirs
from pathlib import Path
import frontmatter
import re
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
        try:
            post = frontmatter.load(str(f))
            results.append({
                "filename": f.name,
                "stem": f.stem,
                "title": post.metadata.get("title", f.stem),
                "created": post.metadata.get("created"),
                "content": post.content,
            })
        except Exception:
            continue
    return results

@router.get("/{profile}/recent")
def recent_briefings(profile: str, limit: int = 10):
    """Return the N most recent briefing entries."""
    ensure_wiki_dirs(profile)
    folder = get_wiki_root(profile) / "briefings"
    results = []
    files = sorted(folder.glob("*.md"), key=lambda x: x.stat().st_mtime, reverse=True)
    for f in files[:limit]:
        try:
            post = frontmatter.load(str(f))
            results.append({
                "filename": f.name,
                "stem": f.stem,
                "title": post.metadata.get("title", f.stem),
                "created": post.metadata.get("created"),
                "content": post.content[:500],  # preview
            })
        except Exception:
            continue
    return results
