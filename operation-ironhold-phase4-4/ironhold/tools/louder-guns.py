#!/usr/bin/env python3
"""The last step for every gun's shot: makes the clean shots hit harder. Also makes audio/headshot_*.

    python3 tools/louder-guns.py <folder of clean shots> <Kenney Impact Sounds, "Audio" folder> audio

The clean shots are what build-sounds.py and then build-gun-sounds.py make. They are also in this
repository's history, in audio/ at commit 5921689. Never feed it its own output: it would do
everything twice. Needs numpy, scipy and soundfile. The game needs only the output.

A shot already reaches full scale, so it can't simply be turned up. What makes one sound louder is
how long it stays near the top, above all from 500 Hz to 5 kHz, which every speaker can play.
"""
import sys
from pathlib import Path
import numpy as np
import soundfile as sf
from scipy.signal import butter, sosfilt

CLEAN, KENNEY, OUT = map(Path, sys.argv[1:4])
SR = 48000

def filt(x, kind, hz, order=2):
    return sosfilt(butter(order, hz, kind, fs=SR, output='sos'), x, axis=0)
def unit(x):
    return x / np.abs(x).max()
def drive(x, much):
    return np.tanh(unit(x) * much) / np.tanh(much)
def clock(x):
    return np.arange(len(x))[:, None] / SR
def pitched(x, up):
    at = np.arange(int(len(x) / up)) * up
    return np.stack([np.interp(at, np.arange(len(x)), c) for c in x.T], 1)
def save(name, x, peak=.96, end=.04):
    n = min(len(x), int(end * SR)); x = x.copy(); x[-n:] *= (np.linspace(1, 0, n) ** 2)[:, None]
    sf.write(OUT / f'{name}.flac', unit(x) * peak, SR, subtype='PCM_16')

def snap(rng, n, tail):
    """The edge on the front: a pressure jump and a spit of bright noise."""
    t = np.arange(n)[:, None] / SR
    spit = filt(filt(rng.standard_normal((n, 2)), 'high', 1500), 'low', 9000) * np.exp(-t / tail)
    return unit(spit) + np.where(t < .0007, 1 - 2 * t / .0007, 0)
def bark(x, hold, tail):
    """The middle of the shot itself, kept at full strength for `hold` seconds, then let go."""
    m = filt(filt(x, 'high', 330), 'low', 5200)
    size = np.sqrt(filt((m ** 2).mean(1, keepdims=True), 'low', 60, 1).clip(1e-10))
    m = m / (size + .004 * size.max()); t = clock(m)
    m *= np.exp(-np.maximum(0, t - hold) / tail) * np.minimum(1, t / .0008)
    return m / np.sqrt((m[:int(hold * SR)] ** 2).mean())
def punch(n, f0, f1, tail):
    """Driven hard, so its overtones carry it on speakers that can't play the note itself."""
    t = np.arange(n)[:, None] / SR
    hz = f1 + (f0 - f1) * np.exp(-t / .02)
    return np.tanh(2.6 * np.sin(2 * np.pi * np.cumsum(hz, 0) / SR) * np.exp(-t / tail)) * np.minimum(1, t / .0012)
def slap(x, rng, much):
    """Off the nearest walls and back."""
    y = x.copy(); dull = filt(x, 'low', 3600)
    for delay, level in (.043, .8), (.078, .55), (.127, .35):
        at = int((delay + rng.uniform(-.004, .004)) * SR)
        if at < len(x): y[at:] += much * level * dull[:len(x) - at] * rng.uniform(.6, 1, 2)
    return y

