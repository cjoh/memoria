#!/bin/bash
# Memoria installer
# Usage: bash install.sh [options]
#
# Options:
#   --dir PATH        Install directory (default: ~/projects/memoria)
#   --port PORT       Port to run on (default: 3300)
#   --hermes          Enable Hermes mode
#   --hermes-home PATH  Hermes home directory (default: ~/.hermes)
#   --soul-file PATH  Path to agent soul/persona file (standalone mode)
#   --gateway-url URL Health endpoint URL for gateway monitoring (standalone mode)
#   --no-autostart    Skip auto-start service setup
#   --help            Show this message

set -e

# ── Defaults ──────────────────────────────────────────────────────────────────
INSTALL_DIR="${HOME}/projects/memoria"
PORT=3300
HERMES_MODE=false
HERMES_HOME="${HOME}/.hermes"
WORKSPACE=""
GATEWAY_URL=""
SETUP_AUTOSTART=true
OS="$(uname -s)"

# ── Parse args ────────────────────────────────────────────────────────────────
while [[ $# -gt 0 ]]; do
  case "$1" in
    --dir)          INSTALL_DIR="$2"; shift 2 ;;
    --port)         PORT="$2"; shift 2 ;;
    --hermes)       HERMES_MODE=true; shift ;;
    --hermes-home)  HERMES_HOME="$2"; shift 2 ;;
    --workspace)    WORKSPACE="$2"; shift 2 ;;
    --gateway-url)  GATEWAY_URL="$2"; shift 2 ;;
    --no-autostart) SETUP_AUTOSTART=false; shift ;;
    --help)
      sed -n '/^# Usage/,/^$/p' "$0"
      exit 0
      ;;
    *) echo "Unknown option: $1"; exit 1 ;;
  esac
done

# Auto-detect Hermes if not specified
if [[ "$HERMES_MODE" == "false" && -d "${HERMES_HOME}" ]]; then
  echo "→ Detected Hermes installation at ${HERMES_HOME}"
  HERMES_MODE=true
fi

# Auto-detect OpenClaw if no workspace set and not in Hermes mode
if [[ "$HERMES_MODE" == "false" && -z "$WORKSPACE" && -d "${HOME}/.openclaw" ]]; then
  echo "→ Detected OpenClaw at ~/.openclaw"
  WORKSPACE="${HOME}/.openclaw"
fi

# ── Helpers ───────────────────────────────────────────────────────────────────
info()    { echo "  ✓ $*"; }
step()    { echo; echo "▶ $*"; }
warning() { echo "  ⚠ $*"; }
die()     { echo; echo "✗ ERROR: $*"; exit 1; }

check_cmd() {
  command -v "$1" &>/dev/null || die "$1 is required but not found. Please install it and try again."
}

# ── Preflight ─────────────────────────────────────────────────────────────────
step "Checking prerequisites"
check_cmd git
check_cmd python3
check_cmd node
check_cmd npm

PYTHON_VERSION=$(python3 -c 'import sys; print(f"{sys.version_info.major}.{sys.version_info.minor}")')
NODE_VERSION=$(node --version | sed 's/v//' | cut -d. -f1)

[[ "${PYTHON_VERSION}" < "3.11" ]] && die "Python 3.11+ required (found ${PYTHON_VERSION})"
[[ "${NODE_VERSION}" -lt 18 ]] && die "Node 18+ required (found ${NODE_VERSION})"

info "Python ${PYTHON_VERSION}"
info "Node ${NODE_VERSION}"

# ── Clone or update ───────────────────────────────────────────────────────────
step "Setting up Memoria at ${INSTALL_DIR}"

if [[ -d "${INSTALL_DIR}/.git" ]]; then
  info "Existing installation found — pulling latest"
  cd "${INSTALL_DIR}"
  git pull --ff-only
else
  mkdir -p "$(dirname "${INSTALL_DIR}")"
  git clone https://github.com/cjoh/memoria "${INSTALL_DIR}"
  cd "${INSTALL_DIR}"
fi

# ── Backend ───────────────────────────────────────────────────────────────────
step "Installing Python dependencies"

if [[ ! -d "${INSTALL_DIR}/venv" ]]; then
  python3 -m venv "${INSTALL_DIR}/venv"
fi

source "${INSTALL_DIR}/venv/bin/activate"
pip install -q -r backend/requirements.txt
info "Backend dependencies installed"

# ── Frontend ──────────────────────────────────────────────────────────────────
step "Building frontend"

cd "${INSTALL_DIR}/frontend"
npm install --silent
npm run build --silent
info "Frontend built"

cd "${INSTALL_DIR}"

# ── Logs dir ──────────────────────────────────────────────────────────────────
mkdir -p "${INSTALL_DIR}/logs"

# ── Write .env ────────────────────────────────────────────────────────────────
step "Writing configuration"

ENV_FILE="${INSTALL_DIR}/.env"
{
  echo "MEMORIA_PORT=${PORT}"
  if [[ "${HERMES_MODE}" == "true" ]]; then
    echo "HERMES_MODE=true"
    echo "HERMES_HOME=${HERMES_HOME}"
  else
    echo "HERMES_MODE=false"
    [[ -n "${WORKSPACE}" ]]   && echo "MEMORIA_WORKSPACE=${WORKSPACE}"
    [[ -n "${GATEWAY_URL}" ]] && echo "MEMORIA_GATEWAY_URL=${GATEWAY_URL}"
  fi
} > "${ENV_FILE}"

