#!/bin/bash
# Memoria — start the backend server
# Usage: ./start.sh [--port 3300] [--hermes]

set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
VENV="$SCRIPT_DIR/venv"
PORT="${MEMORIA_PORT:-3300}"

# Activate virtualenv if present, otherwise expect system Python
if [ -f "$VENV/bin/activate" ]; then
  source "$VENV/bin/activate"
fi

# Parse flags
while [[ $# -gt 0 ]]; do
  case "$1" in
    --port) PORT="$2"; shift 2 ;;
    --hermes) export HERMES_MODE=true; shift ;;
    *) echo "Unknown option: $1"; exit 1 ;;
  esac
done

echo "Starting Memoria on port $PORT (HERMES_MODE=${HERMES_MODE:-false})"

exec uvicorn backend.main:app \
  --host 0.0.0.0 \
  --port "$PORT" \
  --app-dir "$SCRIPT_DIR"
