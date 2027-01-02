# Sounds

Every file here is made from CC0 recordings: no royalty, no credit required, commercial use allowed. Keep this note anyway, so the source of each sound can be shown later.

| Files | Source | Licence |
| --- | --- | --- |
| `rifle*`, `pistol*`, `shotgun*`, `sniper*` | [The Free Firearm Sound Library](https://opengameart.org/content/the-free-firearm-sound-library) by Ben Jaszczak, Brian Nelson, Kevin Heras and Matthew Nanney (Still North Media), taken from [this copy](https://github.com/buddingmonkey/FreeFirearmsSFXLibrary) of the original tracks | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `step*`, `land*`, `hit*`, `kill*`, `shell*`, and a quiet knock under some gun handling sounds | [Impact Sounds](https://kenney.nl/assets/impact-sounds) by Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `case_*`, `hull_*` (spent cases and shotgun shells) | Seven Freesound recordings, listed below, and Kenney's Impact Sounds for the steel under them. The splashes are generated | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `dying_*` (your own death) | Freesound [547184](https://freesound.org/s/547184/), [547185](https://freesound.org/s/547185/), [547186](https://freesound.org/s/547186/), [547188](https://freesound.org/s/547188/), [547189](https://freesound.org/s/547189/) and [547190](https://freesound.org/s/547190/), "Voice AdultMale DeathScream" by MrFossy, cut by `tools/build-death-sounds.py` | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |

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

## War and weather

In `war/`, made by `tools/build-war-sounds.py`; each map only loads its own. `guns_*` are the game's own distant shots, and `buzzer` is generated. Every other one is marked CC0 by the person who recorded it:

| Freesound number | Recording | By | Used for |
| --- | --- | --- | --- |
| [486018](https://freesound.org/s/486018/) | R12-02-Large Explosions | craigsmith | `boom_*` |
| [573942](https://freesound.org/s/573942/) | Helicopter good overhead pass | TRP | `heli` |
| [581097](https://freesound.org/s/581097/) | High speed pass by US Navy FA/18 Super Hornet fighter jets | PostProdDog | `jet` |
| [30303](https://freesound.org/s/30303/) | thunder1Long | deleted_user_229898 | `thunder_1` |
| [570351](https://freesound.org/s/570351/) | Loud Thunderclap | JPBILLINGSLEYJR | `thunder_2` |
| [559804](https://freesound.org/s/559804/) | Booming Thunder in Distance | Fugeni | `thunder_3` |
| [616446](https://freesound.org/s/616446/) | Heavy rain pouring with water stream on concrete | AdrianoAnjos | `rain_open` |
| [435513](https://freesound.org/s/435513/) | Heavy Rain - Metal Roof | gerainsan | `rain_roof` |
| [607382](https://freesound.org/s/607382/) | Long Air Raid Siren | JalynCatbtg | `siren` |
| [573826](https://freesound.org/s/573826/) | Cruise ship horn harbour Saint John | TRP | `ship` |
| [438611](https://freesound.org/s/438611/) | G37-06-Fog Horn | craigsmith | `foghorn` |
| [353233](https://freesound.org/s/353233/) | Ship Bell Single Ring | Sojan | `bell` |
| [591821](https://freesound.org/s/591821/) | Train Horn 31 | FunWithSound | `train` |
| [586831](https://freesound.org/s/586831/) | seagull | speakingmusic | `gulls_1`, `gulls_2` |
| [468080](https://freesound.org/s/468080/) | Seagull Swarm at Port | Kinoton | `gulls_3` |

They come from the same copy of Freesound as the cases above. How loud each is, and when it is heard, is in `assets/war/war.js` and `multiplayer/war-schedule.js`. Keep distant shots dull and quiet: nobody may take them for someone in the match.

## Grenades

`blast_*` near you and `blast_far_*` across the map, made by `tools/build-blast-sounds.py`. Each is marked CC0 by the person who shared it:

| Freesound number | Recording | By | Used for |
| --- | --- | --- | --- |
| [67469](https://freesound.org/s/67469/), [67471](https://freesound.org/s/67471/) | M67 fragmentation grenade explosions, from public domain US military video | qubodup | the crack |
| [165808](https://freesound.org/s/165808/) | Explosion with debris - authentic | sidohzen | the roar and the falling stones |
| [182429](https://freesound.org/s/182429/) | Explosion | qubodup | the weight under it |

They come from the same copy of Freesound as the cases above.

## Deaths and the knife

`cry_*` (someone killed), `fall_*` (his body landing), `stab_*` and `swing_*`, made by `tools/build-fight-sounds.py`. Each is marked CC0 by the person who shared it:

| Freesound number | Recording | By | Used for |
| --- | --- | --- | --- |
| [474650](https://freesound.org/s/474650/) | Voice Male Grunt | Nox_Sound | `cry_*` |
| [610991](https://freesound.org/s/610991/) | Short Male Pain Grunts | unfa | `cry_*` |
| [181177](https://freesound.org/s/181177/) | Body falling to floor | jmdh | `fall_1` |
| [455536](https://freesound.org/s/455536/) | bodyfall on carpet | kooust | `fall_2` |
| [504617](https://freesound.org/s/504617/) | Body falling | NeoSpica | `fall_3` |
| [395331](https://freesound.org/s/395331/) | Body falling on the ground 1 | ihitokage | `fall_4` |
| [187136](https://freesound.org/s/187136/) | BodyFall | 000600 | the thump in `fall_*` and `stab_*` |
| [411743](https://freesound.org/s/411743/) | Knife Stab | neilsher | the blade in `stab_*` |
| [329358](https://freesound.org/s/329358/) | Knife on Jeans | bassoonrckr | the cloth in `stab_*` |
| [522091](https://freesound.org/s/522091/), [528263](https://freesound.org/s/528263/) | Pound of Flesh 1 and 2 | magnuswaker | the wet end of `stab_*` |
| [422512](https://freesound.org/s/422512/), [422513](https://freesound.org/s/422513/) | Swinging staff whoosh (strong) | Nightflame | `swing_1`, `swing_2` |
| [181906](https://freesound.org/s/181906/) | Short Swooshes2 | CapsLok | `swing_3` |

The script can also make two other cries, kept in case they are wanted: a groan, from [482790](https://freesound.org/s/482790/) Male Grunts by craigsmith and [464679](https://freesound.org/s/464679/) MaleDeepGrunt1 by BranndyBottle, and a last breath, from [579309](https://freesound.org/s/579309/) Male exhale by nuncaconoci. They come from the same copy of Freesound as the cases above.
