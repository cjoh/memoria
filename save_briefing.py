#!/usr/bin/env python3
"""
Helper script: saves a briefing to Memoria wiki.
Usage: echo "briefing content" | python3 save_briefing.py [profile]
Or:    python3 save_briefing.py [profile] < briefing.md
"""
import sys
import json
import urllib.request
from datetime import datetime

profile = sys.argv[1] if len(sys.argv) > 1 else "default"
content = sys.stdin.read().strip()
if not content:
    sys.exit(0)

now = datetime.now()
title = f"Briefing — {now.strftime('%B %-d, %Y %-I:%M %p')}"

data = json.dumps({
    "type": "briefing",
    "title": title,
    "content": content,
    "tags": ["briefing", "auto"],
}).encode()

req = urllib.request.Request(
    f"http://localhost:3300/api/artifacts/{profile}",
    data=data,
    headers={"Content-Type": "application/json"}
)

try:
    with urllib.request.urlopen(req) as r:
        result = json.loads(r.read())
        print(f"Saved briefing: {result['id']}", file=sys.stderr)
except Exception as e:
    print(f"Failed to save briefing to Memoria: {e}", file=sys.stderr)
