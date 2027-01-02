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
groups such as `sun` or `fog` can be given in part. `chargeSites` fixes the two sites of Plant the charge; without it
they are worked out from the floor. `build(kit)` puts the map together, once, as the page loads.

## What build() must do

- Everything solid needs both parts: `kit.addCollider(x, y, z, w, h, d)` stops players (y is the bottom), and a mesh in
  `kit.worldSolid` stops bullets and grenades. A mesh in `kit.groundMesh` can be stood on, and one in `kit.ceilMesh`
  stops a jump. `kit.box(w, h, d, x, y, z, material, options)` does all of it for a box.
- Stay within `half` of the middle each way, less 2 m. That is 28 m, unless the map sets a `half` of its own: 30 is the
  usual size, and the harbour's is 45. Starting places, bots' paths, shadows, grenades and the minimap all follow it.
- Keep the floor open from (-3, 24) to (6, 24). Co-op starts there, and the places to appear in other modes and the
  bots' paths are worked out by walking outwards from there.
- Small loose things such as traffic cones and small cardboard boxes are only to look at: a mesh, without a collider and not in `kit.groundMesh`.
- Colliders never turn with an object. For one that stands at an angle, use
  `kit.addTurned(x, z, turn, x0, x1, z0, z1, height)`, which follows its outline with small boxes.
- Mark every way through with `kit.wayThrough('x' or 'z', at, [from, to, bottom, top], thickness, {sill})`: green edges, and a
  green line on the minimap. `sill` is for a window one climbs through. Anything that looks like a way through but isn't gets
  red and white boards from `kit.noWay`. A window nobody can use gets bars or glass. Then run `tools/check-openings.cjs`,
  which tries them all with the game's own movement.
- Give every large part of the map at least two ways in, better three, that one player can't watch at once. Bots only use
  ways at least 1.4 m wide that need no jump, so a crate in a walkway closes it for them.
- **Cover.** Bullets go through crates, containers and thin brick (see `multiplayer/materials.js`), so each bomb site, each of the
  map's `holdZones` and each place teams start needs something beside it that not even a sniper rifle gets through: 0.5 m of concrete or
  sandbags, about 1 m high, one can crouch behind and shoot over. Keep it 1.7 m from the middle and 1.3 m from anything else, so that
  bots can still walk round. Name the zones in `holdZones`, or the cover itself will push them elsewhere.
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

## A large map

`harbour.js` is 90 m each way, 2.25 times the floor of the others, and takes about the same time to draw. What makes that work:

- Its merged meshes are split into nine areas and marked `mesh.userData.area`, so that what is behind you isn't drawn.
- With `half` over 30 there are 22 places to appear instead of 14. With only two players, lives start within 26 m of the
  middle (`PAIR` in `multiplayer/spawn-points.js`), so that they find each other.
- Every high place has a second way up, and nothing on the floor is out of sight of cover for more than about 8 m.
- The floor was checked every 10 cm for spots one can get into and not out of. Do that again after moving something:
  a gap between two solid things should be either under 0.7 m or over 0.9 m.
- Keep what stands solid under stairs at least 0.5 m below them, and stairs no steeper than 0.8 m up for each metre along,
  or bots can't find the way up.

## A map one travels through

`valley.js` is 150 m long and 60 m across, and made for the mission `rescue` only (`mission:true` in the list keeps it out of
the choice of maps). Settings that only such a map needs, each explained in `multiplayer/maps.js`: `across`, `see`, `minimap`, `crawls`,
`grass`, `moon`, `skyline`.

- It is cut into slices along z. Hand them to `kit.slices([[mesh, from z, to z], ...])`, and those more than `see` metres away
  aren't drawn. The fog has to hide them by then, and they need `mesh.userData.slice`, or their shape is still drawn as a hole.
- `kit.gate({id, collider, solid, leaves})` is a gate that a mission opens (`gates` in `missions.js`). Soldiers' ways are worked
  out with all gates open, so a way round that only soldiers should know, like the main gate, is a gate nothing opens.
- In `crawls` crouching means lying down, which fits under 0.7 m.

## The war around it, and weather

What is heard and seen beyond a map, and how often, is in `PLACES` in `multiplayer/war-schedule.js`. It follows from the
match's clock and the room's name, so everyone gets the same at the same time. `assets/war` shows and sounds it. Rain
falls on `night`; it looks at the finished map from above once, as it loads, and leaves out whatever is under a roof.
Fog is part of a map's settings (`fog`), and thicker fog costs nothing to draw. Rain and fog must never depend on the graphics choices.
