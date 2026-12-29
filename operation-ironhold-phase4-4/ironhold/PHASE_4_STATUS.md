# Operation Ironhold — Phase 4 implementation status (15 October 2026)

## Precise release classification

**Phase 4 is partially implemented, NOT complete.** This package adds a playable-code-path transport switch and a standalone two-socket LAN gateway using **WebSocket for diagnostics**, as well as a **non-integrated Rust native referee kernel**. It does **not** implement or validate MoQ, cryptographic Holochain admission, native headless Sector 7, or verified two-computer gameplay. It must not be sold or deployed as secure P2P.

## Included changes

- `index.html` has an optional `?transport=ws` configuration in the existing `?localmp=host/client` game adapter. Existing `BroadcastChannel` behaviour and offline single player are unchanged.
- `multiplayer/ws-bridge.js` is a browser transport adapter with queues for startup messages, and browser-enforced WSS for remote hosts. Same gameplay envelopes are carried unchanged.
- `network/lan-gateway.cjs` is an independently running Node.js WSS gateway for a trusted LAN. It pins room, mode, sender role to each admitted socket, forwards only allowed message classes, enforces byte/rate limits and one peer per role. It does not simulate the world and is NOT MoQ.
- `network/game-wire.cjs` validates version-1-style message classes, role permissions, input and snapshot basics. Payload shape must be hardened further before exposure to the Internet.
- `native/ironhold-authority/` holds experimental standalone Rust simulation/hitscan/cover logic with unit tests **NOT COMPILED in this environment**. No Rust compiler or Cargo is available; this is groundwork and lacks parity with the full Sector 7 movement, obstacles and AI. It must not be substituted for verified gameplay authority yet.
- Tests: 74 Node automated tests passed (62 inherited + 12 network tests). Inline `index.html` JavaScript and new scripts passed Node syntax checking.

## Critical missing acceptance gates to truly complete Phase 4

1. Pin the exact `tannerconor55/holochain-moq` git revision and lockfile. Implement authenticated bidirectional MoQ: p1 -> host input/shot publications and host -> p2 snapshot/event publications. MoQ delivery semantics must be observed with the actual crate. The referenced repository has a real two-native-process MoQ example and Holochain bridge, but is **not a drop-in game transport**. There is no internet access from the coding container to clone it, and no Rust toolchain to compile its code.
2. Finish migration of **full** Ironhold authoritative fixed-tick motor, static/dynamic collision map, entity AI, shot history and weapons to the native host. Its map collision must be a canonical, versioned asset hashed and enforced by the host, not uploaded at runtime by an untrusted browser.
3. Add privileged local renderer IPC (loopback-only with peer authentication or OS-local access checks). Never allow world-state-authoritative commands from the renderer. The diagnostic WS gateway's shared dev ticket must be replaced by Holochain agent/session-bound authorization and TLS/QUIC peer identity.
4. Input acknowledgments, bounded prediction replay, remote interpolation and measured RTT/rewind; right now Phase 3.5 still uses coarse correction and the browser referee.
5. Physical Linux desktop LAN acceptance: two separate PCs, simultaneous movement, M4 PvP hits against cover, co-op enemy sync, 10 min soak test, reconnect and packet loss. Then WAN path diagnosis and NAT/relay are future phases.

## Sources/versions relevant to MoQ integration

- https://github.com/tannerconor55/holochain-moq (currently documents `moq-transport 0.16.2`, `moq-native-ietf 0.10.0`, QUIC & Holochain bridge, plus native publisher and subscriber examples)
- https://github.com/StarKnightt/operation-ironhold
- User's Holochain/MoQ multiplayer game architecture playbook.

## Running the tests

```bash
node --test multiplayer/*.test.js tools/*.test.mjs network/*.test.cjs
node --check multiplayer/ws-bridge.js
# On a machine with Rust installed (NOT run here):
cd native/ironhold-authority && cargo test
```

## Safety/anti-cheat disclosure

In the test LAN configuration, the *host browser still owns world state*, so it can cheat. A temporary gateway cannot fix that. Native `Authority` is a separate Rust source prototype only; it is not wired to game transport. Do not claim the same authority as a secure ranked PvP system. The WSS dev ticket is a bearer secret exposed to the browser and URL; use on a private LAN, rotate after tests, never reuse a real Holochain credential.
