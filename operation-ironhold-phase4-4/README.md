# Operation Ironhold — Phase 4.4: native MoQ acceptance and snapshot hardening

**Status:** Source integration + locally tested JavaScript/Python harness. **Native Rust compilation and real MoQ/QUIC exchange have NOT been executed in this environment** (Cargo/rustc unavailable). No two-physical-machine gameplay claim, no Holochain admission, no native authoritative FPS simulation.

This builds on the supplied Phase 4.3 Ironhold game and Turbo Kart mesh source. The default Ironhold game remains available. The `transport=moq` path requires the real, separately compiled, authenticated native driver; there is no external WebSocket gameplay fallback.

## What's new

- `ironhold/multiplayer/net-snapshot.js` rounds only serialized snapshot floats to 0.001; the authoritative game simulation retains full precision. The original game now uses it to prepare co-op/PvP snapshots.
- `ironhold/network/moq/snapshot-budget.cjs` preflights zlib-compressed Latest packets with a conservative 1,000-byte limit, leaving 24 bytes of margin below the mesh's hard 1,024-byte limit. A too-large snapshot is dropped and counted by `oversizeSnapshots` instead of sending a fatal oversized packet to the Rust driver. Larger matches still need interest management/quantization of schemas; a permanently oversized snapshot stream will not work.
- `turbo-kart-overlay/` retains the draft-16 Rust MoQ/iroh driver and adds expiry enforcement while the process is running. It still uses **manual pinned private-LAN permits** only.
- `tests/moq_two_process.py` is a **real two-native-process** QUIC/MoQ loopback test. It generates distinct ephemeral 32-byte keys, obtains both iroh public endpoint IDs from the driver, supplies symmetric short-lived permits, and verifies the publisher/subscriber paths for client input, host snapshot, shot, confirmed hit, and receipts. It rejects JavaScript mock executables. **The test is ready to run, not yet passing against a built binary.**
- `scripts/build_and_test_on_linux.sh` installs the overlay into a clean extracted Turbo Kart workspace, runs Cargo tests/build and the native test for both modes. It refuses to overwrite an existing driver.
- JS snapshot budget tests, Python harness tests and Rust unit tests (Rust tests need Cargo to execute).

## Tests actually run here

- **109 JavaScript automated tests passed; 0 failed** (including 5 new snapshot budget tests). See `docs/js-test-results.log`.
- **4 Python unittest checks passed**, including rejection of a fake/non-ELF native driver.
- JavaScript syntax, Python syntax and Bash syntax checks completed.
- **Not run:** `cargo test`, `cargo build`, native QUIC handshake, rendered WebGL 2-player match, Holochain admission, physical Linux LAN.

## Run the real native acceptance test on Linux

Requirements: Linux, Rust/Cargo (network/cache access for pinned dependencies), Python 3, unmodified extracted `turbo-kart-main.zip` with `Cargo.lock`, plus this archive.

From the extracted Phase 4.4 directory:

```bash
bash scripts/build_and_test_on_linux.sh /absolute/path/to/turbo-kart-main
```

The script modifies **that selected local Turbo Kart checkout** by adding exactly one Cargo workspace member and keeping a backup of `Cargo.toml`. It doesn't touch DNAs, Holochain keystores or releases. Preserve the Cargo output when compilation fails. Cargo may need to update `Cargo.lock` for the new crate; review/diff that lockfile rather than silently repinning other dependencies.

Or install once and run manually:

```bash
python3 turbo-kart-overlay/INSTALL_DRIVER.py /absolute/path/to/turbo-kart-main --dry-run
python3 turbo-kart-overlay/INSTALL_DRIVER.py /absolute/path/to/turbo-kart-main
cd /absolute/path/to/turbo-kart-main
cargo test -p ironhold-moq-driver
cargo build --release -p ironhold-moq-driver
cd /path/to/phase4-4
python3 tests/moq_two_process.py --driver /absolute/path/to/turbo-kart-main/target/release/ironhold-moq-driver --index ironhold/index.html --mode coop
python3 tests/moq_two_process.py --driver /absolute/path/to/turbo-kart-main/target/release/ironhold-moq-driver --index ironhold/index.html --mode pvp
```

A PASS here demonstrates actual loopback QUIC/MoQ packet exchange between two processes. It **does not prove Internet connectivity, graphics rendering, correct combat mechanics, Holochain admission or a physical-device match**.

## After the native loopback test

1. Run the Phase 4.3 manual two-Linux-machine procedure (same pinned driver, distinct keys, peer Endpoint IDs and UDP ports). Record actual MoQ traffic, RTT/loss and failures. Keep it on a private LAN; never expose this manual-admission build as a production PvP service.
2. Run a two-computer co-op match, then PvP match with actual Ironhold browser instances and local sidecars. Verify movement, aim, hit confirmations, timer and winner agreement; capture logs and two player-side recordings.
3. Move Sector 7 world collision, advanced movement, firing and AI decisions into a native authoritative Rust process. Until then the *player-host browser* can still cheat.
4. Replace manual pinned identities with signed Holochain lobby admission and revocation. Do not treat the sample `uhCAk-ironhold-host` name as a real Holochain AgentPubKey.
5. Replace development-only URL bearer tokens and localhost WebSocket bridge with OS-protected local IPC before distributing to untrusted users.

## Key safety/performance constraints

The user's playbook separates control and realtime data planes. Holochain is not in the per-tick path. MoQ `Latest` objects max 1 KiB; reliable objects max 4 KiB (per the supplied Turbo Kart mesh). `moq-ietf-draft16` is incompatible with the project's older draft-14 transport without a reviewed migration. The native test uses private loopback only, direct UDP and independently authenticated Ed25519 endpoint IDs, **not** a simulated QUIC or Holochain session.

Known-good previous phase packages are left unchanged.
