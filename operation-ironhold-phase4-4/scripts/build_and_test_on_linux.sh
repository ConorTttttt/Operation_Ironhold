#!/usr/bin/env bash
# Real Phase 4.4 compile + two native process MoQ/QUIC smoke test.
# Run only on a Linux developer workstation with Rust, Cargo and Python3.
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
WORKSPACE="${1:-}"
if [[ -z "$WORKSPACE" ]]; then
  echo "Usage: $0 /absolute/path/to/unmodified/turbo-kart-main" >&2
  exit 2
fi
WORKSPACE="$(realpath "$WORKSPACE")"
command -v cargo >/dev/null || { echo 'Rust/Cargo is required; no fake driver fallback.' >&2; exit 2; }
command -v python3 >/dev/null || { echo 'Python3 is required.' >&2; exit 2; }
if [[ ! -f "$WORKSPACE/Cargo.lock" || ! -e "$WORKSPACE/crates/mesh-iroh/src/lib.rs" ]]; then
  echo 'Supplied path is not the expected Turbo Kart workspace.' >&2; exit 2
fi
if [[ -d "$WORKSPACE/apps/ironhold-moq-driver" ]]; then
  echo 'Driver already installed. Reuse the existing crate and run Cargo manually; refusing overwrite.' >&2
  exit 2
fi
python3 "$ROOT/turbo-kart-overlay/INSTALL_DRIVER.py" "$WORKSPACE" --dry-run
python3 "$ROOT/turbo-kart-overlay/INSTALL_DRIVER.py" "$WORKSPACE"
(
  cd "$WORKSPACE"
  cargo test -p ironhold-moq-driver
  cargo build --release -p ironhold-moq-driver
)
DRIVER="$WORKSPACE/target/release/ironhold-moq-driver"
python3 "$ROOT/tests/moq_two_process.py" --driver "$DRIVER" --index "$ROOT/ironhold/index.html" --mode coop --report "$ROOT/docs/native-coop-test-results.json"
python3 "$ROOT/tests/moq_two_process.py" --driver "$DRIVER" --index "$ROOT/ironhold/index.html" --mode pvp --report "$ROOT/docs/native-pvp-test-results.json"
echo 'Real MoQ two-process tests completed. Two physical computers and full browser gameplay remain untested.'
