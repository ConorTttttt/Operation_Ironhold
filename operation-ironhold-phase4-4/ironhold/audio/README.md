# Sounds

Every file here is made from CC0 recordings: no royalty, no credit required, commercial use allowed. Keep this note anyway, so the source of each sound can be shown later.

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

## Reloading

`*_magout`, `*_magin`, `*_back`, `*_forward`, `reach_*`, `pouch_*` and `shotgun_shell_*` are made by `tools/build-reload-sounds.py`, from these recordings, Kenney's Impact Sounds for the dull knock under each, and the clicks that `tools/build-sounds.py` cuts. `RELOADS` in `index.html` says which set each gun uses and when each sound falls. Every recording is marked CC0 by the person who made it:

| Freesound number | Recording | By | Used for |
| --- | --- | --- | --- |
| [393732](https://freesound.org/s/393732/) | AR15 M4 Gun Hardware Magazine Movement Sounds | jackthemurray | magazines of every rifle and the DS-12 |
| [142893](https://freesound.org/s/142893/) | AR15 chambering 2 | ceremonialchapstick | the M4's bolt |
| [142892](https://freesound.org/s/142892/) | AK47 chambering | ceremonialchapstick | the WR-62's bolt |
| [460857](https://freesound.org/s/460857/) | GUNMech M1 GARAND SLIDE PULL BACK MP | MPierluissi | bolt of the AR-10 and SA-8 |
| [460855](https://freesound.org/s/460855/) | GUNRif M1 GARAND RELOAD MP | MPierluissi | bolt of the AR-10 and SA-8 |
| [456195](https://freesound.org/s/456195/) | Handgun / Pistol Removing Mag and Inserting Mag Foley | CEsposito98 | magazines of the pistols and submachine guns |
| [171208](https://freesound.org/s/171208/) | Magazine Removal | brianhanson2nd | the same |
| [379982](https://freesound.org/s/379982/) | Taking Out Magazine | morganpurkis | the heavier magazines |
| [393734](https://freesound.org/s/393734/) | Glock 19 Handgun Pistol Slide Cocking Sounds | jackthemurray | slide of the P-9 and Q-9 |
| [442560](https://freesound.org/s/442560/) | Sig Sauer P229 Handgun slide rack | nikkolaus | slides |
| [508242](https://freesound.org/s/508242/) | 1911 .45 Inserting Magazine Chambering Round | shelbyshark | slide of the H-50 |
| [522440](https://freesound.org/s/522440/) | Fully Automatic Pistol (UZI) - Pistol Slide Cocking (1) | FilmmakersManual | bolt of the submachine guns |
| [522431](https://freesound.org/s/522431/) | Fully Automatic Pistol (UZI) - Pistol Slide Cocking (3) | FilmmakersManual | the same |
| [522365](https://freesound.org/s/522365/) | Light Machine Gun (M249) - Cocking Gun (1) | FilmmakersManual | bolt of the DS-12 |
| [522366](https://freesound.org/s/522366/) | Light Machine Gun (M249) - Cocking Gun (3) | FilmmakersManual | the same |
| [508245](https://freesound.org/s/508245/) | Remington 870 12 Gauge Shotgun Ejecting Round Then Chambering Another | shelbyshark | the pump, and the DS-12 |
| [513354](https://freesound.org/s/513354/) | Racking Shotgun | shelbyshark | the pump |
| [513350](https://freesound.org/s/513350/) | 12 Gauge Shotgun Chamber Round | shelbyshark | the pump |
| [513348](https://freesound.org/s/513348/) | Load Shotgun | shelbyshark | shells pushed in |
| [329358](https://freesound.org/s/329358/) | Knife on Jeans | bassoonrckr | the sleeve and the pouch |

They come from the same copy of Freesound as the spent cases.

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

## The knife

`stab_*` and `swing_*`, made by `tools/build-fight-sounds.py`, which can also make sounds for someone being killed. Each is marked CC0 by the person who shared it:

| Freesound number | Recording | By | Used for |
| --- | --- | --- | --- |
| [187136](https://freesound.org/s/187136/) | BodyFall | 000600 | the thump in `stab_*` |
| [411743](https://freesound.org/s/411743/) | Knife Stab | neilsher | the blade in `stab_*` |
| [329358](https://freesound.org/s/329358/) | Knife on Jeans | bassoonrckr | the cloth in `stab_*` |
| [522091](https://freesound.org/s/522091/), [528263](https://freesound.org/s/528263/) | Pound of Flesh 1 and 2 | magnuswaker | the wet end of `stab_*` |
| [422512](https://freesound.org/s/422512/), [422513](https://freesound.org/s/422513/) | Swinging staff whoosh (strong) | Nightflame | `swing_1`, `swing_2` |
| [181906](https://freesound.org/s/181906/) | Short Swooshes2 | CapsLok | `swing_3` |

They come from the same copy of Freesound as the cases above.
