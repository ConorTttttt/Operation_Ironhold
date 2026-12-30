#!/usr/bin/env bash
# Builds Ironhold.exe (Windows) and Ironhold-linux, both on Linux. See README.md.
# usage: launcher/build.sh [output folder]
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
OUT="$(mkdir -p "${1:-$ROOT/dist}" && cd "${1:-$ROOT/dist}" && pwd)"
WORK="${IRONHOLD_WORK:-$(mktemp -d)}"; mkdir -p "$WORK"
for c in cargo node npm curl osslsigncode x86_64-w64-mingw32-gcc; do command -v $c >/dev/null || { echo "Missing: $c (see launcher/README.md)" >&2; exit 2; }; done

# The driver is built in a copy, so the repository stays as it is.
[[ -d "$WORK/src" ]] || { cp -r "$ROOT/turbo-kart-main" "$WORK/src"; python3 "$ROOT/operation-ironhold-phase4-4/turbo-kart-overlay/INSTALL_DRIVER.py" "$WORK/src"; }
rustup target add x86_64-pc-windows-gnu
export CC_x86_64_pc_windows_gnu=x86_64-w64-mingw32-gcc CARGO_TARGET_X86_64_PC_WINDOWS_GNU_LINKER=x86_64-w64-mingw32-gcc CARGO_PROFILE_RELEASE_STRIP=symbols CARGO_TARGET_DIR="$WORK/target"
(cd "$WORK/src" && cargo build --release -p ironhold-moq-driver --target x86_64-pc-windows-gnu --target x86_64-unknown-linux-gnu)

V="$(node --version)"
cd "$WORK"
curl -fsSL "https://nodejs.org/dist/$V/SHASUMS256.txt" -o SHASUMS256.txt
curl -fsSL "https://nodejs.org/dist/$V/node-$V-linux-x64.tar.xz" -o "node-$V-linux-x64.tar.xz"
mkdir -p win-x64 && curl -fsSL "https://nodejs.org/dist/$V/win-x64/node.exe" -o win-x64/node.exe
grep -E "  (win-x64/node.exe|node-$V-linux-x64.tar.xz)$" SHASUMS256.txt | sha256sum -c -
tar -xOf "node-$V-linux-x64.tar.xz" "node-$V-linux-x64/bin/node" > node-linux
[[ -f package.json ]] || npm init -y >/dev/null
npm install --no-audit --no-fund postject@1.0.0-alpha.6 three@0.128.0
export POSTJECT_DIR="$WORK"
THREE="$WORK/node_modules/three/build/three.min.js"
node "$ROOT/launcher/build.mjs" win "$WORK/target/x86_64-pc-windows-gnu/release/ironhold-moq-driver.exe" win-x64/node.exe "$THREE" "$OUT/Ironhold.exe"
node "$ROOT/launcher/build.mjs" linux "$WORK/target/x86_64-unknown-linux-gnu/release/ironhold-moq-driver" node-linux "$THREE" "$OUT/Ironhold-linux"
