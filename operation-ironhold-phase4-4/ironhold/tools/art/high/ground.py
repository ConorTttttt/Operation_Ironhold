#!/usr/bin/env python3
"""Paints the yard slab for the higher graphics levels into assets/textures/high/.

    python3 tools/art/high/ground.py [bays|grit|yard]

Everything comes from noise and simple shapes with a fixed seed, as in
../bake-textures.py, whose helpers it borrows. The pictures:

  ground.jpg, ground_n.jpg  four different 4.2 m bays. The game picks one of the four
                            for each bay of the yard and turns or mirrors it.
  ground_grit.jpg           1.7 m of sand and stone seen close up. Red and green are the
                            slope, blue is how light it is (mid grey changes nothing).
  ground_yard.jpg           the whole 76 m once. Red: tone. Green: how deep water would
                            stand. Blue: how far traffic has worn the surface.
  ground_marks.jpg          the whole 76 m once. Red: oil. Blue: rust. Green: distance to
                            the edge of a cut-out repair, so that the edge stays sharp.
"""
import importlib.util, sys, zlib
from pathlib import Path
import numpy as np
from PIL import Image, ImageFile
ImageFile.MAXBLOCK = 1 << 24                                                  # room for a whole optimised jpg

HERE = Path(__file__).resolve()
spec = importlib.util.spec_from_file_location('bake', HERE.parents[1] / 'bake-textures.py')
bake = importlib.util.module_from_spec(spec); spec.loader.exec_module(bake)
bake.OUT = HERE.parents[3] / 'assets' / 'textures' / 'high'
noise, step, blur, rgb, flat, mix, shade, lines = (getattr(bake, n) for n in 'noise step blur rgb flat mix shade lines'.split())
METRES = 76                                                                    # the slab's whole width, HALF*2+16 in the game

def cells(S, size, jitter=.85, wx=0, wy=0):
    """Nearest scattered point: (distance, gap to the next one, its number), in pixels, seamless."""
    n = max(1, round(S / size)); size = S / n; rng = bake.rng
    px, py = rng.uniform(.5 - jitter / 2, .5 + jitter / 2, (2, n, n))
    y, x = np.mgrid[0:S, 0:S].astype(float); x = (x + wx) / size; y = (y + wy) / size
    cx, cy = np.floor(x).astype(int), np.floor(y).astype(int)
    a = np.full((S, S), 9.); b = a.copy(); num = np.zeros((S, S), int)
    for oy in (-1, 0, 1):
        for ox in (-1, 0, 1):
            i, j = (cx + ox) % n, (cy + oy) % n
            d = np.hypot(cx + ox + px[j, i] - x, cy + oy + py[j, i] - y)
            near = d < a; b = np.where(near, a, np.minimum(b, d)); num = np.where(near, j * n + i, num); a = np.where(near, d, a)
    return a * size, (b - a) * size, num, n * n

def crack(p, q, rough, rng):
    """A broken line from p to q, kinked again and again at the middle."""
    pts = [np.array(p, float), np.array(q, float)]
    while np.hypot(*(pts[1] - pts[0])) > 7:
        out = []
        for a, b in zip(pts, pts[1:]):
            d = b - a; out += [a, (a + b) / 2 + np.array([-d[1], d[0]]) * rng.normal(0, rough)]
        pts = out + [pts[-1]]
    return [tuple(v) for v in pts]

def draw_cracks(S, paths):
    def draw(d, ox, oy):
        for p, w in paths:
            n = len(p)
            for i in range(n - 1):
                d.line([(p[i][0] * 2 + ox, p[i][1] * 2 + oy), (p[i + 1][0] * 2 + ox, p[i + 1][1] * 2 + oy)], 255, max(1, round(2 * w * (.75 + .35 * np.sin(i * .9)))))
    return lines(S, S, draw)

