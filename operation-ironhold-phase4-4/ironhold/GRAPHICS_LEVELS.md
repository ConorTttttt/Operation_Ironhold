# Graphics levels

Each player chooses their own on the start or pause screen. It is saved on that PC and never sent to the other player.

| | Low | Medium (default) | High | Ultra |
|---|---|---|---|---|
| Most sharpness | 100% | 100% | 100% | up to 150% when there is time to spare |
| Smooth edges | 2x | 4x | 4x | 8x (4x above 100% sharpness) |
| Sun shadow map | 1024 | 2048 | 4096 | 4096 |
| Corner shading | off | off | half resolution | full resolution |
| Surface detail | half-size pictures | full size | full size, `_fine` pictures and fine grain up close | as High |
| Bumps, dust, sun shafts | off | on | on | on |

The same at every level: colliders, bullets, view distance, fog, smoke, colours and screen darkening.

`GRAPHICS` in `index.html` holds the levels, `graphics` what is chosen now, and `setGraphics()` changes it live.

**Finer pictures.** Put `<name>_fine.jpg` in `assets/textures/`, run `tools/art/pack-textures.py` and add `'<name>'` to
`FINE_PICTURES`. They are fetched only while surface detail is on Fine, replace the normal ones live, and fall back to them if missing.

**Safety.** A choice heavier than Medium counts as on trial for 30 seconds each time it starts. If the PC freezes or the
graphics card resets in that time, the game goes back to Medium.
