#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT/operation-ironhold-phase4-4/ironhold"
echo "Single-player Ironhold: open http://127.0.0.1:8123/index.html"
echo 'MoQ multiplayer is NOT automatically started by this command.'
exec python3 -m http.server 8123 --bind 127.0.0.1