#         hold  tail  snap  spit   bark  punch (from, to, tail)   low  slap  drive
GUNS = {
    'rifle'  : (0.027, .032, .80, .007, .85, (190, 62, .045), 0.31, .22, 1.6),
    'wr62'   : (0.035, .042, .75, .008, .95, (165, 54, .060), 0.38, .25, 1.8),
    'mp5'    : (0.020, .022, .70, .005, .80, (210, 80, .030), 0.26, .14, 1.5),
    'uzi'    : (0.020, .020, .62, .006, .90, (185, 70, .032), 0.30, .12, 1.8),
    'ar10'   : (0.037, .050, .85, .008, .90, (165, 52, .060), 0.37, .30, 1.7),
    'shotgun': (0.062, .075, .70, .013, 1.0, (150, 44, .090), 0.46, .32, 2.0),
    'ds12'   : (0.050, .055, .75, .011, 1.0, (160, 48, .070), 0.42, .22, 1.9),
    'pistol' : (0.022, .030, .85, .006, .80, (215, 78, .035), 0.28, .22, 1.6),
    'h50'    : (0.043, .060, .85, .009, 1.0, (165, 48, .075), 0.45, .32, 1.9),
    'sniper' : (0.062, .100, 1.0, .012, 1.0, (145, 40, .100), 0.48, .42, 2.0),
    # the quiet two get more bite but stay quiet guns
    'q9'     : (0.010, .014, .10, .004, .30, (200, 90, .022), 0.22, .0, 0.9),
    'sa8'    : (0.018, .040, .25, .006, .45, (150, 52, .050), 0.28, .15, 1.2),
}
for g, (name, (hold, tail, edge, spit, mid, (f0, f1, ft), low, walls, much)) in enumerate(GUNS.items()):
    for path in sorted(CLEAN.glob(f'{name}_[0-9].flac')):
        i = int(path.stem[-1]); rng = np.random.default_rng(100 * g + i)
        x = sf.read(path, always_2d=True)[0]
        if x.shape[1] == 1: x = np.repeat(x, 2, 1)
        y = filt(unit(x), 'high', 150) + .55 * mid * bark(x, hold, tail) + edge * snap(rng, len(x), spit)
        y = np.tanh(slap(y, rng, walls) * much)            # squashed without the low end, which would smother it
        y = y + low * punch(len(x), f0, f1, ft) + .35 * filt(unit(x), 'low', 150)
        y = np.tanh(y * 1.15)
        y = filt(filt(y, 'high', 38), 'low', 12500)
        save(path.stem, y, .80 if name == 'q9' else .96)
    for path in sorted(CLEAN.glob(f'{name}_far_*.flac')):
        x = sf.read(path, always_2d=True)[0]
        save(path.stem, x if name in ('q9', 'sa8') else .5 * unit(x) + .6 * drive(x, 2.6), float(np.abs(x).max()))

# A headshot, for the one who fired it: the ring of a struck helmet, a crack and a dull wet blow.
def kenney(name, up):
    x = sf.read(KENNEY / f'{name}.ogg', always_2d=True)[0].mean(1, keepdims=True)
    x = x[max(0, int(np.argmax(np.abs(x) > np.abs(x).max() * .1)) - 24):]
    return unit(pitched(x, up))
def mix(seconds, *layers):
    y = np.zeros((int(seconds * SR), 1))
    for x, level, delay in layers:
        at = int(delay * SR); part = x[:len(y) - at]; y[at:at + len(part)] += level * part
    return y
for i in range(3):
    t = np.arange(int(.42 * SR))[:, None] / SR; base = (2050, 2160, 1960)[i]
    ring = sum(a * np.sin(2 * np.pi * base * r * t) * np.exp(-t / d) for r, a, d in
               ((1, 1, .085), (1.506, .55, .060), (2.23, .40, .035), (2.94, .22, .020))) * np.minimum(1, t / .0006)
    flesh = sf.read(OUT / f'hit_flesh_{i+1}.flac', always_2d=True)[0].mean(1, keepdims=True)
    y = mix(.42, (unit(ring), .62, 0), (filt(kenney(f'impactMetal_medium_00{i}', 1.25), 'high', 500), .60, 0),
            (filt(kenney(f'impactWood_heavy_00{i}', 1.5), 'high', 500), .85, .004), (unit(flesh), .55, .008))
    save(f'headshot_{i+1}', drive(y, 2.0), .94, .08)
