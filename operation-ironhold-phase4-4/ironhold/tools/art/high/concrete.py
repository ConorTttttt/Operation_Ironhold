#!/usr/bin/env python3
"""Paints the high graphics cast concrete into assets/textures/high/. Needs numpy and pillow.

    python3 tools/art/high/concrete.py

Computed from noise and simple shapes with a fixed seed, like bake-textures.py; no outside picture is used.
concrete, concrete_n   4.8 m of board-marked concrete, for walls, columns, barriers and ceilings
concrete_top, _top_n   2.4 m of floated, worn concrete, for decks, the ramp, and broken edges
concrete_marks         6 m of marks laid over both: red run-off, green rust, blue damp and puddles
"""
import sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageFile

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
art = __import__('bake-textures')
noise, step, blur, rgb, flat, mix, shade, cracks, save = (getattr(art, k) for k in 'noise step blur rgb flat mix shade cracks save'.split())
ImageFile.MAXBLOCK = 1 << 24                     # room for a noisy normal map
art.OUT = art.OUT / 'high'
rng = art.rng = np.random.default_rng(20)
MEAN = np.array([113.8, 110.4, 102.9])          # the standard surface's average, so nothing gets darker or paler

def level(img):
    """Evens out the average without touching the detail."""
    for _ in range(3): img = img * (MEAN / ((np.clip(img, 0, 255) / 255) ** 2.2).mean((0, 1)) ** (1 / 2.2) / 255)
    return img

def dots(S, n, r0, r1, where=None):
    """Air holes: small flattened pits, wrapped round the tile. where: 0..1 chance."""
    a = np.zeros((S, S))
    for _ in range(n):
        cx, cy = rng.integers(0, S, 2)
        if where is not None and rng.random() > where[cy, cx]: continue
        r = r0 + (r1 - r0) * rng.random() ** 3; k = int(r + 3); q = rng.uniform(.7, 1.1)
        yy, xx = np.mgrid[-k:k + 1, -k:k + 1]
        d = 1 - step(r - 1, r + .8, np.hypot(xx * q, yy / q))
        ix = np.ix_((cy + yy[:, 0]) % S, (cx + xx[0]) % S); a[ix] = np.maximum(a[ix], d)
    return a

