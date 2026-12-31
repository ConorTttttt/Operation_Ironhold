#!/usr/bin/env python3
"""Paints the boards and stencils for the shipping crates on the higher graphics levels.

    python3 tools/art/high/crates.py

No whole crate is painted here. assets/textures/high/crates.js builds every side of every
crate from single boards, each a different piece of this sheet.

crates.jpg       six sawn boards, 2 m long and 0.18 m wide, seamless end to end. All are as
                 bright as each other: age, dirt and colour are the crate's own
crates_n.jpg     their grain, splits, knots and saw marks
crates_ink.jpg   stencils, half a metre by a quarter each. Two columns and four rows in each of
                 red, green and blue. The top two rows are lettering, the bottom two symbols
"""
import sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
art = __import__('bake-textures')
art.OUT = OUT = Path(__file__).resolve().parents[3] / 'assets' / 'textures' / 'high'
W, H, ROWS, LONG, WIDE = 2048, 1024, 6, 2.0, .178
art.rng = rng = np.random.default_rng(311207)
step = art.step

yy, xx = np.mgrid[0:H, 0:W].astype(float)
row = np.minimum((yy * ROWS / H).astype(int), ROWS - 1)
a = xx / W * LONG                                         # metres along the board
c = (yy * ROWS / H - row - .5) * WIDE                      # metres from its middle

def noise(beta, lo, thin, hi=1e9):
    """lo and hi count features along the 2 m; thin squeezes them across the board."""
    return art.noise(W, H, beta, lo, hi, (1, .53 / thin))

def off(x, x0): return (x - x0 + LONG / 2) % LONG - LONG / 2

#        rings: mm apart, how far off the heart, wander; knots; splits; saw marks; erosion
BOARDS = [(8.0, .012, .050, 1,  3, .2, .4),
          (4.5, .160, .030, 1,  5, .0, .7),
          (7.0, .030, .045, 4,  4, .3, .5),
          (6.0, .055, .070, 2, 16, .1, 1.),
          (5.5, .100, .040, 1,  6, 1., .5),
          (9.0, .020, .080, 3, 10, .4, .8)]

def boards():
    fibre, fine = noise(.9, 5, 22), noise(.5, 24, 14)
    wander, blotch = noise(3.0, 1, 2.2, 14), noise(2.4, 2, 2.5)
    tooth = noise(1.0, 90, 1.2)
    img = np.zeros((H, W, 3)); z = np.zeros((H, W))        # z in millimetres
    for r, (gap, heart, roam, knots, splits, saw, worn) in enumerate(BOARDS):
        p = rng.uniform(0, 6.3, 3)
        lift = heart + roam * (.5 + .35 * np.sin(2 * np.pi * a / LONG + p[0]) + .25 * np.sin(4 * np.pi * a / LONG + p[1]))
        rad = np.sqrt((c + .02 * np.sin(p[2])) ** 2 + lift ** 2) + .0022 * wander
        dark = np.zeros((H, W)); core = np.zeros((H, W)); reach = np.zeros((H, W))
        for k in range(knots):
            kx = (k + rng.uniform(.15, .85)) * LONG / knots; ky = rng.uniform(-.055, .055); kr = rng.choice([.005, .008, .012, .017])
            q = np.hypot(off(a, kx) / rng.uniform(1.15, 1.5), c - ky) / kr
            reach = np.maximum(reach, np.exp(-(np.hypot(off(a, kx) / 3.2, c - ky) / kr / 1.7) ** 2))
            rad = rad + kr * 1.6 * np.exp(-(np.hypot(off(a, kx) / 2.6, c - ky) / kr / 1.5) ** 2)
            inside = 1 - step(.78, 1.05, q + .05 * wander)
            core = np.maximum(core, inside)
            dark = np.maximum(dark, inside * (.62 + .22 * np.sin(q * 13)) + .5 * np.exp(-((q - 1) / .11) ** 2))
        t = (rad / (gap / 1000) + .022 * fibre) % 1          # through one year: pale spring wood, then a dark line
        late = step(.10, .85, t) * (1 - step(.86, 1.0, t))
        tone = 1 + .060 * fibre + .045 * fine + .06 * blotch - (.10 + .11 * step(-.8, 1.4, wander + .5 * blotch)) * (late - .42) * (1 - core)
        warm = .5 * late + .10 * blotch + .8 * reach
        height = worn * .22 * late + .05 * fibre + .05 * fine + .10 * core
        cut = np.zeros((H, W))
        for _ in range(splits):                             # seasoning splits, long and hair thin
            x, y0, l = rng.uniform(0, LONG), rng.uniform(-.08, .08), rng.uniform(.06, .42)
            u = off(a, x); wob = .0011 * wander 
            wd = rng.uniform(.0005, .0014) * np.clip(1 - (2 * u / l) ** 2, 0, 1) ** .6
            cut = np.maximum(cut, (1 - step(.45, 1.25, np.abs(c - y0 + wob - .05 * rng.normal() * u) / (wd + 1e-6))) * (np.abs(u) < l / 2))
        teeth = np.sin(2 * np.pi * (a + 3.2 * c ** 2 + .12 * c) * round(LONG / .0115) / LONG + .5 * wander)
        teeth *= saw * step(-.6, .9, blotch + .4 * wander)
        tone += .05 * teeth + .02 * tooth; height += .10 * teeth
        bruise = step(1.5, 2.3, blotch + .3 * fibre)
        base = art.rgb('#a3835a') * tone[..., None] * (1 + warm[..., None] * np.array([.05, -.015, -.10]))
        base = art.mix(base, art.rgb('#4f3018'), np.clip(dark, 0, 1) * .80)
        base = art.mix(base, art.rgb('#5d4630'), .30 * bruise + .22 * reach * (1 - core))
        base = art.mix(base, art.rgb('#241810'), .85 * cut)
        m = row == r
        base = np.clip(base, 0, 255); img[m] = (base * (127 / base[m].mean()))[m]
        z[m] = (height - 1.5 * cut)[m]
    Image.fromarray(np.clip(img + rng.normal(0, .7, img.shape), 0, 255).astype('uint8')).save(
        OUT / 'crates.jpg', quality=90, subsampling=0, optimize=True, progressive=True)
    mmx, mmy = LONG * 1000 / W, WIDE * 1000 * ROWS / H
    n = np.dstack([-(np.roll(z, -1, 1) - np.roll(z, 1, 1)) / 2 / mmx, (np.roll(z, -1, 0) - np.roll(z, 1, 0)) / 2 / mmy, np.ones_like(z)])
    n /= np.linalg.norm(n, axis=2, keepdims=True)
    Image.fromarray(np.clip(n * 127.5 + 128, 0, 255).astype('uint8')).resize((1024, 1024), Image.BOX).save(
        OUT / 'crates_n.jpg', quality=91, subsampling=0, optimize=True)

