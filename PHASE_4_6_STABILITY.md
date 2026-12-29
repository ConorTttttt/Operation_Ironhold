# Operation Ironhold — Phase 4.6 Gameplay Stability / Performance Instrumentation

## Scope / provenance

Based on the user's verified 4.5.1 source bundle, **not** a rewrite of the Turbo Kart mesh or its draft-16 MoQ driver. Existing 4.5.1 aim-vector hotfix is retained. All Turbo Kart source files are byte-identical to that bundle. No Rust binaries are bundled.

## Implemented changes

1. `multiplayer/stability.js`: bounded remote-pose jitter buffer (100 ms initial presentation lag) with wrap-safe yaw interpolation. Pose history resets on death, life ID change and new match. No extrapolation through cover; remote movement is presentation-only. Same interpolation applied to visible co-op AI; authoritative hitboxes still come from the host simulation.
2. Client movement now uses host `ackSeq` in compacted world snapshots. The client retains at most 40 inputs, replays at most 12 *unacknowledged movement* commands after accepting a host snapshot, and clears the queue on respawn / new match. Health, damage, weapons, score and ammo are never replayed locally. The host remains authoritative. The ACK is last **accepted** sequence, not a time-accurate simulation-tick ACK; this is an incremental reconciliation improvement and requires live LAN tuning. Do not treat it as full rollback/netcode parity.
3. A death/respawn/connection notice overlay is independent of the pause menu; pause keeps receiving authoritative state. Co-op death explicitly says revival has not yet been implemented. A host-reported squad elimination gives a clear terminal title. The final results screen takes precedence over the death notice.
4. Press **F8** to toggle a diagnostics panel (or launch with `&perf=1`). It shows render frame p95, time spent stepping simulation, snapshot age/interval p95, host tick, large correction count, draw calls, dropped sim time, and input backlog. Host-only RTT is displayed as tentative; client RTT is correctly shown as **not measured**. Draw calls are the most recent renderer info, not GPU utilization.
5. All new modules have automated unit/static-integration tests. Existing multiplayer source and native MoQ bridge remain in place.

## Acceptance tests performed in this build environment

- 131 Node tests and 5 Python tests passed using `bash RUN_GAME_REGRESSION_TESTS.sh`.
- Browser inline JS and new module pass `node --check`.
- Representative ten-AI co-op terminal snapshot with `ackSeq` remains under the MoQ Latest compressed-object preflight limit in a fixture (not proof for every possible map state).
- All 391 Turbo Kart source files unchanged vs 4.5.1.

**Not performed**: native Rust recompile, real browser WebGL playthrough, actual MoQ two-process or two-device replay, measured frame-rate improvement on HP Pro Mini. No claim that Phase 4.6 fixes all lag or supplies a production-secure simulation: host simulation still depends on browser requestAnimationFrame and mutable Three.js.

## Instructions: run and test on Linux

```bash
cd ~/Downloads
unzip operation-ironhold-turbo-kart-phase4-6-stability.zip
cd Ironhold-TurboKart-4.6
bash RUN_GAME_REGRESSION_TESTS.sh
# Rebuild real driver: binary is not shipped with the ZIP
bash RUN_NATIVE_MOQ_LOOPBACK_LINUX.sh
bash RUN_MOQ_45_FULL_PATH_SMOKE.sh
```

For the previously generated private host and client sessions (if still valid), open separate terminals and run:

```bash
# Host terminal
bash RUN_MOQ_46.sh "$HOME/ironhold45-host" 8123 9564
# Client terminal (same machine, second terminal)
bash RUN_MOQ_46.sh "$HOME/ironhold45-client" 8124 9565
```

Session files expire. If either fails preflight, regenerate them following `PHASE_4_5_START_HERE.md`. The host and client must use matching mode, room and pinned peer admission. Use the **individual URL shown in each terminal**, not a manually fabricated URL. URLs include local authorization tokens; do not publish them.

For diagnosing performance use **two visible browser windows**, preferably at 1280 × 720 and with the **Competitive** graphics preset while benchmarking. Press **F8** in each game. To compare host vs client, capture F8 performance figures and repeat after 30 seconds; also inspect `window.ironholdLocalMPStats()` in DevTools. Test (a) co-op death while paused, (b) whole squad eliminated, (c) PvP respawn while paused, (d) aim at steep pitch, (e) local movement and remote animations. If game freezes, note the last snapshot tick, snapshot age, dropped clock seconds and any browser console errors. Do **not** share private session config, tokens, or keys.

## Known limitations / next gates

- The 100 ms interpolation buffer trades remote-motion smoothness for visual delay. Tune based on measured jitter. Client full reconciliation with time-synchronized ticks, loss concealment, client clock sync and true RTT measurement is still incomplete.
- The client movement ACK is based on the last *accepted input*, so it cannot by itself reconstruct the exact number of times the host replayed the latest command; look for misprediction in fast mantle/airborne interactions. A later protocol should carry authoritative tick + last simulated input metadata.
- Browser-hosted AI/simulation can stall in hidden tabs. Proper fix for this is native/worker authority independent of WebGL render callbacks. Until then, same-machine two-tab tests are not reliable performance benchmarks.
- Co-op revive/spectator gameplay is not yet implemented. Player sees a clear **Eliminated — waiting for teammate** state rather than silently failing to move.
- Competitive PvP still needs a neutral authority/referee for strong anti-cheat assurances. Holochain identity and matchmaking/admission are future phases.
