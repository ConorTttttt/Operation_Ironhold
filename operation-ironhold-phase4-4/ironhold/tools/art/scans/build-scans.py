#!/usr/bin/env python3
"""Makes the scanned rust for High and Ultra: assets/textures/high/rust.jpg and rust_n.jpg (see rust.js).

    pip install numpy pillow scipy
    python3 tools/art/scans/fetch.py FOLDER && python3 tools/art/scans/build-scans.py FOLDER

It is 2.2 m of steel, as bright on average as the painted rust it replaces, so soldiers stand out as before.
Run pack-textures.py afterwards.
"""
import sys
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

SRC, OUT = Path(sys.argv[1]), Path(__file__).resolve().parents[3]/'assets'/'textures'/'high'
lin = lambda v: np.where(v <= .04045, v/12.92, ((v+.055)/1.055)**2.4)
srgb = lambda v: np.where(v <= .0031308, v*12.92, 1.055*np.clip(v, 1e-9, None)**(1/2.4)-.055)
def read(p, size=None):
    im = Image.open(p).convert('RGB')
    return np.asarray(im.resize((size, size), Image.BOX) if size else im, np.float32)/255
def save(name, v): Image.fromarray((np.clip(v, 0, 1)*255+.5).astype(np.uint8)).save(OUT/f'{name}.jpg', quality=92, subsampling=0)

part = lambda k: read(SRC/f'rust_coarse_01_{k}.jpg', 1024)
c = lin(part('Diffuse'))*(.45+.55*part('AO')[..., :1])
l = c.mean(-1, keepdims=True)                                            # even out broad patches, which would show it repeating
c = c*(l.mean()/gaussian_filter(l, (110, 110, 0), mode='wrap'))**.45
paint = lin(read(OUT.parent/'paint.jpg')).mean((0, 1))*lin(np.array([0x6b, 0x50, 0x40])/255)
save('rust', srgb(np.clip(c*(paint.mean()/c.mean()), 0, 1)))
n = part('nor_gl')*2-1
save('rust_n', n/np.maximum(1e-6, np.linalg.norm(n, axis=-1, keepdims=True))*.5+.5)
