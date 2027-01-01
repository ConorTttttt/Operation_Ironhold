# Ironhold in Game Hub

Game Hub starts games from a `.webhapp` file. `node tools/build-hub.mjs <Game_Hub checkout>` packs one into
`dist-hub/`, after `holochain/build.sh`. Nothing is published by building it. The package leaves out the
pictures in the format of graphics cards (`.bcn`), because Game Hub cannot install a file of 186 MB. The game
looks the same without them, and needs more graphics memory.

| File | What it does |
|---|---|
| `start.mjs`, `index.html` | The first screen. Brings the players together, signs the match, opens the game in a frame, and reports the result |
| `table.mjs` | What the players of one match agree on before it starts. No browser or hub in it, so it can be tested |
| `relay.js` | A worker that holds the connections, so that they outlive a round and a change of host |
| `../network/hub-bridge.cjs` | The game's channel over those connections |

## Where a match comes from

- **Game Hub's open matches, and invitations to friends or the clan.** `weave.openMatch()` names the players.
- **The party.** Without such a match, a member opens one in any mode and the others join it.

Everyone connects to everyone with `weave.realtime`. It goes through Game Hub's relay, so the players do
not learn each other's IP address. Only a party whose members turned off "Hide my IP address" connects directly;
matches with anyone else always ask for the relay. The offers go to the players of the match as signals, and are
not stored.

## Results

If every player has started a career in Game Hub, all of them sign the match before it starts and the result
after it, with `weave.signedResults`. See `holochain/README.md`. Otherwise the match is played the same way and
does not count for careers. Matches between players also go into the hub's own history with `reportMatch`.

With more than two players, the others play on when somebody leaves. Whoever left is shown the result later and
can confirm it. Until then the match does not count for anybody.

## A new mode

A mode in `multiplayer/modes.js` is offered to parties at once. For the hub's open matches, add its id to
`src/renderer/src/open-matches/modes.ts` of Game Hub too.
