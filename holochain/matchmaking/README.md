# Open matches

A live list of matches that anyone in Game Hub's public lobby can join without a code: 1v1,
gun game, co-op, 2v2 and free-for-all. Not part of the playtest downloads.

This is the first version, kept as a small model that runs without the hub. The one that players
will use is in Game_Hub, branch `feat/open-matches`, under `src/renderer/src/open-matches/`, with
its page. The two do not understand each other's messages. The hub's version also fixes a fault
that remains here: if the host's PC takes more than about 15 seconds to make the invitation, the
waiting player gives up or loses the seat.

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
the host approves each player. It has no address, code or in-game key. This module does not hide
IP addresses: a stranger who gets a seat can learn the host's from the direct connection. The hub
closes that for its fast game connection by sending it through a relay. Its lobby, parties and voice
still connect players directly until the hub ships a changed Holochain, which its branch is ready for.

The keys that a player reports are only a claim. The hub's MoQ connection and the signatures
under the match record prove them, so a match must not count without those.

## What Ironhold still needs

The hub shows Ironhold's modes by itself once its store has the game with the id `ironhold`.

1. When the game starts, it asks `client.openMatch()` for the match, and begins the given mode with
   those players. `games/README.md` in Game_Hub describes the answer.
2. All five modes have to work in the hub's build. `feat/game-hub` has only 1v1 and co-op.
3. Nothing for the IP address: the hub uses the relay whatever the game asks for.

The lobby sends to at most 200 players, so in a fuller one some would not see a match.

## Test

    node --test tests/*.test.mjs

`tests/on-holochain.mjs` runs five players on five Holochain conductors with Game Hub's real
lobby, in about 90 seconds; its first lines say how. Build `lobby.happ` in a Game_Hub checkout with
`yarn build:lobby-happ`. All five run on one PC, so it says nothing about the internet.
