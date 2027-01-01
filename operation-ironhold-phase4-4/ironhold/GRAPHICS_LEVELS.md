# Graphics levels

Each player chooses their own on the start or pause screen. It is saved on that PC and never sent to the other player.

| | Low | Medium (default) | High | Ultra |
|---|---|---|---|---|
| Most sharpness | 100% | 100% | 100% | up to 150% when there is time to spare |
| Smooth edges | 2x | 4x | 4x | 8x (4x above 100% sharpness) |
| Sun shadow map | 1024 | 2048 | 4096 | 4096 |
| Corner shading | off | off | half resolution | full resolution |
| Surface detail | half-size pictures | full size | better ground, brick, concrete, containers, fence, far buildings, crates and guns; full size, `_fine` pictures and fine grain on the rest | as High |
| Bounced light | flat | flat | baked | baked |
| Reflections | painted sky on water | painted sky on water | yard and soldiers in water at half resolution, sky on guns and smooth surfaces | as High, water at three quarters |
| Bumps, dust, sun shafts | off | on | on | on |
| Scanned props | off | off | on | on |

The same at every level: colliders, bullets, view distance, fog, smoke, colours and screen darkening.

`GRAPHICS` in `index.html` holds the levels, `graphics` what is chosen now, and `setGraphics()` changes it live.

**Better surfaces.** The ground, brick walls, cast concrete, containers, fence, buildings beyond it, crates and the player's own
guns have their own versions for Fine surface detail, in
`assets/textures/high/`: a script with the shader changes, and its pictures. `HIGH` in `index.html` fetches them the first time they
are wanted, swaps them live, and keeps the normal look for any that can't be loaded. `tools/art/high/*.py` paint the pictures from
code (no outside material); run `tools/art/pack-textures.py` afterwards. `?hi=ground,brick` shows only some of them, for comparing.
A gun's wear lies under its skin. A new gun needs a wear picture in `guns/` named after its model, made by `tools/art/high/guns.py`;
only those of the four guns in use are loaded. Keep each surface's average brightness close to Medium's, so soldiers are as easy to see at every level.

**Baked light.** Fine surface detail also lights the yard with bounced light worked out beforehand, instead of a flat fill. See
`tools/art/light/README.md`; it must be made again when fixed parts of the map move.

**The night map.** Its brick, tarmac, track stone and painted sheet metal are also scans from Poly Haven (CC0), at every level. `tools/art/night/build-textures.py` makes them.

**Scans.** Tyres and rusty steel (pipes, gas bottles, scrap) use scans from [Poly Haven](https://polyhaven.com/license), all CC0: free to use,
change and pass on, with no credit needed. `tools/art/scans/` fetches them and makes the game's pictures and `assets/props/scanned-props.glb`.
SCANNED PROPS in the graphics settings turns both on or off at any level, and nothing of them is fetched while it is off. The plain tyres
are still what stops players and bullets.

**Reflections.** `assets/light/mirror.js` goes on and off with the baked light, which also tells it how much sky reaches a spot. Near
water, the yard is drawn a second time from under the ground, only where the water shows. If `ground_yard.jpg` changes, run
`tools/art/high/puddles.py` and put what it prints in `PUDDLES`. New lit, solid things show in water by themselves within seconds;
see-through things and effects never do.

**Finer pictures.** Put `<name>_fine.jpg` in `assets/textures/`, run `tools/art/pack-textures.py` and add `'<name>'` to
`FINE_PICTURES`. They are fetched only while surface detail is on Fine, replace the normal ones live, and fall back to them if missing.

**Safety.** A choice heavier than Medium counts as on trial for 30 seconds each time it starts. If the PC freezes or the
graphics card resets in that time, the game goes back to Medium.
