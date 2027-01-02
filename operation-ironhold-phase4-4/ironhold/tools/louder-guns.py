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
def boom(x, rng, tail):
    """The weight behind it: the same shot an octave down, and air rolling away after."""
    deep = np.zeros_like(x); d = filt(filt(pitched(x, .5), 'low', 320), 'high', 60)[:len(x)]; deep[:len(d)] = d
    roll = filt(filt(rng.standard_normal(x.shape).mean(1, keepdims=True), 'low', 180), 'high', 60); t = clock(x)
    return unit(deep) * np.exp(-t / (tail * 1.6)) + .8 * unit(roll) * np.minimum(1, t / .010) * np.exp(-t / tail)
def slap(x, rng, much):
    """Off the nearest walls and back."""
    y = x.copy(); dull = filt(x, 'low', 3600)
    for delay, level in (.043, .8), (.078, .55), (.127, .35):
        at = int((delay + rng.uniform(-.004, .004)) * SR)
        if at < len(x): y[at:] += much * level * dull[:len(x) - at] * rng.uniform(.6, 1, 2)
    return y

# Small speakers lose the lowest notes, so the punch sweeps down through 100 to 200 Hz on its way.
#         hold  tail  snap  spit   bark  punch (from, to, tail)   low  boom (level, tail)  slap  drive
GUNS = {
    'rifle'  : (.027, .032, .60, .007, .80, (200, 80, .060), .80, (.55, .070), .22, 1.5),
    'wr62'   : (.035, .042, .55, .008, .90, (180, 70, .085), .95, (.70, .100), .25, 1.7),
    'mp5'    : (.020, .022, .55, .005, .75, (215, 95, .042), .72, (.40, .045), .14, 1.4),
    'uzi'    : (.020, .020, .50, .006, .85, (190, 88, .038), .78, (.40, .040), .12, 1.6),
    'ar10'   : (.037, .050, .60, .008, .85, (180, 68, .090), .95, (.70, .110), .30, 1.6),
    'shotgun': (.062, .075, .50, .013, .95, (170, 59, .130), 1.15, (.95, .190), .32, 1.8),
    'ds12'   : (.050, .055, .55, .011, .95, (175, 62, .100), 1.05, (.80, .130), .22, 1.7),
    'pistol' : (.022, .030, .65, .006, .75, (220, 92, .055), .80, (.50, .065), .22, 1.5),
    'h50'    : (.043, .060, .60, .009, .95, (180, 62, .110), 1.10, (.85, .140), .32, 1.7),
    'sniper' : (.062, .100, .70, .012, .95, (165, 55, .150), 1.15, (1.0, .240), .42, 1.8),
    # the quiet two get more bite but stay quiet guns
    'q9'     : (.010, .014, .08, .004, .28, (200, 106, .030), .40, (.25, .035), .0, .9),
    'sa8'    : (.018, .040, .20, .006, .42, (165, 65, .080), .70, (.55, .110), .15, 1.1),
}
for g, (name, (hold, tail, edge, spit, mid, (f0, f1, ft), low, (deep, roll), walls, much)) in enumerate(GUNS.items()):
    for path in sorted(CLEAN.glob(f'{name}_[0-9].flac')):
        i = int(path.stem[-1]); rng = np.random.default_rng(100 * g + i)
        x = sf.read(path, always_2d=True)[0]
        if x.shape[1] == 1: x = np.repeat(x, 2, 1)
        y = filt(unit(x), 'high', 150) + .55 * mid * bark(x, hold, tail) + edge * snap(rng, len(x), spit)
        y = np.tanh(slap(y, rng, walls) * much)            # squashed without the low end, which would smother it
        y = filt(y, 'low', 8000, 1); chest = filt(filt(y, 'low', 420), 'high', 130)
        y = y + .9 * chest + .58 * low * punch(len(x), f0, f1, ft) + .75 * deep * boom(x, rng, roll)
        y = filt(filt(np.tanh(y * 1.1), 'high', 52), 'low', 12500)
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
