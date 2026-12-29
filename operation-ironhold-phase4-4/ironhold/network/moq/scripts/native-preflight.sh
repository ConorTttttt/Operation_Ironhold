#!/usr/bin/env bash
# Phase 4.2 native prerequisite verification: never claims the missing driver is compiled.
set -euo pipefail
REPO="${1:-}"
if [[ -z "$REPO" || ! -d "$REPO/.git" || ! -f "$REPO/Cargo.lock" ]]; then
  echo 'ERROR: supply path to a checked-out holochain-moq repository (with Cargo.lock)' >&2
  exit 2
fi
if ! command -v cargo >/dev/null || ! command -v rustc >/dev/null; then
  echo 'ERROR: rustc and cargo required; install and verify on your trusted build machine' >&2
  exit 3
fi
printf 'Repository revision: '
git -C "$REPO" rev-parse HEAD
printf 'Repository uncommitted changes: '
if [[ -z "$(git -C "$REPO" status --porcelain)" ]]; then echo 'none'; else echo 'PRESENT — review before any build'; fi
rustc --version
cargo --version
cd "$REPO"
# Upstream authentic QUIC/TLS and MoQ regression tests, independent of Ironhold.
cargo test --locked -p holochain-moq-realtime --test identity_verification
cargo test --locked -p holochain-moq-realtime --test live_fanout -- --test-threads=1
echo 'Upstream QUIC/MoQ regression tests completed.'
echo 'IMPORTANT: This does NOT build an Ironhold native MoQ driver or verify Ironhold game traffic.'
