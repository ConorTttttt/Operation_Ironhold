# Baked light (trial: the warehouse corner)

`?light=baked` in the address turns it on. Without it nothing changes. The game side is `assets/light/baked-light.js`.

To work the light out again after fixed parts of the map, the sun or the surface colours change (needs gcc, numpy, pillow,
Playwright, and three.js r128 at /tmp/three.min.js; about a minute and a half on 4 cores):

    node export.cjs                                        # scene.bin: every shape that is the same in three differently dealt rooms
    gcc -O3 -march=native -ffast-math -fopenmp bake.c -lm -o bake
    ./bake scene.bin corner -33 0 -18 57 21 75 0.5 16 200 220
    python3 pack.py corner 57 21 75 0.5 16 0.57 ../../../assets/light/corner.bin

For a different area change the start corner and counts here and in `FROM`, `CELLS` and `GROUND` of `baked-light.js`.

- Crates, barrels, tyres and litter differ from room to room, so they cast no baked shadow. They are lit by it, as soldiers are.
- 0.57 is how bright the darkest places stay against open shade. True light in there is about 30 times weaker than outside.
- Sun that has bounced counts 1.8 times (`BOUNCE`), so that its warmth shows.
- `see.cjs LEVEL` measures how much soldiers stand out, `perf.cjs LEVEL` the drawing time, `shot.cjs` takes pictures.
