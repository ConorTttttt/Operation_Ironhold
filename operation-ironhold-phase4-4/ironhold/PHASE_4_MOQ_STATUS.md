# Phase 4.1 — MoQ adapter integration (15 October 2026)

**Status: browser and local native-IPC contract implemented; real MoQ driver not implemented.**

This is deliberately **not** a claim that Ironhold co-op/PvP is playable across two computers over MoQ. No Rust code was built or executed, no actual QUIC packets were exchanged, and no Holochain agent admission has been demonstrated for Ironhold.

## Changes to the real Ironhold repo

- `index.html`: optional `?localmp=host/client&transport=moq` creates `window.IronholdMoQ.connect()` using the existing movement, damage, AI and snapshot adapter. Original default single-player, `BroadcastChannel`, and `transport=ws` diagnostic remain unchanged.
- `multiplayer/moq-bridge.js`: browser-to-local-native transport surface implementing existing `onmessage` / `postMessage` and refusing non-loopback endpoints. No transparent fallback.
- `network/moq/contract.cjs`: MoQ track names, versioned room/mode/role envelope validation, freshest-only input/snapshot logic and separation of game events from lossy state.
- `network/moq/sidecar.cjs`: local-only HTTP WebSocket IPC and verified executable launch/stdio link for a future Rust MoQ driver. It **cannot function without** an installed, pinned native driver. It rejects the included test-only driver in normal configuration.
- `network/moq/fixtures/mock-driver.cjs`: test-only simulated native message process. **Does not use MoQ, QUIC, Rust or Holochain.** This cannot be used for real gameplay.
- New tests test native process pin, origin/binding constraints, wire validation, role restrictions and browser-side gating.

## Test evidence

Run `node --test multiplayer/*.test.js tools/*.test.mjs network/*.test.cjs network/moq/*.test.cjs` from the game directory. The regression suite and `index.html` inline JavaScript syntax checks pass in this environment. Tests are isolated JavaScript/process unit tests, NOT an end-to-end MoQ transport proof.

## Explicitly unfinished

1. Implement a **real Rust binary** using `holochain-moq`'s pinned `moq-transport`/`moq-native-ietf` stack and bind two simultaneous tracks in both directions. The repository advertises IETF MoQT draft-14 at moq-transport 0.16.2 (source README reverified 15 October 2026). Its media-only examples do not directly expose a bidirectional FPS game API.
2. Decide and implement live-state vs reliable-event delivery contracts. The upstream `MoqLivePublication` is bounded/latest-only and may skip objects. Shots and match results must have reliable/acknowledged handling, not just latest-only snapshots.
3. Build and run native code with Cargo and live sockets. This environment lacks Cargo/Rust and cannot clone the upstream repo. A native driver must verify the remote QUIC/TLS identity *and* role/session admission before sending `ready`.
4. Move the authoritative host out of mutable JavaScript into trusted native code with a canonical collision representation. A MoQ transport by itself **does not** solve host cheating.
5. Two real Linux computers, simultaneous co-op/PvP, reconnect, packet loss, NAT/relay, browser-to-process IPC hardening. Holochain admission remains Phase 5; the bridge uses only a local development token.

## Safety

Never expose the local sidecar to a LAN interface. Never pass Holochain signing keys to browser JS or set `peer_verified` based on browser data. The `?moqToken` query string and local WS are strictly development placeholders; replace with OS-level authenticated IPC before Internet or ranked PvP. The native driver's stdout must not be trusted unless it is from a pinned, reviewed executable operating with cryptographically authenticated MoQ peers.

## Relevant docs

- Detailed MoQ driver/API contract: [`network/moq/README.md`](network/moq/README.md)
- Previous Phase 4 LAN diagnostic status: [`PHASE_4_STATUS.md`](PHASE_4_STATUS.md)
- Holochain/MoQ reference: https://github.com/tannerconor55/holochain-moq