def one_bay(k, S=1024):
    rng = bake.rng; y, x = np.mgrid[0:S, 0:S].astype(float)
    n = lambda *a, **b: noise(S, *a, **b)
    big, mid, fine = n(beta=2.8, lo=1), n(beta=2.0, lo=5, hi=60), n(beta=.9, lo=70)
    img = flat(S, S, '#66645b')
    img = shade(img, .062 * big + .050 * mid + .032 * fine)
    # the power float left faint sweeps
    sweep = np.zeros((S, S))
    for _ in range(26):
        cx, cy, r = *rng.uniform(-100, S + 100, 2), rng.uniform(80, 190); q = np.hypot(x - cx, y - cy)
        sweep += rng.choice([-1, 1]) * np.exp(-((q - r) / rng.uniform(3, 9)) ** 2) * step(-.6, 1, np.cos(np.arctan2(y - cy, x - cx) - rng.uniform(0, 7)))
    img = shade(img, .022 * sweep)
    height = .45 * n(beta=1.5, lo=30) + .25 * sweep
    # laitance worn away: stones of every colour in a sandy bed
    worn = step(.35 - .15 * (k == 1), 1.45, n(beta=2.5, lo=2) + .40 * n(beta=1.4, lo=30))
    for size, share in ((9.5, .62), (5.2, .55)):
        d, gap, num, count = cells(S, size, .9); r = rng.uniform(.2, .46, count)[num] * size; have = (rng.random(count) < share)[num]
        stone = step(-.6, .9, r - d) * have
        kinds = np.array([rgb(c) for c in ('#8d877a', '#7b766c', '#5b5852', '#4e4b47', '#857660', '#74685a', '#98938a')])
        colour = kinds[rng.integers(0, len(kinds), count)][num]
        img = img + (colour - img) * (stone * (.10 + .58 * worn))[..., None]; height += stone * (.15 + 1.0 * worn)
        img = shade(img, -.10 * worn * have * np.exp(-((d - r - 1.2) / 1.1) ** 2))
    img = mix(img, rgb('#5a5750'), .22 * worn)
    # pinholes and lost stones
    pits = step(2.4, 3.0, n(beta=.4, lo=120, hi=330)); img = shade(img, -.38 * pits); height -= 2.4 * pits
    d, _, num, count = cells(S, 64, 1); pop = (rng.random(count) < .16)[num] * (1 - step(0, 3, d - rng.uniform(2.5, 6, count)[num] - .8 * fine))
    img = mix(img, rgb('#4a4741'), .6 * pop); height -= 3.5 * pop
    # crazing: a fine net that shows where dirt has got into it
    wx, wy = 7 * n(beta=2.4, lo=6), 7 * n(beta=2.4, lo=6)
    net = np.zeros((S, S))
    for size in (52, 21):
        _, gap, _, _ = cells(S, size, 1, wx, wy); net = np.maximum(net, (1 - step(.5, 2.0, gap)) * (1 if size > 40 else .6))
    net *= step(.15, 1.1, n(beta=2.6, lo=2) + .25 * mid) * (1 - .8 * worn)
    img = mix(img, rgb('#45423c'), .50 * net); height -= .8 * net
    # real cracks, dirty along their length, chipped here and there
    A = lambda: rng.uniform(.18, .82) * S
    plan = {0: [((0, A()), (A(), 0), 1.7)], 1: [((0, A()), (S, A()), 1.5)], 2: [], 3: [((A(), S), (.55 * S, .45 * S), 1.7), ((.55 * S, .45 * S), (S, A()), 1.2), ((.55 * S, .45 * S), (.2 * S, .3 * S), .9)]}[k]
    paths = [(crack(p, q, .11, rng), w) for p, q, w in plan]
    for p, w in list(paths):                                                   # side branches that die out
        for _ in range(3):
            a = np.array(p[rng.integers(len(p) // 6, len(p) - 2)]); t = rng.uniform(0, 6.3); l = rng.uniform(60, 170)
            paths.append((crack(a, a + l * np.array([np.cos(t), np.sin(t)]), .13, rng), .7))
    if paths:
        c = draw_cracks(S, paths); near = np.clip(blur(c, 9) * 7, 0, 1); chip = step(.42, .75, np.clip(blur(c, 2.5) * 2.4, 0, 1) * (.75 + .4 * n(beta=1.6, lo=12)))
        img = mix(img, rgb('#514d45'), .35 * near); img = mix(img, rgb('#78736a'), .35 * chip); img = mix(img, rgb('#25231f'), .92 * np.clip(c * 1.25, 0, 1)); height -= 4 * c + 1.2 * chip
    # water dried here and left its edge; drips; rust from scraps of wire
    tide = n(beta=3.4, lo=2) + .05 * fine
    img = mix(img, rgb('#545048'), .30 * step(.55, .8, tide)); img = mix(img, rgb('#85806f'), .30 * np.exp(-((tide - .56) / .05) ** 2))
    img = mix(img, rgb('#403d38'), .26 * step(2.1, 2.9, n(beta=1.9, lo=9) + .25 * fine + .7 * big))
    img = mix(img, rgb('#6f5641'), .30 * step(2.6, 3.6, n(beta=1.9, lo=7)))
    # joint: sawn groove, packed dirt, broken arrises and a drift of grit. The same on all
    # four sides of all four bays, so that any two of them meet
    e = np.minimum(np.minimum(x + .5, S - .5 - x), np.minimum(y + .5, S - .5 - y))
    groove = 1 - step(2.4, 4.4, e)
    chip = (1 - step(0, 2.5, e - 4.5 - 9 * step(.55, 2.2, n(beta=1.7, lo=8)) - 1.0 * n(beta=1.2, lo=40))) * (1 - groove)
    drift = np.exp(-e / (26 + 13 * np.clip(mid, -1.5, 2)))
    img = mix(img, rgb('#4b463d'), .52 * drift)
    d, _, num, count = cells(S, 7, 1); peb = step(-.5, .8, rng.uniform(1.0, 2.7, count)[num] - d) * (rng.random(count)[num] < .75 * np.exp(-e / 26))
    img = img + (np.array([rgb('#8c8678'), rgb('#6d675d'), rgb('#3d3a35')])[rng.integers(0, 3, count)][num] - img) * (.75 * peb)[..., None]; height += 1.8 * peb
    img = mix(img, rgb('#7d776a'), .55 * chip); height -= 2.2 * chip
    img = mix(img, rgb('#26231f'), .92 * groove); height -= 5 * groove
    return img, height

def bays():
    out = [one_bay(k) for k in range(4)]
    grid = lambda i: np.concatenate([np.concatenate([out[0][i], out[1][i]], 1), np.concatenate([out[2][i], out[3][i]], 1)], 0)
    img, height = grid(0), grid(1)
    img *= np.array([98.6, 96.4, 88.4]) / img.mean((0, 1)); save('ground', img, height)

def save(name, img, height=None, strength=.62):
    img = np.clip(img + bake.rng.normal(0, .5, img.shape), 0, 255).astype('uint8')
    Image.fromarray(img).save(bake.OUT / f'{name}.jpg', quality=88 if height is not None else 95, subsampling=2 if height is not None else 0, optimize=True)
    if height is None: return
    n = slope(height, strength); im = Image.fromarray(np.clip(n * 127.5 + 128, 0, 255).astype('uint8'))
    im.resize((1024, 1024), Image.BOX).save(bake.OUT / f'{name}_n.jpg', quality=90, subsampling=0, optimize=True)

def slope(h, strength):
    dx, dy = ((np.roll(h, -1, a) - np.roll(h, 1, a)) / 2 * strength for a in (1, 0))
    n = np.dstack([-dx, dy, np.ones_like(dx)]); return n / np.linalg.norm(n, axis=2, keepdims=True)

def grit():
    S = 1024; rng = bake.rng; tone = .055 * noise(S, beta=.9, lo=90) + .03 * noise(S, beta=1.6, lo=8, hi=90); h = .55 * noise(S, beta=1.0, lo=80)
    for size, share, lift in ((25, .55, 1.0), (13, .6, .8), (7, .5, .5)):      # stones 4 to 20 mm across
        wob = 1.3 * noise(S, beta=1.6, lo=30)
        d, gap, num, count = cells(S, size, 1); r = rng.uniform(.17, .44, count)[num] * size; have = (rng.random(count) < share)[num]
        stone = step(-1.1, 1.3, np.minimum(r - d + wob, gap - 1)) * have; t = rng.normal(0, .15, count)[num]
        tone = tone * (1 - stone) + stone * (t + .03 * noise(S, beta=1, lo=60)) - .13 * have * np.exp(-((d - r - 2) / 1.7) ** 2)
        h = h * (1 - .8 * stone) + 2.6 * lift * stone
    pits = step(2.3, 2.9, noise(S, beta=.5, lo=60, hi=260)); tone -= .28 * pits; h -= 2.6 * pits
    n = slope(h, .42); tone -= tone.mean()
    save('ground_grit', np.dstack([n[..., 0] * 127.5 + 128, n[..., 1] * 127.5 + 128, (.5 + tone) * 255]))

LANES = [                                                                      # where lorries drive: metres east and south of the middle
    [(33, 27), (22, 25), (10, 17), (-1, 12), (-7, 4), (-14, -2)], [(-3, 34), (-3.5, 18), (-3, 6), (-4.5, -9), (-3.5, -20), (-1, -34)],
    [(16.4, -34), (16.5, -16), (16.2, 4), (16.6, 20), (15, 34)], [(-33, -14), (-18, -17.5), (-4, -14), (4, -15), (10.5, -24), (12, -34)],
    [(6.6, 24), (6.2, 8), (6.5, -4), (5, -14), (0, -26)], [(-34, 21), (-18, 23), (-3, 20), (12, 14), (17, 5)], [(27, -34), (28, -10), (27.6, 6), (24, 16), (17, 24)]]

def yard():
    S = 1024; f = METRES / S; y, x = (np.mgrid[0:S, 0:S] + .5) * f - METRES / 2
    # the same places are dark, oily and under water as on the lower levels: same seed, same order
    mine = bake.rng; bake.rng = np.random.default_rng(zlib.crc32(b'yard'))
    low = noise(S, beta=2.8, lo=2) + .22 * noise(S, beta=1.4, lo=30); noise(S, beta=1, lo=40)
    oil0 = noise(S, beta=1.9, lo=12) + .25 * noise(S, beta=1, lo=60); d = noise(S, beta=3.6, lo=4) + .05 * noise(S, beta=1.8, lo=30)
    bake.rng = mine; rng = mine
    # wheels: two bands on each lane, wandering a little, several passes
    wear = np.zeros((S, S)); rubber = np.zeros((S, S))
    for lane in LANES:
        for run in range(4):
            p = np.array(lane, float) + rng.normal(0, .42, (len(lane), 2)); t = np.linspace(0, len(p) - 1, 260)
            c = np.stack([np.interp(t, range(len(p)), p[:, a]) for a in (0, 1)], 1)
            for _ in range(3): c[1:-1] = np.stack([np.convolve(np.pad(c[:, a], 14, 'edge'), np.ones(29) / 29, 'valid') for a in (0, 1)], 1)[1:-1]
            tan = np.gradient(c, axis=0); nrm = np.stack([-tan[:, 1], tan[:, 0]], 1) / np.hypot(*tan.T)[:, None]
            for side in (-1, 1):
                q = c + nrm * side * .95; im = lines(S, S, lambda dr, ox, oy, q=q: ox or oy or dr.line([tuple(v) for v in (q + METRES / 2) / f * 2], 255, 9, 'curve'))
                wear += .55 * im
                if run == 0: rubber = np.maximum(rubber, im * step(-.4, 1.0, noise(S, beta=2.4, lo=8)))
    wear = 1 - np.exp(-blur(wear, 1.2)); broad = np.clip(blur(wear, 14) * 2.2, 0, 1)
    wear = np.clip(.10 + .52 * wear * (.75 + .25 * noise(S, beta=1.6, lo=20)) + .22 * broad + .26 * step(.2, 1.8, noise(S, beta=2.6, lo=6) + .3 * noise(S, beta=1.4, lo=60)), 0, 1)
    tone = 1 - .24 * step(-.2, 1.9, low) + .035 * noise(S, beta=1.8, lo=8) + .05 * noise(S, beta=2.6, lo=3, hi=20)
    tone *= (1 - .16 * rubber * (.7 + .3 * noise(S, beta=1, lo=60))) * (1 - .05 * broad)
    deep = d + .05 * noise(S, beta=1.7, lo=40)
    # cut-out repairs: distance to the edge in metres, minus inside; dug up in rectangles, along joints and in the open
    bay = METRES / 18; edge = np.full((S, S), 9.); kind = np.zeros((S, S))
    spots = [(-4.2, 14.6, 1.5, .8), (1.2, 19.4, .7, 1.3), (6.9, 14.9, 1.1, .9), (-6.6, 9.5, .6, 2.0), (-19, 22, 1.7, .8), (15.5, -20.5, .8, 1.4), (3.2, -17.2, 1.6, .7), (-1.2, -4.6, .9, .9), (16.8, 9.4, .7, 1.9),
             (-15, -19.5, 1.2, 1.0), (23.5, 21.7, 1.5, 1.0), (27.6, -4.2, .8, 1.8), (9.4, 26.6, 1.9, .6), (-24.5, 12.6, .9, .8), (22.6, -24.8, 1.0, 1.4), (-23, -26, 1.6, .9), (2.4, 3.8, .6, .9), (-9.8, 26.2, .8, 1.2), (8.5, -11.7, 1.0, .7)]
    for px, pz, hw, hd in spots:
        qx, qz = np.abs(x - px) - hw, np.abs(y - pz) - hd
        s = np.hypot(np.maximum(qx, 0), np.maximum(qz, 0)) + np.minimum(np.maximum(qx, qz), 0)
        edge = np.minimum(edge, s); tone *= 1 + rng.choice([-.20, -.14, .09, .13]) * (s < 0)
    save('ground_yard', np.dstack([np.clip(tone / 1.15, 0, 1), np.clip(.5 + (deep - 1.68) * .55, 0, 1), wear]) * 255)
    # old oil where engines stood, in drips along the lanes and in the marked bays
    drip = noise(S, beta=1.6, lo=20) + .3 * noise(S, beta=1, lo=80); oil = step(2.0, 3.1, oil0) + .45 * step(2.35, 3.5, drip + 1.1 * (broad - .5))
    for _ in range(46):
        l = LANES[rng.integers(len(LANES))]; i = rng.integers(len(l) - 1); t = rng.random(); px, pz = np.array(l[i]) * (1 - t) + np.array(l[i + 1]) * t + rng.normal(0, 1.2, 2); r = rng.uniform(.15, .55)
        oil = np.maximum(oil, (1 - step(.55, 1.15, np.hypot(x - px, y - pz) / r + .16 * noise(S, beta=1.6, lo=60))) * rng.uniform(.5, 1))
    rust = step(1.7, 3.6, noise(S, beta=2.3, lo=7) + .22 * noise(S, beta=1.2, lo=50) + .5 * noise(S, beta=3, lo=2, hi=8))
    save('ground_marks', np.dstack([np.clip(oil, 0, 1), np.clip(.5 + edge * 1.5, 0, 1), rust]) * 255)

ALL = dict(bays=bays, grit=grit, yard=yard)
if __name__ == '__main__':
    bake.OUT.mkdir(parents=True, exist_ok=True)
    for name in sys.argv[1:] or ALL:
        bake.rng = np.random.default_rng(zlib.crc32(('high ground ' + name).encode())); ALL[name]()
    print(*(f'{p.name} {p.stat().st_size // 1024} KB' for p in sorted(bake.OUT.glob('ground*.jpg'))))
