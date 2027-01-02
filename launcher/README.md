# Ironhold playtest app

One file per PC: `Ironhold.exe` for Windows and `Ironhold-linux` for Linux. Players need nothing else installed except a browser. One player hosts and reads out a join code, the other types it, and the game opens on both screens over MoQ.

**Hosting from Linux and joining from Windows is the easiest way round.** The joining PC only makes outgoing connections, so Windows Firewall has nothing to let in. If Windows hosts, it has to allow Ironhold through its firewall.

## Playing alone

Every mode on the first page has a **Play alone** button, which opens the game at once, with no code, lobby or connection:

- **1v1 and Gun game** are against one bot, and **2v2, Hold the point, Steal the case, Free-for-all and Hunted** have three: a teammate and two opponents, or three opponents. **Plant the charge** has seven, for 4v4. The level, easy, regular or hard, is chosen beside the button. Bots (`multiplayer/bot-player.js`) take the place of the connection, so the match itself runs the same code as a real one.
- **Survival and the stealth mission** are the same as with others, with one player.
- **Co-op** is the original mission: one life, three minutes, 10 soldiers.

`Modes.alone(id)` in `multiplayer/modes.js` says what goes in the page's address for each, and `tests/alone.cjs` plays them all from the start page.

## Bots in empty places

In the lobby of any mode but 1v1 and those against the computer, the host chooses who takes the places nobody joins: easy, regular or hard bots, or nobody. Someone who joins takes a bot's place until the match starts. With bots on, the host can also start with nobody else.

Bots run in the background match on the host's PC and use no connection, so they take the last player numbers and can't host. If another player takes over as host, their PC runs the bots from then on. `multiplayer/bot-player.js` has the bots, and `tests/bots.cjs` plays whole matches with them.

Someone who leaves a match, or is out of contact for six seconds, is replaced by a bot of the same level. It takes over their place, score and guns. They get the place back with a new life as soon as they return. In a rematch the bot readies up for them. With empty places left empty, nobody is replaced. If only two people are playing and the one who hosts leaves, the match still ends.

**Leave match**, on the pause screen (Esc), the guns screen and the lobby, goes back to the first page, where you can host or join again. The others are told at once. With two players that ends the match. With more, the others play on, under a new host if the host left.

## Changing the game

Every game is hosted from a lobby, 1v1 and co-op too. Whoever opened it can change the game, the map and a mission's level while people wait, and everyone sees it at once. Games without room for everyone there can't be picked. Going from a large game to 1v1 means someone has to leave first.

The lobby can be used again after a match, with the same code. **Change game or map**, on the ready-up screen, the results and the pause screen (Esc), takes everyone back to it. Only whoever opened the lobby has that button. In the middle of a match it ends the match for all, so it has to be pressed twice. The others have **Back to lobby** on the ready-up screen and the results, and wait there up to 15 minutes until the lobby is open again.

The page goes to `/?lobby`, and `/api/again` opens or joins the same lobby. The others hear of it from a `leave` message with `lobby: true`, which counts only from p1. People are numbered again in the order they come back. `tests/change-game.cjs` goes through all of it.

## Choosing a loadout

Everyone in the lobby picks their own guns, attachments, skins and grenade (`multiplayer/loadout-picker.js`). The choice stays in that browser, where the game's armoury keeps it too, so nothing is sent until the match starts. **Change loadout** is also on the ready-up screen until you are ready, on the results, and on the pause screen during a match. Gun game gives everyone the same guns.

## Who is ready

The lobby on the first page lists every place: who has joined, who is still connecting, and which are bots or empty. Once the match opens, the ready-up screen lists everyone by team as ready, not ready, not here yet, lost connection or left, and says who it is waiting for. The host tells the others with `ready` and `here` in each snapshot, until the match starts (`roll()` in `multiplayer/host-match.js`). Bots are always ready. If someone leaves that screen and no bot takes over, the rest no longer wait for them. `tests/ready.cjs` checks it through the real pages.

## How it works

