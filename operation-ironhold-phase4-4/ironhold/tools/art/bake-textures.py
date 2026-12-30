#!/usr/bin/env python3
"""Paints the yard's textures into assets/textures/. Needs numpy and pillow.

    python3 tools/art/bake-textures.py [name ...]

Everything is computed from noise and simple shapes with a fixed seed. No photo
or outside texture is used, so there is no third-party licence to follow. Each
surface tiles without a seam and comes as a colour picture and a normal map.
"""
import sys, zlib
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont

OUT = Path(__file__).resolve().parents[2] / 'assets' / 'textures'
rng = np.random.default_rng(1)

def noise(w, h=None, beta=2.0, lo=1, hi=1e9, stretch=(1, 1)):
    """Seamless noise, mean 0 and spread 1. lo/hi: feature count across the tile."""
    h = h or w
    fy = np.fft.fftfreq(h)[:, None] * h * stretch[1]
    fx = np.fft.rfftfreq(w)[None] * w * stretch[0]
    f = np.hypot(fx, fy); f[0, 0] = 1
    amp = f ** (-beta / 2) * (f >= lo) * (f <= hi); amp[0, 0] = 0
    n = np.fft.irfft2(np.fft.rfft2(rng.standard_normal((h, w))) * amp, s=(h, w))
    return n / n.std()

def step(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)

def blur(a, r):
    f = np.exp(-2 * (np.pi * r) ** 2 * (np.fft.fftfreq(a.shape[0])[:, None] ** 2 + np.fft.rfftfreq(a.shape[1])[None] ** 2))
    return np.fft.irfft2(np.fft.rfft2(a) * f, s=a.shape)

def rgb(hexa): return np.array([int(hexa[i:i + 2], 16) for i in (1, 3, 5)], float)
def flat(w, h, c): return np.ones((h, w, 1)) * rgb(c)
def mix(img, c, m): return img + (np.asarray(c, float) - img) * m[..., None]
def shade(img, m): return img * (1 + m[..., None])

def lines(w, h, draw, soft=0):
    """Draws with wrap-around at twice the size; returns 0..1."""
    im = Image.new('L', (w * 2, h * 2)); d = ImageDraw.Draw(im)
    for ox in (-1, 0, 1):
        for oy in (-1, 0, 1): draw(d, ox * w * 2, oy * h * 2)
    a = np.asarray(im.resize((w, h), Image.LANCZOS), float) / 255
    return np.clip(blur(a, soft), 0, 1) if soft else a

def cracks(w, h, count, length, width):
    paths = []
    for _ in range(count):
        def walk(x, y, a, n, wd):
            p = [(x, y)]
            for i in range(n):
                a += rng.normal(0, .42); s = rng.uniform(5, 16)
                x += np.cos(a) * s; y += np.sin(a) * s; p.append((x, y))
                if wd > 1.4 and rng.random() < .06: walk(x, y, a + rng.choice([-1, 1]) * .9, n // 2, wd * .6)
            paths.append((p, wd))
        walk(*rng.uniform(0, (w * 2, h * 2)), rng.uniform(0, 7), int(length * rng.uniform(.5, 1.4)), width * rng.uniform(.6, 1.3))
    def draw(d, ox, oy):
        for p, wd in paths:
            for i in range(len(p) - 1):
                d.line([(p[i][0] + ox, p[i][1] + oy), (p[i + 1][0] + ox, p[i + 1][1] + oy)], 255, max(1, round(wd * 2 * (1 - i / len(p) * .7))))
    return lines(w, h, draw)

def save(name, img, height=None, strength=1.0, normal=None, quality=88):
    OUT.mkdir(parents=True, exist_ok=True)
    img = np.clip(img + rng.normal(0, .7, img.shape), 0, 255).astype('uint8')
    Image.fromarray(img).save(OUT / f'{name}.jpg', quality=quality, optimize=True, progressive=True)
    if height is None: return
    # strength is in texels of height, so slopes come out right at any size
    dx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) / 2 * strength
    dy = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) / 2 * strength
    n = np.dstack([-dx, dy, np.ones_like(dx)]); n /= np.linalg.norm(n, axis=2, keepdims=True)
    im = Image.fromarray(np.clip(n * 127.5 + 128, 0, 255).astype('uint8'))
    if normal: im = im.resize(normal, Image.BOX)
    im.save(OUT / f'{name}_n.jpg', quality=90, subsampling=0, optimize=True)

