#!/usr/bin/env python3
"""Makes the sounds of someone else being killed, and of the knife.

    python3 tools/build-fight-sounds.py <folder of Freesound recordings> <which cry> audio

Which cry is one of grunt, groan or breath (see CRIES). It makes cry_*, fall_*, stab_* and swing_*.
The folder holds the CC0 recordings listed in audio/README.md under Deaths and the knife, each named
by its Freesound number: 474650.flac and so on. Needs numpy, scipy and soundfile. Run it after
build-sounds.py: it uses rifle_draw and hit_flesh. The game needs only the output.
"""
import sys
from pathlib import Path
import numpy as np
import soundfile as sf
from scipy.signal import butter, resample_poly, sosfilt

TAKES, WHICH, OUT = Path(sys.argv[1]), sys.argv[2], Path(sys.argv[3])
HERE = Path(__file__).resolve().parent.parent / 'audio'
SR = 48000

def filt(x, kind, hz, order=2):
    return sosfilt(butter(order, hz, kind, fs=SR, output='sos'), x)
def unit(x):
    return x / np.abs(x).max()
def read(path):
    x, sr = sf.read(path, always_2d=True); g = np.gcd(sr, SR)
    return resample_poly(x.mean(1), SR // g, sr // g)
def part(number, start, seconds, rate=1., low=70):
    """`seconds` of a recording from about `start`, beginning where it gets loud."""
    x = filt(read(TAKES / f'{number}.flac'), 'high', low); s = int(start * SR)
    near = np.abs(x[s:s + int(seconds * SR)]); s += max(0, int(np.argmax(near > near.max() * .08)) - 240)
    x = x[s:s + int(seconds * rate * SR)]
    return unit(np.interp(np.arange(0, len(x) - 1, rate), np.arange(len(x)), x))
def own(name, rate=1.):
    x = read(HERE / f'{name}.flac'); return unit(np.interp(np.arange(0, len(x) - 1, rate), np.arange(len(x)), x))
def ends(x, a=.002, b=.05):
    x = x.copy(); n, m = max(1, int(a * SR)), min(len(x) // 2, int(b * SR))
    x[:n] *= np.linspace(0, 1, n); x[-m:] *= np.linspace(1, 0, m) ** 1.6
    return x
def mix(seconds, *layers):
    y = np.zeros(int(seconds * SR))
    for x, level, delay in layers:
        at = int(delay * SR); p = x[:len(y) - at]; y[at:at + len(p)] += level * p
    return y
def save(name, x, loud, drive=1.5):
    """All takes of a sound equally loud, by their strongest 80 ms."""
    x = np.tanh(unit(x) * drive) / np.tanh(drive); n = int(.08 * SR)
    x = x * loud / np.sqrt(np.convolve(np.pad(x, n) ** 2, np.ones(n) / n, 'valid').max())
    top = np.abs(x).max()
    if top > .95: x = np.tanh(x / .95) * .95
    sf.write(OUT / f'{name}.flac', x, SR, subtype='PCM_16')

#         recording, seconds in, length, pitch
CRIES = {
    # hit hard and gone: a short grunt, from several men
    'grunt' : [(474650, .05, .50, .90), (610991, 1.05, .42, .88), (474650, 2.30, .50, .94), (610991, 2.22, .36, .92), (474650, 3.45, .52, .88), (610991, 3.30, .40, .86)],
    # lower and longer, as the air goes out of him
    'groan' : [(482790, 1.95, .80, .90), (464679, .0, .58, .96), (482790, 1.95, .88, .80), (464679, .0, .64, .87)],
    # no voice, only the last breath
    'breath': [(579309, .42, .75, 1.10), (579309, .42, .85, .98), (579309, .42, .65, 1.22)],
}
for i, (number, at, seconds, rate) in enumerate(CRIES[WHICH], 1):
    x = part(number, at, seconds, rate, 110)
    if WHICH == 'breath':
        x = x * np.exp(-np.arange(len(x)) / SR / .30); x = mix(seconds, (x, 1, .03), (filt(own(f'hit_flesh_{i}', .8), 'low', 1400), .5, 0))
    save(f'cry_{i}', ends(x, .003, .12), .24 if WHICH != 'breath' else .17)

# a man going down in his kit: the body, then the rifle and the straps
FALLS = [(181177, 1.02, .80, 1.0), (455536, .33, .60, .95), (504617, .40, .60, 1.0), (395331, .12, .60, .92)]
for i, (number, at, seconds, rate) in enumerate(FALLS, 1):
    body = part(number, at, seconds, rate, 95); thump = part(187136, .35, .40, (.90, .82, .95, .86)[i - 1], 80)
    kit = filt(filt(own('rifle_draw', (.80, .92, .86, .74)[i - 1]), 'high', 350), 'low', 5200)
    y = mix(.85, (body, .9, 0), (filt(body, 'high', 500), .6, 0), (thump, .8, .004), (kit, .38, .05 + .03 * (i % 3)))
    save(f'fall_{i}', ends(y, .001, .2), .26, 1.8)

# the blade going in: a punch, cloth, and the blade itself, over in a fifth of a second
STABS = [(411743, .24, .24), (411743, .68, .22), (411743, 1.20, .22)]
for i, (number, at, seconds) in enumerate(STABS, 1):
    blade = part(number, at, seconds, (.88, .94, .84)[i - 1], 180); cloth = filt(part(329358, (.0, .60, .02)[i - 1], .16, 1.0, 900), 'low', 7500)
    wet = part((522091, 528263, 522091)[i - 1], (.0, .0, .08)[i - 1], .24, .90, 250); punch = part(187136, .35, .22, (1.15, 1.05, 1.25)[i - 1], 70)
    y = mix(.42, (punch, .95, 0), (filt(own(f'hit_flesh_{i}', .9), 'high', 90), .6, 0), (blade, .9, .006), (cloth, .30, .0), (wet, .42, .035))
    save(f'stab_{i}', ends(y, .0006, .15), .30, 2.0)

# the arm coming round: a stick through the air, with a thin edge on it for the blade
for i, (number, at, rate) in enumerate(((422512, .0, 1.5), (422513, .0, 1.4), (181906, .15, 1.30)), 1):
    air = part(number, at, .24, rate, 260); t = np.arange(len(air)) / SR
    edge = filt(np.random.default_rng(i).standard_normal(len(air)), 'band', [3800, 7800]); mid = np.abs(air).argmax() / SR
    save(f'swing_{i}', ends(air + .32 * unit(edge) * np.exp(-((t - mid) / .035) ** 2), .02, .08), .16, 1.3)
