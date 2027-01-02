## Phase 3.5 — Multiplayer gameplay hardening (local test)

**Latest experimental multiplayer build:** p1 and p2 share a fixed 60 Hz authoritative movement simulation, 3D shot validation, co-op/PvP match lifecycle and host-simulated AI. This is still a **same-origin, two-tab local proof**, not MoQ or secure P2P. Read [PHASE_3_5.md](PHASE_3_5.md) for startup URLs, commands, validated tests and remaining native-authority gates.

# Operation Ironhold

A complete first-person shooter that runs in a browser tab. One HTML file, no build step,
no package manager, and not a single image, audio or model file on disk.

**[Play it here](https://starknightt.github.io/operation-ironhold/)**

![Gameplay](screenshots/gameplay.jpg)

Ten hostiles hold a container yard in Sector 7. You have three minutes to clear it.

The entire game — renderer setup, world generation, weapon handling, enemy AI, audio
synthesis, post-processing and HUD — is about 6,500 lines of JavaScript and CSS inlined
into a single 290 KB `index.html`. The only external resource is three.js r128, pulled
from a CDN. Everything else is generated at runtime.

It was built by an AI agent from five prompts, recorded verbatim in
[PROMPTS.md](PROMPTS.md).

## Hybrid visual upgrade (V1)

This version adds **Competitive / Hybrid / Cinematic** graphics presets in the start and pause menus, subtle procedural surface relief and adjustable custom shader grading. The shared game rules and collision are unchanged. See [HYBRID_VISUAL_UPGRADE.md](HYBRID_VISUAL_UPGRADE.md) for presets, multiplayer fairness rules and verification notes. This is a graphics change, not a networked co-op/PvP build.

## Experimental two-player local proof (Phase 3)

Run the same original Sector 7 level in two **same-origin browser tabs**, in co-op or PvP test modes using the new host-side movement and hit-registration adapter. See [MULTIPLAYER_PHASE_3.md](MULTIPLAYER_PHASE_3.md) for links, testing instructions and known limitations. This is **not** yet MoQ or two-machine multiplayer; default single-player gameplay remains the normal mode.

## Running it

Open `index.html` in any desktop browser. That is the whole installation process.

If you would rather serve it:

```bash
python -m http.server 8123
```

Then visit `http://127.0.0.1:8123/index.html`.

Click the page to start. The click is what grants pointer lock, so the game cannot capture
your mouse until you ask it to. Press `Esc` to release the pointer and pause, then click
the overlay to resume.

Requires a desktop browser with WebGL and Pointer Lock. There is no touch input, so it
will not play on a phone.

## Controls

These are the usual keys. **CHANGE KEYS**, under the settings on the start screen and the
pause menu, moves any of them except `Esc` and looking around, and gives each action a second key if you want one. The choice
is saved in the browser on this PC. Other players never receive it.

| Input | Action |
| --- | --- |
| `W` `A` `S` `D` | Move |
| Mouse | Look |
| Left click | Fire |
| Right click | Toggle aim down sights |
| `R` | Reload |
| `Shift` | Sprint, or hold breath while scoped |
| `Ctrl` or `C` | Crouch |
| `Space` | Jump; tap again in the air to double jump; hold near a ledge to mantle |
| `1` `2` `3` `4` | M4 carbine / KS-12 pump / P-9 sidearm / SR-7 Longbow |
| `F` | Stab with your knife; the gun stays in your hand |
| `G` | Throw your grenade |
| `Q` | Use your medical kit; press again to stop |
| `V` | Toggle the rifle between full auto and semi |
| Mouse wheel | Cycle weapons |
| `Esc` | Pause |

### Controller

Plug one in and press any button. It works beside the mouse and keyboard, in the menus too, and
the prompts name whichever was used last. Its buttons are changed in the rounded boxes under **CHANGE KEYS**.

| Input | Action |
| --- | --- |
| Left stick | Move; press it in to sprint until you let go, or hold it in to hold your breath while scoped |
| Right stick | Look; press it in to stab with your knife |
| `RT` / `LT` | Fire / aim while held |
| `A` `B` `X` `Y` | Jump / crouch on and off / reload / next weapon |
| `LB` `RB` | Medical kit / grenade |
| D-pad | Rifle up, shotgun right, pistol down, sniper left |
| Start | Pause |

Fire mode has no controller button of its own; give it one under **CHANGE KEYS** if you want it.

The right stick turns slower across an enemy in plain sight. It never moves the view by itself, does
nothing for an enemy behind cover, and does not affect the mouse.

## Knife

One key stabs someone within about two metres. One stab kills, from any side. It works
with an empty gun and breaks off a reload, and the gun can't fire until your hand is back on it. Practice opponents
use theirs up close; the hostiles in the mission, co-op and Survival have none. In gun game the knife is the last
step: after two kills with each of the four guns, one kill with it wins.

**Campaign.** Five missions for one to four players, on easy, normal or hard. The first is a journey through Kessel valley:
open the checkpoint, take out two snipers, crawl through a drain into a walled compound, free two hostages and lead them
out to a lorry. They follow whoever is nearest. Nobody aims at them, but a stray bullet can knock them down; hold the use
key beside them to help them up. They can't be killed. In the others you raid the container yard, sneak through
Railhead at night, steal the papers from the freight depot, and sink the ship in the harbour. In the quiet ones everyone's
guns are silenced. Guards see by light and distance, hear running and nearby shots, and raise the alarm when they are sure
or find a body, unless they are stopped first. A guard who hasn't noticed you goes down to one stab, or to far fewer
bullets. When everyone is down you start again from the last target you finished.

The rules are in `multiplayer/melee.js`.

## Shots on the minimap

An opponent who fires shows on the minimap for two seconds, at the place they fired from, and at its rim if they are
further away. Guns with a suppressor, the Q-9 and the SA-8 don't show. Your side's shots are not marked. Hostiles in
the missions are on the map anyway, and get a ring when they fire.

## Grenades and medical kits

Pick a frag or a smoke grenade above the weapon racks. In a match against players you carry one
grenade and one medical kit, and both come back when you respawn. The mission and co-op give three
grenades and one kit for the whole round. Gun game has neither.

- **Frag** goes off 2.5 seconds after the throw. It kills within 1.5 m and fades to nothing at 7 m; cover protects
  whatever it hides. It hurts you, never your teammates.
- **Smoke** burns for 12 seconds. Every PC draws the same cloud in the same place at every graphics level, and
  neither hostiles, practice opponents nor the controller's aim slowdown see through it.
- **Medical kit** gives 60 health after three seconds. You cannot shoot or sprint meanwhile.

Health also comes back by itself, 12 a second, once you haven't been hurt for five seconds (eight against hostiles).
It stops at 100, so the hunted's extra health only comes from kills and the kit. Armour doesn't come back, and hostiles
never heal. The match host works it out for everyone. From 40 health down you hear your heart and the edges of the
screen go red, faster and deeper the less you have left.

The rules are in `multiplayer/items.js`; the smoke is drawn by `multiplayer/smoke-shader.js`.

Muzzle flashes, sparks, dust and blasts are drawn by `multiplayer/effects.js`; what each surface throws off when
it is hit is the `HITS` table in `index.html`. The haze that drifts through the yard is part of the fog, in
`smoke-shader.js`. All of it is the same at every graphics level, because dust and haze can hide a player.

## The round

Eliminate all ten hostiles inside 3:00. You start with 100 health and 50 armor, where armor
absorbs half of incoming damage until it is gone.

Hostiles hold fire for the first three seconds so you can get your bearings, and a combat
director caps the number shooting at you at any one moment to two. The rest keep
manoeuvring. That single constraint is what keeps a firefight readable instead of
collapsing into crossfire you cannot answer.

Dying or running out the clock ends the round. The report screen shows eliminations,
headshots, accuracy and time survived.

## Weapons

| Slot | Weapon | Magazine | Reserve | Behaviour |
| --- | --- | --- | --- | --- |
| 1 | M4 Carbine | 30 | 210 | 760 rpm full auto, `V` switches to semi |
| 2 | KS-12 Pump | 8 | 48 | Nine pellets per shell, pump between shots |
| 3 | P-9 Sidearm | 15 | 90 | 430 rpm semi automatic, fastest draw |
| 4 | SR-7 Longbow | 5 | 25 | Bolt action, a body hit kills |

Switching takes longer the heavier the gun you pull out: 0.3 s for the P-9, about 0.7 s for the M4 and 1.3 s for
the SR-7. You can change your mind while a gun is still coming up.

Each carries a viewmodel built from primitives with gloved hands, sways against mouse
movement, bobs in time with footsteps, dips off screen to reload and ejects brass that
bounces off the concrete. Muzzle flash is a sprite backed by a real point light that the
bloom pass picks up. The rifle climbs on a fixed recoil pattern rather than random scatter,
so the spray is something you can learn to hold down.

## Aiming

![Sniper scope](screenshots/scope.jpg)

Right click toggles ADS. Every weapon takes exactly 0.2s to settle in or out, tightens its
spread, and costs 40% of your movement speed while held.

| Weapon | FOV | Zoom | Sight |
| --- | --- | --- | --- |
| M4 Carbine | 75 to 38 | 2.2x | Red dot on tinted glass |
| KS-12 Pump | 75 to 60 | 1.3x | Bead raised clear of the heat shield |
| P-9 Sidearm | 75 to 50 | 1.7x | Three-dot irons with an open notch |
| SR-7 Longbow | 75 to 15 | 5.8x | Scope overlay, mil-dot reticle |

The sniper is the one that changes the screen. Scoping swaps the crosshair for a full
overlay and hides the weapon behind the glass, which the composite shader veils the way
real optics do. The view drifts on a slow two-sine sway; holding `Shift` steadies it for
three seconds, after which you have to release and take another breath. Mouse sensitivity
scales with the zoom so your aim stays consistent on screen. The bolt takes 1.5s to work,
which makes a miss genuinely expensive.

## Movement

Container tops, crates, barrel stacks, the wrecked flatbed and every other solid prop are
walkable. A jump clears roughly 1.2m and the double jump adds another 0.9m. Holding `Space`
while airborne near a ledge up to about 1.95m above your feet pulls you up over it, which is
what gets you onto a container roof from flat ground and onto the sniper deck without the
ramp.

## Enemies

Ten soldiers patrol waypoints, routing around cover with a grid pathfinder over the same
colliders the player obeys. Spotting you takes a human 300 to 800ms before they react, and
they call it over the radio when they do.

In a fight they break for cover, strafe, flank, reload, and refuse to fire when their muzzle
is blocked even if they can see you over it. Line of sight is traced from the player's end
as well as theirs, which guarantees the two agree: if you cannot shoot them, they cannot
shoot you. Headshots do double damage, hits produce a flinch, and death drops them in a
ragdoll fall with the weapon coming loose.

## Everything is generated at runtime

There are no image, audio or model files anywhere in this repository.

Concrete, corrugated steel, plywood, rust, brick and chain link are painted into canvases at
load, down to the stencilled shipping marks on the container flanks. Weapons, hands and
soldiers are assembled from boxes, cylinders and spheres. The sky is evaluated per fragment
and the industrial skyline on the horizon is geometry.

Every sound is synthesised through the Web Audio API: per-weapon gunshots layered from a
crack, a body and a chest thump, reloads, footsteps, impact sounds that differ between wall
and flesh, the low-health heartbeat, and an ambient industrial hum with distant metal creaks
on a random timer. There is a convolution reverb built from a generated impulse response.

![Start screen](screenshots/menu.jpg)

## Performance

Dynamic resolution scaling watches frame times and adjusts render scale to hold the target
frame rate. Repeated props are drawn with `InstancedMesh` grouped by colour. Static scenery
is merged into single draw calls. Tracers, decals, shell casings and particles are pooled.
Shadow casting is trimmed by bounding-box size, which cut roughly two thirds of the shadow
pass for objects that only ever contributed a sub-pixel smudge.

## Implementation notes

Six things are worth knowing before modifying `index.html`.

**No environment map.** three.js renders a metal with nothing to reflect as near-black, so
every material stays close to dielectric (`metalness` under about 0.2) and fakes metal
through colour and roughness instead. Raising `metalness` on the containers or weapons will
make any surface turned away from the sun collapse to black.

**Colour space is handled manually.** The renderer stays in linear output and the composite
shader does its own gamma encode, so material colours are pushed through
`convertSRGBToLinear()` at startup by `linearizeMats()`. New materials need the same
treatment or they will read oversaturated.

**Post-processing is hand-rolled.** The r128 CDN build has no `EffectComposer`, so bloom,
chromatic aberration, vignette, colour grading, damage tint and the low-health pulse all
live in one composite pass over a pair of render targets. Shadow tinting there is
multiplicative on purpose; an additive lift in linear space swamps near-black pixels and
turns the whole frame blue.

**The sky is a shader, and it has to be.** It began as a 4096x2048 equirectangular canvas,
which sounds like plenty until you do the arithmetic: 4096 texels over 360 degrees is 11
texels per degree, and the sniper's 15 degree field of view puts about 170 of them across a
1920 pixel screen. Eleven screen pixels per texel. Doubling the sheet buys one stop and costs
64MB, and it does nothing about the other half of the problem, which is that an equirect
projection collapses every column onto the zenith and smears whatever is painted up there
into a pinwheel. The replacement evaluates a gradient, a cloud deck and a cirrus layer per
fragment, so the scope magnifies ray directions instead of a bitmap. Clouds are projected
onto a flat slab overhead (`dir.xz / dir.y`), which bunches them towards the horizon the way
perspective actually does and makes the zenith an ordinary point of the plane rather than a
singularity. The fbm is band-limited against `fwidth` of that projection: octaves finer than
the fragment footprint are dropped rather than sampled, which is what stops the deck from
aliasing into a shimmer near the horizon where the slab stretches a degree of sky across
hundreds of noise cells. It measures free against a flat colour, because the dome is drawn
last of the opaque queue and early-z kills every sky fragment behind a wall.

**Sight alignment is data, not guesswork.** Each viewmodel returns an `adsPos` that puts its
sight on the viewmodel camera's -Z axis: `x` is zero and `y` is the negative of the sight's
height in model space. Move a sight and that number has to move with it. Optics you look
*through* need open-ended geometry with a double-sided material, since a capped cylinder
renders as a solid disc.

**The viewmodel is deliberately telephoto.** `VM_FOV` is 41.9 against the world's 75, and
every weapon sits proportionally further from the eye to hold its screen size. The two
numbers are a pair: narrowing the lens without pushing the gun out shrinks it, and pushing
it out without narrowing the lens makes it tiny. What the pairing buys is a flatter depth
gradient, so the buttstock stops ballooning over the receiver. `adsRef` is the sight's
distance from the eye and feeds the ADS dolly, so it scales with `adsPos.z`; `adsPos.x` and
`.y` do not, because sight alignment is independent of range.

Two smaller conventions: walkable surfaces are opt-out, since `box()` pushes anything solid
into `groundMesh` and `groundAt()` only considers surfaces at or below the probe height. And
the crosshair is drawn to a canvas rather than built from HTML elements, because at two
pixels thick every edge has to land on a whole device pixel or it smears.

## Repository layout

```
index.html              the entire game
PROMPTS.md              the prompts that specify it, verbatim
screenshots/            images used by this README
tools/test-harness.js   collision, weapon and AI test suite
tools/autoplay-bot.js   pathfinding bot for unattended regression runs
```

The two files in `tools/` are development-only. Neither is referenced by `index.html`; they
are pasted into the console or injected over the DevTools protocol. The harness exposes
collision audits, weapon accuracy and hit-fidelity tests, map boundary probes and an enemy
watchdog. The bot plays full rounds on its own with configurable aim error and reaction
delay, which is how the collision and AI fixes were regression tested.

## License

MIT. See [LICENSE](LICENSE).

## Multiplayer hit-registration experiment

The Hybrid V1 distribution also includes an [experimental 3D hit-registration milestone](HIT_DETECTION_PHASE_2.md). The default game is unchanged. Start `index.html?hitlab=1` to try locally validated shot geometry using the existing Ironhold enemy hitboxes and world cover. This is not yet authenticated multiplayer; see the linked document for testing and remaining work.

## Phase 4.1 — Experimental MoQ transport adapter

The game has a new **`transport=moq` configuration** for a local native MoQ sidecar.
It is not yet a runnable MoQ match: the real Rust QUIC/MoQT driver must be
implemented, compiled and authenticated first. This build includes a strict
browser bridge, versioned game track protocol and automated tests. See
[`PHASE_4_MOQ_STATUS.md`](PHASE_4_MOQ_STATUS.md) and
[`network/moq/README.md`](network/moq/README.md).
