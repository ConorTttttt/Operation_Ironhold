#!/usr/bin/env python3
"""Paints the high graphics brickwork into assets/textures/high/. Needs numpy and pillow.

    python3 tools/art/high/brick.py

brick, brick_n   A sheet of loose bricks, not a wall: 16 across by 32 up, each in
                 its own cell with half a mortar joint round it. brick.js lays them,
                 picking one at random for every brick in the yard, so no wall repeats.
                 The bottom 6 rows are bricks laid end-on, two to a cell.
brick_m          What spreads across many bricks. Red: where limewash holds on.
                 Green: run-off streaks. Blue: damp and dirt clouds.
Everything comes from noise with a fixed seed; no outside picture is used.
"""
import sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageFile

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
art = __import__('bake-textures')
step, blur, rgb, mix, shade = art.step, art.blur, art.rgb, art.mix, art.shade
ImageFile.MAXBLOCK = 1 << 23                                               # room for the JPEG writer
OUT = Path(__file__).resolve().parents[3] / 'assets' / 'textures' / 'high'
art.rng = rng = np.random.default_rng(4207)

S, NX, NY, HEADS = 2048, 16, 32, 6
CW, CH, MX, MY = S // NX, S // NY, 225 / (S // NX), 75 / (S // NY)      # cell in texels, then mm per texel

def grain(beta, lo=1, hi=1e9): return art.noise(S, beta=beta, lo=lo, hi=hi, stretch=(1, 1.5))   # round in millimetres

