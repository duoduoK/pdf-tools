#!/usr/bin/env bash
# 起本地静态服务（端口固定 8770，8765 上曾有僵死进程）
set -e
cd "$(dirname "$0")/.."
PORT="${1:-8770}"
echo "PDF 工具集 → http://localhost:${PORT}/"
python3 -m http.server "$PORT" --bind 127.0.0.1
