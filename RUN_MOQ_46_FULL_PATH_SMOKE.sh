#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
exec bash "$ROOT/RUN_MOQ_45_FULL_PATH_SMOKE.sh" "$@"
