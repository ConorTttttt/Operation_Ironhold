#!/usr/bin/env python3
"""Makes the shots of the guns in multiplayer/arsenal.js out of the recordings already in audio/.

    python3 tools/build-gun-sounds.py audio

Needs numpy, scipy and soundfile. The game does not need this script, only its output.
"""
import sys
from pathlib import Path
import numpy as np
import soundfile as sf
from scipy.signal import butter, sosfilt

AUDIO, SR = Path(sys.argv[1]), 48000

def load(name):
    return sf.read(AUDIO / f'{name}.flac', always_2d=True)[0]
def filt(x, kind, hz, order=2):
    return sosfilt(butter(order, hz, kind, fs=SR, output='sos'), x, axis=0)
def pitched(x, up):
    """Faster and higher, or below 1 slower and deeper."""
    at = np.arange(int(len(x) / up)) * up
    return np.stack([np.interp(at, np.arange(len(x)), c) for c in x.T], 1)
def thump(seconds, f0, f1, drop, length):
    t = np.arange(int(seconds * SR)) / SR
    hz = f1 + (f0 - f1) * np.exp(-t / drop)
    return (np.sin(2 * np.pi * np.cumsum(hz) / SR) * np.exp(-t / length) * np.minimum(1, t / .0015))[:, None]
def fade(x, seconds, start):
    t = np.arange(len(x)) / SR
    return x * np.exp(-np.maximum(0, t - start) / seconds)[:, None]
def add(*layers):
    y = np.zeros((max(len(x) for x, _ in layers), max(x.shape[1] for x, _ in layers)))
    for x, g in layers: y[:len(x)] += x * g / np.abs(x).max()
    return y
def save(name, x, peak=.94):
    n = min(len(x), int(.05 * SR)); x = x.copy(); x[-n:] *= (np.linspace(1, 0, n) ** 2)[:, None]
    sf.write(AUDIO / f'{name}.flac', x / np.abs(x).max() * peak, SR, subtype='PCM_16')
def punch(x, drive):
    x = x / np.abs(x).max(); return np.tanh(x * drive) / np.tanh(drive)

def crack(seed, shot, seconds=.9):
    """The snap of a bullet faster than sound, which no suppressor hides, and its slap off the containers."""
    rng, n = np.random.default_rng(seed), int(seconds * SR); t = np.arange(n) / SR
    snap = filt(rng.standard_normal((n, 2)), 'high', 1700) * (np.exp(-t / .0045) + .16 * np.exp(-t / .028))[:, None]
    snap /= np.abs(snap).max()
    real = fade(filt(shot[:n], 'high', 2200), .02, .004); snap[:len(real)] += .9 * real / np.abs(real).max()
    wave = np.where(t < .0009, 1 - 2 * t / .0009, 0)[:, None]          # the pressure jump itself
    out = snap + .7 * wave
    for delay, level, dull in (.052, .26, 6500), (.097, .17, 4800), (.165, .10, 3400):
        at = int((delay + rng.uniform(-.006, .006)) * SR); out[at:] += level * filt(snap, 'low', dull)[:n - at] * rng.uniform(.6, 1, 2)
    return out

def roar(shot, tail):
    """The rolling part of a big shot. The recording's own dies in a moment, so its level is evened out and faded afresh."""
    x = filt(filt(shot, 'high', 420), 'low', 5200)
    level = np.sqrt(filt((x ** 2).mean(1, keepdims=True), 'low', 25, 1).clip(1e-9))
    x = x / (level + .002 * level.max()); t = np.arange(len(x)) / SR
    return x * (np.exp(-t / tail) * np.minimum(1, t / .002))[:, None]

