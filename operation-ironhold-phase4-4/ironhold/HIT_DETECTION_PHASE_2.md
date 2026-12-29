# Operation Ironhold — multiplayer hit-detection milestone

Status: **implemented and unit-tested algorithm + opt-in integration with the actual Ironhold scene**. Not a complete multiplayer game and not a production-certified anti-cheat system.

This release starts from **Operation Ironhold Hybrid V1** (the previous release), retaining graphics presets and the original single-player experience. No Holochain or MoQ libraries were added in this milestone.

## What changed

- Added `multiplayer/hit-authority.js`, a standalone dependency-free JavaScript hit-registration module (CommonJS for Node and browser global `IronholdHits`). It can run outside a renderer in a future privileged host process.
- Added a 3D oriented hitbox raycast, including real quaternion rotation, head/body/legs selection, static and dynamic cover, friendly-fire policy, and host-owned rewind buffers.
- Added an illustrative `ShotAuthority` class with host-owned peer-to-player admissions, ammo counts, reload/equip hook, weapon cadence, deterministic spread, damage proposals, unique event IDs and replay rejection. The transport layer must verify the authenticated identity BEFORE calling `admit`; `ShotAuthority` does not do cryptographic authentication.
- Added an **opt-in local hit lab** to the original `index.html`: `?hitlab=1` samples Ironhold's existing `hbHead`, `hbBody` and `hbLegs` mesh transforms at 30 Hz, and supplies the **real `worldSolid` mesh ray intersections** to the pure hit-registration engine.
- In hit-lab mode, actual local shots are evaluated via the 3D hit resolver. Damage feedback and kill rules continue to use original `damageEnemy`, so the unmodified offline game is the baseline and normal mode.
- Added tests for moving targets, occlusion, headshots, respawn generations, malformed input, weapon cadence, PVP vs co-op, latency cap and shotgun pellets.

## How to run

From inside the extracted `operation-ironhold-main` directory:

```sh
node --test multiplayer/hit-authority.test.js tools/visual-preset.test.mjs
python3 -m http.server 8123
```

Open:

- `http://localhost:8123/index.html` — original single player + Hybrid V1 visuals (unchanged shot path).
- `http://localhost:8123/index.html?hitlab=1` — **experimental** local 3D hit registration through the new module.

In the developer console (hit-lab mode only) run `ironholdHitLabStats()` to inspect sampled ticks, attempted rays, validated target contacts and world obstructions.

The game still references the upstream Three.js r128 CDN. The local test environment could not reach that CDN, so this release has **not** passed an actual WebGL gameplay walkthrough. Test visually on a machine with network access. No screenshots or FPS numbers are claimed here.

## Host API (future MoQ integration)

```js
const {HitHistory, ShotAuthority} = require('./multiplayer/hit-authority.js');
const history = new HitHistory({maxHistoryTicks:16});
const host = new ShotAuthority({
  history, mode:'pvp', tickRate:30, maxRewindTicks:6,
  weapons:[{
    id:'rifle',rpm:760,range:140,damage:31,headMult:2,
    pellets:1,magSize:30,spreadRadians:0.0055,
    falloffStart:45,falloffRange:60,falloffMin:0.55
  }],
  // Supply static map cover or host-owned geometry raycaster; never client meshes.
});
// AFTER Holochain + MoQ authentication and game-session authorization:
host.admit('verified-peer-id','p1','rifle');
// Every fixed host tick: history.record(tick, [hostOwnedPlayer1, hostOwnedPlayer2]);
// On authenticated input: host.receive(peerId, {seq,aim:{x,y,z}}, {nowTick,smoothedRttMs,...});
// Returned shot.damage is a proposal, applied exactly once by authoritative game rules.
```

**Important:** A true network host must replace the visual `index.html` sampler with authoritative 30 Hz or faster simulation ticks. The existing Ironhold main loop still advances physics with frame delta. Its visual scene and JavaScript values are not secure against a user who controls the browser renderer. The local `?hitlab=1` mode is an integration/geometry test, NOT multiplayer anti-cheat enforcement.

## Security properties and limitations

- Shot commands accept only `seq` and unit `aim`. Client-provided damage, hit ID, origin, timestamp, weapon selection or arbitrary rewind tick are rejected.
- The host alone chooses the shooter origin and bounded rewind tick from a smoothed RTT estimate, capped at 6 ticks / 200 ms at 30 Hz by default. A peer could induce RTT inflation; measure and cap baseline independently.
- Historical hitboxes are deep-copied. Targets dead **now** cannot be hit, and `lifeId` prevents hitting a newly respawned character through a previous-life snapshot. The host must increment `lifeId` at respawn.
- Co-op friendly bodies block shots but take no friendly damage; PvP only scores hits on living player actors. Team/alliance membership comes from the host.
- World cover is evaluated before target contacts. Dynamic cover is checked at both historical and current ticks (conservative policy). The original map's `worldSolid` is used in the local adapter, not yet serialized into a native server.
- `ShotAuthority` is **not** a full simulation. The authoritative caller still must validate reload/equip, movement/turn rates, hit-to-armor/health application, death, kill credit, event deduplication and state broadcast. An authenticated peer can still run an aimbot or manipulate latency.
- 30 Hz **shot processing** quantizes high-RPM weapons: Ironhold's 760 RPM rifle cannot be simulated at exact cyclic fire timing by one-shot-per-30-Hz-tick processing. Before PvP, use a higher-frequency combat tick or an authoritative accumulated-time firing schedule and test rate fairness.
- A participant-hosted peer can always cheat by modifying the process that authoritatively simulates the game. Ranked PvP needs neutral referee/dedicated authority or a clearly disclosed trust model. Signatures, Holochain identity and MoQ alone do not solve this.

## What's next before two computers

1. Integrate Phase 1 multi-player IDs, positions, team and weapon state into **the original Ironhold level**; add remote player meshes and per-player authoritative health.
2. Move the authoritative simulation, world-cover geometry and hitbox histories out of the renderer into a trusted host process; replace frame-dt gameplay with a fixed-step host loop.
3. Wire authenticated, replay-protected input streams and ordered confirmed hit/damage events through MoQ, bound to Holochain session admission. Do not let clients submit damage or results.
4. Test on two real devices: moving/occluded targets, crouching, jumping, shotgun pellets, headshots, respawns, hostile clients, latency, jitter, loss and host disconnect. Confirm damage/score parity.

## Validation evidence

- `node --check` of extracted inline game script and the `multiplayer/hit-authority.js` module: successful.
- `node --test multiplayer/hit-authority.test.js tools/visual-preset.test.mjs`: **31 passing, zero failing** as of this release.
- Full Three.js WebGL browser run: **not completed** (CDN unavailable in the build environment).
- Chromium browser script smoke: `IronholdHits` loaded from the standalone JavaScript source and returned the expected body contact against two test actors. This is not a Three.js scene test.
