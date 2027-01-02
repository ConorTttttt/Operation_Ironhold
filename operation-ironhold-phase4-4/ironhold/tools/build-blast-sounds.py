#!/usr/bin/env python3
"""Mixes audio/blast_* (a grenade going off near you) and audio/blast_far_* (across the map).

    python3 tools/build-blast-sounds.py <folder of Freesound recordings> audio

The folder holds the CC0 recordings listed in audio/README.md under Grenades, each named by its
Freesound number: 67469.flac and so on. Needs numpy, scipy and soundfile. The game needs only the output.

The weight sits between 100 Hz and 2 kHz, not below: small speakers play it, and it leaves room for
the rest of the fight. Both start at once, hard. The distant war in audio/war swells up slowly and has
no edge, which is how a player knows that this one is in the match.
"""
import sys
from pathlib import Path
import numpy as np
import soundfile as sf
from scipy.signal import butter, resample_poly, sosfilt

TAKES, OUT = map(Path, sys.argv[1:3])
SR = 48000

def filt(x, kind, hz, order=2):
    return sosfilt(butter(order, hz, kind, fs=SR, output='sos'), x, axis=0)
def unit(x):
    return x / np.abs(x).max()
def clock(x):
    return np.arange(len(x))[:, None] / SR
def take(number, seconds, rate=1., at=0.):
    """A recording from its bang on, in mono."""
    x, sr = sf.read(TAKES / f'{number}.flac', always_2d=True); g = np.gcd(sr, SR)
    x = resample_poly(x.mean(1), SR // g, sr // g); loud = np.abs(x)
    s = max(0, int(np.argmax(loud > loud.max() * .3)) - 48) + int(at * SR)
    x = x[s:]; x = np.interp(np.arange(0, len(x) - 1, rate), np.arange(len(x)), x)
    y = np.zeros((int(seconds * SR), 1)); n = min(len(x), len(y)); y[:n, 0] = x[:n]
    return y
def even(x, hold, tail, hz=18):
    """Holds a sound at full strength for `hold` seconds, then lets it go: what makes it big."""
    size = np.sqrt(filt((x ** 2).mean(1, keepdims=True), 'low', hz, 1).clip(1e-10))
    x = x / (size + .02 * size.max()); t = clock(x)
    x = x * np.exp(-np.maximum(0, t - hold) / tail) * np.minimum(1, t / .0006)
    return x / np.sqrt((x[:int((hold + .05) * SR)] ** 2).mean())
def wide(x, rng, ms=9):
    """Two sides that differ a little after the bang itself."""
    d = int(ms / 1000 * SR); late = np.concatenate([np.zeros((d, 1)), x[:-d]])
    return np.concatenate([x + .35 * late, x - .35 * late], 1)
def save(name, x, peak=.96):
    n = int(.25 * SR); x = x.copy(); x[-n:] *= (np.linspace(1, 0, n) ** 2)[:, None]
    sf.write(OUT / f'{name}.flac', unit(x) * peak, SR, subtype='PCM_16')

LONG = 2.3
for i, (grenade, rate, deep) in enumerate(((67469, .92, 1.0), (67471, .86, .92), (67469, .80, 1.08))):
    rng = np.random.default_rng(40 + i); n = int(LONG * SR); t = np.arange(n)[:, None] / SR
    edge = filt(rng.standard_normal((n, 1)), 'high', 1400) * np.exp(-t / .011)
    edge = unit(edge) + np.where(t < .0009, 1 - 2 * t / .0009, 0)
    crack = unit(take(grenade, LONG, rate)) * np.exp(-t / .10)
    field = take(165808, LONG, (.94, 1.0, .88)[i])
    roar = even(filt(filt(field, 'high', 170), 'low', 4200), .14, (.33, .30, .36)[i])
    low = even(filt(filt(take(182429, LONG, deep), 'high', 52), 'low', 300), .14, .28)
    fall = take(165808, LONG, (1.1, 1.2, 1.0)[i], .7)                        # earth and stones coming down
    fall = even(filt(fall, 'high', 1300), .5, .55, 8) * np.clip((t - .16) / .25, 0, 1)
    y = .9 * edge + .95 * crack + .34 * roar
    y = np.tanh(y * 2.0) + .48 * low
    y = np.tanh(y * 1.15) + .085 * fall
    save(f'blast_{i+1}', filt(wide(y, rng), 'high', 45))

for i, (grenade, rate) in enumerate(((67469, .74), (67471, .70))):
    rng = np.random.default_rng(50 + i); n = int(2.8 * SR); t = np.arange(n)[:, None] / SR
    crack = filt(unit(take(grenade, 2.8, rate)) * np.exp(-t / .09), 'low', 2600)
    roll = even(filt(filt(take(165808, 2.8, (.72, .66)[i]), 'high', 58), 'low', 800), .16, .62)
    y = np.tanh(1.5 * (1.0 * crack + .42 * roll))
    for delay, level in (.19, .30), (.41, .20), (.74, .12):                  # off the far walls
        at = int((delay + rng.uniform(-.02, .02)) * SR); y[at:] += level * filt(y, 'low', 900)[:n - at]
    save(f'blast_far_{i+1}', filt(wide(y, rng, 14), 'high', 45), .94)
