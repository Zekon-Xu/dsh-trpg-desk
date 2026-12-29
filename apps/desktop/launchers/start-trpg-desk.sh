#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
HOST_SCRIPT="$SCRIPT_DIR/desktop/local-host.mjs"
if [ ! -f "$HOST_SCRIPT" ]; then
  HOST_SCRIPT="$SCRIPT_DIR/../local-host.mjs"
fi

if ! command -v node >/dev/null 2>&1; then
  echo "[TRPG Desk Desktop] Error: Node.js v20+ is required (https://nodejs.org/)." >&2
  exit 1
fi

echo "[TRPG Desk Desktop v2.2.0] Starting local embedded Mega-Engine..."
exec node "$HOST_SCRIPT" --host 127.0.0.1 --port 0 --open-browser "$@"
