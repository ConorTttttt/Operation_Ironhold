# Ironhold over MoQ — integration status

> **Not yet playable over MoQ.** This package adds the browser transport selector,
> game-specific MoQ track/envelope contract and a fail-closed **native sidecar IPC**.
> It does NOT contain a working Rust MoQ driver. The `fixtures/mock-driver.cjs`
> process is an IPC-only test fixture; **it never opens a QUIC socket**.
>
## High-level design

```
Ironhold renderer (unchanged game commands and events)
    |  loopback WebSocket ONLY (local IPC; no inter-machine WS)
Ironhold local Node IPC sidecar
    |  bounded newline JSON over stdin / stdout
Native Rust MoQ driver (TO BE IMPLEMENTED against pinned holochain-moq)
    |  authenticated QUIC + MoQT draft-14 PUBLISH / SUBSCRIBE
Remote Rust MoQ driver (host/client)
    |  reverse chain
Remote Ironhold renderer
```

WebSocket remains inside a *single player's computer* for browser/native IPC.
Player-to-player gameplay traffic must use QUIC/MoQ, not a remote WebSocket relay.
The same game code still supports `transport=ws` for the earlier diagnostic and
`BroadcastChannel` for the two-tab test. `transport=moq` NEVER silently downgrades.

## Message contract

The native driver accepts **newline-delimited JSON** on stdin:

```
{"kind":"publish","packet":{...sealed envelope...}}
```

The native driver writes to stdout:

```
{"kind":"ready","transport":"moq-ietf-draft14", "room":"r1", "mode":"coop", "role":"host", "session_id":"opaque-session-id", "peer_verified":true, "admission_verified":true}
{"kind":"received","packet":{...sealed remote envelope...}, "session_id":"opaque-session-id", "peer_verified":true}
{"kind":"disconnected"}
```

**Never emit `ready` until both transport identity and session admission have
actually been cryptographically checked.** No browser-provided identity claim
may be used as proof. The sidecar checks the driver executable's SHA-256 hash
before launch and rejects unverified driver messages.

Envelope: `version=1`, `game=operation-ironhold`, `room`, `mode`, `role`,
`track`, `payload`. `payload` is the exact Phase 4 wire-v1 JSON string.
Max application message: 16 KiB. The track is derived *from the validated
message type*, not trusted from the sender.

| Track suffix | Publishing peer | Intended delivery | Messages |
| --- | --- | --- | --- |
| `client/inputs` | admitted client | newest-only; no stale replay | input |
| `host/snapshots` | admitted host | latest-state, bounded retention | snapshot |
| `<role>/events` | either | reliable/ACK-backed control stream | ready, hello, ack, shot, hit-confirmed, match-end |
| `<role>/control` | either | low-rate control | ping, pong |

Namespace example: `operation-ironhold/v1/r1/coop/host/snapshots`.

**The existing `holochain-moq` `MoqLivePublication` is lossy/latest-only,
so NEVER put shot, damage, inventory, end-of-match or admission records on
that track without a separate reliable ACK/replay design.** The driver must
implement ordered reliable events or ACK/retry/dedup with bounded timeout.

## Native Rust MoQ driver implementation work (blocking)

1. Clone `https://github.com/tannerconor55/holochain-moq` at an explicit
   reviewed revision; retain its lockfile. Current README documents
   `moq-transport=0.16.2` / `moq-native-ietf=0.10.0` (MoQT draft-14).
2. Copy/extend its `examples/two-peer` native QUIC/TLS configuration and
   `crates/realtime/src/live.rs` live publication. Create two publications
   (input from client, snapshots from host), plus a **distinct reliable
   event/control implementation**. Both nodes must publish and subscribe.
3. Authenticate TLS peer fingerprint and **bind** it to a specific admitted
   Holochain agent, game/session ID, role, content hash and expiry. Holochain
   admission is Phase 5 work; **do not pretend a shared dev token suffices**.
   For an isolated LAN proof, use explicit manually pinned peer fingerprints
   and a short-lived dev permit, clearly marked as non-Holochain.
4. Implement this stdin/stdout protocol as a Rust CLI, with bounded JSON
   parsing, explicit stdout flushing, signal handling, safe disconnect and
   per-class bounded queues. Send only authenticated incoming MoQ objects to
   stdout, not local self-echoes.
5. Test with `cargo test` against the exact upstream revision, run two
   independent native processes on loopback and physical Linux machines;
   test 10 min of simultaneous inputs/snapshots/shots. No source compile,
   QUIC connection or Holochain proof was possible in this environment.

## Browser side (already wired)

Run a local HTTP server for Ironhold. Query parameters:

```
http://localhost:8123/index.html?localmp=host&mode=coop&room=r1&transport=moq&moqToken=YOUR_LOCAL_DEVELOPMENT_TOKEN
http://localhost:8123/index.html?localmp=client&mode=coop&room=r1&transport=moq&moqToken=YOUR_LOCAL_DEVELOPMENT_TOKEN
```

In PvP the host's match runs in a background worker, so a slow or hidden host
window does not slow it down. Add `&worker=0` to the host's address to run it in
the drawing loop instead, for comparison. F8 shows which one is in use.

These are intended to run on **different computers**, each with its own
local sidecar at `ws://127.0.0.1:9564/game`. MoQ driver connectivity between
computers must be established separately. Do not expose the loopback port.
Tokens in URLs are **development only** and can leak through browser history.
Production should use authenticated OS IPC and keep secrets out of the renderer.

To launch the sidecar once a reviewed native driver exists:

```
export IRONHOLD_ROLE=host                 # client on the other machine
export IRONHOLD_ROOM=r1
export IRONHOLD_MODE=coop
export IRONHOLD_LOCAL_TOKEN='a-new-random-32-plus-character-string'
export IRONHOLD_MOQ_DRIVER=/absolute/path/to/ironhold-moq-driver
export IRONHOLD_MOQ_DRIVER_SHA256=$(sha256sum "$IRONHOLD_MOQ_DRIVER" | awk '{print $1}')
node network/moq/sidecar.cjs
```

The two sides must use their **own local token**, and each player's browser
must use its own device's local token. This token only authenticates the
browser to its own sidecar. The native driver must independently verify the
remote QUIC/MoQ session and peer admission.

## Run tests

```
node --test multiplayer/*.test.js tools/*.test.mjs network/*.test.cjs network/moq/*.test.cjs
node --check multiplayer/moq-bridge.js
node --check network/moq/sidecar.cjs
```

The fake driver under `fixtures/` is used **only for sidecar unit tests**.
It is not a replacement for MoQ and may falsely emit `peer_verified` by design.
Never configure it as a gameplay driver.

## Phase 4.2 update — version 2 game envelope (15 October 2026)

**READ `../../PHASE_4_2_STATUS.md` first.** The v1 example track names and earlier driver examples above are HISTORICAL. The current game envelope version is **2** (`operation-ironhold/v2/...`), and every packet must be scoped to a shared verified `session_id`. The `receipts` track and event/receipt acknowledgment schema in Phase 4.2 are now mandatory. `network/game-wire.cjs` is still application-wire version 1. Do not interpret `v2` game envelopes as IETF MoQT draft version 2: the MoQ transport remains draft-14, separate from the application envelope version.

The authenticated Rust driver is not included. The simulator under `fixtures/` is IPC testing only, not live MoQ/QUIC. A live driver must implement the v2 envelope and subscribe to the opposite side's `inputs` or `snapshots`, `events`, `control` and `receipts` tracks as appropriate.
