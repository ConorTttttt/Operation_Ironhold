# Phase 4.2 — MoQ gameplay delivery hardening (2026-10-15)

**Status: game-side transport protocol and sidecar delivery implemented and tested; genuine MoQ/QUIC native driver NOT YET CONNECTED.**

This is a continuation of the Phase 4.1 build. It retains the complete game, original single-player mode, Phase 3.5 simulation, local two-tab tests and diagnostic LAN mode. No source was removed, no historical test reports were overwritten.

## Changes in this build

1. `network/moq/delivery.cjs`: session-scoped 128-bit random event IDs; bounded sender queue (64), ACK/receipt retries (300 ms, max seven attempts); receiver duplicate suppression (at most 1024 IDs, 30 s TTL); explicit retry-exhaustion error. The ACK means a live remote local-browser socket was handed the event, **not** that the host simulated it successfully.
2. `network/moq/contract.cjs`: incompatible **MoQ game envelope version 2** (`operation-ironhold/v2/...`). Adds a fifth track class: `<role>/receipts`. The original Ironhold gameplay message JSON (`network/game-wire.cjs`, protocol 1) is unchanged. Old MoQ native drivers for the v1 envelope MUST be rejected.
3. `network/moq/sidecar.cjs`: event-aware send/receive; all outbound packets carry the session ID; all inbound packets require matching authenticated session; receipt validation and dedup; failure on missing ACK; expanded metrics; rejects any JavaScript fixture as a production native driver. An explicit, SHA-256-pinned native executable remains mandatory.
4. `network/moq/delivery.test.cjs`: replay, scoped receipts, retransmission/timeout, queue bounds, latest-state separation and packet validation tests.
5. `network/moq/fixtures/receipt-driver.cjs`: **TEST-ONLY IPC fixture** for exercising a real child process, WebSocket upgrade, event submission, native stdin/stdout and receipt clearance. This fixture opens **NO QUIC socket** and must NEVER be used in production.
6. `network/moq/sidecar.test.cjs`: integrated event-to-receipt test with child process.

## Tests actually executed

```
node --test multiplayer/*.test.js tools/*.test.mjs network/*.test.cjs network/moq/*.test.cjs
```

**99 tests passed / 0 failed** (as run in this environment; test log in `PHASE_4_2_TEST_REPORT.txt`). Includes one real Node IPC subprocess exercising fake receipt data, **not genuine QUIC/MoQ**.

## Exact protocol v2 contract for the Rust driver

All messages are UTF-8 NDJSON over native stdin/stdout, <=16 KiB application message, with hard memory/time limits. The native process MUST only report `ready` after QUIC TLS identity and session admission checks.

Local sidecar -> native driver:

```json
{"kind":"publish","packet":{"version":2,"game":"operation-ironhold","room":"r1","mode":"pvp","role":"client","track":"operation-ironhold/v2/r1/pvp/client/events","payload":"{\"type\":\"shot\",...}","session_id":"<shared-authorized-session-id>","event_id":"<32-lowercase-hex>"}}
```

For input and snapshots: same shape, WITHOUT `event_id`, on `client/inputs` and `host/snapshots`. For reliable event ACKs, the receiver publishes on `<role>/receipts`:

```json
{"kind":"publish","packet":{"version":2,"game":"operation-ironhold","room":"r1","mode":"pvp","role":"host","track":"operation-ironhold/v2/r1/pvp/host/receipts","session_id":"<shared-authorized-session-id>","receipt_for":"<32-lowercase-hex>"}}
```

Native driver -> sidecar:

```json
{"kind":"ready","transport":"moq-ietf-draft14","role":"host","room":"r1","mode":"pvp","session_id":"<shared-authorized-session-id>","peer_verified":true,"admission_verified":true}
{"kind":"received","packet":{ "...": "<unmodified remote gameplay envelope or receipt>" },"session_id":"<shared-authorized-session-id>","peer_verified":true}
{"kind":"disconnected"}
```

`peer_verified` and `admission_verified` must reflect **actual cryptographic verification by native code**, never a flag taken from peer- or browser-supplied JSON. Session IDs must be agreed between the two endpoints and change on reconnect. The driver MUST enforce authenticated QUIC peer identity, message size bounds, track/role permission, session binding and bounded subscriptions. Game-critical event ACKs cannot be placed on a lossy/latest-only track without application-level retries and dedup (provided here). Receipts themselves are idempotent and can be sent without their own ACKs.

## What prevents declaring Phase 4 done

- No `holochain-moq` Rust source checkout is available in this environment (GitHub clone failed DNS lookup); Cargo and rustc are not installed here.
- No production Rust driver or executable has been written/built, and no genuine MoQ connection or QUIC data exchange was measured.
- `holochain-moq` publishes example publisher and subscriber processes, but Ironhold needs *both publish and subscribe* roles simultaneously and separate live-state/event/receipt streams.
- Holochain authorization for Ironhold remains unimplemented. For a *private LAN-only engineering test*, a peer-fingerprint-bound, short-lived **manual developer admission permit** is acceptable if explicitly segregated from production, but never call it Holochain admission.
- The browser-hosted game simulation is still editable. Anti-cheat authority must move into protected native code before production PvP.
- Two actual computers, direct-vs-relay routing, jitter, resync, disconnect, bandwidth and cross-network play remain untested.

## Next required source input

Supply a ZIP checkout of `https://github.com/tannerconor55/holochain-moq` at a pinned Git revision, OR run `cargo build/test` on a Linux host that can download that checkout and provide the compile logs. With the precise Rust APIs available, implement the driver in that repo instead of guessing at source signatures. The runnable game and v2 sidecar contract are provided here; do not connect a fake driver or claim live MoQ until full native and two-device tests pass.
