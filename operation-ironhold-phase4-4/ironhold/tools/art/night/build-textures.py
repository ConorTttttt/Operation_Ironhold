#!/usr/bin/env python3
"""Makes the night map's pictures in assets/textures/night/ from Poly Haven scans (CC0, https://polyhaven.com/license).

    python3 tools/art/night/build-textures.py        # then tools/art/pack-textures.py

Needs pillow and numpy. Nothing else from the scans is kept in this repository.
"""
import io, json, urllib.request
from pathlib import Path
import numpy as np
from PIL import Image

OUT = Path(__file__).resolve().parents[3]/'assets/textures/night'
# name: (scan, brightness, colour kept). Wagon paint is kept grey, so that each wagon can have its own colour.
WANT = {'ballast':('clean_pebbles', .62, .55), 'asphalt':('asphalt_02', .95, .8), 'brick':('brick_wall_10', 1.9, 1),
        'sheet':('corrugated_iron_02', 1.5, .7), 'wagon':('rusty_painted_metal', 1, 0)}

def get(url):
    return urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent':'yard-art-fetch/1.0'}), timeout=60).read()

OUT.mkdir(parents=True, exist_ok=True)
for name, (scan, bright, colour) in WANT.items():
    files = json.loads(get('https://api.polyhaven.com/files/'+scan))
    pic = lambda kind: Image.open(io.BytesIO(get(files[kind]['1k']['jpg']['url']))).convert('RGB')
    a = np.asarray(pic('Diffuse'), 'f4')/255
    grey = (a @ np.array([.3,.59,.11], 'f4'))[..., None]
    if name == 'wagon':                        # paint near white, rust and grime dark and brown
        red = np.clip((a[..., :1]-a[..., 2:])*3.2, 0, 1)                  # 1 where there is paint
        tone = grey/np.median(grey)*.72
        a = tone*(red + (1-red)*np.array([.78,.56,.42], 'f4'))
    else:
        a = (grey+(a-grey)*colour)*bright
    Image.fromarray((np.clip(a, 0, 1)*255).astype('u1')).save(OUT/f'{name}.jpg', quality=86)
    pic('nor_gl').save(OUT/f'{name}_n.jpg', quality=88)
    print(name)
