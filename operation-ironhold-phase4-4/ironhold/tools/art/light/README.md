# Baked light

For the yard: light that has bounced around the yard, worked out once and used on High and Ultra (surface detail FINE). Low and Medium keep the flat
fill light, except on maps with `light.always`. The game side is `assets/light/baked-light.js`; the result is `assets/light/yard.bin` (10 MB on the graphics card).

Work it out again after the sun, surface colours or anything that stands in the same place in every room changes. It needs gcc, numpy,
pillow, Playwright, and three.js r128 at /tmp/three.min.js, and takes about two and a half minutes on 4 cores:

    node export.cjs yard                     # or another map. scene.bin, light.txt and light.json
    gcc -O3 -march=native -ffast-math -fopenmp bake.c -lm -o bake
    ./bake scene.bin light.txt yard 144 160
    python3 pack.py yard light.json ../../../assets/light/yard.bin

The depot has 67 lamps: `40 24` already looks clean there, and takes about a minute.

The grid and the file's name are each map's `light` in `multiplayer/maps.js`. It can also say `floor`, `bounce` and `sky` (see below).
The sun and the `lamps` are in the map's own file. Lamps are all in the baked light, with their shadows; sun is only bounced, as the
game draws it live. Fewer rays (the last two numbers of `bake`) give a quick, grainy look.

- Crates, barrels, tyres and litter differ from room to room, so they cast no baked shadow. They are lit by it, as soldiers are.
- `floor`, 0.63, is how bright the darkest places stay against open shade. True light under the warehouse is about 30 times weaker than outside.
- Sun that has bounced counts 2.8 times (`bounce`), so that its warmth shows.

To compare with another copy of the game, put its path in BEFORE: `see.cjs LEVEL` measures how much soldiers stand out, `perf.cjs LEVEL`
the drawing time, `same.cjs LEVEL` whether the picture is the same, `switch.cjs` changes level mid-game. `stall.cjs FOLDER NAME` lists the frames that build shaders when the level changes. `shot.cjs` takes pictures.