CW, CH, UP = 512, 256, 3
def face(size): return ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', size * UP)

def words(lines, frame=False):
    """Stencilled lettering: squeezed capitals with the bridges a cut plate needs."""
    im = Image.new('L', (CW * UP, CH * UP)); y = 20 * UP
    for text, tall, squeeze in lines:
        f = face(tall); x = 0; strip = Image.new('L', (3000, int(tall * 1.3) * UP)); d = ImageDraw.Draw(strip)
        for ch in text:
            wd = d.textlength(ch, font=f); d.text((x, 0), ch, font=f, fill=255)
            if ch in 'ODQ04689RABP&': d.rectangle((x + wd * .47, 0, x + wd * .47 + tall * .075 * UP, strip.height), fill=0)
            x += wd + tall * .06 * UP
        strip = strip.crop((0, 0, int(x), strip.height)).resize((int(x * squeeze), strip.height), Image.LANCZOS)
        assert strip.width < (CW - 40) * UP, text
        im.paste(strip, (22 * UP, y), strip); y += int(tall * 1.16) * UP
    if frame: ImageDraw.Draw(im).rectangle((8 * UP, 10 * UP, (CW - 10) * UP, y + 8 * UP), outline=255, width=5 * UP)
    return im

def symbols(names):
    im = Image.new('L', (CW * UP, CH * UP)); d = ImageDraw.Draw(im); u = UP
    for i, name in enumerate(names):
        x = (132 + i * 244 if len(names) > 1 else 256) * u; y = 128 * u
        P = lambda *v: [(x + v[k] * u, y + v[k + 1] * u) for k in range(0, len(v), 2)]
        if name == 'up':
            for s in (-42, 42): d.polygon(P(s, -88, s + 34, -34, s + 12, -34, s + 12, 52, s - 12, 52, s - 12, -34, s - 34, -34), fill=255)
            d.rectangle(P(-88, 66, 88, 80), fill=255)
        elif name == 'glass':
            d.polygon(P(-46, -88, 46, -88, 38, -22, 10, 4, 10, 58, 44, 70, 44, 82, -44, 82, -44, 70, -10, 58, -10, 4, -38, -22), fill=255)
            d.line(P(14, -90, 0, -62, 16, -50, 4, -26), fill=0, width=6 * u); d.rectangle(P(-20, 8, 20, 13), fill=0)
        elif name == 'dry':
            d.pieslice(P(-84, -78, 84, 78), 180, 360, fill=255)
            for s in (-56, 0, 56): d.ellipse(P(s - 28, -14, s + 28, 16), fill=0)
            d.line(P(0, -88, 0, 66), fill=255, width=9 * u); d.arc(P(0, 44, 36, 84), 0, 180, fill=255, width=9 * u); d.rectangle(P(-30, -40, 30, -35), fill=0)
        elif name == 'sling':
            d.rectangle(P(-70, -14, 70, 74), outline=255, width=11 * u)
            for s in (-1, 1): d.line(P(s * 70, -14, 0, -84), fill=255, width=9 * u); d.line(P(s * 40, 0, s * 40, 60), fill=255, width=9 * u)
        elif name == 'nohook':
            d.arc(P(-34, -20, 42, 56), 330, 200, fill=255, width=13 * u); d.line(P(36, 24, 36, -80), fill=255, width=13 * u)
            d.line(P(-80, -80, 80, 80), fill=255, width=11 * u); d.line(P(-80, 80, 80, -80), fill=255, width=11 * u)
        elif name == 'centre':
            d.ellipse(P(-46, -46, 46, 46), outline=255, width=10 * u); d.line(P(-84, 0, 84, 0), fill=255, width=8 * u); d.line(P(0, -84, 0, 84), fill=255, width=8 * u)
        elif name == 'three':
            d.polygon(P(0, -86, 88, 72, -88, 72), outline=255); d.line(P(0, -80, 80, 66, -80, 66, 0, -80), fill=255, width=11 * u, joint='curve')
            d.text((x - 21 * u, y - 24 * u), '3', font=face(66), fill=255)
        elif name == 'ring':
            d.ellipse(P(-80, -80, 80, 80), outline=255, width=10 * u); d.text((x - 58 * u, y - 36 * u), 'QC', font=face(58), fill=255)
        elif name == 'round':                               # where a wet drum or tin stood
            d.ellipse(P(-84, -84, 84, 84), outline=170, width=9 * u); d.ellipse(P(-76, -78, 80, 74), outline=90, width=6 * u)
    return im

