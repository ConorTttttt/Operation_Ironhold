# Operation Ironhold Phase 4.5.1 — Multiplayer Performance and Gameplay-State Audit

**Scope:** Source review of supplied Phase 4.5 package, confirmed reproduction of the `aim direction must be unit length` exception, source-backed optimization recommendations, and an isolated fix for that exception. This is not a measured GPU or two-device performance benchmark. The authoritatively hosted game still runs in mutable browser JavaScript.

## Findings: direct evidence in Phase 4.5 source

1. **Confirmed fatal firing math bug:** `multiplayer/hit-authority.js` used `normalize(v)` both to enforce unit-length untrusted *input* aim and to normalize *computed* (non-unit) cross products and spread-adjusted rays. At approximately 29 degrees of upward pitch it throws `aim direction must be unit length`. We reproduced this against an actual `ShotAuthority` instance. The exception can leave the host-side `tickHost`/`FixedClock.advance` callback prematurely terminated because `resolveQueued()` does not catch it. Phase 4.5.1 introduces `normalizeComputed()` for internal vectors while retaining `normalize()` for client aim validation. The additional pitched and shotgun spread regression tests pass.
2. **Rendering contention:** `index.html` performs world rendering, a viewmodel pass, bloom bright pass, four blur passes, and final composition per rendered frame. Two games on one desktop render this work twice, with shared CPU/GPU and VRAM resources. Ironhold already has Competitive/Hybrid/Cinematic presets and a dynamic render scale (1.00, .88, .76, .64, .55); a performance test should start with **Competitive** on both instances, fixed browser window dimensions, and graphics profiler readings. Dynamic resolution improvements alone cannot fix CPU/network bottlenecks.
3. **Hidden-tab throttling:** The multiplayer `localMP.step(dt)` runs from the browser `requestAnimationFrame` loop, not a native authoritative worker. Inactive or hidden browser tabs commonly suspend requestAnimationFrame and throttle timers. Moving the windows to separate monitors/desktops or using two devices helps diagnose this, but is not a secure or permanent remedy. Ultimately the host's simulation clock must not depend on a browser's visibility or rendering.
4. **Client reconciliation is incomplete:** In `applySnapshot`, position error >1.5 game units hard-snaps the prediction state; otherwise it blends .75 client prediction and .25 host location. There is no acknowledgment-indexed rewind-and-replay, so movement may jitter after delays. Remote avatars and AI are positioned directly from snapshots, with no timestamped interpolation buffer.
5. **Host simulation CPU work:** `tickHost` executes 60 times/second; on each active tick it updates all enemies in co-op and records a hitbox history sample that can call `updateMatrixWorld` and computes head/body/legs hitboxes on each AI. Profile this separately before optimizing. Avoid changing collision or hitbox fidelity blindly.
6. **Death while paused is a separate gameplay-state bug:** In co-op, `DuoHost.damage` sets no player respawn (`respawnAt=0`); only the match lifecycle ends after both players die. The client currently sets its death notice in `syncLocal()`, processes match-end in `applySnapshot()`, and `endGame` can close/hide in-game HUD. There is no complete spectator/revive flow, and paused browser rendering can delay UI updates. Do **not** infer from frozen enemies alone whether the match actually ended or whether packets stopped. We recommend a persistent death/spectator/results overlay driven from `p.alive`, `lifeId`, `state`, `reason`, and an authoritative `respawnAt`; explicitly show the last snapshot age and a link-state alert separately from death state.
7. **Telemetry gap:** `ironholdLocalMPStats()` exposes limited `state`, `snapshotTick`, `clockDroppedSeconds`, and `rttMs`, but the code only handles `pong` RTT measurements on the host path. Client RTT is not a trustworthy measurement until separately instrumented. New metrics needed: render frame p50/p95, CPU tick p95, GPU draw calls, latest snapshot age/interval/jitter, counts of corrections and their distances, input backlog, latest object drops, MoQ connection state, and authoritative death reason.

## Evidence-based recommendations (in order)

### Priority 0: Stability and visibility
- Apply/test the unit-vector fix. Add regression tests for pitched look angles and all weapon spreads, and guard a single invalid shot to prevent loss of the simulation update loop without claiming invalid hits are valid.
- Add explicit overlays for **ELIMINATED / WAITING FOR TEAM**, **SQUAD ELIMINATED**, **RESPAWNING**, **CONNECTION LOST** and **MATCH ENDED**, independent of whether pause menu or pointer lock is active.
- Decouple input suspension (pause: neutral player inputs) from authoritative simulation and receipt of network snapshots/events. Differentiate terminal match state from network loss.

