# Maps

One file per map. The yard is the exception: it is built in `index.html`.

To add one called `night`:

1. Add `{id, name, note, light}` to `LIST` in `multiplayer/maps.js`. The launcher offers everything in that list. `about` and `views` there are the
   words on the start page.
2. Write `assets/maps/night.js`, which calls `IronholdMaps.define('night', {...})`.
3. Load it in `index.html`, after `multiplayer/maps.js` and before `assets/light/baked-light.js`.
4. Add its views to `tools/map-pictures.cjs` and run that for the pictures on the start page (`pictures/`).

Open `index.html?map=night` to play it alone. In a match the map is the first word of the room's name (`night-...`).

`define` takes what is different from the yard. The yard's values, with a note on each, are in `YARD` in `maps.js`;
groups such as `sun` or `fog` can be given in part. `build(kit)` puts the map together, once, as the page loads.

## What build() must do

- Everything solid needs both parts: `kit.addCollider(x, y, z, w, h, d)` stops players (y is the bottom), and a mesh in
  `kit.worldSolid` stops bullets and grenades. A mesh in `kit.groundMesh` can be stood on, and one in `kit.ceilMesh`
  stops a jump. `kit.box(w, h, d, x, y, z, material, options)` does all of it for a box.
- Stay within 28 m of the middle each way.
- Keep the floor open from (-3, 24) to (6, 24). Co-op starts there, and the places to appear in other modes and the
  bots' paths are worked out by walking outwards from there.
- Small loose things such as traffic cones and small cardboard boxes are only to look at: a mesh, without a collider and not in `kit.groundMesh`.
- Colliders never turn with an object. For one that stands at an angle, use
  `kit.addTurned(x, z, turn, x0, x1, z0, z1, height)`, which follows its outline with small boxes.
- Use `kit.rng()`, `kit.rand()` and `kit.pick()`, never `Math.random()`, for anything solid. They give everyone in a room
  the same numbers.
- Add `{x, z, w, d, c}` to `kit.mapRects` for what belongs on the minimap. Soldiers and bots also take cover behind these.
- A material's name decides how it sounds when shot or walked on: see `surfaceOf` in `index.html`.

The host's match runs in a worker, which gets these same colliders and meshes from the page. There is no second list.

## Light

`lamps` are worked out beforehand, with their shadows, by `tools/art/light` (see its README). They cost nothing to
draw, however many there are. The sun is the one light that is live and casts moving shadows; at night it can be the moon.

## Night

`sky:{night:1}` puts a moon and stars in the sky, lights windows far off, and lets smoke, dust and the gun in your hands
take on the light of the lamps around them instead of the sun's. `puddles` says where water stands, `[x0, z0, x1, z1]`:
give `IronholdMirror.water()` the picture of it, and High and Ultra mirror the map there (see the ground in `night.js`).

Merged meshes all sit at the middle of the map, so nothing hides anything until it is drawn. Put the large faces of one
in `mesh.userData.hides` and they are drawn first, which took about a sixth off the time for the night map.
