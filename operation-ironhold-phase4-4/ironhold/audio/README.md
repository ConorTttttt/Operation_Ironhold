# Sounds

Every file here is made from CC0 recordings: no royalty, no credit required, commercial use allowed. Keep this note anyway, so the source of each sound can be shown later.

| Files | Source | Licence |
| --- | --- | --- |
| `rifle*`, `pistol*`, `shotgun*`, `sniper*` | [The Free Firearm Sound Library](https://opengameart.org/content/the-free-firearm-sound-library) by Ben Jaszczak, Brian Nelson, Kevin Heras and Matthew Nanney (Still North Media), taken from [this copy](https://github.com/buddingmonkey/FreeFirearmsSFXLibrary) of the original tracks | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `step*`, `land*`, `hit*`, `kill*`, `shell*`, and a quiet knock under some gun handling sounds | [Impact Sounds](https://kenney.nl/assets/impact-sounds) by Kenney | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |

The guns recorded: AR-15/M4 carbine, Walther PPQ 9 mm, Charles Daly 12 gauge pump (loading: Benelli Nova) and Tikka T3 .30-06 bolt action.

The shots of the newer guns (`wr62*`, `ds12*`, `h50*`, `q9*`, `sa8*`) are made from these same recordings by `tools/build-gun-sounds.py`.

`tools/build-sounds.py` cuts and mixes these from the two downloads. The game loads them at the start and falls back to generated sounds if a file is missing.
