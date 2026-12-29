# Phase 4.4 gates (15 October 2026)

| Gate | Result | Evidence |
|---|---|---|
| Snapshot transport quantization in real Ironhold | Implemented | `ironhold/index.html`, `ironhold/multiplayer/net-snapshot.js` |
| Latest-track 1,024 B overflow prevention | Implemented | `snapshot-budget.cjs`, `sidecar.cjs`, 5 node tests |
| Existing gameplay regression tests | 109 pass | `js-test-results.log` |
| Native loopback harness setup and packet generation | 4 Python unit tests pass | `tests/test_moq_two_process.py` |
| Native admission expiry enforced at runtime | Rust source updated | `turbo-kart-overlay/.../main.rs`; **not compiled** |
| Cargo compile against pinned Turbo Kart workspace | Not run: compiler unavailable | Linux script supplied |
| Two native processes through real draft-16 MoQ/QUIC | Not run: compiled executable unavailable | Test harness supplied; not a pass |
| Two Linux computers running full gameplay over MoQ | Not run | Manual LAN test required |
| Authoritative native FPS simulation | Incomplete | Browser host still authoritative |
| Production Holochain agent admission | Incomplete | Manual short-lived LAN roster only |
| Ranked PvP anti-cheat | Incomplete | Untrusted player-host security boundary |

The loopback test creates independent ephemeral endpoint keys and runs two separate real Rust native driver processes. It verifies input, snapshot, shot, confirmation and receipt messages over distinct MoQ tracks when the compiled driver is supplied. Running the Python *unit tests* is not equivalent to running that native loopback test.

Unaddressed: full Sector 7 game-state snapshot budget under highly varied live gameplay; map-content fingerprint distribution; packet-loss tests; consistency of wall penetration and rewind with Rust colliders; mobile and Windows IPC; native game authority; in-game authenticated admission and actual device recordings.