- `main.cjs` unpacks the game, launcher and network driver to the player's app data folder and starts `app.cjs`.
- `app.cjs` serves the game to this PC only, and runs the existing sidecar and native driver unchanged.
- `pairing.cjs` replaces swapping session and offer files. The code holds the host's address on the home network and a one-off 40-bit secret. Both sides prove they know it before exchanging public keys. Private keys never leave a PC. A code works for as long as the host keeps the group together: also for the next match from the same lobby, until the host leaves or closes the app. 10 wrong tries cancel it.
- Both PCs must have the same build. The app compares versions and says so if they differ.
- A connection lasts up to 4 hours. Only for a home network: there is no relay and no Holochain admission.
- No internet address is shown or sent (`home-network.cjs`). Codes hold only addresses that the internet doesn't route, and only PCs with such an address can connect or be connected to. The network driver uses just the one address a match needs, because it tells the other player every address it has, and it never asks the router to open a port. The page shows no addresses and the log leaves them out. A private network such as Tailscale, Hamachi or Radmin VPN counts as a home network. To play with someone elsewhere without that, use Game Hub, which has a relay.

Network use: TCP 47445 on the host while it waits for a player, and UDP from 47443 up on both PCs for the match. Every PC uses one UDP port per other player, from 47443 in steps of 10. In the lobby it measures connections on UDP 47513, because the game can still change to one for eight.

## Three to eight players

2v2 needs four players, free-for-all three or four, and Plant the charge takes up to eight, in two teams. With more than four, whoever opened the lobby can move players to the other team. Everyone joins a lobby with one code, and whoever opened it starts the match. Every pair of players gets its own link, with one network driver per link on each PC, pinned to that one player. The page opens with `players`, `you`, `order` and, for 2v2, `teams` in its address, and every message between a page and its sidecar starts with the other player's id, as in `p3{...}`.

**Who hosts.** In the lobby the PCs send each other small signed UDP packets (`quality.cjs`). The player with the best connections on average, slow answers and losses included, hosts, unless whoever opened the lobby is nearly as good. `order` in the address is that ranking. If the host goes silent for 2.5 seconds, or closes the game, the next in `order` who can reach more than half of the players on the field carries on from the last update they received. An old host who comes back plays on as an ordinary player. A grenade in the air at that moment is lost. See `multiplayer/host-handover.js`. In 1v1, gun game and co-op the host never changes.

If someone drops out, the others play on. The missing player stands still for 3 seconds, then leaves the field until their messages come back.

## Build

On Ubuntu 24.04, with Rust and Node.js 22:

```
sudo apt install gcc-mingw-w64-x86-64 g++-mingw-w64-x86-64 nasm osslsigncode
bash launcher/build.sh
```

The files land in `dist/`. Neither is signed. From the repository, with a driver built by `RUN_NATIVE_MOQ_LOOPBACK_LINUX.sh`, `node launcher/app.cjs` runs the same app without packaging it.

## XP

Points in a match add up to XP, levels and ranks. `multiplayer/xp.js` in the game counts them, on each PC for itself, and `progress.cjs` keeps the total in `progress.json` beside the log, which every version of the app shares. The page sends one receipt a match to `/api/progress`; one that doesn't arrive is sent the next time, and none counts twice. The browser only has a copy, as its storage belongs to the page's port, which can change. Anyone can edit their own file, so XP must never give an advantage. `tests/progress.test.cjs` restarts the app, and `tests/xp.cjs` plays three matches in real pages.

## Test

`node --test launcher/tests/*.test.cjs` checks pairing. `launcher/tests/group-link.cjs` runs four copies through a lobby and a match with real network drivers and no browser, and `launcher/tests/group-match.cjs` plays a whole match in four browser pages. `launcher/tests/change-game.cjs` changes the game in the lobby and after matches. `launcher/tests/leave.cjs` leaves matches from each screen, then hosts and joins again. `launcher/tests/host-handover.cjs` cuts off and then closes the host in such a match. `launcher/tests/two-player.cjs` plays a short match between two running copies. The `Playtest app` workflow builds both files and does this on a real Windows machine.
