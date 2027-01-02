#!/usr/bin/env python3
"""Makes the sounds of the war going on elsewhere, and of the weather: audio/war/.

    python3 tools/build-war-sounds.py <folder with the downloads> audio

The downloads are Freesound recordings, all CC0, named by their number (486018.bin and so on); audio/README.md
lists them. Distant gunfire is made from the game's own *_far recordings. Needs numpy, scipy, soundfile and ffmpeg.
The game does not need this script, only its output.

Everything here has to sound far away, so that nobody takes it for someone in the match: a long way off, air takes
away the crack and leaves a dull thud with a long tail.
"""
import subprocess, sys
from pathlib import Path
import numpy as np
import soundfile as sf
from scipy.signal import butter, sosfilt, fftconvolve, resample_poly

RAW, AUDIO = Path(sys.argv[1]), Path(sys.argv[2]); OUT = AUDIO / 'war'; OUT.mkdir(exist_ok=True)
SR = 24000                                   # nothing here has much above 10 kHz
rng = np.random.default_rng(4)

def raw(number, start=0, seconds=None):
    """One recording in mono, or a part of it."""
    cut = ['-ss', str(start)] + (['-t', str(seconds)] if seconds else [])
    data = subprocess.run(['ffmpeg', '-v', 'error', *cut, '-i', str(RAW / f'{number}.bin'), '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], check=True, capture_output=True).stdout
    return np.frombuffer(data, np.float32).astype(float)
def far(name):
    x, rate = sf.read(AUDIO / f'{name}.flac', always_2d=True); return resample_poly(x.mean(1), SR, rate)
def low(x, hz, order=2): return sosfilt(butter(order, hz, 'low', fs=SR, output='sos'), x)
def high(x, hz, order=2): return sosfilt(butter(order, hz, 'high', fs=SR, output='sos'), x)
def ends(x, fade_in, fade_out):
    x = x.copy(); a, b = int(fade_in * SR), int(fade_out * SR)
    if a: x[:a] *= np.linspace(0, 1, a) ** 2
    if b: x[-b:] *= np.linspace(1, 0, b) ** 2
    return x
def distance(x, seconds, much, hz):
    """Open country answering: a long, dull echo that starts a little late."""
    t = np.arange(int(seconds * SR)) / SR
    echo = low(rng.standard_normal(len(t)), hz) * np.exp(-t / (seconds / 4)) * np.minimum(1, t / .06)
    wet = fftconvolve(np.pad(x, (0, len(t))), echo)[:len(x) + len(t)]
    return np.pad(x, (0, len(t))) / np.abs(x).max() + much * wet / np.abs(wet).max()
def loop(x, cross=1.5):
    """The end runs into the beginning without a seam."""
    n = int(cross * SR); a = np.sqrt(np.linspace(0, 1, n)); y = x[:-n].copy(); y[:n] = x[:n] * a + x[-n:] * a[::-1]; return y
def save(name, x, peak=.9):
    x = high(x, 28); sf.write(OUT / f'{name}.flac', x / np.abs(x).max() * peak, SR, subtype='PCM_16'); print(f'{name:12} {len(x) / SR:5.1f} s')

# Artillery: big explosions, each from a different one in the recording.
for i, at in enumerate((11.9, 17.2, 22.2, 48.2), 1):
    save(f'boom_{i}', ends(distance(low(raw(486018, at, 3.0), 420), 3.5, .8, 260), .01, 2.5))

# Gunfire: somebody else's fight, over the hills. Each is a short exchange.
GUNS = {'rifle_far_1': 1, 'rifle_far_2': 1, 'sniper_far_1': 1.2, 'ar10_far_1': 1.1, 'h50_far_1': .8}
def burst(track, at, gun, shots, gap, level):
    x = far(gun) * GUNS[gun]
    for k in range(shots):
        n = int((at + k * gap * rng.uniform(.96, 1.04)) * SR); part = x[:max(0, len(track) - n)]; track[n:n + len(part)] += part * level * rng.uniform(.8, 1)
for i in range(1, 5):
    t = np.zeros(int(5.5 * SR))
    if i % 2:                                          # a machine gun, and someone answering
        for at in (0.05, 1.5 + rng.uniform(0, .4), 3.3): burst(t, at, 'ar10_far_1', int(rng.integers(5, 11)), .098, .8)
        for at in rng.uniform(.5, 5, 4): burst(t, at, 'rifle_far_2', 1, .1, .55)
    else:                                              # rifles, here and there
        for at in np.sort(rng.uniform(0, 5, 9)): burst(t, at, rng.choice(list(GUNS)), int(rng.integers(1, 4)), .16, rng.uniform(.4, 1))
    save(f'guns_{i}', ends(distance(low(t, 430, 4), 2.6, .9, 380), .01, 2))

save('heli', ends(low(raw(573942, 13, 30), 5000), 4, 6))
save('jet', ends(low(raw(581097, 3, 22), 3200), 3, 6))

save('thunder_1', ends(raw(30303, .6, 15), .02, 8))
save('thunder_2', ends(low(raw(570351, 2.6, 11), 6000), .02, 6))
save('thunder_3', ends(low(raw(559804, 1.0, 14), 1800), .4, 7))

save('rain_open', loop(high(raw(616446, 2, 13.5), 160)), .6)
save('rain_roof', loop(raw(435513, 46, 13.5)), .6)

# What each place has of its own.
siren = low(raw(607382), 1500)
save('siren', ends(distance(siren, 2.5, .5, 1200), 3, 5))
save('ship', ends(distance(low(raw(573826, 0, 3.9), 900), 4, .6, 600), .15, 3))
save('foghorn', ends(distance(low(raw(438611, 4, 4.2), 900), 4, .6, 600), .1, 3))
save('bell', ends(np.concatenate([raw(353233, .1, 1.1), raw(353233, .1, 4.1)]), .002, 2))
save('train', ends(distance(low(raw(591821, 0, 12.5), 1600), 4, .7, 900), .3, 3))
save('gulls_1', ends(high(raw(586831, .6, 6.5), 500), .3, 1))
save('gulls_2', ends(high(raw(586831, 11, 7.2), 500), .3, 1))
save('gulls_3', ends(high(raw(468080, 12, 9), 500), 1, 2.5))
# The depot's evacuation horn, two buildings away: a plain buzzer through a wall.
t = np.arange(int(6 * SR)) / SR; on = (t % 1.5 < .8).astype(float); on = low(on, 30, 1)
save('buzzer', ends(distance(low(np.sign(np.sin(2 * np.pi * 311 * t)) * on + .6 * np.sign(np.sin(2 * np.pi * 392 * t)) * on, 900), 3, .8, 700), .01, 2))
