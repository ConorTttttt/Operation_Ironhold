#!/usr/bin/env python3
"""Makes the sounds of the four special kills, special_*, from real recordings.

    python3 tools/build-special-sounds.py <folder of Freesound recordings> <brutal|slam|gunmetal> <out folder> [prefix]

The folder holds the CC0 recordings listed in audio/README.md under Special kills, each named by its
Freesound number: 328448.flac and so on. Needs numpy, scipy and soundfile. The game needs only the output.
"""
import sys
from pathlib import Path
import numpy as np
import soundfile as sf
from scipy.signal import butter, resample_poly, sosfilt

TAKES, WHICH, OUT = Path(sys.argv[1]), sys.argv[2], Path(sys.argv[3])
PREFIX = sys.argv[4] if len(sys.argv) > 4 else 'special'
HERE = Path(__file__).resolve().parent.parent / 'audio'
SR = 48000

def filt(x, kind, hz, order=2): return sosfilt(butter(order, hz, kind, fs=SR, output='sos'), x)
def unit(x): return x / (np.abs(x).max() + 1e-9)
def read(path):
    x, sr = sf.read(path, always_2d=True); g = np.gcd(sr, SR)
    return resample_poly(x.mean(1), SR // g, sr // g)
def cut(x, start, seconds, rate, low, fade):
    """Starts where it gets loud, and dies away over `fade` seconds."""
    x = filt(x, 'high', low); s = int(start * SR); near = np.abs(x[s:s + int(.5 * SR)])
    s += max(0, int(np.argmax(near > near.max() * .25)) - 48); x = x[s:s + int(seconds * rate * SR)]
    x = np.interp(np.arange(0, len(x) - 1, rate), np.arange(len(x)), x); x[:24] *= np.linspace(0, 1, 24)
    n = min(len(x), int(fade * SR)); x[-n:] *= np.linspace(1, 0, n) ** 1.8
    return unit(x)
def take(number, start=0., seconds=.6, rate=1., low=35, fade=None): return cut(read(TAKES / f'{number}.flac'), start, seconds, rate, low, fade or seconds * .6)
def own(name, seconds=.5, rate=1., low=60): return cut(read(HERE / f'{name}.flac'), 0, seconds, rate, low, seconds * .6)
def mix(*layers):
    y = np.zeros(max(len(x) + int(at * SR) for x, _, at in layers))
    for x, level, at in layers: a = int(at * SR); y[a:a + len(x)] += level * x
    return y
def save(name, x, drive, loud=.36):
    """Driven hard, with the middle brought forward, where a phone can play it."""
    x = unit(x); x = unit(x + .8 * filt(filt(x, 'high', 280), 'low', 4200))
    x = np.tanh(x * drive) / np.tanh(drive); n = int(.08 * SR)
    x *= loud / np.sqrt(np.convolve(np.pad(x, n) ** 2, np.ones(n) / n, 'valid').max())
    if np.abs(x).max() > .95: x = np.tanh(x / .95) * .95
    sf.write(OUT / f'{PREFIX}_{name}.flac', x, SR, subtype='PCM_16')

# the hit each direction is built on. big: how long and how low
def brutal(low=1.):      # a body breaking
    return mix((take(436872, .05, .45, .85 * low), 1, 0), (take(217328, .05, .40, 1.2 * low), .8, 0), (take(626405, .1, .35, 1.1 * low), .6, .004),
               (take(486651, 0, .2, .9), .75, .012), (take(503137, .95, .40, .85), .55, .03), (take(614063, 0, .5, .75 * low), .35, 0))
def slam(low=1.):        # the hit in a film trailer
    return mix((take(328448, 0, 1.2, 1.15 * low), .95, 0), (take(614062, 0, .8, .80 * low), .95, 0), (take(488589, .05, .5, .8 * low), .6, .002), (take(559387, .2, 1.0, 1.2 * low), .45, .01))
def gunmetal(low=1.):    # a shot and a steel door
    return mix((own('shotgun_1', .55, .80 * low), .9, 0), (take(488589, .05, .6, .70 * low), .85, .012), (take(418715, 0, .8, 1.5 * low), .6, .01), (take(614063, 0, .6, .62 * low), .55, .02), (own('sniper_back', .3, .75), .45, .17))
HIT, DRIVE = {'brutal': (brutal, 2.6), 'slam': (slam, 2.4), 'gunmetal': (gunmetal, 2.8)}[WHICH]

save('knife', mix((take(395372, .15, .25, .9, 300), .55, 0), (take(411742, .3, .3, .85, 120), .8, .035), (HIT(1.06), 1, .075)), DRIVE)
save('one', mix((HIT(1.15)[:int(.16 * SR)] * np.linspace(1, .3, int(.16 * SR)), .85, 0), (HIT(.92), 1, .14)), DRIVE)
save('wall', mix((take(569500, 0, .35, .75, 60), 1, 0), (take(321478, .4, .3, .8, 90), .6, .02), (HIT(1.), .95, .09), (filt(take(521955, .7, .8, .9, 300), 'low', 6000), .28, .12)), DRIVE)
save('late', mix((HIT(.78), 1, 0), (take(486551, 6.0, 1.3, .85), .6, .02)), DRIVE)
