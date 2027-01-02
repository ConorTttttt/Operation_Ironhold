#!/usr/bin/env python3
"""Makes the sounds of the hands on the guns: magazines, shells, bolts, slides and the pump.

    python3 tools/build-reload-sounds.py <folder of Freesound recordings> <Kenney Impact Sounds, "Audio" folder> <first> audio

The first folder holds the CC0 recordings listed in audio/README.md under Reloading, each named by its
Freesound number: 142893.flac and so on. Needs numpy, scipy and soundfile. <first> is
a folder that build-sounds.py has written to: some of its clicks are layered in here, and the file of the
same name in audio is replaced by the result. The game needs only the output.

A microphone near a gun hears mostly the thin tick of metal. What makes a reload feel solid is the
knock in the hands, so every moment where something stops gets a short dull one under it. That moment
comes LEAD seconds into the file, the same number the game uses to line it up with the animation.
"""
import sys
from pathlib import Path
import numpy as np
import soundfile as sf
from scipy.signal import butter, resample_poly, sosfilt, sosfiltfilt

TAKES, KENNEY, FIRST, OUT = map(Path, sys.argv[1:5])
SR = 48000
LEAD = dict(magout=.03, magin=.16, back=.08, forward=.05, shell=.15, pump=.15)

def filt(x, kind, hz, order=2):
    return sosfilt(butter(order, hz, kind, fs=SR, output='sos'), x)
def band(x, lo, hi):
    return sosfiltfilt(butter(1, [lo, hi], 'band', fs=SR, output='sos'), x)
def unit(x):
    return x / np.abs(x).max()
def slower(x, rate):
    return np.interp(np.arange(0, len(x) - 1, rate), np.arange(len(x)), x)
