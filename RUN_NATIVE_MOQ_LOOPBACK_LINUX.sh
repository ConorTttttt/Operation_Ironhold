#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
TK="$ROOT/turbo-kart-main"
P4="$ROOT/operation-ironhold-phase4-4"
command -v cargo >/dev/null || { echo 'Cargo/Rust is required (see START_HERE.md). No mock substitution.' >&2; exit 2; }
command -v python3 >/dev/null || { echo 'Python3 is required.' >&2; exit 2; }
[[ -f "$TK/Cargo.lock" && -f "$TK/crates/mesh-iroh/src/lib.rs" ]] || { echo 'Turbo Kart source tree missing.' >&2; exit 2; }
if [[ ! -d "$TK/apps/ironhold-moq-driver" ]]; then
  echo 'Installing Ironhold Rust driver source into the extracted Turbo Kart workspace...'
  python3 "$P4/turbo-kart-overlay/INSTALL_DRIVER.py" "$TK" --dry-run
  python3 "$P4/turbo-kart-overlay/INSTALL_DRIVER.py" "$TK"
else
  SRC="$P4/turbo-kart-overlay/apps/ironhold-moq-driver/src/main.rs"
  INSTALLED="$TK/apps/ironhold-moq-driver/src/main.rs"
  if ! cmp -s "$SRC" "$INSTALLED"; then
    echo 'A different Rust driver is already installed in this workspace.' >&2
    echo 'Refusing to silently build stale source or overwrite local changes.' >&2
    echo "Review changes, back up, then explicitly copy: cp '$SRC' '$INSTALLED'" >&2
    exit 2
  fi
  echo 'Matching Ironhold Rust driver source is already installed.'
fi
(
  cd "$TK"
  cargo test -p ironhold-moq-driver
  cargo build --release -p ironhold-moq-driver
)
DRIVER="$TK/target/release/ironhold-moq-driver"
python3 "$P4/tests/moq_two_process.py" --driver "$DRIVER" --index "$P4/ironhold/index.html" --mode coop --report "$P4/docs/native-coop-test-results.json"
python3 "$P4/tests/moq_two_process.py" --driver "$DRIVER" --index "$P4/ironhold/index.html" --mode pvp --report "$P4/docs/native-pvp-test-results.json"
echo 'All real native MoQ loopback tests passed (if this line is reached). Physical two-device gameplay is not thereby proven.'