def bricks():
    y, x = np.mgrid[0:S, 0:S]; up = S - 1 - y
    row, col = up // CH, x // CW; head = row < HEADS
    ex, ey = (x % CW + .5) * MX, (up % CH + .5) * MY                     # mm from the cell's lower left
    second = head & (ex > 112.5); wide = np.where(head, 112.5, 225.); ex = np.where(second, ex - 112.5, ex)
    k = row * NX * 2 + col * 2 + second; N = NX * NY * 2                 # which brick
    each = lambda a: a[k]
    # outline: every brick a little off size and out of true, corners knocked, arrises ragged
    side = [each(np.clip(rng.normal(5, 1.1, N), 3, 8)) for _ in range(4)]
    tilt = each(rng.normal(0, .008, N)) * (ex - wide / 2)
    qx = np.minimum(ex - side[0], wide - side[1] - ex); qy = np.minimum(ey + tilt - side[2], 75 - side[3] - ey - tilt)
    r = each(rng.uniform(2, 7, N)); a, b = r - qx, r - qy
    d = r - (np.hypot(np.maximum(a, 0), np.maximum(b, 0)) + np.minimum(np.maximum(a, b), 0))
    d += .9 * grain(1.6, 40) + .35 * grain(.8, 200)
    chip = step(1.15, 1.9, grain(2.2, 40, 260) + each(rng.normal(0, .35, N)))
    d -= chip * 7 * (1 - step(5, 15, d))
    face = step(-.8, 2.2, d)
    # relief in mm, joints raked back
    fine, mid, slow = grain(.7, 160), grain(1.6, 30), grain(2.4, 12)
    out = each(rng.normal(0, 1.1, N)) + each(rng.normal(0, .012, N)) * (ex - wide / 2) + each(rng.normal(0, .03, N)) * (ey - 37)
    crease = art.noise(S, beta=1.4, lo=30, stretch=(1, .22)) * each(rng.uniform(0, 1, N) ** 2)
    pits = step(2.0, 2.7, grain(.9, 110, 420)) * each(rng.uniform(.2, 1, N))
    high = out + .30 * fine + .45 * mid + .5 * crease - 2.2 * pits - 1.6 * (1 - step(0, 7, d))
    # frost has taken the face off some of them
    loss = np.where(rng.random(N) < .17, rng.uniform(-.5, .9, N), 9)
    broken = grain(2.5, 14) + .22 * grain(1.2, 60) + .5 * (1 - step(4, 26, d))
    spall = step(0, .16, broken - each(loss)) * face
    high -= spall * (4.2 + 1.3 * grain(2.3, 30) + .15 * fine)
    crack = np.abs(grain(2.6, 10, 200) - each(np.where(rng.random(N) < .09, rng.normal(0, .5, N), 99)))
    crack = (1 - step(.012, .05, crack)) * face; high -= 3 * crack
    bed = -8.5 + .55 * grain(1.0, 60) + .5 * grain(2, 20)
    height = bed + (high - bed) * face
    # colour: clays and firings, then flashing inside each brick
    clay = np.array([rgb(c) for c in ('#7a4f3f', '#875a46', '#6d4a3e', '#916751', '#62483f', '#7d5e50', '#50443f', '#9b6f57')])
    pick = rng.choice(len(clay), N, p=[.27, .20, .19, .09, .10, .09, .04, .02])
    tint = clay[pick] * (1 + rng.normal(0, .055, N))[:, None] * (1 + rng.normal(0, .02, N)[:, None] * np.array([1, 0, -1]))
    img = tint[k]
    flash = step(-.3, 1.6, slow + each(rng.normal(0, .9, N)))
    img = mix(img, rgb('#50403b'), .42 * flash * each(rng.uniform(0, 1, N)))
    pale = step(.2, 1.9, grain(2.2, 18) + each(rng.normal(-.3, .7, N))); img = mix(img, rgb('#947262'), .34 * pale)
    img = shade(img, .050 * fine + .055 * mid + .03 * crease)
    img = mix(img, rgb('#4a3a34'), .5 * step(1.9, 2.6, grain(.8, 120, 500))); img = mix(img, rgb('#a58a78'), .35 * step(2.1, 2.8, grain(.8, 120, 500)))
    raw = mix(np.ones((S, S, 1)) * rgb('#98604a') * (1 + .5 * (tint[k] / tint.mean(0) - 1)), rgb('#6e4b3e'), step(-.6, 1.4, grain(1.6, 40)))
    img = mix(img, shade(raw, .07 * fine), .8 * spall)
    img = mix(img, rgb('#6b6055'), .34 * step(-.8, 1.6, grain(2.2, 14)))                                  # years of dust
    img = shade(img, .13 * step(1, 3, d) * (1 - step(3.5, 7, d)) - .3 * pits - .55 * crack)              # rubbed arris
    sand = np.ones((S, S, 1)) * rgb('#7b7569') * (1 + .065 * grain(.5, 120) + .05 * grain(2, 20))[..., None]
    img = sand + (img - sand) * face[..., None]
    # light that cannot reach the joint, least of all right under a brick

    pit = np.clip(blur(height, 5) - height, 0, 9) / 9
    under = np.clip(np.roll(blur(height, 1.5), 7, 0) - height, 0, 10) / 10
    img = shade(img, -np.clip(.50 * pit + .40 * under, 0, .66))
    save('brick', img, 86)
    # slopes in real millimetres
    dx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) / 2 / MX * .8; dy = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) / 2 / MY * .8
    n = np.dstack([-dx, dy, np.ones_like(dx)]); n /= np.linalg.norm(n, axis=2, keepdims=True)
    im = Image.fromarray(np.clip(n * 127.5 + 128, 0, 255).astype('uint8')).resize((1024, 1024), Image.BOX)
    im.save(OUT / 'brick_n.jpg', quality=90, subsampling=0, optimize=True)

def spread():
    M = 1024; full = lambda a: np.argsort(np.argsort(a.ravel())).reshape(a.shape) / a.size * 255           # even spread, so a cut-off is a share of wall
    wash = art.noise(M, beta=2.3, lo=2) + .30 * art.noise(M, beta=1.1, lo=40)
    runs = art.noise(M, beta=1.5, lo=5, stretch=(1, 16)) + .35 * art.noise(M, beta=1.0, lo=50, stretch=(1, 14))
    cloud = art.noise(M, beta=2.5, lo=2) + .12 * art.noise(M, beta=1, lo=40)
    save('brick_m', np.dstack([full(wash), full(runs), full(cloud)]), 90, subsampling=0)

def save(name, img, quality, **kw):
    Image.fromarray(np.clip(img + rng.normal(0, .5, img.shape), 0, 255).astype('uint8')).save(OUT / f'{name}.jpg', quality=quality, optimize=True, **kw)

if __name__ == '__main__':
    bricks(); spread()
    for p in sorted(OUT.glob('brick*.jpg')): print(p.name, p.stat().st_size // 1024, 'KB')
