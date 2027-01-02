# Game modes

`modes.js` lists every mode once. The launcher's picker and lobby, the pairing, the rules (`duo-core.js`), the bots and
the page all read it. A mode with its own rules has one file, `mode-<id>.js`, which also says what to draw and what the
bots should do. Nothing else needs to know the mode's name.

## To add one called `tag`

1. Add a line to `LIST` in `modes.js`, with `play:play({...})`. The comment there explains each setting. `hidden:true`
   keeps it out of the picker, though `?rules=tag` still opens it.
2. Write `mode-tag.js`, which hands its functions to `IronholdModes.define('tag', {...})`. Copy the first and last lines
   of `mode-hold.js`, the shortest one.
3. Load it in `index.html` beside the others. The worker and the launcher find it by its name.

`most:8` in `modes.js` lets up to eight people in, as Plant the charge does. Otherwise it is four. With more than four,
each snapshot has everything about only some of the players, and the page remembers the rest (`brief` and `Whole` in
`net-snapshot.js`), because one packet can't hold it all.

Every mode also gets a **Play alone** button, from `alone(id)` in `modes.js`. To try it alone with bots before that: `index.html?localmp=host&transport=bot&mode=pvp&players=4&you=p1&bots=234&bot=regular&rules=tag&menu=1`,
with `&teams=0011` for two teams, and `&room=depot-x` for another map.

## What the mode remembers

`core.play` is a small plain object that the mode fills in `begin`. It goes out with every snapshot and a new host
carries on from it, so **everything the mode must not forget belongs in it**, and nothing else does: no functions, no
variables in the file. All of a snapshot has to fit one packet of about 1000 bytes, so keep it under about 200 as JSON.
`play.from` is set for you: the tick at which play began.

## On the host

All optional. `core` is the `DuoHost`.

| | |
|---|---|
| `begin(core)` | play starts |
| `step(core)` | every tick, after everyone has moved |
| `killed(core, victim, killer)` | `killer` is null for a fall, their own grenade or anything that isn't a player |
| `spawned(core, id)` | a new life has begun. Not called for the first one: do that in `begin` |
| `away(core, id, gone)` | someone lost contact, or is back. A bot then takes the place, with the same id |
| `harm(core, target, damage, attacker)` | returns the damage to do instead |
| `places(core, id)` | where a new life may start; the best of them is chosen. Otherwise anywhere. After a death it is only for when there is no safe place within a walk of a living teammate |
| `keepOut(core, id)` | `[{x, z, r}]`: where nobody comes back beside a teammate, such as the middle of the fight |
| `over(core)` | returns a reason (`'score-limit'` or a short word of your own) to end the match |
| `timeUp(core)` | the clock reached nought. Return true to carry on, having set `core.matchTicks` |

Useful on `core`: `ids`, `players`, `teams` (or null), `tick`, `matchTicks`, `score` (kills), `random()`, `pickFrom(list)`,
`zones` (open places a few metres across, the middle one first), `spawnPoints`, `areEnemies(a, b)`, `respawn(id, places)`
also for someone alive, `damage(id, amount, attacker)`, `finish(reason)`, `using(id)` for the mode's own key, and
`setTraits(id, {pace, most, only})`: times their speed, full health instead of 100, and the one key (0 to 3) whose gun
they may use. Traits last until the next life, and the player's own computer predicts them correctly. Raising `most`
doesn't heal: set `players[id].hp` too.

## Alike on every computer

These get `play` and what is in a snapshot, so they work for the host and everyone else. They must not change anything.

- `points(play, id, {ids, teams, score})`: the points of this player's side. It is the score shown, what `limit` is
  compared with, and who wins. Leave it out to count kills.
- `botTask(play, me, {players, teams, ids, tick, left})`: what a bot should do, or null to just fight.
  `go:{x,y,z}` with `near` in metres: be there, and keep watch. `foe`: an id to go for before others. `hunt`: still chase
  whoever it hears on the way. `rush`: keep going even in a fight. `roam`: don't stand still there. `use`: hold the mode's key.
- `hud(play, view)`: what to show. `view` is `{play, state, tick, left, overtime, players, ids, teams, score, me, mine, name(id)}`;
  `mine` is this player's team. Returns any of:
  - `line` and `tone`: the text under the score, and its colour: `'us'`, `'them'`, `'both'` or `''`
  - `marks:[{key, x,y,z or player, up, icon, label, tone, pulse}]`: shown through walls, and at the edge when out of view.
    With `player` it follows that player. Without `label` it shows the distance
  - `rings:[{x,y,z, r, tone}]`: circles on the ground, also on the small map
  - `objects:[{key, kind, x,y,z, yaw}]`: `'case'` or `'charge'`; more go in `SHAPES` in `mode-view.js`
  - `use`: what the key would do here, as in "HOLD E TO ...", and `bar:{k, text}` for progress. The key only counts while
    `use` is offered or `play.do` is `[id, ...]` with this player's id
  - `life:[title, detail]`: what someone out of the game reads, when there is no next life to count down to
- `news(before, now, view)`: announcements, `[{text, detail, bad, sound}]`, from what changed in `play`.
  `before` is null the first time. `sound` is `'round'`, or `'boom'` with `at:[x,y,z]`.

## Points for XP

Kills count by themselves. To reward something else a mode asks for, add it to `FOR` in `xp.js`, and to `Watch`, which compares
`play` with how it was about a fifth of a second ago. So `play` has to say who did it, as `do` and `last` do.

## Together against the computer

`sides:'squad'` makes it a co-op match (`mode` is `'coop'`), which the lobby lets one to four people into without bots.
The soldiers live in the page, so the page of whoever hosts runs the match, not a worker. Survival does this: its rules
are in `survival.js`, and what the soldiers do is the SURVIVAL block in `index.html`. `waves:true` in its line of
`modes.js` is what switches on the parts of `duo-core.js` and `host-match.js` that only it needs: one life a wave, guns
from the soldiers, and a match that goes on while anyone is left. Its state goes out as `survival` in a snapshot.

## Missions

The campaign's missions use the same parts. They are all in `missions.js`: where each is, what to do in which order, and
where the guards walk. `mode-mission.js` plays any of them, `stealth.js` has what guards see and hear, and the MISSIONS
block in `index.html` puts it all to work on the soldiers. To add one:

1. Describe it in `missions.js`; the top of that file explains each setting. Every place has to be open floor that soldiers
   can walk to, in every room, as the yard's crates move. Where everyone starts again must be out of the guards' sight.
   A mission one travels through, like `rescue`, has guards, reinforcements and gates for each stretch, a radio, and hostages
   (`hostages.js`). Its end is written at the top of `missions.js` too.
2. Give it a line in `modes.js` with `mission(...)` and the same id. `quiet:true` fits everyone's guns with suppressors.

The launcher numbers them in the order of `missions.js`. The level, easy or hard, is a word in the room's name, and none
means normal: `night-hard-...`. `LEVELS` in `missions.js` says what it changes.