def read(path):
    x, sr = sf.read(path, always_2d=True); g = np.gcd(sr, SR)
    return resample_poly(x.mean(1), SR // g, sr // g)
def take(number, hit, before, after, rate=1.):
    """The recording around the knock nearest to `hit`, and how long after its start that knock is."""
    x = filt(read(TAKES / f'{number}.flac') if isinstance(number, int) else read(FIRST / f'{number}.flac'), 'high', 90)
    near = slice(int(max(0, hit - .03) * SR), int((hit + .03) * SR)); at = near.start + int(np.abs(x[near]).argmax())
    start = max(0, at - int(before * rate * SR))
    return ends(unit(slower(x[start:at + int(after * rate * SR)], rate)), .004, .05), (at - start) / SR / rate
def knock(name, rate, length=.16, low=2400):
    x = read(KENNEY / f'{name}.ogg'); m = np.abs(x); x = x[max(0, int(np.argmax(m > m.max() * .1)) - 30):]
    return ends(unit(filt(slower(x, rate)[:int(length * SR)], 'low', low)), .0008, length * .7)
def thump(f0, f1, length):
    t = np.arange(int(length * 5 * SR)) / SR
    return np.sin(2 * np.pi * np.cumsum(f1 + (f0 - f1) * np.exp(-t / .015)) / SR) * np.exp(-t / length) * np.minimum(1, t / .0015)
def ends(x, a=.002, b=.05):
    x = x.copy(); n, m = max(1, min(len(x) // 2, int(a * SR))), min(len(x) // 2, int(b * SR))
    x[:n] *= np.linspace(0, 1, n); x[-m:] *= np.linspace(1, 0, m) ** 1.6
    return x
def full(x, drive=4.):
    """Presses the spikes of a recording flatter and brings up what is under them."""
    x = np.tanh(unit(x) * drive) / np.tanh(drive)
    x = x + 1.5 * band(x, 450, 1900) + .5 * band(x, 1500, 3600)
    return unit(filt(x, 'low', 8500, 1))
def mix(seconds, *layers):
    y = np.zeros(int(seconds * SR))
    for x, level, at in layers:
        at = int(at * SR)
        if at < 0: x = ends(x[-at:], .006, .001); at = 0
        p = x[:len(y) - at]; y[at:at + len(p)] += level * p
    return y
def save(name, x, loud, drive=1.6):
    """Equally loud for the strongest 60 ms, whatever the recording."""
    x = np.tanh(unit(x) * drive) / np.tanh(drive); n = int(.06 * SR)
    x = x * loud / np.sqrt(np.convolve(np.pad(x, n) ** 2, np.ones(n) / n, 'valid').max())
    top = np.abs(x).max()
    if top > .94: x = np.tanh(x / .94) * .94
    sf.write(OUT / f'{name}.flac', ends(x, .002, .08), SR, subtype='PCM_16')

def part(name, step, seconds, takes, under, weight, loud):
    """takes: [(recording, second of the knock, level, rate)], under: (Kenney knock, rate)"""
    lead = LEAD[step]; layers = []
    for number, hit, level, rate in takes:
        x, at = take(number, hit, lead, seconds - lead, rate)
        if step in ('magin', 'shell'):                     # bring up the scrape of it going in
            n = int((at - .006) * SR); x[:n] *= np.minimum(7, .30 / max(1e-3, np.abs(x[:n]).max())) if n > 0 else 1
        layers.append((full(x), level, lead - at))
    file, rate = under
    layers += [(knock(file, rate), weight, lead), (thump(300 * rate, 130 * rate, .022), weight * .5, lead)]
    save(name, mix(seconds, *layers), loud)

# an arm moving in its sleeve, and a fresh magazine drawn from its pouch: cloth, with the kit under it
for i, (at, old) in enumerate([(.0, .20), (.34, .14), (.02, .08)], 1):
    cloth = read(TAKES / '329358.flac')[int(at * SR):]
    sleeve = ends(unit(filt(filt(slower(cloth[:int(.3 * SR)], (.85, .95, .78)[i - 1]), 'high', 300), 'low', 5200)), .03, .15)
    kit = filt(slower(read(FIRST / 'rifle_draw.flac')[int(old * SR):], (.74, .82, .68)[i - 1]), 'low', 3600)
    save(f'reach_{i}', mix(.34, (sleeve, 1, 0), (ends(unit(kit), .02, .1), .22, .05)), .07)
    x, at = take(393732, (12.97, 13.45, 4.63)[i - 1], .10, .16, .85)
    save(f'pouch_{i}', mix(.44, (sleeve, .9, 0), (ends(full(x), .01, .08), .55, .22 - at), (sleeve[::-1], .5, .16)), .10)

# the M4: the magazine, then the bolt let go with the thumb
part('rifle_magout', 'magout', .36, [(393732, 5.00, 1, .95), ('rifle_magout', .222, .5, 1)], ('impactPlate_light_001', .9), .5, .15)
part('rifle_magin', 'magin', .48, [(393732, 11.09, 1, .95), ('rifle_magin', .347, .6, .95)], ('impactWood_medium_001', .95), 0.51, .22)
part('rifle_forward', 'forward', .40, [(142893, 9.33, 1, .95), (142893, 3.74, .6, .95)], ('impactPlate_medium_002', .85), .8, .24)

# the WR-62: a steel magazine rocked in, and a long loose bolt
part('ak_magout', 'magout', .38, [(393732, 16.22, 1, .80)], ('impactMetal_light_001', .7), .6, .16)
part('ak_magin', 'magin', .50, [(393732, 18.11, 1, .80), (456195, 5.38, .5, .72)], ('impactPlate_medium_001', .72), 0.54, .23)
part('ak_back', 'back', .34, [(142892, 4.65, 1, .95)], ('impactPlate_medium_000', .8), .6, .19)
part('ak_forward', 'forward', .44, [(142892, 6.43, 1, .92)], ('impactPlate_heavy_001', .9), .85, .25)

# the two big rifles, 7.62 and up
part('battle_magout', 'magout', .40, [(393732, 14.01, 1, .76)], ('impactPlate_light_003', .7), .6, .16)
part('battle_magin', 'magin', .52, [(393732, 6.95, 1, .78), (379982, .35, .4, .8)], ('impactWood_heavy_001', .95), 0.57, .24)
part('battle_back', 'back', .34, [(460857, 2.76, 1, .88)], ('impactPlate_medium_003', .75), .65, .20)
part('battle_forward', 'forward', .46, [(460855, 2.18, 1, .86), (142893, 15.28, .5, .8)], ('impactPlate_heavy_002', .8), .95, .26)

# the submachine guns
part('smg_magout', 'magout', .32, [(456195, 3.71, 1, .85), (171208, .53, .5, .9)], ('impactMetal_light_002', .8), .5, .15)
part('smg_magin', 'magin', .44, [(456195, 11.11, 1, .84), (456195, 12.30, .4, .95)], ('impactPlate_light_004', .8), 0.48, .21)
part('smg_back', 'back', .30, [(522440, .45, 1, 1.)], ('impactPlate_light_002', .9), .55, .18)
part('smg_forward', 'forward', .38, [(522440, .77, 1, .96), (522431, .84, .5, .96)], ('impactPlate_medium_004', 1.), .8, .23)

# the pistols, and the big one
part('pistol_magout', 'magout', .30, [(456195, .35, .8, .95), (171208, .53, .7, 1.)], ('impactPlate_light_000', 1.1), .45, .14)
part('pistol_magin', 'magin', .40, [(456195, 2.37, 1, .95)], ('impactWood_light_001', .9), 0.45, .20)
part('pistol_forward', 'forward', .32, [(393734, 21.14, 1, .95), (442560, 1.27, .6, 1.)], ('impactPlate_light_001', .9), .75, .21)
part('big_magout', 'magout', .34, [(456195, 6.40, .9, .78), (171208, .53, .7, .8)], ('impactPlate_light_004', .8), .6, .15)
part('big_magin', 'magin', .44, [(456195, 8.30, 1, .78)], ('impactWood_medium_003', .85), 0.54, .22)
part('big_forward', 'forward', .42, [(508242, 11.28, 1, .84), (442560, 1.27, .6, .8)], ('impactPlate_medium_001', .9), .9, .24)

# the DS-12: a full drum
part('drum_magout', 'magout', .42, [(393732, 1.40, .8, .70), (379982, .35, .6, .8)], ('impactPlate_medium_002', .65), .7, .17)
part('drum_magin', 'magin', .56, [(393732, 16.64, .8, .68), (456195, 2.37, .7, .64)], ('impactWood_heavy_003', .85), 0.6, .25)
part('drum_back', 'back', .36, [(522365, .49, 1, .88)], ('impactPlate_medium_004', .75), .7, .20)
part('drum_forward', 'forward', .46, [(508245, 8.24, 1, .95), (522366, 1.55, .5, .9)], ('impactPlate_heavy_000', .8), .95, .26)

# the pump shotgun: four shells pushed into the tube, and the pump, which is also heard between shots
for i, (hit, old, rate) in enumerate([(7.18, .253, 1.), (9.96, .229, .96), (12.80, .130, .92), (16.93, .253, .96)], 1):
    part(f'shotgun_shell_{i}', 'shell', .42, [(513348, hit, 1, rate), (f'shotgun_shell_{(i - 1) % 3 + 1}', old, .5, 1.)], (f'impactWood_light_00{i}', .9), 0.42, .18)
for i, (number, back, forward) in enumerate([(508245, 7.24, 8.24), (513354, 7.80, 8.27), (513350, 4.00, 4.66)], 1):
    part(f'shotgun_back_{i}', 'pump', .46, [(number, back, 1, .97)], (f'impactPlate_medium_00{i}', .8), .75, .24)
    part(f'shotgun_forward_{i}', 'pump', .50, [(number, forward, 1, .95)], (f'impactPlate_heavy_00{i}', .85), .9, .26)

# the bolt-action rifle
part('sniper_magout', 'magout', .38, [(393732, 14.07, .8, .82), ('sniper_magout', .032, .7, .9)], ('impactPlate_light_002', .75), .6, .16)
part('sniper_magin', 'magin', .50, [(393732, 16.64, .8, .80), ('sniper_magin', .297, .7, .9)], ('impactWood_medium_004', .85), 0.54, .23)
for name, stops, loud in (('sniper_back', (.15, .43), .20), ('sniper_forward', (.10, .33), .22)):       # timed to the hand already
    x = full(read(FIRST / f'{name}.flac'))
    save(name, mix(len(x) / SR, (x, 1, 0), *((knock('impactPlate_medium_001', .8), .6 + .25 * i, at) for i, at in enumerate(stops)),
                   *((thump(230, 110, .022), .3 + .15 * i, at) for i, at in enumerate(stops))), loud)
