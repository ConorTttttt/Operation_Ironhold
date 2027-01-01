# Ironhold on Holochain

- `records/` keeps player profiles and signed match results, on one network for everybody.
- `play/` is what Game Hub starts for every party. It stores nothing. The match setup and the connection
  offers go over its signals, which are delivered to the players of the match and never kept.

Only the Game Hub build uses them (see `hub/README.md` of the game). No playtest download contains them.

## How a match gets into the records

1. **Before play**, the host sends every player the same terms: match id, mode, game version, start
   time, players and teams. Each game calls `sign_match(terms)` and sends the signature back over the
   game's own connection.
2. When all signatures are there, every game calls `start_match({terms, signatures})`.
3. **During play** nothing here is called.
4. **After play**, every game calls `report_match({match_hash, result})` with what its own player saw.

A result counts once all players have reported the same.

| Status | When | Counts |
|---|---|---|
| `confirmed` | All reported the same result | Yes |
| `cut_short` | All agree that somebody left before the end | No |
| `disputed` | Two players reported different results | No |
| `unconfirmed` | Somebody has not reported | No |

A player who dropped out can still report later. `get_matches` shows them the match without their own
report, so the game can ask. `get_record` counts the matches where the others reported and this player
did not (`missing_reports`), so that leaving to avoid a defeat shows.

## What is stored

Everyone on the network can read all of this, and it cannot be deleted from other PCs.

- **Profile:** a nickname of up to 24 characters. It can be changed or hidden, but copies may remain.
  The game should advise against using a real name.
- **Match start:** match id, mode, game version, start time, the players' keys and teams, and their
  signatures.
- **Report:** how the match ended, the kills and points of each player, and which guns its author made their own
  kills with.

Win records are worked out from the reports each time and are not stored.

## What it cannot prove

- **That the score is honest.** The host's PC decides every hit. The other players only confirm the
  score that they were shown.
- **That a match was played at all.** Friends, or one person with several PCs, can sign made-up results.
- **Which guns somebody used.** Only the player's own game knows, so the others do not confirm it. The
  rules only make sure that it does not add up to more kills than everyone agreed on.
- **Who quit.** A crash, a lost connection and leaving on purpose look the same.

So do not use it for ranked play or prizes. It does stop somebody adding a player who did not agree to
the match, reporting for somebody else, and changing a result afterwards.

Practice against bots cannot get in by accident: a bot has no key to sign with.

## Calls

Zome `records`. `local: true` reads what this PC already has and does not wait for others.

| Call | Input | Answer |
|---|---|---|
| `my_key` | | The player's key, for the list of players |
| `set_profile`, `clear_profile` | `{nickname}`, none | |
| `get_profile` | `{player, local}` | `{nickname}` or null |
| `sign_match` | terms | Signature |
| `start_match` | `{terms, signatures}` | Hash of the match |
| `report_match` | `{match_hash, result, guns}` | The match, with its status |
| `get_matches` | `{player, limit, local}` | Matches, newest first |
| `get_record` | `{player, local}` | Per mode: wins, draws, defeats, matches finished, kills and best points. Kills per gun |
| `sign_owner` | A key from another network | Signature that this player has that key too |
| `check_owner` | `{player, owner, signature}` | Whether the signature holds |

- Terms: `{match_id, mode, kind, game_version, started_at, players, teams}`. `match_id` is 32 lowercase
  hex characters. `mode` is any id, such as `duel` or `hold`. `kind` is `versus` (the players against each
  other) or `together` (all against the computer). `started_at` is in microseconds. `players` has the host
  first, 2 to 8 of them. `teams` is a 0 or 1 for each player, or empty.
- Result: `{ending, kills, points}`. `points` is what the mode is won by: kills, rounds or seconds, or the
  wave in Survival. Players of one side have the same points. `ending` is:
  - `finished`: between players, most points won. Together, nobody won or lost, as in Survival.
  - `cleared` or `failed`: a mission together.
  - `cut_short`: no kills and no points.

  The rules know the kind and not the mode, so a new mode or gun needs no new network.
- Guns: `[{gun, kills}]` with the gun's id in the game, such as `rifle` or `sa8`, for the player's own
  kills. It can be left out.

A player has another key here than in Game Hub's lobby or in a clan. To show friends whose record is
whose, the hub sends them `sign_owner` of its lobby key. Nothing about that is stored here.

## Connecting it to Game Hub

Game Hub gives a game a separate network for every party, so records kept there would stay in that
party. The hub therefore installs `ironhold_records.happ` once for each PC, when the player starts their
career, and lets the game use it through `signedResults` of its API. After a change in `records/`, copy
the new file to `resources/default-apps/ironhold-records.happ` of Game Hub.

## Who can find out an address

Players who take part in a Holochain network can find out each other's IP address. For `records/` these
are all players with a career, and for `play/` the members of the party. Only a Holochain that connects
through a relay changes that; it is a setting of the whole conductor and belongs to Game Hub.

The match itself does not show an address. Game Hub connects its players through the relay unless a player
turns off "Hide my IP address", and the game asks for the relay in any match that was not made in the party.

## Build and test

Rust comes with `rust-toolchain.toml`. The zomes use HDK 0.7.1 and HDI 0.8.1, and the tests run
Holochain 0.7.2, all as in Game Hub. `hc` 0.7.2 is on the
[Holochain release page](https://github.com/holochain/holochain/releases/tag/holochain-0.7.2).

```bash
HC=/path/to/hc ./build.sh                    # the .dna and .happ files, and the DNA hash
cargo test -p ironhold_records_integrity     # the rules on their own
(cd tests && cargo test -- --test-threads=1) # simulated PCs; run build.sh first
```

- The tests need a machine with IPv6, because the conductor does.
- Do not run `cargo update` in `tests/`. Its lock file comes from the Holochain 0.7.2 release, and with
  newer libraries the conductors could not connect ("signature invalid" from the relay).
- With an unoptimized conductor, the win record of 100 matches took 0.7 seconds to read:
  `cargo test -- --ignored --nocapture`.

A change in `records/integrity` or `dna.yaml` makes a new network, without the old records.