info "Config written to ${ENV_FILE}"

# ── Auto-start ────────────────────────────────────────────────────────────────
if [[ "${SETUP_AUTOSTART}" == "true" ]]; then
  step "Setting up auto-start"

  if [[ "${OS}" == "Darwin" ]]; then
    # macOS: launchd
    PLIST_DIR="${HOME}/Library/LaunchAgents"
    PLIST_FILE="${PLIST_DIR}/ai.memoria.plist"
    mkdir -p "${PLIST_DIR}"

    HERMES_MODE_STR="false"
    [[ "${HERMES_MODE}" == "true" ]] && HERMES_MODE_STR="true"

    cat > "${PLIST_FILE}" << PLIST_EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>Label</key><string>ai.memoria</string>
    <key>ProgramArguments</key>
    <array>
        <string>/bin/bash</string>
        <string>${INSTALL_DIR}/start.sh</string>
        $([ "$HERMES_MODE" == "true" ] && echo "<string>--hermes</string>")
    </array>
    <key>EnvironmentVariables</key>
    <dict>
        <key>HERMES_MODE</key><string>${HERMES_MODE_STR}</string>
        <key>HERMES_HOME</key><string>${HERMES_HOME}</string>
        $([ -n "$WORKSPACE" ]   && echo "<key>MEMORIA_WORKSPACE</key><string>${WORKSPACE}</string>")
        $([ -n "$GATEWAY_URL" ] && echo "<key>MEMORIA_GATEWAY_URL</key><string>${GATEWAY_URL}</string>")
    </dict>
    <key>RunAtLoad</key><true/>
    <key>KeepAlive</key><true/>
    <key>StandardOutPath</key><string>${INSTALL_DIR}/logs/memoria.log</string>
    <key>StandardErrorPath</key><string>${INSTALL_DIR}/logs/memoria.error.log</string>
</dict>
</plist>
PLIST_EOF

    # Unload existing if present, then load
    launchctl unload "${PLIST_FILE}" 2>/dev/null || true
    launchctl load "${PLIST_FILE}"
    info "launchd service installed and started (ai.memoria)"

  elif [[ "${OS}" == "Linux" ]]; then
    # Linux: systemd user service
    SYSTEMD_DIR="${HOME}/.config/systemd/user"
    mkdir -p "${SYSTEMD_DIR}"
    SERVICE_FILE="${SYSTEMD_DIR}/memoria.service"

    ENV_LINE="Environment=HERMES_MODE=${HERMES_MODE}"
    ENV_LINE+=$'\n'"Environment=HERMES_HOME=${HERMES_HOME}"
    [[ -n "${SOUL_FILE}" ]]   && ENV_LINE+=$'\n'"Environment=MEMORIA_SOUL_FILE=${SOUL_FILE}"
    [[ -n "${GATEWAY_URL}" ]] && ENV_LINE+=$'\n'"Environment=MEMORIA_GATEWAY_URL=${GATEWAY_URL}"

    cat > "${SERVICE_FILE}" << SYSTEMD_EOF
[Unit]
Description=Memoria — AI agent wiki and knowledge base
After=network.target

[Service]
Type=simple
WorkingDirectory=${INSTALL_DIR}
ExecStart=${INSTALL_DIR}/start.sh
${ENV_LINE}
Restart=always
RestartSec=5

[Install]
WantedBy=default.target
SYSTEMD_EOF

    systemctl --user daemon-reload
    systemctl --user enable memoria
    systemctl --user start memoria
    info "systemd user service installed and started (memoria)"

  else
    warning "Unsupported OS for auto-start: ${OS}. Run './start.sh' manually."
    SETUP_AUTOSTART=false
  fi
fi

# ── Verify ────────────────────────────────────────────────────────────────────
step "Verifying installation"

sleep 2
HTTP_STATUS=$(curl -s -o /dev/null -w "%{http_code}" "http://localhost:${PORT}/api/health" 2>/dev/null || echo "000")

if [[ "${HTTP_STATUS}" == "200" ]]; then
  CAPS=$(curl -s "http://localhost:${PORT}/api/capabilities")
  info "Memoria is running on port ${PORT}"
  info "Capabilities: ${CAPS}"
else
  warning "Memoria doesn't appear to be responding yet (HTTP ${HTTP_STATUS})"
  warning "Check logs: ${INSTALL_DIR}/logs/memoria.error.log"
fi

# ── Done ──────────────────────────────────────────────────────────────────────
echo
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "  Memoria installed successfully"
echo "  URL:      http://localhost:${PORT}"
echo "  Mode:     $([ "${HERMES_MODE}" == "true" ] && echo "Hermes" || echo "Standalone")"
echo "  Data:     $([ "${HERMES_MODE}" == "true" ] && echo "${HERMES_HOME}/wiki" || echo "~/.memoria/wiki")"
if [[ "${SETUP_AUTOSTART}" == "true" ]]; then
  echo "  Service:  auto-starts on login"
fi
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo
