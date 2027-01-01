#!/usr/bin/env bash
# Builds the zomes and packs them. Needs `hc` 0.7.2, from HC or the PATH.
set -euo pipefail
cd "$(dirname "$0")"
hc="${HC:-hc}"

# Players only meet when their DNA is the same to the byte, so the folders of
# the PC that built it must not end up in it.
cargo_home="${CARGO_HOME:-$HOME/.cargo}"
cargo build --release --locked --target wasm32-unknown-unknown \
  --config "target.wasm32-unknown-unknown.rustflags=['--remap-path-prefix=$PWD=/ironhold','--remap-path-prefix=$cargo_home=/cargo']"

"$hc" dna pack records -o records/ironhold_records.dna
"$hc" dna pack records/forge -o records/forge/forge.dna
"$hc" app pack records -o records/ironhold_records.happ
"$hc" dna pack play -o play/ironhold_play.dna
"$hc" app pack play -o play/ironhold_play.happ
"$hc" dna hash records/ironhold_records.dna
