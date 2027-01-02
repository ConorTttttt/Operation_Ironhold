# Sounds

Every file here is made from recordings that are CC0 or in the public domain (no royalty, no credit required, commercial use allowed), except `shout_cover*` and `shout_hit*`. Those are Creative Commons Attribution: free to use and change, also commercially, as long as the credit under [Shouts](#shouts) stays with the game. Keep this note, so the source of each sound can be shown later.

| Files | Source | Licence |
| --- | --- | --- |
| `rifle*`, `pistol*`, `shotgun*`, `sniper*` | [The Free Firearm Sound Library](https://opengameart.org/content/the-free-firearm-sound-library) by Ben Jaszczak, Brian Nelson, Kevin Heras and Matthew Nanney (Still North Media), taken from [this copy](https://github.com/buddingmonkey/FreeFirearmsSFXLibrary) of the original tracks | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `step*`, `land*`, `hit*`, `kill*`, `shell*`, and a quiet knock under some gun handling sounds | [Impact Sounds](https://kenney.nl/assets/impact-sounds) by Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `case_*`, `hull_*` (spent cases and shotgun shells) | Seven Freesound recordings, listed below, and Kenney's Impact Sounds for the steel under them. The splashes are generated | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `dying_*` (someone killed) | Freesound [547184](https://freesound.org/s/547184/), [547185](https://freesound.org/s/547185/), [547186](https://freesound.org/s/547186/), [547188](https://freesound.org/s/547188/), [547189](https://freesound.org/s/547189/) and [547190](https://freesound.org/s/547190/), "Voice AdultMale DeathScream" by MrFossy, cut by `tools/build-death-sounds.py` | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |

The guns recorded: AR-15/M4 carbine, Walther PPQ 9 mm, Charles Daly 12 gauge pump (loading: Benelli Nova) and Tikka T3 .30-06 bolt action.

The shots of the newer guns (`wr62*`, `ds12*`, `h50*`, `q9*`, `sa8*`, `mp5*`, `uzi*`, `ar10*`) are made from these same recordings by `tools/build-gun-sounds.py`.

Every gun's shots, near and far, then go through `tools/louder-guns.py`, which makes them hit harder. The clean versions it starts from are in this folder at commit 5921689. It also makes `headshot_*`, from Kenney's Impact Sounds and a generated ring.

`tools/build-sounds.py` cuts and mixes these from the two downloads. The game loads them at the start and falls back to generated sounds if a file is missing.

## Spent cases

Made by `tools/build-case-sounds.py`. Every one of these is marked CC0 by the person who recorded it:

| Freesound number | Recording | By | Used for |
| --- | --- | --- | --- |
| [337233](https://freesound.org/s/337233/) | bullet shells - single - consolidated | Anthousai | small brass on concrete |
| [318964](https://freesound.org/s/318964/) | Bouncing Shell Casings (Various Sizes) | GryffDavid | rifle brass |
| [205126](https://freesound.org/s/205126/) | .30 Shell Bouncing | Danwardvs | sniper and 7.62 brass, coming to rest |
| [490309](https://freesound.org/s/490309/) | Object Bullet Shell Concrete | Nox_Sound | coming to rest |
| [171322](https://freesound.org/s/171322/) | Bullet Casings | swidmark | brass leaving the gun |
| [620929](https://freesound.org/s/620929/) | empty shotgun shells/casings hitting ground bouncing | Metrolynn | shotgun shells |
| [403635](https://freesound.org/s/403635/) | Shell Fall Hit Cardboard Plastic | LamaMakesMusic | the hollow plastic of shotgun shells |

They were taken from the [freesound-laion-640k](https://huggingface.co/datasets/benjamin-paine/freesound-laion-640k) copy of Freesound, which records the licence of each.

## Shouts

Real people, recorded; none of it is generated speech. Cut, cleaned of wind and evened out by `tools/build-shouts.py`. When each one is heard is in `multiplayer/shouts.js`.

| Files | Recording | Licence |
| --- | --- | --- |
| `shout_frag_1` to `5`, "Frag out!" | US Marines on a live grenade range: [Engineer Maintenance Company Live Grenade Range](https://www.dvidshub.net/video/894554/engineer-maintenance-company-live-grenade-range), from DVIDS | Public domain, as a work of the US government. The appearance of U.S. Department of Defense (DoD) visual information does not imply or constitute DoD endorsement |
| `shout_hole_1` to `3`, "Fire in the hole!" | US military video, cut by qubodup: Freesound [67625](https://freesound.org/s/67625/), [67626](https://freesound.org/s/67626/), [67627](https://freesound.org/s/67627/) | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `shout_cover_1`, "Cover me!" | "Cover Me Soldier" by **dersuperanton**: Freesound [436151](https://freesound.org/s/436151/). Changed: cut and evened out | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| `shout_hit_1` and `2`, "I'm hit!" | "I'm hit! I'm hit!" by **AlienXXX**: Freesound [275009](https://freesound.org/s/275009/) and [274885](https://freesound.org/s/274885/). Changed: cut, cleaned and evened out | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| `shout_hit_3`, "Medic! Medic! We need a medic!" | "medic medic voice" by **CosmicEmbers**: Freesound [387829](https://freesound.org/s/387829/). Changed: cut and evened out | [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) |
