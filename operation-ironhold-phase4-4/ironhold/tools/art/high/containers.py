#!/usr/bin/env python3
"""Paints the wear that lies over the shipping containers on the higher graphics levels.

    python3 tools/art/high/containers.py

The picture is 12.8 m of container side, 3.2 m tall, with real heights: rust runs start
under the top rail, scrapes sit where forklifts reach, road dirt climbs from the bottom.
Each box shows a different 6 m of it (see assets/textures/high/containers.js).

containers.jpg    red: how readily paint fails here (the box decides how much has)
                  green: rust washed down the paint
                  blue: dirt below mid grey, chalk and scraped paint above
containers_n.jpg  dents, buckled panels, scratches and lifted paint
"""
import sys
from pathlib import Path
import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
art = __import__('bake-textures')
OUT = Path(__file__).resolve().parents[3] / 'assets' / 'textures' / 'high'
W, H, M = 4096, 1024, 320                    # pixels, and pixels per metre
art.rng = rng = np.random.default_rng(204619)
step = art.step

def noise(beta, lo, tall=1, hi=1e9):
    """lo and hi count features along the 12.8 m; tall stretches them downwards."""
    return art.noise(W, H, beta, lo, hi, (1, 4 * tall))

high = (H - .5 - np.arange(H))[:, None] / M   # metres above the ground
along = np.arange(W)[None] / M
def reach(x):                                 # metres sideways from x, round the seam
    return (along - x + 6.4) % 12.8 - 6.4

def runs(count, top, long, wide, strength):
    """Streaks washed straight down, each from its own starting point."""
    out = np.zeros((H, W)); wob = noise(2.4, 6, 5) * .008
    for _ in range(count):
        x, y, l, w = rng.uniform(0, 12.8), top(), rng.uniform(*long), rng.uniform(*wide) * rng.choice([1, 1, 2.6])
        down = y - high; k = np.clip(down / l, 0, 1)
        a = np.exp(-np.abs((reach(x) + wob) / (w * (1 - .55 * k))) ** 2.4)
        a = a * step(-.4 * w - .01, 3.5 * w + .02, down + 1.5 * w * rng.uniform(-1, 1) * np.abs(reach(x) / w).clip(0, 1)) * (1 - k) ** 1.3 * rng.uniform(.35, 1) * strength
        out = 1 - (1 - out) * (1 - a)
    return out

def scrapes(groups):
    """Forklift and trailer scrapes: bundles of nearly level scratches."""
    out = np.zeros((H, W)); breakup = step(-.7, .5, noise(1.5, 40, .25))
    for _ in range(groups):
        cx, cy, l, tilt = rng.uniform(0, 12.8), rng.uniform(.35, 1.45), rng.uniform(.25, 1.3), rng.normal(0, .05)
        for _ in range(rng.integers(3, 9)):
            x, y, ll = cx + rng.normal(0, .12), cy + rng.normal(0, .045), l * rng.uniform(.3, 1)
            r = reach(x); d = high - y - tilt * r
            a = np.exp(-(d / rng.uniform(.003, .010)) ** 2) * step(ll / 2, ll / 2 * .7, np.abs(r))
            out = np.maximum(out, a * rng.uniform(.4, 1))
    return out * breakup

def main():
    # Paint fails in clusters, most of all along the rails, and hardly at all elsewhere.
    cluster = noise(2.6, 3)
    ragged = .75 * noise(2.7, 16) + .26 * noise(1.7, 70) + .8 * cluster
    edges = 1.5 * np.exp(-high / .16) + 1.1 * np.exp(-np.abs(high - 2.68) / .09)
    worn = scrapes(26)
    bare = (ragged - ragged.mean()) / ragged.std() + edges + 1.5 * worn
    for _ in range(16):                       # knocks and old repairs that have rusted through
        x, y, r = rng.uniform(0, 12.8), rng.uniform(.3, 2.3), rng.uniform(.05, .2)
        bare += 1.7 * np.exp(-((reach(x) / r) ** 2 + ((high - y) / (r * .8)) ** 2))
    red = np.clip(.5 + .2 * (bare - 2.15), 0, 1)

    comb = step(-1.3, .9, noise(1.3, 60, 22))
    wash = runs(110, lambda: rng.uniform(2.6, 2.72), (.4, 2.4), (.012, .06), 1)
    wash = 1 - (1 - wash) * (1 - runs(60, lambda: rng.uniform(.5, 2.4), (.2, .9), (.006, .03), .7))
    # and out of whatever has rusted
    seep, src = np.zeros((H, W)), step(.5, .62, red) * (high < 2.85)
    line = np.zeros(W)
    for y in range(H):
        line = np.maximum(line * .9935, src[y]); seep[y] = line
    seep = art.blur(seep, .8) * step(-.5, 1.1, noise(1.6, 45, 16)) * .75
    green = np.clip((1 - (1 - wash) * (1 - seep)) * (.55 + .45 * comb), 0, 1)

    splash = np.exp(-np.clip(high + .10 * noise(2.2, 10, .8), 0, 9) / .5)
    soot = runs(100, lambda: rng.uniform(2.5, 2.75), (.8, 3.2), (.02, .10), .95)
    film = step(-.2, 2.6, noise(2.1, 12, 7)) * .55 + step(.2, 2.4, noise(2.4, 5)) * .35
    dirt = np.clip(.85 * splash * (.75 + .25 * noise(1.4, 40, .8)) + .85 * soot * (.5 + .5 * comb) + .65 * film, 0, 1)
    chalk = step(.9, 2.6, noise(1.9, 18, 9)) * .5 + runs(34, lambda: rng.uniform(1.6, 2.7), (.6, 2.2), (.02, .09), .5) * (.3 + .7 * comb)
    light = np.clip(.8 * worn + chalk * (1 - splash), 0, 1)
    blue = np.clip(.5 - .5 * dirt + .5 * light, 0, 1)

    img = np.dstack([red, green, blue]) * 255
    Image.fromarray(np.clip(img + rng.uniform(0, 1, img.shape), 0, 255).astype('uint8')).save(
        OUT / 'containers.jpg', quality=90, subsampling=0, optimize=True, progressive=True)

    # heights in metres: broad buckling, then dents, then the skin of the paint
    z = .0035 * noise(3.4, 5, 1, 60)
    for _ in range(30):
        x, y, r, a = rng.uniform(0, 12.8), rng.uniform(.3, 1.7) if rng.random() < .75 else rng.uniform(1.7, 2.5), rng.uniform(.07, .26), rng.uniform(0, 3.1)
        u, v = reach(x), high - y; p, q = u * np.cos(a) + v * np.sin(a), v * np.cos(a) - u * np.sin(a)
        z = z - r * rng.uniform(.05, .11) * np.exp(-((p / r) ** 2 + (q / (r * rng.uniform(.45, 1))) ** 2) ** rng.uniform(.8, 1.5))
    gone = step(.5, .56, red)
    z = z - .0011 * gone + .0009 * step(.36, .5, red) * (1 - gone) + .00035 * noise(1.2, 160) * gone
    z = z - .0009 * worn + .00007 * noise(1.0, 200)
    z = z * M
    n = np.dstack([-(np.roll(z, -1, 1) - np.roll(z, 1, 1)) / 2, (np.roll(z, -1, 0) - np.roll(z, 1, 0)) / 2, np.ones_like(z)])
    n /= np.linalg.norm(n, axis=2, keepdims=True)
    Image.fromarray(np.clip(n * 127.5 + 128, 0, 255).astype('uint8')).save(
        OUT / 'containers_n.jpg', quality=90, subsampling=0, optimize=True)

if __name__ == '__main__': main()
