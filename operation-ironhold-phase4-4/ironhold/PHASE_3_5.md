# Operation Ironhold — Phase 3.5: multiplayer simulation hardening

**15 October 2026 · game-side development implementation · local testing only**

## Status, scope and release boundary

The Phase 3 local multiplayer demonstration now uses one shared authoritative **fixed-tick player motor** for p1 and p2, one 3D hitscan authority for both shooters, host-owned health/ammunition/score, and host-ticked co-op AI. The previous Phase 3 browser test transport remains a same-origin `BroadcastChannel`; **neither Holochain nor MoQ is integrated**.

**This release is not production-complete anti-cheat:** the browser host and its map collider/raycast callbacks remain editable, and the client currently uses simple snapshot correction rather than input-ack-based rollback/replay. A native privileged authority and measured physical-device tests are mandatory before shipping or claiming trustworthy Internet PvP.

## What's implemented

1. **Shared movement** — `multiplayer/duo-core.js` simulates both player IDs with identical authoritative acceleration, air control, friction, speed, crouch/headroom, single/double jump, host-checked mantle, floor/ceiling collision and input age checks. The adapter uses the original `moveSlide`, `groundAt`, `ceilingAt`, and map geometry for host collision decisions. Offline single-player still runs its original movement code.
2. **Fixed 60 Hz host simulation** — a bounded-accumulator `FixedClock` drives both players, the host's co-op AI, hit-history capture, authoritative shots, and match time. Rendering/camera effects remain variable-rate. A large tab stall discards excessive elapsed time rather than simulating unlimited catch-up.
3. **Unified combat** — both p1 and p2 shots go through `HitHistory` and `ShotAuthority.receive`. No renderer-side PvP damage path survives in `fireWeapon()` when `localmp` is enabled. Both shooters use host-owned hitboxes, `worldSolid` obstruction, player life IDs, cover checks, weapon magazine and cadence, and authoritative damage.
4. **Fractional weapon cadence** — the 760 RPM M4 no longer permanently rounds each cooldown up to 5 ticks (720 RPM). Fractional scheduling is retained without catch-up bursts. Automatic-fire intent generation in the original render loop is **still render-dependent**, however; full weapon/trigger scheduling belongs in the native host phase.
5. **Lifecycle** — lobby/ready, 2-second countdown, playing, finished, 3-second PvP respawns and client timeout are explicit in the state model. Co-op ends when the team is eliminated or time expires; a 10-kill mission success still ends the match. Replayed/bad movement payloads are rejected. Match IDs scope client inputs, shots and game-end messages to a single local round. If one tab restarts, restart the other tab as well.
6. **Client visuals and reconciliation** — the client uses the same motor for local prediction; host snapshots correct visible player state, HP, score, enemy positions and match time. Corrections are intentionally simple and may be visible; no sequence-ack replay/interpolation buffer yet.
7. **Legacy preserved** — default URL is still single-player. The existing graphics presets and `?hitlab=1` test mode remain available.

## Running the local proof

From the extracted `operation-ironhold-main` folder:

```bash
python3 -m http.server 8123
```

Open these URLs in **two tabs of the same browser profile, exact same localhost origin**:

| Role | Co-op | PvP |
|---|---|---|
| Host | `http://localhost:8123/index.html?localmp=host&mode=coop&room=demo` | `http://localhost:8123/index.html?localmp=host&mode=pvp&room=duel` |
| Client | `http://localhost:8123/index.html?localmp=client&mode=coop&room=demo` | `http://localhost:8123/index.html?localmp=client&mode=pvp&room=duel` |

Start both games. They should show READY/COUNTDOWN then PLAYING and host tick/score information. Controls are Ironhold's usual WASD, mouse, shift, crouch and jump; only the M4 is admitted to authoritative multiplayer combat. Use the developer console in either tab:

```js
ironholdLocalMPStats()
```

This prints host role, connection, snapshot/authority ticks, the current match state and timing diagnostics. Browser tabs **cannot both capture pointer lock and keyboard input simultaneously**, and background tabs may be throttled. Two people playing concurrently needs the next MoQ two-computer phase.

To use standalone single-player or the old hit lab:

- `http://localhost:8123/index.html`
- `http://localhost:8123/index.html?hitlab=1`

## Automated checks

```bash
node --test multiplayer/*.test.js tools/*.test.mjs
```

**Observed in development environment: 62 tests passed, 0 failed** (DuoHost, fixed ticks, animation-independent world state, head/body/leg and cover raycast, PvP/co-op hit decisions, 760 RPM cadence, source adapter invariants, Hybrid graphics preset regression). `node --check` passed for the main inline JS, `duo-core.js`, and `hit-authority.js`.

## Manual 3D verification gate (not performed in this environment)

Run each point on a browser that successfully loads Three.js r128 and its WebGL renderer:

- [ ] Single-player unaffected (movement, all four weapons, AI, UI and mission end)
- [ ] Both tabs click Start, see countdown, remote soldier, and host snapshots
- [ ] Co-op: two player poses, shared AI, hits on enemies, no team damage
- [ ] PvP: p1 shoots p2 and vice versa; cover blocks shots; death/respawn changes life ID
- [ ] Continuous M4 fire, reload, ammo and HUD remain consistent
- [ ] Jump, air hop, mantle, crouch/stand and collision against container cover
- [ ] Restart both tabs; verify no stale old-round shots or end messages are applied
- [ ] Host closes: client shows a timeout; peer drops: host marks match ended
- [ ] Two tab windows in foreground/background; log throttling and correction spikes
- [ ] 30/60/120 FPS profiling on target hardware, including shadow/FX cost

**The development environment could not fetch the upstream Three.js CDN**, so end-to-end rendered gameplay verification is outstanding. Headless tests are not evidence that the full browser experience is bug-free.

## Must address before production/PvP claims

- Migrate `DuoHost`, `ShotAuthority`, map collision and enemy simulation to a privileged **native host authority** (and reuse deterministic geometry representations). Browser-owned collision is not a security boundary.
- Replace `BroadcastChannel` with authenticated bidirectional gameplay over the exact pinned MoQ implementation; cryptographically bind Holochain agent, MoQ connection identity, match ID and role. Replay protections must be enforced at the transport gateway.
- Add input-sequence acknowledgements, client rollback/replay reconciliation and remote interpolation; bounded RTT from actual transport rather than browser ping.
- Move trigger scheduling, four-weapon switch/ammo/reloads and projectile events fully into the common authority. Actual render-side M4 auto-fire still gates how often intents are generated.
- Run two **physical** computers over LAN and Internet; measure hit fairness, lag/occlusion, desync and relay behavior, test malicious clients and crash/reconnect handling.
- For ranked PvP, a player-hosted authority is insufficient as a guarantee against cheating by the host; evaluate an independent referee or dedicated trusted host.

## Files to review

- `multiplayer/duo-core.js` — shared deterministic player motor, input validation, 60 Hz clock, host-owned match state.
- `multiplayer/hit-authority.js` — shared authoritative shot validation, bounded rewind and fractional fire cadence.
- `index.html` — local scene collider/AI adapter, role-local renderer bridge and `BroadcastChannel` test transport.
- `multiplayer/authority.integration.test.js` — cross-module PvP/co-op movement/hits/cover tests.
- `multiplayer/duo-core.test.js` — player simulation, timing and lifecycle tests.
- `multiplayer/hit-authority.test.js` — ray/rewind/cadence tests.
- `tools/phase35-integration.test.mjs` — verifies the live adapter calls shared logic and preserves the default offline path.
