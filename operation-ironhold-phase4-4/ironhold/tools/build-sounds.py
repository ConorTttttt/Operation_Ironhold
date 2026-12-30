#!/usr/bin/env python3
"""Cuts and mixes the recordings in audio/ from their two CC0 sources (see audio/README.md).

    python3 tools/build-sounds.py <Free Firearm library, "Master Tracks" folder> <Kenney Impact Sounds, "Audio" folder> audio

Needs numpy, scipy and soundfile. The game does not need this script, only its output.
"""
import sys
from pathlib import Path
import numpy as np
import soundfile as sf
from scipy.signal import butter, resample_poly, sosfilt, sosfiltfilt

GUNS, KENNEY, OUT = map(Path, sys.argv[1:4])
SR = 48000
rng = np.random.default_rng(7)          # the same files every time

def load(path):
    x, sr = sf.read(path, always_2d=True)
    g = np.gcd(sr, SR)
    return resample_poly(x, SR // g, sr // g, axis=0)
def filt(x, kind, hz, order=2):
    return sosfilt(butter(order, hz, kind, fs=SR, output='sos'), x, axis=0)
def band(x, lo, hi):
    return sosfiltfilt(butter(2, [lo, hi], 'band', fs=SR, output='sos'), x, axis=0)
def mono(x):
    return x.mean(1, keepdims=True)
def fades(x, a=.001, b=.05):
    x = x.copy(); n, m = max(1, int(a * SR)), int(min(b, len(x) / SR / 2) * SR)
    x[:n] *= np.linspace(0, 1, n)[:, None]
    x[-m:] *= (np.linspace(1, 0, m) ** 2)[:, None]
    return x
def save(name, x, peak=.94):
    x = x / np.abs(x).max() * peak
    sf.write(OUT / f'{name}.flac', x, SR, subtype='PCM_16')

def shots(path):
    """The start of every shot in a recording."""
    x = load(path); m = np.abs(x).max(1); loud = np.flatnonzero(m > m.max() * .3)
    starts = loud[np.flatnonzero(np.diff(loud, prepend=-SR * 9) > SR)]
    out = []
    for s in starts:
        near = m[max(0, s - 480):s + 1]
        out.append(max(0, s - 480) + int(np.argmax(near > m[s] * .15)) - 24)
    return x, [max(0, s) for s in out]
def cut(x, start, seconds):
    y = x[start:start + int(seconds * SR)]
    return np.pad(y, ((0, int(seconds * SR) - len(y)), (0, 0)))

def thump(seconds, f0, f1, drop, length):
    t = np.arange(int(seconds * SR)) / SR
    hz = f1 + (f0 - f1) * np.exp(-t / drop)
    return (np.sin(2 * np.pi * np.cumsum(hz) / SR) * np.exp(-t / length) * np.minimum(1, t / .0015))[:, None]

def gun(name, near, behind, far, seconds, low, drive, hold, count, body):
    """A microphone in the open hears a crack and little else. Players expect to feel the shot, so
    the recording is thickened: the shooter's own side, a low thump, and soft clipping."""
    tracks = [(x, s) for f in near for x, ss in [shots(GUNS / f)] for s in ss][:count]
    back = [(x, s) for f in behind for x, ss in [shots(GUNS / f)] for s in ss]
    t = np.arange(int(seconds * SR)) / SR
    for i, (x, s) in enumerate(tracks):
        a = filt(cut(x, s, seconds), 'high', 45); a /= np.abs(a).max()
        bx, bs = back[i % len(back)]
        b = filt(cut(bx, bs, seconds), 'high', 160); b /= np.abs(b).max()
        y = a + .55 * b + body * band(a, 130, 480)
        y = np.tanh(y * drive) / np.tanh(drive)
        y += low[4] * thump(seconds, *low[:4])
        y = filt(y, 'low', 13000)
        y *= np.where(t < hold, 1, np.exp(-(t - hold) / (seconds * .30)))[:, None]
        save(f'{name}_{i+1}', fades(y, .0004, .15))
    distant = [(x, s) for f in far for x, ss in [shots(GUNS / f)] for s in ss][:2]
    for i, (x, s) in enumerate(distant):
        y = filt(mono(cut(x, s, 1.5)), 'high', 60); y /= np.abs(y).max()
        y = filt(np.tanh(y * 2.2), 'low', 5200)
        y *= np.exp(-np.maximum(0, np.arange(len(y)) / SR - .25) / .5)[:, None]
        save(f'{name}_far_{i+1}', fades(y, .0008, .3))

#    near            behind          far                      s    f0  f1  drop length level drive hold n  body
gun('rifle', ['AR-15/D_31.wav', 'AR-15/D_32.wav'], ['AR-15/D_27.wav', 'AR-15/D_29.wav'],
    ['AR-15/D_25.wav'], .75, (170, 58, .018, .040, .30), 4.0, .07, 4, .9)
gun('shotgun', ['Charles Daly/H_19.wav', 'Charles Daly/H_21.wav'], ['Charles Daly/H_18.wav', 'Charles Daly/H_20.wav'],
    ['Charles Daly/H_15.wav'], 1.1, (150, 46, .028, .065, .42), 5.5, .12, 3, 1.3)
gun('pistol', ['Walther PPQ/X_39.wav', 'Walther PPQ/X_41.wav'], ['Walther PPQ/X_38.wav', 'Walther PPQ/X_40.wav'],
    ['Walther PPQ/X_31.wav'], .6, (210, 75, .014, .030, .26), 3.4, .05, 4, .7)
gun('sniper', ['Tikka/W_27.wav', 'Tikka/W_29.wav'], ['Tikka/W_26.wav', 'Tikka/W_28.wav'],
    ['Tikka/W_23.wav'], 1.5, (140, 42, .035, .085, .42), 6.0, .16, 3, 1.2)

def trimmed(name):
    x = mono(load(KENNEY / f'{name}.ogg')); m = np.abs(x[:, 0]); i = int(np.argmax(m > m.max() * .04))
    end = len(m) - int(np.argmax(m[::-1] > m.max() * .003))
    return x[max(0, i - 48):end]
def add(*layers):
    y = np.zeros((max(len(x) for x, _ in layers), 1))
    for x, g in layers: y[:len(x)] += x / np.abs(x).max() * g
    return y
def pitched(x, up):
    n = int(len(x) / up)
    return np.interp(np.arange(n) * up, np.arange(len(x)), x[:, 0])[:, None]
def grit(seconds, lo, hi):
    """Loose bits thrown up by a bullet or a boot."""
    n = int(seconds * SR); t = np.arange(n) / SR
    x = rng.standard_normal((n, 1)) * (rng.random((n, 1)) < .06)
    return band(x, lo, hi) * np.exp(-t / (seconds / 4))[:, None]

def part(name, file, start, end, body=0, up=1.0):
    """A click or slide. The microphones caught these as thin spikes, so they are pressed flatter, and
    body adds a dull knock under the loudest moment for parts with weight behind them."""
    y = filt(mono(load(GUNS / file)[int(start * SR):int(end * SR)]), 'high', 110)
    y = np.tanh(y / np.abs(y).max() * 5) / np.tanh(5)
    if body:
        knock = pitched(trimmed(f'impactPlate_light_00{int(body * 100) % 5}'), up)[:int(.16 * SR)]
        knock = fades(filt(knock, 'low', 2600), .001, .08) / np.abs(knock).max() * body
        at = max(0, int(np.argmax(np.abs(y[:, 0]))) - 48)
        knock = knock[:len(y) - at]; y[at:at + len(knock)] += knock
    save(name, fades(y, .003, .08))
part('rifle_magout', 'AR-15/D_5.wav', 1.18, 1.78, 0.4, 1.1);   part('rifle_magin', 'AR-15/D_4.wav', .94, 1.46, 0.8, 0.8)
part('rifle_bolt', 'AR-15/D_13.wav', .33, .66, 0.8, 0.95);      part('rifle_dry', 'AR-15/D_16.wav', .36, .56)
part('rifle_draw', 'AR-15/D_14.wav', .50, .95, 0.6, 1.0);      part('rifle_select', 'AR-15/D_19.wav', .31, .48)
part('pistol_magout', 'Walther PPQ/X_5.wav', 1.34, 1.66); part('pistol_magin', 'Walther PPQ/X_4.wav', .82, 1.16, 0.6, 1.05)
part('pistol_bolt', 'Walther PPQ/X_17.wav', 1.14, 1.36, 0.6, 1.2);  part('pistol_dry', 'Walther PPQ/X_18.wav', .55, .75)
part('shotgun_shell_1', 'Nova/O_3.wav', 1.30, 2.00, 0.5, 1.0); part('shotgun_shell_2', 'Nova/O_3.wav', 6.75, 7.55, 0.5, 1.05)
part('shotgun_shell_3', 'Nova/O_3.wav', 11.65, 12.40, 0.5, 0.95)
part('shotgun_back', 'Charles Daly/H_4.wav', .90, 1.30, 0.8, 0.75); part('shotgun_forward', 'Charles Daly/H_5.wav', 1.12, 1.46, 0.9, 0.65)
part('shotgun_dry', 'Charles Daly/H_8.wav', 1.00, 1.18)
part('sniper_magout', 'Tikka/W_5.wav', 1.06, 1.36, 0.4, 1.0);  part('sniper_magin', 'Tikka/W_4.wav', .92, 1.36, 0.7, 0.85)
part('sniper_back', 'Tikka/W_16.wav', .28, .82, 0.7, 0.85);     part('sniper_forward', 'Tikka/W_16.wav', .85, 1.45, 0.8, 0.75)
part('sniper_dry', 'Tikka/W_13.wav', .40, .60)

for i in range(5):
    step, n = trimmed(f'footstep_concrete_00{i}'), i + 1
    save(f'step_concrete_{n}', fades(add((filt(step, 'high', 70), 1), (grit(.09, 1800, 7000), .12))))
    save(f'step_metal_{n}', fades(add((step, .8), (pitched(trimmed(f'impactPlate_light_00{i}'), .72), .45),
                                      (pitched(trimmed(f'impactMetal_medium_00{i}'), .5), .22))[:int(.4 * SR)], b=.25))
    save(f'step_wood_{n}', fades(add((trimmed(f'footstep_wood_00{i}'), 1), (pitched(trimmed(f'impactWood_light_00{i}'), .8), .25))))
for i in range(4):
    n = i + 1; t = lambda s: trimmed(f'{s}_00{i}')
    save(f'hit_metal_{n}', fades(add((t('impactPlate_medium'), 1), (pitched(t('impactMetal_light'), 1.25), .7), (grit(.05, 3000, 12000), .5))))
    save(f'hit_concrete_{n}', fades(add((filt(pitched(t('impactMining'), 1.15), 'high', 170), 1), (grit(.22, 1500, 9000), .55))))
    save(f'hit_wood_{n}', fades(add((filt(t('impactWood_heavy'), 'high', 110), 1), (pitched(t('impactPlank_medium'), 1.2), .6), (grit(.12, 1200, 6000), .35))))
    save(f'hit_flesh_{n}', fades(add((filt(t('impactPunch_heavy'), 'high', 90), 1), (grit(.05, 700, 4000), .3), (pitched(t('impactSoft_medium'), 1.1), .7))))
    save(f'land_{n}', fades(add((filt(pitched(t('footstep_concrete'), .75), 'high', 60), 1), (grit(.16, 1500, 6000), .25), (pitched(t('impactSoft_heavy'), .8), .8))))
for i in range(2):
    save(f'kill_{i+1}', fades(add((t('impactPunch_heavy'), .8), (pitched(trimmed(f'impactBell_heavy_00{i}'), 1.5), .8),
                                  (pitched(trimmed(f'impactMetal_heavy_00{i}'), .9), .5), (thump(.3, 170, 60, .025, .05), .5)), b=.12))
for i in range(3):
    save(f'shell_{i+1}', fades(pitched(trimmed(f'impactMetal_light_00{i}'), 1.9)))
