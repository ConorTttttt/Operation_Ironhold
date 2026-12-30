#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
GAME="$ROOT/operation-ironhold-phase4-4/ironhold"
P4="$ROOT/operation-ironhold-phase4-4"

command -v node >/dev/null || { echo 'ERROR: Node.js 22+ is required to run these tests.' >&2; exit 2; }
command -v python3 >/dev/null || { echo 'ERROR: Install Python3 for the test harness.' >&2; exit 2; }
command -v timeout >/dev/null || { echo 'ERROR: GNU timeout (coreutils) is needed to bound test execution.' >&2; exit 2; }

# Node 18 / older Node 20 builds do not expose the global WebSocket API.
# The LAN tests previously opened a test server BEFORE constructing WebSocket,
# so a missing WebSocket left a server handle alive and `node --test` hung.
if ! node -e 'const major=Number(process.versions.node.split(".")[0]); if(major<22 || typeof globalThis.WebSocket!=="function") process.exit(1)'; then
  echo "ERROR: This test suite requires Node.js 22+ with built-in WebSocket (found $(node --version))." >&2
  echo 'To install with nvm: nvm install 22 && nvm use 22' >&2
  echo 'If nvm is not loaded: source "$HOME/.nvm/nvm.sh" first.' >&2
  exit 2
fi

# Some ZIP extractors strip Linux executable bits on child fixtures.
chmod u+x "$GAME"/network/moq/fixtures/*.cjs

run_with_limit() {
  local label="$1"; shift
  echo "==> $label"
  local status=0
  timeout --kill-after=5s 120s "$@" || status=$?
  if [[ $status -eq 124 || $status -eq 137 ]]; then
    echo "ERROR: $label timed out. A test may have leaked a socket or child process." >&2
    echo 'Run individual tests with: cd operation-ironhold-phase4-4/ironhold && node --test network/lan-gateway.test.cjs' >&2
  elif [[ $status -ne 0 ]]; then
    echo "ERROR: $label failed with exit code $status." >&2
  fi
  return "$status"
}

(cd "$GAME" && run_with_limit 'Ironhold JavaScript regression suite (up to 120 seconds)' \
  node --test multiplayer/*.test.js tools/*.test.mjs hub/*.test.mjs network/*.test.cjs network/moq/*.test.cjs)
(cd "$P4" && run_with_limit 'Ironhold Python regression suite (up to 120 seconds)' \
  python3 -m unittest discover -s tests -p 'test_*.py' -v)

echo 'PASS: Both regression suites completed and exited cleanly.'
