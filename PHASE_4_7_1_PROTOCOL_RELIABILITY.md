# Operation Ironhold 4.7.1 — Multiplayer Protocol Reliability

**Build scope:** The first code delivery of the Phase 4.7 roadmap. This is a **protocol-reliability tranche**, not completion of native authority, prediction parity, reconnection, or all 4.7.1 acceptance gates.

## Implemented changes

1. **Ready/ACK loop:** READY carries a per-match revision; the host acknowledges that revision idempotently; the client stops its 700 ms READY retry when acknowledged. An ACK can no longer trigger an immediate READY response. HELLO still elicits the host's authoritative match identity.
2. **Match epochs and stale traffic:** Host-issued `(matchId, matchRevision)` binds each new match. The host rejects wrong-match gameplay inputs. Both browser and Node-sidecar reset freshness only after a versioned authority ACK, not when an arbitrary incoming input/snapshot advertises a different match. Stale old-match inputs and snapshots are discarded; a large old input sequence cannot poison a new match. Host epoch is kept in browser sessionStorage across page refreshes in the same tab.
3. **Durable brief input actions:** New bounded `jumpPress` and `reloadPress` counters ride on successive client input packets. The authoritative JS motor latches a new counter until its next simulation step, then consumes it once. This protects a short press when a newer `Latest` movement packet supersedes the original. Ordinary jump-held behaviour remains available for mantling.
4. **Input ACK means simulated:** Host snapshots now advertise `lastConsumedSeq.p2`, rather than the last received client input. Client's existing bounded movement replay uses that ACK. **This is still not full authoritative-state rollback/parity.**
5. **Tick-domain adjustment:** Client uses a host-tick offset from each canonical snapshot when presenting reload timing, rather than comparing an unrelated prediction tick zero with a long-running host clock.
6. **Client ping:** Client responds to pong and reports a locally sampled/filtered RTT. It is **not a validated input-to-photon latency measurement**.
7. **Updated smoke-test payloads:** The real-sidecar acceptance harness now supplies required `matchRevision` on ACKs and snapshots. `RUN_MOQ_47_FULL_PATH_SMOKE.sh` wraps the existing co-op/PvP native full-path test; it still requires a compiled Rust driver.

## What remains open

- **Transport-lane subscription barrier:** The native process still reports authenticated `ready` before there is a formally validated end-to-end Latest subscription barrier. The existing repeated Latest stream helps recover startup loss; full subscription readiness/driver handshake is not yet fixed here.
- **All-lanes lost/delayed actions:** This patch preserves jump/reload edge revisions through input replacement/loss when newer input arrives. It does not prove recovery if the sender stops transmitting immediately after a lost press, or provide per-action application receipts; extend to explicit action acknowledgment/expiry.
- **Native authoritative 60 Hz simulation:** The host JS simulation still depends on browser `requestAnimationFrame` and tab throttling. Moving collision, movement, AI and combat into Rust is Phase 4.7.3.
- **Exact client reconciliation:** The Phase 4.6 bounded movement replay still lacks complete parity around collision and weapon state; Phase 4.7.2 will close this gap.
- **Complete connection lifecycle:** User-facing retry/rejoin/reconnect, pointer lock and transport error-state flows remain incomplete. Native session expiry still applies.
- **Holochain admission / Internet relay:** Manual-pinned development LAN admission remains. No distributed trust improvement claimed.
- **Browser gameplay and two physical PCs:** These have not been playtested in this environment. Real QUIC/iroh was previously demonstrated on the older source, not on this modified build.

## Tests completed for this build

- `bash RUN_GAME_REGRESSION_TESTS.sh`: **139 JavaScript + 5 Python passed** (Node v22.16, in the packaging environment).
- Source-level HTML JavaScript extraction checked with `node --check`.
- New regression tests include: no ACK/READY feedback; epoch gating; old-match input rejection; last *consumed* input ACK; jump and reload pulses superseded before one host step; wire input-counter bounds; revision-checked READY and ACK.
- **Not executed here:** `cargo test`, Rust binary build, real native QUIC/iroh MoQ full-path smoke, WebGL/browser multiplayer, physical LAN, WAN, or production performance.

## Install / run on Ubuntu or Debian

1. Extract this **entire** ZIP into a fresh folder. Both players must use the **same 4.7.1 files**; do not mix 4.6 and 4.7.1.
2. Keep or build the native binary `turbo-kart-main/target/release/ironhold-moq-driver` using the existing `RUN_NATIVE_MOQ_LOOPBACK_LINUX.sh` procedure if it is not already available. This ZIP contains Rust source, not a compiled ELF.
3. Run `bash RUN_GAME_REGRESSION_TESTS.sh`.
4. **Generate new sessions** for the new index.html SHA-256; old 4.6 session configs will be refused by design. Two sessions have a maximum 120-minute lifetime. For two windows on **one Linux PC**:

```bash
cd ~/Downloads/Ironhold-TurboKart-4.7.1
python3 phase45/session_setup.py host --dir "$HOME/ironhold471-host" --ip 127.0.0.1 --bind-ip 127.0.0.1 --port 47443 --room ironhold471 --mode coop --minutes 120
python3 phase45/session_setup.py client --dir "$HOME/ironhold471-client" --session "$HOME/ironhold471-host/session.json" --ip 127.0.0.1 --bind-ip 127.0.0.1 --port 47444
python3 phase45/session_setup.py finish --dir "$HOME/ironhold471-host" --peer-offer "$HOME/ironhold471-client/client.offer.json"
python3 phase45/session_setup.py finish --dir "$HOME/ironhold471-client" --peer-offer "$HOME/ironhold471-host/host.offer.json"
```

Create those directories only if they do **not** already exist. To retry after expiry, choose different directory names rather than deleting/overwriting private identity files.

Open **two terminals** from that package directory:

```bash
# Terminal A
bash RUN_MOQ_47.sh "$HOME/ironhold471-host" 8123 9564

# Terminal B
bash RUN_MOQ_47.sh "$HOME/ironhold471-client" 8124 9565
```

Open the *different* browser URLs printed by the host and client terminals. Do not share URLs containing `moqToken`, private directories or local credentials.

For two actual PCs, configure each peer's **LAN IPv4 address** in `--ip` rather than 127.0.0.1 and choose the correct bind address. Verify firewall/UDP reachability. Manual pinned admission is private testing only.

## Suggested manual acceptance checks

- Co-op and PvP: both players READY once; no runaway feedback stream or misleading state, including duplicate READY events.
- Very quick jump and reload taps while moving; verify host takes the action once. Try holding Space for mantling and rapid tap/release.
- Complete a match; rematch 10+ times with both processes running. Ensure no frozen client despite input sequence reset.
- Load host while client moves; monitor F8 snapshot age, corrections and host tick. Background the host window and *record* expected limitation; this is not fixed by this milestone.
- Disconnect a sidecar, test honest degraded UI, and document recoverability rather than assuming an automatic rejoin.
- Full sidecar acceptance: `bash RUN_MOQ_47_FULL_PATH_SMOKE.sh` after the native driver builds.

## Roadmap after this delivery

**4.7.1 remaining:** Native subscription barrier; application-receipted action delivery; coordinated reconnect/rejoin UX; rigorous lifecycle checks.  
**4.7.2:** Exact tick-consumed commands, comprehensive deterministic state replay and visual correction smoothing.  
**4.7.3:** Native 60 Hz canonical simulation for players, collision, combat, AI and match clock.  
**4.7.4:** Physical two-device co-op/PvP; simulated jitter/loss; host tab stalls; latency and GPU/CPU measurements; reconnect/rematch acceptance.
