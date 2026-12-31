# Baked light

Light that has bounced around the yard, worked out once and used on High and Ultra (surface detail FINE). Low and Medium keep the flat
fill light. The game side is `assets/light/baked-light.js`; the result is `assets/light/yard.bin` (10 MB on the graphics card).

Work it out again after the sun, surface colours or anything that stands in the same place in every room changes. It needs gcc, numpy,
pillow, Playwright, and three.js r128 at /tmp/three.min.js, and takes about two and a half minutes on 4 cores:

    node export.cjs                          # scene.bin and still.json: what is the same in three differently dealt rooms
    gcc -O3 -march=native -ffast-math -fopenmp bake.c -lm -o bake
    ./bake scene.bin yard -33 0 -33 177 27 177 0.375 12 144 160
    python3 pack.py yard -33 0 -33 177 27 177 0.375 12 0.63 still.json ../../../assets/light/yard.bin

For another grid, change the numbers here and `FROM`, `CELLS`, `STEP` and `GROUND` in `baked-light.js` together.

- Crates, barrels, tyres and litter differ from room to room, so they cast no baked shadow. They are lit by it, as soldiers are.
- 0.63 is how bright the darkest places stay against open shade. True light under the warehouse is about 30 times weaker than outside.
- Sun that has bounced counts 2.8 times (`BOUNCE` in bake.c), so that its warmth shows.

To compare with another copy of the game, put its path in BEFORE: `see.cjs LEVEL` measures how much soldiers stand out, `perf.cjs LEVEL`
the drawing time, `same.cjs LEVEL` whether the picture is the same, `switch.cjs` changes level mid-game. `stall.cjs FOLDER NAME` lists the frames that build shaders when the level changes. `shot.cjs` takes pictures.