def ink():
    text = [[('IRONHOLD', 62, .92), ('LOT 44-207', 36, .9), ('62 KG', 36, .9)],
            [('IRONHOLD', 62, .92), ('LOT 44-219', 36, .9), ('GROSS 81 KG', 36, .9)],
            [('IRONHOLD', 50, .95), ('YARD 7   LOT 38-116', 32, .85), ('NET 48 KG', 32, .85)],
            [('IH-2063', 84, .84), ('1 OF 4', 44, .9)],
            [('SPARES', 74, .9), ('IRONHOLD', 38, .9), ('LOT 51-032', 38, .9)],
            [('FRAGILE', 82, .82), ('HANDLE WITH CARE', 34, .84)],
            [('MACHINE PARTS', 46, .82), ('LOT 47-880', 40, .9), ('GROSS 134 KG', 36, .9)],
            [('KEEP DRY', 72, .82), ('DO NOT DROP', 44, .86)],
            [('IRONHOLD', 62, .92), ('LOT 44-233', 36, .9), ('IMPORT   62 KG', 34, .88)],
            [('No. 0417', 78, .8), ('IRONHOLD DEPOT', 36, .86)],
            [('B 12', 120, .9)],
            [('EXAMINED', 60, .86), ('14 - 03   SHIFT 2', 32, .9)]]
    marks = [['up', 'glass'], ['up'], ['up', 'dry'], ['glass'], ['sling', 'nohook'], ['centre'],
             ['up', 'nohook'], ['three'], ['dry', 'glass'], ['ring'], ['up', 'three'], ['round']]
    sheet = np.zeros((CH * 4, CW * 2, 3))
    for i in range(24):
        im = words(text[i], i in (5, 7, 11)) if i < 12 else symbols(marks[i - 12])
        k = i % 12; at = np.asarray(im.resize((CW, CH), Image.LANCZOS), float) / 255
        r, col = k // 3 // 2 + (0 if i < 12 else 2), k // 3 % 2
        sheet[r * CH:(r + 1) * CH, col * CW:(col + 1) * CW, k % 3] = at
    for k in range(3):                                      # sprayed: soft rims, thin and missing places
        thin = art.noise(CW * 2, CH * 4, 1.6, 10); speck = art.noise(CW * 2, CH * 4, .8, 60)
        s = sheet[..., k]; spray = art.blur(s, 7) * .16
        sheet[..., k] = np.clip(art.blur(s, .9) * step(-2.2, -.7, thin + .55 * speck) + spray, 0, 1)
    Image.fromarray((sheet * 255).astype('uint8')).save(OUT / 'crates_ink.jpg', quality=88, subsampling=0, optimize=True)

if __name__ == '__main__': boards(); ink()
