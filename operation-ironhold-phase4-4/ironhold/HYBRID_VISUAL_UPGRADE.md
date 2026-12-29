# Operation Ironhold — Hybrid Visual V1

This is the original October 8, 2026 `operation-ironhold` repository with an incremental visual-only upgrade to `index.html`. It does **not** implement multiplayer, Co-op AI or PvP; it is meant to become the presentation layer for those future game modes.

## What's new

- **Three in-game graphics profiles:** COMPETITIVE, HYBRID (default), CINEMATIC. Select one on the main menu or while paused. The choice is stored locally in `localStorage` (`ironhold.visual.v1`) with a safe fallback when storage is unavailable.
- **Controlled colour grading:** separate settings for cool-shadow / warm-highlight strength, contrast, exposure, film grain, colour fringing, bloom and edge vignette, using Ironhold's *existing* custom composite shader. No tone-mapping or Three.js major-version migration.
- **Cheap surface relief:** procedurally generated linear bump textures on concrete and corrugated containers; uses texture-space shading only, not geometry. Includes all palette-bucketed container instances.
- **Local performance settings:** optional sun shaft/dust display, bump-map use, and 1024 vs 2048 sun-shadow atlas resolution.
- **No changes** to enemy AI, aiming math, world colliders, gun damage, mission timer, weapon magazine rules, movement or raycasting.

## Running

Open `index.html` in a desktop WebGL browser (the original game loads Three.js r128 from `cdnjs.cloudflare.com`). Or run:

```sh
python3 -m http.server 8123
```

Visit `http://localhost:8123` and select a graphics mode **before clicking elsewhere on the start overlay**. Press `Esc` in the game to pause and change the preset. Click outside the settings box to resume.

Offline structural tests (requires Node.js):

```sh
node --test tools/visual-preset.test.mjs
```

These tests exercise the real profile function with stubbed renderer objects and check the wiring of the controls. They **do not** run WebGL or validate FPS. Always complete a real desktop-browser check with pointer lock and both the regular and scoped weapon sight pictures before deployment.

## Settings policy for Co-op / PvP

| Property | Competitive | Hybrid (default) | Cinematic |
| --- | --- | --- | --- |
| Bloom strength | 0.26 | 0.49 | 0.66 |
| Chromatic fringe | Very low | Low | Low-moderate |
| Film grain | Off | Very low | Low |
| Sun shafts | Off | Subtle | Stronger |
| Decorative dust | Off | On | On |
| Material relief | Off | On | On |
| Directional shadow atlas | 1024 | 2048 | 2048 |
| Authoritative hitboxes, damage, AI | Unchanged | Unchanged | Unchanged |
| Fog density / game visibility distance | Identical | Identical | Identical |

Fog, view distance, smoke-as-cover, target models/team markings, collision and authoritative line-of-sight must remain consistent among presets. Competitive may disable **decorative** atmospheric effects, never gameplay-critical occlusion. For future PvP, game rules (friendly fire, teams and hits) belong in the authoritative simulation, not in this graphics module. Co-op friendly markers and PvP opponent uniforms require separate player rendering work in V3; they are not faked by this release.

## Acceptance checks on a real computer

1. Main menu is legible at 1366×768 and 1920×1080; selector clicks do not start the match.
2. All three presets activate correctly on the menu and pause screen, retain preference on reload, and avoid WebGL errors.
3. Original WASD, mouse look/pointer lock, reload, fire, crouch, jump, ADS and scopes work correctly.
4. Enemies are readable in shadows, and team/player readability must be measured when multiplayer characters are implemented.
5. Test on modest and dedicated GPUs. Benchmark median and 1% low frame time with the same route and enemy count; do not assume performance from the preset names.
6. Compare shots/hits at fixed coordinates to the original; shading must never move hitboxes.

## Limitations

- No model replacements, new 3D animation rigs, new arena, graphics assets, Holochain or MoQ connections.
- Three.js r128 still loads from its original remote CDN. Offline play requires separately licensing/bundling a compatible Three.js copy.
- This sandbox could run offline Node syntax/functional tests but not a complete WebGL gameplay test: local browser navigation and external CDN were blocked in the execution environment. No actual frame-rate benchmarks are claimed.
