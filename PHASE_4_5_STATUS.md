# Ironhold Phase 4.5 Engineering Status

Date: 2026-10-15.

## Implemented in this archive

- Same browser game + co-op/PvP authoritative-in-browser prototype as prior phase.
- Real iroh/MoQT draft-16 Rust driver source from working Phase 4.4.3 patched Turbo Kart project.
- Local loopback-only native MoQ Node sidecar, with explicit sidecar-port override for local two-process same-PC testing; zero ephemeral port remains available only to test fixtures.
- One-command launcher per player, bound local HTTP only and explicitly selecting `transport=moq`.
- Independent Ed25519 endpoint keys generated locally; role, session, game content hash, expiry, peer ID and UDP address pinned out-of-band through exchanged public offers.
- Browser displays MoQ transport failure/disconnect status instead of silently changing transport.
- Added no-referrer page metadata to reduce leakage of development-only IPC token in URL.
- Two-sidecar integration harness designed to send real game protocol inputs, snapshots, shots and confirmation messages through actual native MoQ connections via Node IPC gateways.
- Complete LAN / same-machine launch instructions.

## Tests run IN THIS ENVIRONMENT

- `RUN_GAME_REGRESSION_TESTS.sh`: 115 JS, 5 Python passed.
- `python3 -m unittest discover -s phase45/tests -v`: 4 passed.
- JavaScript syntax `node --check`: passed.
- Python syntax `py_compile`: passed.
- Bash script `bash -n`: passed.
- Original native QUIC/MoQ driver compilation, new two-sidecar native tests, WebGL gameplay, physical two-device tests: NOT run here (Cargo/Rust not installed).

## Prior user-provided evidence

The user successfully compiled the Phase 4.4.3 Rust driver and ran the two-native-process MoQ loopback smoke for co-op and PvP, including Latest and ReliableOrdered traffic. This supports underlying transport readiness; it does **not** prove Phase 4.5 browser/native coupling, physical-LAN reachability, Holochain membership, or native-host simulation integrity.

## Security and release blockers

- Manual peer pinned offer is not Holochain; requires trustworthy out-of-band exchange.
- Browser JS still runs host simulation; no trustworthy ranked PvP anti-cheat.
- Browser URL contains a local token, inappropriate for release.
- No NAT traversal or relay in this DirectOnly setup.
- No full WebGL two-player walkthrough or two physical devices verified for Phase 4.5.
- Node local IPC WebSocket is *only* on the player device; no direct inter-computer WebSocket gameplay transport.
