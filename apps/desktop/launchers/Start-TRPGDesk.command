#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
HOST_SCRIPT="$SCRIPT_DIR/desktop/local-host.mjs"
if [ ! -f "$HOST_SCRIPT" ]; then
  HOST_SCRIPT="$SCRIPT_DIR/../local-host.mjs"
fi

if ! command -v node >/dev/null 2>&1; then
  osascript -e 'display alert "TRPG Desk Desktop · 缺少 Node.js" message "请先安装 Node.js v20+ (https://nodejs.org/) 后再双击启动。" as warning' || true
  exit 1
fi

echo "[TRPG Desk Desktop v2.0.0] 正在启动本机独立巨型引擎..."
exec node "$HOST_SCRIPT" --host 127.0.0.1 --port 0 --open-browser "$@"
