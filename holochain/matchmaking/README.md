# Open matches

A live list of matches that anyone in Game Hub's public lobby can join without a code: 1v1,
gun game, co-op, 2v2 and free-for-all. Not connected to the game yet, and not part of the
playtest downloads.

It adds no Holochain DNA. Game Hub's lobby already lets its players send each other
messages, so the list travels as messages there and nothing is stored in the network.
Hubs without this feature ignore the messages.

- `messages.mjs` checks every message, as they come from strangers.
- `open-matches.mjs` is the list, hosting and joining for one player, without a screen.

## How a match comes about

1. The host opens a match. Everyone in the lobby hears of it, and again every 10 seconds.
2. A player asks for a seat. The host's PC gives out seats one request at a time, so two
   players cannot both get the last one. The other hears that the match is full.
3. Only a player with a seat gets the invitation, which is any text that lets them connect.
   The host's PC doesn't make it before the first seat is given out.
4. Each player with a seat reports the keys that they play and sign with.
5. The match begins once it is full and all are ready. The host can begin a free-for-all
   with three. Every player gets the same roster, byte for byte:
   `{"match_id","mode","game_version","players"}`, host first, by the keys that sign results.
   The signed match records (`feat/signed-results`) start from that text.

| Case | What happens |
| --- | --- |
| The host closes the match, or it begins | It leaves the lists at once |
| The host's PC crashes | It leaves the lists within about 40 seconds; joining it meanwhile ends after about 15 to 20 |
| A player with a seat disappears | The seat is free again after about 25 to 30 seconds |
| A message is lost | It is repeated |
| Another game version | Marked in the list, and refused by the host |

## What strangers can see

The list shows the host's nickname, lobby key, mode, game version, players so far, and whether
the host approves each player. It has no address, code or in-game key. By default whoever
asks first gets the seat, so a stranger can then learn the host's IP address from the direct
connection. A host can choose to approve each player instead, and blocked players are ignored.

The keys that a player reports are only a claim. The hub's MoQ connection and the signatures
under the match record prove them, so a match must not count without those.

## What Game Hub would need

None of this is made. Its lobby DNA stays as it is.

1. `LobbyStore.receive` passes messages to `OpenMatches.receive`, as it does for Play now.
   `lobby.audience()` and `lobby.sendContent()` already fit.
2. A page with the list and a button to host.
3. `invite` makes the party with `hostParty`, and a player with a seat enters it with
   `joinParty`. Both exist. Then the hub calls `ready` with that player's keys.
4. A way to hand the roster to the game, as `quickMatch` does for two players.

The hub's MoQ service is a trial on its own branch (`poc/moq-realtime`), and Ironhold has only been
played over it 1v1. The other modes need work there before a match from this list can be played.
The lobby sends to at most 200 players, so in a fuller one some would not see a match.

## Test

    node --test tests/*.test.mjs

`tests/on-holochain.mjs` runs five players on five Holochain conductors with Game Hub's real
lobby, in about 90 seconds; its first lines say how. Build `lobby.happ` in a Game_Hub checkout with
`yarn build:lobby-happ`. All five run on one PC, so it says nothing about the internet.
