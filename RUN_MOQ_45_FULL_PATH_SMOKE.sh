#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
command -v python3 >/dev/null || { echo 'Python3 needed' >&2;exit 2; }
command -v node >/dev/null || { echo 'Node22 needed' >&2;exit 2; }
exec python3 "$ROOT/phase45/two_sidecar_smoke.py" --mode both
