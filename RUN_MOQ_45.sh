#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
if [[ $# -lt 1 ]];then
  echo "Usage: bash RUN_MOQ_45.sh /absolute/path/to/private-session-directory [http-port] [sidecar-port]" >&2
  exit 2
fi
command -v node >/dev/null || { echo 'Node.js 22 required' >&2;exit 2; }
command -v python3 >/dev/null || { echo 'Python3 required' >&2;exit 2; }
exec python3 "$ROOT/phase45/run.py" --config-dir "$1" --http-port "${2:-8123}" --sidecar-port "${3:-9564}"
