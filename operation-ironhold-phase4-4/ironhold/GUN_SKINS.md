# Gun skins

Ten skins that go on any of the nine guns. Looks only: how a gun plays never changes.

- **The skins** are in `multiplayer/gun-skins.js`: a few colours, a pattern and how worn the paint is. One shared
  piece of shader draws them over the gun's own pictures, at every graphics level, so they add no pictures.
  Barrels, scopes and attachments stay bare. Keep new ones away from plain red and blue, which mark the sides.
- **What unlocks each** is not decided yet, so every skin is open. A draft is in `multiplayer/achievements.js`. Once it is
  settled, set `DECIDED` there to `true`.
- **Between players**, each player's four skins are sent as `skins`, next to `guns` and `kit`, before the match.
- **On this PC**, the choice for each gun is kept under `ironhold.skins.v1`.

## Changing a gun's shader somewhere else

A skin is put on and taken off through `onBeforeCompile`. Make other changes inside
`IronholdSkins.under(material, THREE, () => { ... })`, then call `soldierPaint.clear()` if soldiers' guns changed too.

## Connecting the match records

All skins are open until `DECIDED` is `true` and the page has records to read. Game Hub, or whatever opens the game, sets this before
the page's scripts run:

```js
window.ironholdRecords = async () => record   // the answer of get_record({player, local: true})
```

The locks then switch on by themselves. The record is read when the page opens, when the skins screen opens, and for
about a minute after each match, because a match counts only when every player's report has arrived. The last record
is kept on the PC, so a slow start locks nothing that was earned.

Other players' PCs do not check whether somebody earned the skin they wear, and friends can agree on made-up
results. That is fine for looks. Do not use it for prizes.