### Priority 1: Measure client lag before raising send rates
- On the same desktop run a single Ironhold window, then two windows side-by-side, then two devices; compare rendering FPS vs snapshot tick progression. Avoid performance conclusions from two alternating background browser tabs.
- Try Competitive preset in both games and reduce browser window to 1280x720. Use Chrome/Chromium Performance profiler and `chrome://gpu` to verify hardware acceleration. Use `renderer.info.render.calls` and `renderer.info.memory` only as render-profiling helpers, not as proof of complete GPU usage.
- Measure `window.ironholdLocalMPStats()` in the dev console. It is diagnostic only: client RTT may currently read zero and this should not be treated as measured latency. If `snapshotTick` advances but the scene stutters, investigate rendering/interpolation; if it stops advancing while native driver stays connected, investigate JS main thread or sidecar buffering.

### Priority 2: Correct client smoothing
- Input sequencing and host ACK of last processed input; locally predict using same movement model; rewind to the host-acknowledged state and replay outstanding inputs. Use bounded visual correction, not permanent blend of physics state.
- Buffer remote player/AI snapshots by measured jitter (initial experiment 75–125 ms, *not a verified optimal value*). Interpolate positions/orientations and bound extrapolation. On death/respawn/teleport/lifeId change reset interpolation history, never blend different lives.
- Keep host tick at 60 Hz initially and snapshots at 20 Hz while collecting data. Don't raise packet rates until CPU/render and buffering are measured. MoQ Latest permits stale data to be skipped; reliable shot/death/match events require ordered, deduplicated processing.

### Priority 3: CPU/GPU performance
- If GPU-bound: reduce bloom/postpasses, shadow map work, sun shafts and render scale; batch static repeated decorative geometry or use Three.js instancing with unchanged collision geometry. Keep PvP-critical silhouettes, cover and smoke consistency.
- If CPU-bound: cache AI transform calculations per simulation tick, avoid per-tick `find` loops/allocations, profile `updateEnemy` and `sample`, and update remote presentation on render frames rather than constructing redundant scene objects. Avoid changing 60 Hz authoritative simulation until you prove measurable gains.
- Bound native child stdin/stdout queues and surface drops/queue length. Separate essential small inputs/events from latest world snapshots. Record live snapshot byte sizes and incoming frame jitter.

## Benchmarks and gates (proposed targets, not measured)

| Acceptance metric | Initial target |
|---|---|
| Render FPS, focused game on target hardware | >= 50–60 fps typical; p95 frame time <= 22ms for a 60fps-class target |
| Simulation consistency | host 60 ticks/sec while one browser paused/hidden; requires native host for reliable release |
| Latest state | 20Hz target, client reports age and jitter; no false disconnect on short tab switch |
| Client correction | no frequent >1 game-unit corrections in LAN running test |
| Aiming | pitch sweep -1.1 to +1.1 radians and all four weapons without JS exception |
| Death | unequivocal death/respawn/spectator or match-ending message visible with pause open |
| WAN readiness | different networks, actual RTT/loss/jitter collection, bounded stale-state behavior |

## Test on user's Linux PC

1. Baseline: one browser instance (Competitive preset), profile 60 seconds in play using DevTools Performance.
2. Run two separate windows side by side (not two tabs switched back and forth), same preset and size, profile host and client. A physical second computer is preferable to isolate graphics contention.
3. In DevTools console on each page: `window.ironholdLocalMPStats?.()`; record state, snapshotTick and clockDroppedSeconds at least twice 5 seconds apart.
4. Reproduce the death bug in co-op in a controlled test where (A) only client dies and host stays alive and (B) both die; capture the UI and current `state` in each case. Repeat while pause overlay is open.
5. For native debugging compare the host/client sidecar logs when snapshotTick stops advancing. **Do not share private key files, sidecar tokens, full session configuration or authorization secrets**.

## Sources (external research versus project-specific audit)

- Glenn Fiedler, *Snapshot Interpolation*: https://www.gafferongames.com/post/snapshot_interpolation/ — why immediate snapshot updates cause visible hitches and how buffered interpolation smooths remote entities.
- Glenn Fiedler, *State Synchronization*: https://www.gafferongames.com/post/state_synchronization/ — packet arrival jitter and appropriately buffered state.
- Glenn Fiedler, *Snapshot Compression*: https://www.gafferongames.com/post/snapshot_compression/ — bandwidth/interpolation tradeoffs.
- MDN, *Page Visibility API*: https://developer.mozilla.org/en-US/docs/Web/API/Page_Visibility_API — background requestAnimationFrame and timer throttling.
- Three.js, *Optimize Lots of Objects*: https://threejs.org/manual/pages/optimize-lots-of-objects.html — combining static meshes and reducing draw overhead.
- Three.js, *InstancedMesh*: https://threejs.org/docs/pages/InstancedMesh.html — repeated geometry, lower draw calls.

**Verification boundary:** This package's aim-ray fix is automatically tested. Client smoothness, WebGL rendering and pause/death behavior must be verified in a real browser; they are not claimed fixed in this build. This is still peer-hosted browser authority, not a secure native authoritative release.
