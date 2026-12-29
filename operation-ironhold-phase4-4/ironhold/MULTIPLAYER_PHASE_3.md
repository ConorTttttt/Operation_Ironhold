# Ironhold Phase 3 — real Sector 7 local two-player proof

**Status:** experimental integration, **not** production multiplayer, authenticated P2P, MoQ, or proven anti-cheat. Based on the supplied `operation-ironhold-hybrid-multiplayer-hits-v2.zip`. Default `index.html` behaviour is preserved.

## What is new

- Opt-in **Host** and **Client** roles in two same-origin browser tabs/windows.
- Each role runs the actual Ironhold first-person camera, weapon viewmodel and Sector 7 environment.
- A second tactical soldier is shown in the live 3D map, with friendly-blue or PvP-red markers.
- Host owns a separately simulated second-player position, collision and floor contact using the map's existing `moveSlide()` / `groundAt()` functions. Validated client movement *intent* is accepted; client-reported positions or health are rejected.
- Remote client M4 fire is verified on the host by the Phase 2 `HitHistory`/`ShotAuthority` 3D resolver against the real `worldSolid` map obstruction and live enemy / player hitboxes. The host publishes confirmed hits.
- Host player's own M4 fire uses the original raycaster against the remote player avatar's original head/body/leg meshes; world geometry blocks shots. PvP player health, armor, kills and 3-second remote-player respawn are owned by the host tab.
- Co-op: host simulates the original 10 enemies. Client receives AI positions and health snapshots, can damage enemies by host-confirmed rifle shots, and AI can select the nearer of the two players.
- PvP: AI simulation disabled; teammates become opposing players, and the match ends at a score limit of 10 or timer expiry.
- A pure `multiplayer/duo-core.js` module has independent automated tests. The browser adapter is currently embedded in `index.html` to reuse the original world meshes and movement functions.

## How to run

1. Extract ZIP and **start a local web server** from the `operation-ironhold-main` directory:

   ```bash
   python3 -m http.server 8123
   ```

2. Open these two URLs in separate tabs of the **same browser profile and exact origin** (do not mix localhost and 127.0.0.1):

   Co-op:
   - `http://localhost:8123/index.html?localmp=host&mode=coop&room=test1`
   - `http://localhost:8123/index.html?localmp=client&mode=coop&room=test1`

   PvP:
   - `http://localhost:8123/index.html?localmp=host&mode=pvp&room=test2`
   - `http://localhost:8123/index.html?localmp=client&mode=pvp&room=test2`

3. Click to start each copy of the game. Both copies have their own WASD/mouse inputs when the tab is active. The top status indicator shows host/client, mode, room connectivity, and scores. To inspect the local adapter, enter `ironholdLocalMPStats()` in that tab's developer console.

4. Switch between tabs or put the windows side-by-side to compare movement and snapshots. A tab *without focus cannot receive its own pointer-lock mouse input*; browsers also throttle background tabs. **This two-tab prototype does not prove smooth simultaneous two-human play**. That requires the MoQ transport and two physical computers (or separate devices on a real network).

5. Run automated tests:

   ```bash
   node --test multiplayer/duo-core.test.js multiplayer/hit-authority.test.js tools/visual-preset.test.mjs
   ```

For the original single-player game, use `http://localhost:8123/index.html`. For the earlier standalone hit lab, use `?hitlab=1` without `localmp`.

## Scope and important limitations

- **Local-only transport**: `BroadcastChannel` cannot connect different machines or different browser profiles. It has no cryptographic authentication or MoQ framing. Any same-origin tab could impersonate a peer. This is an architectural *test double* to be removed/replaced, not an alternate shipping gameplay transport.
- **Host is a browser tab**: the authoritative peer is currently *not secure against its operator*. Host-owned state in mutable renderer JavaScript is demonstrative; before real multiplayer, migrate it and static collision/AI physics to the native Rust authority, bind Holochain admission to MoQ peer identity, and preserve the pure combat contract. Ranked PvP requires independent authority/referee.
- **Only M4 rifle fire** is admitted from the remote player in this proof; weapon switching is suppressed while `localmp` is active. The local viewmodel predicts ammo and recoil, which can be corrected by host snapshots. Extend to all four weapons with host-owned reload and firing schedules before release.
- Original `updatePlayer()` remains *frame delta driven* for the host/local view. The new second-player movement and shot-history sampler use 60 Hz steps but are still subject to browser timer throttling; a true fixed-step authoritative native simulator is still required. The 760 RPM rifle is quantized to 60 Hz (typically ~720 RPM through the current `ShotAuthority` cooldown ticks). Do not rely on competitive firing-rate fairness yet.
- The client predicts its own motion using Ironhold's original movement; host correction follows snapshots and may rubber-band. Double-jump and mantling are **not** replicated by the new remote movement core, which currently handles ordinary moving, crouching, single jump and floor/obstacle collision.
- AI is simulated only in the host tab, and snapshots copy position/health but not full animation, cover decisions or audio. Shared campaign failure/late-join/reconnect and polished match HUD need follow-up work. Currently host player death retains the original mission-end semantics in co-op; the teammate cannot continue alone.
- Host-local shots and client shots still use **different hit-registration paths**. Only client->host shots go through `ShotAuthority` rewind. Unifying both into one host-owned pipeline and verifying rewind/peek fairness are next steps.
- Holochain, MoQ, iroh/NAT traversal, native process boundaries, replay audit log, secure peer admission, and real two-device gameplay have **not** been implemented by this milestone.

## Follow-up implementation sequence

1. **LAN/MoQ proof**: replace the `BroadcastChannel` message adapter with the pinned `holochain-moq` bidirectional authenticated gameplay transport. Keep `duo-core` and hit envelope independent from transport. Add session ID, monotonic stream sequences and peer roles; do not accept arbitrary hits, outcomes or positions.
2. **Move authoritative world out of renderer**: port Ironhold colliders, AI and fixed-timestep movement into a privileged host process. Make p1 and p2 use the same path; add input prediction and reconciliation, and deterministic 760 RPM scheduling.
3. **Full co-op and PvP rules**: complete four weapon loadouts, co-op incapacitation/revival, team deathmatch, fair respawn and original mission outcome, explicit cover and lag compensation tests.
4. **Independent testing**: two physical Linux machines over LAN, separate Internet networks, relay/NAT verification, loss/jitter tests, malicious packet fuzzing, score-parity logs, and genuine frame-rate profiling.

## Validation performed in this build environment

- `node --check` of game inline script and both JavaScript modules.
- Node test runner of the new host input/movement tests plus the prior Phase 2 hit tests and Hybrid V1 preset tests: all pass (see package validation report).
- Actual WebGL two-tab playthrough could **not** be performed: the original Three.js r128 is loaded from a CDN and the build environment cannot resolve that CDN. Verify visually on a machine with Internet access; do not treat unit tests as gameplay certification.