def rusty(w, h, amount):
    """Where paint has failed: ragged patches with pinholes round them."""
    a = noise(w, h, 2.6, 3) + .35 * noise(w, h, 1.2, 24)
    return step(amount, amount + .35, a), step(amount - .5, amount + .3, a)

def floor():
    """8.4 m of yard slab: four 4.2 m bays, power-floated and worn."""
    S = 2048; y, x = np.mgrid[0:S, 0:S]; bay = S // 2
    img = flat(S, S, '#646259')
    img = shade(img, .045 * noise(S, beta=2.4, lo=2, hi=60))
    img = shade(img, .045 * noise(S, beta=1.0, lo=60))
    # each bay was poured on its own day
    tone = np.array([[.03, -.045], [-.02, .035]])
    img = shade(img, tone[y // bay, x // bay])
    # worn laitance shows the stones
    worn = step(.1, 1.5, noise(S, beta=2.6, lo=2) + .3 * noise(S, beta=1.2, lo=30))
    grit = noise(S, beta=.2, lo=260, hi=700)
    stones = step(1.0, 1.7, grit)
    img = mix(img, rgb('#7d786d'), stones * worn * .5); img = mix(img, rgb('#55524d'), step(1.1, 1.8, -grit) * worn * .5)
    height = .5 * noise(S, beta=1.4, lo=40) + stones * worn * 1.2
    # pinholes
    pits = step(2.5, 3.0, noise(S, beta=.4, lo=200, hi=520))
    img = shade(img, -.4 * pits); height -= 3 * pits
    # old damp and traffic film
    img = mix(img, rgb('#5c5852'), .34 * step(.2, 1.9, noise(S, beta=3.0, lo=2)))
    img = mix(img, rgb('#777267'), .24 * step(.5, 2, noise(S, beta=3.0, lo=2)))
    # joints: sawn groove, filler, spalled edges
    edge = np.minimum(np.minimum(x % bay, bay - x % bay), np.minimum(y % bay, bay - y % bay)).astype(float)
    ragged = edge + 1.6 * noise(S, beta=1.4, lo=30) 
    groove = 1 - step(2.6, 4.2, edge); chip = (1 - step(5, 9, ragged + 3)) * (1 - groove)
    img = shade(img, -.10 * (1 - step(6, 70, edge)))
    img = mix(img, rgb('#77715f'), chip * .45); img = mix(img, rgb('#2d2b28'), groove * .88)
    height -= 5 * groove + 1.5 * chip
    c = cracks(S, S, 7, 60, 1.5); img = mix(img, rgb('#3a3733'), c * .75); height -= 3 * c
    # drips and rust specks
    img = mix(img, rgb('#3b3834'), .5 * step(1.9, 2.6, noise(S, beta=2.0, lo=14) + .25 * noise(S, beta=1, lo=80)))
    img = mix(img, rgb('#76553c'), .4 * step(2.7, 3.3, noise(S, beta=1.7, lo=16)))
    save('floor', img, height, .55, (1024, 1024), 84)

def concrete():
    """2.4 m of cast concrete: shutter marks, tie holes, air holes, run-off."""
    S = 1024; y, x = np.mgrid[0:S, 0:S]; half = S // 2
    img = flat(S, S, '#737068'); img = shade(img, .05 * noise(S, beta=2.6, lo=2) + .035 * noise(S, beta=1, lo=50))
    img = shade(img, .05 * noise(S, beta=1.8, lo=3, stretch=(1, 8)))          # vertical streaks
    img = mix(img, rgb('#5e5a53'), .42 * step(.5, 2.2, noise(S, beta=2.4, lo=2, stretch=(1, 5))))
    height = .4 * noise(S, beta=1.5, lo=20)
    seam = np.minimum(y % half, half - y % half).astype(float); seamx = np.minimum(x, S - x).astype(float)
    for d in (seam, seamx):
        g = 1 - step(1.0, 2.6, d); img = shade(img, -.3 * g); height -= 2 * g
    holes = step(2.55, 3.0, noise(S, beta=.7, lo=60, hi=260)); img = shade(img, -.42 * holes); height -= 3 * holes
    for hx in (256, 768):
        for hy in (128, 384, 640, 896):
            r = np.hypot(x - hx, y - hy)
            img = shade(img, -.55 * (1 - step(8, 10, r)) + .07 * (step(9, 11, r) * (1 - step(12, 15, r)))); height -= 5 * (1 - step(7, 11, r))
            run = np.exp(-((x - hx) / 7) ** 2) * step(0, 6, y - hy) * (1 - step(20, 150, y - hy)); img = mix(img, rgb('#6b5040'), .3 * run)
    c = cracks(S, S, 4, 26, 1.2); img = mix(img, rgb('#45413c'), c * .7); height -= 2 * c
    save('concrete', img, height, .7, (512, 512))

def wall():
    """3.6 m of old brick: 16 bricks by 48 courses, with paint that is coming off."""
    S = 2048; y, x = np.mgrid[0:S, 0:S].astype(float); bw, bh = S / 16, S / 48
    wob = 1.3 * noise(S, beta=2, lo=20)
    yy = y + wob; row = np.floor(yy / bh).astype(int) % 48
    xx = x + (row % 2) * bw / 2 + 1.3 * noise(S, beta=2, lo=20); col = np.floor(xx / bw).astype(int) % 16
    ex, ey = xx % bw, yy % bh; d = np.minimum(np.minimum(ex, bw - ex), np.minimum(ey, bh - ey))
    face = step(2.2, 5.2, d + .7 * noise(S, beta=1.2, lo=80))
    tint = rng.normal(0, 1, (48, 16)); warm = rng.normal(0, 1, (48, 16)); burnt = rng.random((48, 16)) < .07; out = rng.normal(0, 1, (48, 16))
    brick = flat(S, S, '#73503f') * (1 + .10 * tint[row, col])[..., None] * (1 + .035 * warm[row, col][..., None] * np.array([1, 0, -1]))
    brick = mix(brick, rgb('#4f413c'), .7 * burnt[row, col])
    grain = noise(S, beta=.9, lo=60); brick = shade(brick, .07 * grain + .04 * noise(S, beta=2, lo=6))
    mortar = flat(S, S, '#7a7469') * (1 + .07 * noise(S, beta=1, lo=80))[..., None]
    img = mortar + (brick - mortar) * face[..., None]
    height = 4.5 * face + face * (.5 * out[row, col] + .5 * grain) + .5 * noise(S, beta=1, lo=100) * (1 - face)
    # weathered limewash, holding on in the joints longer than on the bricks
    p = noise(S, beta=2.7, lo=2) + .38 * noise(S, beta=1.3, lo=24) + .5 * (1 - face)
    coat = step(.75, 1.0, p); wash = flat(S, S, '#8a8475') * (1 + .05 * noise(S, beta=2, lo=4) + .02 * grain)[..., None]
    img = img + (wash - img) * (coat * (.80 + .1 * (1 - face)))[..., None]; height += 1.2 * coat
    # soot, damp and a little moss in the joints
    img = mix(img, rgb('#4a443d'), .42 * step(.6, 2.3, noise(S, beta=2.6, lo=2, stretch=(1, 3))))
    img = mix(img, rgb('#5a5d43'), .35 * step(1.3, 2.4, noise(S, beta=2.6, lo=3)) * (1 - face))
    img = shade(img, -.22 * (1 - step(1, 6, d)))
    save('wall', img, height, .55, (1024, 1024), 82)

def planks(w, h, rows, base, seed_tone=.09):
    y, x = np.mgrid[0:h, 0:w].astype(float); ph = h / rows
    row = np.floor(y / ph).astype(int); ey = y % ph; edge = np.minimum(ey, ph - ey)
    img = np.zeros((h, w, 3)); height = np.zeros((h, w))
    for r in range(rows):
        m = row == r; g = noise(w, h, 1.7, 3, stretch=(1, .07)); f = noise(w, h, .8, 30, stretch=(1, .04))
        warp = noise(w, h, 2.8, 1, 8, stretch=(1, .5)); rings = np.sin((y / ph * 9 + 2.2 * warp + rng.uniform(0, 9)) * 2)
        tone = 1 + rng.normal(0, seed_tone) + .07 * g + .05 * f + .05 * rings
        img[m] = (rgb(base) * np.array([1 + rng.normal(0, .012), 1, 1 + rng.normal(0, .025)]) * tone[..., None])[m]
        height[m] = (.45 * f + .35 * rings)[m]
        for _ in range(rng.integers(0, 3)):
            kx, ky, kr = rng.uniform(30, w - 30), (r + rng.uniform(.3, .7)) * ph, rng.uniform(5, 10) * w / 1024
            q = np.hypot((x - kx) / 1.5, y - ky) / kr; img[m] = mix(img, rgb('#3f2a19'), .8 * (1 - step(.5, 1.4, q)))[m]
    gap = 1 - step(1.2, 3.2, edge); img = shade(img, -.72 * gap); height -= 5 * gap
    return img, height

def crate():
    """One side of a 1.25 m crate: boards, a nailed frame and a brace."""
    S = 1024; y, x = np.mgrid[0:S, 0:S].astype(float)
    img, height = planks(S, S, 7, '#947850')
    F = 96
    def lay(mask, vertical, img, height):
        w2, h2 = planks(S, S, 1, '#876a43', .05); 
        if vertical: w2, h2 = w2.transpose(1, 0, 2), h2.T
        shadow = np.clip(blur(mask, 7) * 1.25 - mask, 0, 1); img = shade(img, -.55 * shadow)
        rim = np.clip(mask - np.clip(blur(mask, 2) * 2 - 1, 0, 1), 0, 1)
        return img + (w2 * (1 - .28 * rim[..., None]) - img) * mask[..., None], height + (h2 + 7 - height) * mask
    along = (x + y - S) / np.sqrt(2); inside = ((x > F) & (x < S - F) & (y > F) & (y < S - F)).astype(float)
    diag = (np.abs(along) < 44).astype(float) * inside
    # the brace's grain should follow it, so turn a board onto the diagonal
    b, _ = planks(S, S, 1, '#82643b', .03); bi = Image.fromarray(np.clip(b, 0, 255).astype('uint8')).resize((S * 2, S)).rotate(45, Image.BICUBIC, center=(S, S / 2)).crop((S // 2, 0, S // 2 + S, S))
    shadow = np.clip(blur(diag, 7) * 1.25 - diag, 0, 1); img = shade(img, -.5 * shadow)
    img = img + (np.asarray(bi, float) - img) * diag[..., None]; height = np.where(diag > 0, 6, height)
    for mask, v in ((((y < F) | (y > S - F)), False), (((x < F) | (x > S - F)) & (y >= F - 0) & (y <= S - F), True)): img, height = lay(mask.astype(float), v, img, height)
    for nx, ny in [(a, b) for a in range(48, S, 154) for b in (30, 66, S - 66, S - 30)] + [(b, a) for a in range(202, S - 150, 154) for b in (30, 66, S - 66, S - 30)]:
        r = np.hypot(x - nx - rng.normal(0, 3), y - ny - rng.normal(0, 3)); img = mix(img, rgb('#3a332d'), .9 * (1 - step(4, 6, r))); img = mix(img, rgb('#5d3e26'), .25 * (1 - step(5, 15, r)))
    im = Image.new('L', (S, S)); d = ImageDraw.Draw(im)
    f = lambda s: ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', s)
    d.text((150, 330), 'IRONHOLD', font=f(52), fill=255); d.text((152, 396), 'LOT 44-207   62 KG', font=f(25), fill=255)
    for ax in (700, 770): d.polygon([(ax, 640), (ax + 24, 676), (ax + 8, 676), (ax + 8, 726), (ax - 8, 726), (ax - 8, 676), (ax - 24, 676)], fill=255)
    d.rectangle((664, 736, 806, 744), fill=255)
    ink = np.asarray(im, float) / 255 * step(-1.1, .1, noise(S, beta=1.4, lo=12)); img = mix(img, rgb('#2b2118'), .72 * ink)
    img = mix(img, rgb('#57452f'), .4 * step(.5, 2.2, noise(S, beta=2.5, lo=2))); img = mix(img, rgb('#8f877a'), .28 * step(.7, 2.2, noise(S, beta=2.4, lo=2)))
    img = shade(img, -.30 * step(.70, 1.0, y / S + .03 * noise(S, beta=2, lo=3)))
    save('crate', img, height, .75, (512, 512))

def wood():
    """Bare board for pallets and planks; the prop's own colour tints it."""
    img, height = planks(512, 512, 1, '#d2cbbf', .05)
    img = mix(img, rgb('#6f675b'), .4 * step(.5, 2.2, noise(512, beta=2.3, lo=2))); save('wood', img)

def paint():
    """Worn painted steel, nearly white so that a prop's own colour tints it."""
    S = 1024; img = flat(S, S, '#dcdad6'); img = shade(img, .035 * noise(S, beta=2.2, lo=2) + .02 * noise(S, beta=.8, lo=60))
    core, halo = rusty(S, S, 1.75)
    img = mix(img, rgb('#a08872'), .45 * halo); img = mix(img, rgb('#6d4a35'), .8 * core)
    img = mix(img, rgb('#8d8880'), .5 * step(.6, 2.2, noise(S, beta=2.4, lo=2, stretch=(1, 4))))
    scr = lines(S, S, lambda d, ox, oy, P=[(rng.uniform(0, 2048), rng.uniform(0, 2048), rng.normal(0, .5), rng.uniform(30, 190)) for _ in range(70)]:
                [d.line([(px + ox, py + oy), (px + ox + np.cos(a) * l, py + oy + np.sin(a) * l)], 200, 2) for px, py, a, l in P])
    img = mix(img, rgb('#8c8279'), .55 * scr)
    save('paint', np.asarray(Image.fromarray(np.clip(img, 0, 255).astype('uint8')).resize((512, 512), Image.LANCZOS), float))

def barrel():
    """Top half: the drum's side. Bottom left: its lid."""
    W, H = 1024, 1024; h = 512; y, x = np.mgrid[0:h, 0:W].astype(float)
    img = flat(W, h, '#c9c6bf'); img = shade(img, .05 * noise(W, h, 2.2, 2) + .025 * noise(W, h, .8, 60)); height = np.zeros((h, W))
    core, halo = rusty(W, h, 1.15)
    for c in (6, 170, 342, 506):                                             # rolling hoops and rims
        d = np.abs(y - c); height += 9 * np.exp(-(d / 7) ** 2)
        img = shade(img, .16 * np.exp(-((y - c + 5) / 4) ** 2) - .36 * np.exp(-((y - c - 9) / 5) ** 2))
        near = np.exp(-(d / 15) ** 2); halo = np.maximum(halo, near * step(-.5, 1, noise(W, h, 1.6, 8)))
    runs = step(.9, 2.4, noise(W, h, 1.8, 5, stretch=(1, 9)))
    img = mix(img, rgb('#8e6a50'), .55 * halo); img = mix(img, rgb('#7a5239'), .4 * runs); img = mix(img, rgb('#5d3a26'), .85 * core); height -= .8 * core
    img = shade(img, -.35 * step(.75, 1, y / h)); height += .3 * noise(W, h, 1, 40)
    S = 512; y, x = np.mgrid[0:S, 0:S].astype(float); r = np.hypot(x - 256, y - 256)
    lid = flat(S, S, '#bdb9b0'); lid = shade(lid, .06 * noise(S, beta=2.2, lo=2)); c2, h2 = rusty(S, S, .5); lh = np.zeros((S, S))
    lid = mix(lid, rgb('#8a674e'), .6 * h2); lid = mix(lid, rgb('#5d3a26'), .8 * c2)
    for R, wd in ((246, 10), (150, 6)): lh += 8 * np.exp(-((r - R) / wd) ** 2); lid = shade(lid, -.38 * np.exp(-((r - R + 15) / 8) ** 2) + .12 * np.exp(-((r - R) / 6) ** 2))
    for bx, by, br in ((256, 82, 26), (256, 420, 14)):
        q = np.hypot(x - bx, y - by); lid = shade(lid, -.45 * np.exp(-((q - br) / 3.5) ** 2)); lh += 6 * (1 - step(br - 3, br + 1, q))
    img = np.vstack([img, np.hstack([lid, lid])]); height = np.vstack([height, np.hstack([lh, lh])])
    save('barrel', img, height, .6, (512, 512))

def yard():
    """The whole 76 m slab once, over the repeating floor. Red darkens, green is standing water."""
    S = 1024; low = noise(S, beta=2.8, lo=2) + .22 * noise(S, beta=1.4, lo=30)
    tone = 1 - .30 * step(-.2, 1.9, low) + .02 * noise(S, beta=1, lo=40)
    oil = step(2.15, 2.8, noise(S, beta=1.9, lo=12) + .25 * noise(S, beta=1, lo=60)); tone *= 1 - .5 * oil
    d = noise(S, beta=3.6, lo=4) + .05 * noise(S, beta=1.8, lo=30)
    tone *= 1 - .30 * step(1.2, 1.9, d); wet = step(1.65, 1.95, d)             # damp edge, then water
    save('yard', np.dstack([tone, wet, wet * 0]) * 250, quality=90)

ALL = dict(yard=yard, floor=floor, concrete=concrete, wall=wall, crate=crate, wood=wood, paint=paint, barrel=barrel)
if __name__ == '__main__':
    for name in sys.argv[1:] or ALL:
        rng = np.random.default_rng(zlib.crc32(name.encode()))                # each one on its own, in any order
        ALL[name]()
        print(name, *(f'{p.name} {p.stat().st_size // 1024} KB' for p in sorted(OUT.glob(name + '*'))))
