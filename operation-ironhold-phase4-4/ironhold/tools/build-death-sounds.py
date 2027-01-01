#!/usr/bin/env python3
"""Cuts audio/dying_*: a man's last cry, for anyone who is killed.

    python3 tools/build-death-sounds.py <folder of Freesound recordings> audio

The folder holds the CC0 recordings listed in audio/README.md, each named by its Freesound
number: 547184.flac and so on. Needs numpy, scipy and soundfile. The game needs only the output.
"""
import sys
from pathlib import Path
import numpy as np
import soundfile as sf
from scipy.signal import butter, sosfilt

TAKES, OUT = map(Path, sys.argv[1:3])
SR = 48000
RATE = .92                              # a little deeper than he spoke
for i, number in enumerate([547184, 547185, 547186, 547188, 547189, 547190], 1):
    x, sr = sf.read(TAKES / f'{number}.flac', always_2d=True)
    assert sr == SR
    x = sosfilt(butter(3, 100, 'high', fs=SR, output='sos'), x.mean(1))
    x = np.interp(np.arange(0, len(x) - 1, RATE), np.arange(len(x)), x)
    near = np.flatnonzero(np.abs(x) > np.abs(x).max() * .03)
    x = x[max(0, near[0] - 240):near[-1] + 2400]
    e = np.convolve(x ** 2, np.ones(4800) / 4800, 'valid')      # the strongest tenth of a second
    x = np.tanh(x * .24 / np.sqrt(e.max()) / .9) * .9
    n, m = 96, min(len(x) // 3, 7200)
    x[:n] *= np.linspace(0, 1, n); x[-m:] *= np.linspace(1, 0, m) ** 1.5
    sf.write(OUT / f'dying_{i}.flac', x, SR, subtype='PCM_16')