for i in 1, 2, 3:
    rifle, pistol = load(f'rifle_{i}'), load(f'pistol_{i}')
    shotgun, sniper = load(f'shotgun_{i}'), load(f'sniper_{i}')
    # The walnut rifle: a bigger, slower round than the M4's.
    save(f'wr62_{i}', punch(add((pitched(rifle, .80), 1), (filt(pitched(shotgun, 1.15), 'low', 900), .35), (thump(.35, 150, 50, .022, .06), .35)), 1.6))
    # The drum shotgun: the pump gun's shot, shorter and brighter, as the next one is close behind.
    save(f'ds12_{i}', fade(punch(add((pitched(shotgun, 1.14), 1), (filt(rifle, 'high', 1800), .22)), 1.4), .16, .12))
    # The long steel pistol: a pistol's crack with a rifle's weight under it.
    save(f'h50_{i}', punch(add((pitched(pistol, .72), 1), (filt(pitched(sniper, 1.2), 'low', 1200), .5), (thump(.35, 165, 48, .025, .07), .45)), 1.8))
    # A suppressor takes the crack off and leaves a puff and the working of the action.
    puff = lambda x, lo, hi, tail: fade(filt(filt(x, 'high', lo), 'low', hi, 4), tail, .012)
    save(f'q9_{i}', add((puff(pitched(pistol, 1.1), 110, 2100, .045), 1), (thump(.12, 190, 90, .012, .025), .30), (filt(load('pistol_bolt'), 'high', 900), .10)), .80)
    body = punch(add((puff(sniper, 90, 6500, .14), 1), (filt(rifle, 'high', 1500), .30), (thump(.3, 140, 50, .022, .055), .40), (filt(load('rifle_bolt'), 'high', 900), .14)), 2.2)
# Loud on a small speaker too, which plays nothing under about 400 Hz: a long roar above that, not more thump.
    save(f'sa8_{i}', punch(add((body, .50), (crack(i, sniper), 1), (roar(sniper, .10), .80), (roar(sniper, .32), .16)), 2.6))
    # The MP5: a pistol round from a longer barrel, tight and dry. Shots come fast, so each ends soon.
    save(f'mp5_{i}', fade(punch(add((pitched(pistol, .94), 1), (filt(pitched(rifle, 1.2), 'high', 1400), .38), (thump(.16, 190, 75, .014, .030), .30), (filt(load('pistol_bolt'), 'high', 1200), .07)), 1.5), .075, .040))
    # The Uzi: lower and looser, with its heavy bolt clacking home.
    save(f'uzi_{i}', fade(punch(add((pitched(pistol, .82), 1), (filt(pitched(shotgun, 1.5), 'low', 1300), .30), (filt(load('rifle_bolt'), 'high', 1000), .20), (thump(.16, 170, 65, .016, .034), .34)), 1.9), .065, .034))
    # The AR-10: the M4's crack on a heavier round, between it and the sniper rifles.
    save(f'ar10_{i}', punch(add((pitched(rifle, .88), 1), (filt(pitched(sniper, 1.12), 'high', 300), .42), (thump(.35, 145, 48, .022, .06), .38)), 1.8))
for i in 1, 2:
    save(f'mp5_far_{i}', fade(pitched(load(f'pistol_far_{i}'), .95), .16, .08))
    save(f'uzi_far_{i}', fade(pitched(load(f'pistol_far_{i}'), .82), .15, .07))
    save(f'ar10_far_{i}', add((pitched(load(f'rifle_far_{i}'), .88), 1), (pitched(load(f'sniper_far_{i}'), 1.1), .45)))
    save(f'wr62_far_{i}', pitched(load(f'rifle_far_{i}'), .82))
    save(f'ds12_far_{i}', pitched(load(f'shotgun_far_{i}'), 1.12))
    save(f'h50_far_{i}', add((pitched(load(f'pistol_far_{i}'), .74), 1), (filt(load(f'shotgun_far_{i}'), 'low', 700), .4)))
    save(f'q9_far_{i}', fade(filt(load(f'pistol_far_{i}'), 'low', 900, 4), .07, .02), .7)
    save(f'sa8_far_{i}', add((fade(filt(load(f'sniper_far_{i}'), 'low', 2200, 4), .22, .05), .7), (filt(crack(i + 5, load(f'sniper_{i}')), 'low', 7000).mean(1, keepdims=True), 1)), .9)
