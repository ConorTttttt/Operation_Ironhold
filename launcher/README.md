# Ironhold playtest app

One file per PC: `Ironhold.exe` for Windows and `Ironhold-linux` for Linux. Players need nothing else installed except a browser. One player hosts and reads out a join code, the other types it, and the game opens on both screens over MoQ.

**Hosting from Linux and joining from Windows is the easiest way round.** The joining PC only makes outgoing connections, so Windows Firewall has nothing to let in. If Windows hosts, it has to allow Ironhold through its firewall.

## Practice alone

The first page also opens two kinds of practice, with no code, connection or second PC:

- **Fight a bot** is a 1v1 under the multiplayer rules, against an easy, regular or hard bot. The bot (`multiplayer/bot-player.js`) takes the place of the connection, so the match itself runs the same code as a real one.
- **Fight the squad** is the original mission: one life, three minutes, 10 soldiers.

## How it works

- `main.cjs` unpacks the game, launcher and network driver to the player's app data folder and starts `app.cjs`.
- `app.cjs` serves the game to this PC only, and runs the existing sidecar and native driver unchanged.
- `pairing.cjs` replaces swapping session and offer files. The code holds the host's address and a one-off 40-bit secret. Both sides prove they know it before exchanging public keys. Private keys never leave a PC. Codes work for one match, and 10 wrong tries cancel one.
- Both PCs must have the same build. The app compares versions and says so if they differ.
- A connection lasts up to 4 hours. Only for a home network: there is no relay and no Holochain admission.

Network use: TCP 47445 on the host while it waits for a player, and UDP from 47443 up on both PCs for the match. A host of three or four players uses one UDP port per joining player: 47443, 47453 and 47463.

## Three or four players

2v2 needs four players and free-for-all three or four. Everyone joins a lobby with one code, and the host starts the match. The host runs one network driver per joining player, so each link is pinned to one player and the driver is the same as for two. The game page opens with `players`, `you` and, for 2v2, `teams` in its address, and every message between the host's page and the sidecar starts with the player's id, as in `p3{...}`.

If someone drops out, the others play on. The missing player stands still for 3 seconds, then leaves the field until their messages come back.

## Build

On Ubuntu 24.04, with Rust and Node.js 22:

```
sudo apt install gcc-mingw-w64-x86-64 g++-mingw-w64-x86-64 nasm osslsigncode
bash launcher/build.sh
```

The files land in `dist/`. Neither is signed. From the repository, with a driver built by `RUN_NATIVE_MOQ_LOOPBACK_LINUX.sh`, `node launcher/app.cjs` runs the same app without packaging it.

## Test

`node --test launcher/tests/*.test.cjs` checks pairing. `launcher/tests/group-link.cjs` runs four copies through a lobby and a match with real network drivers and no browser, and `launcher/tests/group-match.cjs` plays a whole match in four browser pages. `launcher/tests/two-player.cjs` plays a short match between two running copies. The `Playtest app` workflow builds both files and does this on a real Windows machine.
