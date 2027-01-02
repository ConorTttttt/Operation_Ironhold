#!/usr/bin/env python3
"""Cuts audio/shout_*: what soldiers shout when they throw something or are hit.

    python3 tools/build-shouts.py <folder of recordings> audio

The folder holds the recordings listed in audio/README.md: the sound of DVIDS video 894554 as
894554.flac, and the Freesound ones by their number, 67625.flac and so on, all mono at 48 kHz.
Needs numpy, scipy and soundfile. The game needs only the output.
"""
import sys
from pathlib import Path
import numpy as np
import soundfile as sf
from scipy.signal import butter, sosfilt, stft, istft

TAKES, OUT = map(Path, sys.argv[1:3])
SR = 48000
RANGE = '894554'                                # Marines at a live grenade range
TAKE = {                                        # recording, from, to (seconds), and a quiet moment near it
    'frag': [(RANGE, 17.70, 18.17, (18.20, 18.34)), (RANGE, 19.27, 19.80, (19.83, 20.20)), (RANGE, 141.30, 141.88, (141.10, 141.28)),
             (RANGE, 177.56, 178.24, (176.50, 176.78)), (RANGE, 184.90, 185.52, (185.56, 185.95))],
    'hole': [('67625', 0, 9, None), ('67626', 0, 9, None), ('67627', 0, 9, None)],
    'cover': [('436151', 0, 9, None)],
    'hit': [('275009', 0, 9, (.52, .58)), ('274885', .62, 1.95, (.15, .55)), ('387829', 0, 9, None)],
}


def clean(x, noise):
    """Takes the wind and the hiss out from behind the voice, and leaves a little so it doesn't sound cut out."""
    f, t, X = stft(x, SR, nperseg=1024, noverlap=768)
    level = np.sqrt((np.abs(stft(noise, SR, nperseg=1024, noverlap=768)[2]) ** 2).mean(1, keepdims=True))
    keep = np.clip(1 - (1.6 * level / (np.abs(X) + 1e-9)) ** 2, .12, 1)
    keep = (np.pad(keep, ((0, 0), (1, 1)), 'edge')[:, :-2] + keep + np.pad(keep, ((0, 0), (1, 1)), 'edge')[:, 2:]) / 3
    return istft(X * keep, SR, nperseg=1024, noverlap=768)[1][:len(x)]


for line, takes in TAKE.items():
    for i, (name, a, b, quiet) in enumerate(takes, 1):
        whole, sr = sf.read(TAKES / f'{name}.flac', always_2d=True)
        assert sr == SR
        whole = sosfilt(butter(3, 140, 'high', fs=SR, output='sos'), whole.mean(1))
        x = whole[int(a * SR):int(b * SR)]
        if quiet:
            x = clean(x, whole[int(quiet[0] * SR):int(quiet[1] * SR)])
        near = np.flatnonzero(np.abs(x) > np.abs(x).max() * .06)
        x = x[max(0, near[0] - 480):near[-1] + 1900]
        e = np.convolve(x ** 2, np.ones(4800) / 4800, 'valid')      # the strongest tenth of a second
        x = np.tanh(x * .26 / np.sqrt(e.max()) / .9) * .9
        n, m = 144, min(len(x) // 4, 2400)
        x[:n] *= np.linspace(0, 1, n); x[-m:] *= np.linspace(1, 0, m) ** 1.5
        sf.write(OUT / f'shout_{line}_{i}.flac', x, SR, subtype='PCM_16')
        print(f'shout_{line}_{i}', f'{len(x) / SR:.2f} s')
