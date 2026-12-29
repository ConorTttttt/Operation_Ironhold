# Operation Ironhold — Multiplayer gameplay bugfix 4.4.1

This release updates the Phase 4.4 **browser game** inside the combined Turbo Kart + Ironhold ZIP. It does not claim that the experimental native MoQ driver has compiled or been tested on a real network.

## Changes

1. **Explicit staging and readiness:** Starting a multiplayer tab enters a staging screen. Both players must click **READY UP**. A two-second countdown is controlled by the host, then each player clicks **ENTER MATCH** (needed for browser pointer-lock security). A match no longer advances from merely opening a tab.
2. **Weapon selection:** Number keys 1–4 and mouse wheel are enabled during multiplayer. Each player has four independent, host-owned magazine/reserve pairs. The host validates weapon IDs and blocks shots during weapon draw and while reloading. Four weapon firing configurations use the existing hit-authority module and preserve separate hitbox and cover checks.
3. **Reload:** The host owns reload completion and ammo refills. Starting and canceling reloads cannot silently add ammo. The old viewmodel animation no longer calls `finishReload()` in multiplayer. Reload requests are latched for the next fixed-tick input instead of depending on how long a key press lasts.
4. **Pause/death:** Multiplayer simulation and snapshot reception continue when a browser's pause menu is open. Neutral input replaces held keys while paused; shots are not accepted from a paused tab. A visible elimination/respawn status is displayed, and stale gun/reload animation state clears on new life IDs.
5. **Transport validation:** The existing JS game-wire now accepts a bounded `weapon` input field and a bounded shot weapon ID, and still rejects client-declared damage/health/positions. The format is compatible at the JS bridge layer; native Rust driver compatibility remains to be verified.

## Start and test

From the extracted `Ironhold-TurboKart-4.4` directory:

```bash
bash RUN_GAME_REGRESSION_TESTS.sh
bash RUN_IRONHOLD_LOCAL.sh
```

Two **tabs in the same browser profile** (for the BroadcastChannel test path):

- Host: `http://127.0.0.1:8123/index.html?localmp=host&mode=coop&room=demo`
- Client: `http://127.0.0.1:8123/index.html?localmp=client&mode=coop&room=demo`

Replace `mode=coop` with `mode=pvp` for PvP, in *both* URLs.

On each tab:

1. Click the original start screen. You should now see **MULTIPLAYER STAGING**, not live gameplay.
2. Click **READY UP** on each tab. The host runs a two-second countdown.
3. After the countdown, activate each tab and click **ENTER MATCH** to acquire mouse lock.
4. Use **1–4** or mouse wheel to change guns. Fire a few shots; reload with **R**. Check that mag/reserve totals do not magically refill when switching during a reload.
5. For PvP, die during a pause. Let the three-second respawn occur, unpause and confirm movement recovers. In co-op a player stays eliminated until the mission ends; revive/spectator mode is future work.

Because the tabs share keyboard/mouse focus and browsers throttle background work, this is **not a substitute for two simultaneous physical-computer tests**.

## Automated verification vs live evidence

The test suite includes existing fixed-step, raycast, cover, input-security and protocol tests plus 4.4.1 tests for explicit ready state, weapon inventory, reload-cancel ammo accounting, network input validation and source-level UI integration. JavaScript syntax is also checked. **A real two-player WebGL and Rust/MoQ gameplay verification is still required**.

If `RUN_GAME_REGRESSION_TESTS.sh` appears to stall, wait for the `# tests ...` JavaScript summary and Python `OK`, followed by your shell prompt. `echo $?` should then be `0` for success. To see whether there are actually Node/Python test processes running, use `pgrep -af 'node --test|python3 -m unittest'`.

## Limitations

- Authoritative simulation still runs in editable browser code; this is not secure Internet PvP.
- MoQ Rust driver remains experimental/unverified. The new weapon fields must be confirmed with any compiled native bridge before cross-device play.
- Co-op player revive, spectator camera, host migration and full network input rollback are not implemented.
- No live two-tab WebGL test is claimed; Three.js r128 is loaded from an external CDN unavailable in the verification environment.