def boards():
    S = 2048; y, x = np.mgrid[0:S, 0:S].astype(float); bh, N = 64, 32          # 32 boards of 15 cm
    row = (y // bh).astype(int)
    # each course of boards is butted at its own places
    ends = np.array([rng.uniform(0, S) for _ in range(N)]); long = rng.choice([S / 2, S / 2, S], N)
    ex = (x - ends[row]) % long[row]; col = ((x - ends[row]) % S // (S / 2)).astype(int) * (long[row] < S)
    tone = rng.normal(0, 1, (N, 2)); lift = rng.normal(0, 1, (N, 2)); tint = rng.normal(0, 1, (N, 2))
    marked = .45 + .55 * step(-.9, .7, noise(S, beta=3, lo=1, hi=8))             # some forms were worn smooth
    img = flat(S, S, '#747168')
    img = shade(img, .055 * noise(S, beta=2.8, lo=2) + .035 * noise(S, beta=1.7, lo=16) + .022 * noise(S, beta=.7, lo=120))
    img = shade(img, .05 * tone[row, col] * marked)
    img = img * (1 + .012 * tint[row, col][..., None] * np.array([1, 0, -1.4]))
    # wood grain pressed into the face
    grain = noise(S, beta=1.3, lo=8, stretch=(1, .035)); fine = noise(S, beta=.7, lo=90, stretch=(1, .05))
    img = shade(img, (.032 * grain + .022 * fine) * marked)
    height = (.75 * grain + .4 * fine) * marked + .35 * noise(S, beta=1.2, lo=60) + 1.5 * lift[row, col] * marked
    # joints: a thin fin of grout here, a dark line there
    wob = 1.3 * noise(S, beta=2, lo=10); ey = np.abs((y + wob + bh / 2) % bh - bh / 2)
    ez = np.minimum(ex, long[row] - ex); line = 1 - step(.8, 2.4, np.minimum(ey, ez))
    kind = noise(S, beta=2.2, lo=3, hi=80); fin = line * step(.1, .8, kind); gap = line * step(.2, -.5, kind)
    img = shade(img, .10 * fin * marked - .30 * gap); height += 3.2 * fin * marked - 2.6 * gap
    # construction joints between pours, every 2.4 m, with stony patches just above the joint
    dj = np.abs((y + 1.5 * wob - 520 + S / 4) % (S / 2) - S / 4); up = (520 - y) % (S / 2)
    joint = 1 - step(1.5, 4.5, dj); img = shade(img, -.38 * joint - .07 * (1 - step(4, 60, dj))); height -= 5 * joint
    grit = noise(S, beta=.3, lo=150, hi=340); stones = step(.35, 1.2, grit); between = step(.2, 1.1, -grit)
    honey = step(1.25, 1.75, noise(S, beta=2.3, lo=4) + .35 * noise(S, beta=1, lo=40) + .9 * np.exp(-up / 60) - .1)
    img = mix(img, rgb('#827d72'), .55 * stones * honey); img = shade(img, -.34 * between * honey); height += (2.2 * stones - 3 * between - 1.5) * honey
    # air holes, crowded where the pour was badly worked
    crowd = .12 + .88 * step(.2, 1.7, noise(S, beta=2.6, lo=2))
    holes = np.maximum(dots(S, 5200, 1.0, 5.0, crowd), dots(S, 9000, .8, 1.8, crowd))
    img = shade(img, -.46 * holes); height -= 3.6 * holes
    # patched repairs: smooth, a shade greyer
    for cx, cy, w, h in ((420, 1250, 130, 70), (1500, 330, 90, 120), (1130, 1770, 170, 55)):
        d = np.maximum(np.abs(x - cx) - w, np.abs(y - cy) - h) + 9 * noise(S, beta=2, lo=8)
        m = 1 - step(-4, 3, d); rim = np.exp(-(d / 3.5) ** 2)
        img = mix(img, flat(S, S, '#7b7a74') * (1 + .03 * noise(S, beta=1.8, lo=12))[..., None], .62 * m); img = shade(img, -.16 * rim); height = height * (1 - .7 * m) + 1.2 * m
    c = cracks(S, S, 7, 55, .8); soft = blur(c, 5)
    img = mix(img, rgb('#8f8b80'), np.clip(1.1 * soft, 0, .4)); img = mix(img, rgb('#3f3b36'), .75 * c); height -= 2.2 * c
    # grime sits in the texture of the face
    img = mix(img, rgb('#5c574e'), .38 * step(.3, 2.2, noise(S, beta=2.4, lo=3) + .3 * noise(S, beta=1, lo=60)))
    img = mix(img, rgb('#8d897e'), .30 * step(.5, 2.1, noise(S, beta=2.5, lo=3)))
    save('concrete', level(img), height, .62, (1024, 1024), 84)

def top():
    S = 1024; y, x = np.mgrid[0:S, 0:S].astype(float)
    img = flat(S, S, '#747168'); img = shade(img, .035 * noise(S, beta=2.4, lo=3) + .03 * noise(S, beta=1, lo=60))
    worn = step(-.5, 1.3, noise(S, beta=2.4, lo=3) + .3 * noise(S, beta=1.2, lo=30))
    height = .45 * noise(S, beta=1.4, lo=30)
    for lo, hi, k in ((40, 90, .8), (90, 220, 1)):                               # two sizes of stone, each its own colour
        g = noise(S, beta=.2, lo=lo, hi=hi); s = step(.75, 1.15, g) * worn * k; hue = noise(S, beta=1, lo=40, hi=120)
        img = mix(img, rgb('#99938a'), .8 * s * step(-.2, .6, hue)); img = mix(img, rgb('#4b4843'), .7 * s * step(.2, -.6, hue)); height += 1.3 * s
        img = shade(img, -.12 * step(.2, 1, blur(s, 2.5) - s))
    pits = dots(S, 800, .8, 3.6); img = shade(img, -.4 * pits); height -= 3 * pits
    c = cracks(S, S, 5, 40, 1); img = mix(img, rgb('#3a3632'), .8 * c); height -= 2.4 * c
    save('concrete_top', level(img), height, .7, None, 86)

def marks():
    S = 1024; y, x = np.mgrid[0:S, 0:S].astype(float)
    # run-off: many thin runs gathered in a few wide ones
    thin = noise(S, beta=1.2, lo=8, hi=300, stretch=(1, 26)); wide = noise(S, beta=2, lo=3, stretch=(1, 7))
    runs = np.clip(.5 + .2 * thin * step(-1, 1, wide) + .2 * wide, 0, 1)
    # rust: a bleeding point with a wavering tail below it
    rust = np.zeros((S, S)); drift = 5 * noise(S, beta=2.4, lo=2, hi=30)
    for _ in range(26):
        cx, cy = rng.uniform(0, S, 2); L = rng.uniform(40, 210); w = rng.uniform(1.6, 5)
        down = (y - cy + 20) % S - 20; side = (x + drift - cx - drift[int(cy), int(cx)] + S / 2) % S - S / 2
        tail = step(-4, 3, down) * np.exp(-np.maximum(down, 0) / (L * .45)) * (1 - step(L * .8, L * 1.5, down)) * np.exp(-(side / (w * (1 + np.maximum(down, 0) / L))) ** 2)
        spot = np.exp(-((side / (w * 1.7)) ** 2 + (down / (w * 1.4)) ** 2))
        rust = np.maximum(rust, rng.uniform(.45, 1) * np.maximum(spot, .8 * tail))
    rust *= np.clip(.85 + .22 * noise(S, beta=1.2, lo=30), 0, 1.2)
    # a height for standing water: rings are cut from it where it is used
    pool = np.clip(.5 + .17 * noise(S, beta=4, lo=2, hi=40) + .016 * noise(S, beta=1.8, lo=16), 0, 1)
    im = np.clip(np.dstack([runs, rust, pool]) * 250, 0, 255).astype('uint8')     # three separate masks: keep each at full size
    Image.fromarray(im).save(art.OUT / 'concrete_marks.jpg', quality=88, subsampling=0, optimize=True)

boards(); top(); marks()
print(*(f'{p.name} {p.stat().st_size // 1024} KB' for p in sorted(art.OUT.glob('concrete*.jpg'))))
