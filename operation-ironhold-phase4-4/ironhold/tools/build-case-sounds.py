#!/usr/bin/env python3
"""Cuts and mixes audio/case_* and audio/hull_*: spent cases leaving a gun, landing and settling.

    python3 tools/build-case-sounds.py <folder of Freesound recordings> <Kenney Impact Sounds, "Audio" folder> audio

The first folder holds the CC0 recordings listed in audio/README.md, each named by its Freesound
number: 205126.flac and so on. Needs numpy, scipy and soundfile. The game needs only the output.

Every file is one single contact with the ground. The game plays one each time the drawn case
touches down, so what you hear is what you see.
"""
import sys
from pathlib import Path
import numpy as np
import soundfile as sf
from scipy.signal import butter, resample_poly, sosfilt, sosfiltfilt

TAKES, KENNEY, OUT = map(Path, sys.argv[1:4])
SR = 48000
rng = np.random.default_rng(11)         # the same files every time

def load(path):
    x, sr = sf.read(path, always_2d=True)
    g = np.gcd(sr, SR)
    return resample_poly(x.mean(1), SR // g, sr // g)
def filt(x, kind, hz, order=2):
    return sosfilt(butter(order, hz, kind, fs=SR, output='sos'), x)
def band(x, lo, hi):
    return sosfiltfilt(butter(2, [lo, hi], 'band', fs=SR, output='sos'), x)
def pitched(x, rate):
    return np.interp(np.arange(0, len(x) - 1, rate), np.arange(len(x)), x)
def fades(x, a=.0003, b=.03):
    x = x.copy(); n, m = max(1, int(a * SR)), int(min(b, len(x) / SR / 2) * SR)
    x[:n] *= np.linspace(0, 1, n); x[-m:] *= np.linspace(1, 0, m) ** 2
    return x
def add(*parts):
    y = np.zeros(max(len(p) for p in parts))
    for p in parts: y[:len(p)] += p
    return y
def unit(x):
    return x / np.abs(x).max()
def level(x):
    """How loud it is to an ear, or a phone: the strongest 30 ms between 900 Hz and 9 kHz."""
    e = band(np.pad(x, 2000), 900, 9000) ** 2; n = int(.03 * SR)
    return np.sqrt(np.convolve(e, np.ones(n) / n, 'valid').max())
def save(name, x, loud=.13):
    """All at one loudness, so the game alone decides how loud each case is."""
    x = x * loud / level(x)
    top = np.abs(x).max()
    if top > .9: x = np.tanh(x / .9 * 1.1) * .9 / np.tanh(max(1.1, top / .9 * 1.1))
    sf.write(OUT / f'{name}.flac', fades(x), SR, subtype='PCM_16')

SOURCE = {}
def touch(number, at, seconds, rate=1., low=350, damp=None):
    """One contact out of a recording, `at` seconds in, starting exactly on the hit."""
    if number not in SOURCE: SOURCE[number] = filt(load(TAKES / f'{number}.flac'), 'high', low, 4)
    x = SOURCE[number]; s = max(0, int((at - .012) * SR)); near = np.abs(x[s:s + int(.03 * SR)])
    s += int(np.argmax(near > near.max() * .25)) - 24; s = max(0, s)
    y = unit(pitched(x[s:s + int(seconds * rate * SR)], rate))
    if damp: y *= np.exp(-np.arange(len(y)) / SR / damp)
    return fades(y)

#   number, seconds in, length, pitch.   Heavier brass rings lower.
BRASS = {
    'small': [(337233, 23.43, .24, .84), (337233, 1.372, .24, .90), (337233, 3.24, .24, .80), (337233, .006, .17, .92)],
    'rifle': [(318964, 19.02, .20, 1.0), (318964, 20.98, .22, 1.06), (318964, 25.98, .24, .74), (318964, 36.95, .24, .80)],
    'big'  : [(205126, .464, .26, .84), (205126, 2.898, .27, .84), (205126, 5.18, .25, .80), (205126, 7.09, .26, .86)],
}
PLASTIC = [(620929, .22, .040, 1.0), (620929, .424, .055, 1.0), (620929, .482, .050, 1.0), (620929, .35, .044, .92)]
HOLLOW  = [(403635, 27.78, .10, 1.25), (403635, 9.338, .13, 1.3), (403635, 36.5, .075, 1.2), (403635, 37.69, .085, 1.3)]

def brass(kind, i):
    y = touch(*BRASS[kind][i])
    # a small speaker, and an ear after gunfire, lose the very top: bring up what is under it
    y = y + {'small': .5, 'rifle': .6, 'big': .5}[kind] * band(y, 1500, 6500)
    return filt(unit(y), 'low', {'small': 13000, 'rifle': 11500, 'big': 9500}[kind])
def hull(i):
    """A plastic tube with a brass foot: a hollow tock, and only a little ring."""
    n, at, s, r = PLASTIC[i]
    a = touch(n, at, s, r); b = touch(*HOLLOW[i])
    foot = touch(*BRASS['big'][i][:2], .09, .95, damp=.02)
    return filt(add(.75 * a, .8 * filt(b, 'high', 450), .16 * foot), 'low', 7500)
def plate(name, i, rate, length):
    x = filt(load(KENNEY / f'{name}_{i:03d}.ogg'), 'high', 380); m = np.abs(x)
    x = unit(pitched(x[max(0, int(np.argmax(m > m.max() * .1)) - 24):], rate)[:int(length * SR)])
    return fades(x * np.exp(-np.arange(len(x)) / SR / (length * .4)), b=.08)
def splash(size):
    """A drop's worth of water: a short spit, then a few bubbles closing. Bigger cases, lower bubbles."""
    t = np.arange(int(.26 * SR)) / SR
    y = .55 * band(rng.standard_normal(len(t)), 1300 / size, 6500 / size ** .5) * np.minimum(1, t / .003) * np.exp(-t / .030)
    y = unit(y) * .6
    for k in range(5):
        at = .012 + .030 * k + rng.uniform(0, .02); f = rng.uniform(1100, 2600) / size
        u = np.maximum(0, t - at); tone = np.sin(2 * np.pi * f * (u + 4.5 * u * u))
        y += rng.uniform(.22, .55) * tone * np.exp(-u / .014) * np.minimum(1, u / .0012)
    return unit(y)

for kind, sheet, size in (('small', 1.35, .85), ('rifle', 1.15, 1.), ('big', .92, 1.2), ('hull', .85, 1.35)):
    name = 'hull' if kind == 'hull' else f'case_{kind}'
    dry = [hull(i) if kind == 'hull' else brass(kind, i) for i in range(4)]
    for i, y in enumerate(dry): save(f'{name}_{i+1}', y)
    for i, y in enumerate(dry[:3]):
        # the container or deck underneath rings along with it
        ring = plate(('impactPlate_light', 'impactTin_medium', 'impactPlate_light')[i], (0, 1, 3)[i], sheet, .34)
        save(f'{name}_metal_{i+1}', add(.8 * y, (.5, .3, .5)[i] * ring), .14)
        # water takes the ring out of it
        dull = filt(y, 'low', 3200) * np.exp(-np.arange(len(y)) / SR / .035)
        save(f'{name}_wet_{i+1}', add(.8 * unit(dull), .7 * splash(size)))

# coming to rest: the last small ticks of a real one, too quick to draw
save('case_settle_1', touch(205126, .95, .52, 1.12), .10)
save('case_settle_2', touch(205126, 3.644, .42, 1.12), .10)
save('case_settle_3', touch(490309, 5.276, .36, .72), .10)
save('hull_settle_1', add(touch(620929, .606, .40, .72, damp=.2), .5 * np.pad(touch(*HOLLOW[2]), (int(.05 * SR), 0))), .10)
save('hull_settle_2', add(touch(620929, .664, .36, .68, damp=.2), .5 * np.pad(touch(*HOLLOW[3]), (int(.09 * SR), 0))), .10)

# leaving the gun: flicked off the ejector, spinning
def flick(y, hz):
    t = np.arange(int(.09 * SR)) / SR
    air = unit(band(rng.standard_normal(len(t)), hz, hz * 2.2)) * np.minimum(1, t / .012) * np.exp(-t / .022)
    return add(y, .10 * air)
for i, (n, at) in enumerate(((171322, .962), (171322, 5.476), (171322, 28.896))):
    y = touch(n, at, .15, .52, damp=.045)
    save(f'case_eject_{i+1}', flick(unit(y + .8 * band(y, 1500, 6500)), 2200))
for i in range(3):
    save(f'hull_eject_{i+1}', flick(add(.9 * filt(touch(*HOLLOW[i]), 'high', 700), .5 * touch(*PLASTIC[i])), 1300))
