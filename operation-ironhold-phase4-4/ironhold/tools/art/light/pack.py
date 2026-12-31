#!/usr/bin/env python3
"""Turns what bake.c worked out into assets/light/yard.bin for the game.
   pack.py OUT X0 Y0 Z0 X Y Z STEP PPM FLOOR STILL.json FILE
FLOOR is how bright the darkest places stay against open shade (0..1): real light under the
warehouse is 30 times weaker than outside, far too dark to fight in, so it is squeezed."""
import sys, json, struct, numpy as np
from PIL import Image, ImageFilter
out, x0, y0, z0, X, Y, Z, step, ppm, low, still, file = sys.argv[1:]
X, Y, Z, step, ppm, low = int(X), int(Y), int(Z), float(step), float(ppm), float(low)
OPEN = 0.62                                        # brightness of open shade in the game today
TOP = 1.6                                          # brightest value kept; the same number is in baked-light.js
lum = lambda c: c @ np.array([.2126, .7152, .0722], 'f4')
lift = lambda c: (low + (1-low)*np.minimum(1, lum(c)/OPEN)**.65) * OPEN / np.maximum(lum(c), 1e-5)
def squeeze(c):                                    # leaves anything brighter than open shade alone, and pulls faint tints towards grey
    k = np.where(lum(c) >= OPEN, 1, lift(c))[..., None]
    grey = lum(c)[..., None]
    return (grey + (c-grey)*np.clip(1.1-.05*k, .7, 1)) * k

v = np.fromfile(out+'.vol', 'f4').reshape(Z, Y, X, 13); ok = v[..., 12] > .5; v = v[..., :12].copy()
while not ok.all():                                # inside a wall: take the darkest neighbour, so that light never leaks through
    best = np.full(ok.shape, np.inf); take = np.zeros_like(v)
    for ax in range(3):
        for d in (1, -1):
            n, m = np.roll(v, d, ax), np.roll(ok, d, ax)
            edge = [slice(None)]*3; edge[ax] = 0 if d == 1 else -1; m[tuple(edge)] = False
            l = np.where(m & ~ok, lum(n[..., :3]), np.inf); s = l < best
            best[s] = l[s]; take[s] = n[s]
    new = np.isfinite(best) & ~ok
    if not new.any(): break
    v[new] = take[new]; ok |= new
c, lean = v[..., :3], v[..., 3:].reshape(Z, Y, X, 3, 3)
tint = c / np.maximum(lum(c), 1e-5)[..., None]                 # few rays reach the dark parts, which leaves patches of colour: blend them away
for ax in (0, 1, 2)*2:
    e = np.concatenate([tint.take([0], ax), tint, tint.take([-1], ax)], ax); n = tint.shape[ax]
    tint = (e.take(range(0, n), ax) + 2*tint + e.take(range(2, n+2), ax))/4
c = lum(c)[..., None]*tint
part = lean / np.maximum(c, 1e-4)[..., None, :]                # lean of each colour, against its own brightness
grey = lum(lean) / np.maximum(lum(c), 1e-4)[..., None]
long = np.linalg.norm(grey, axis=-1)               # a side turned from the only opening would go black; keep it readable
LEAN = .35+.5*np.clip(lum(c)/OPEN*1.5, 0, 1)
soft = LEAN*np.tanh(long/LEAN) / np.maximum(long, 1e-5)
part *= soft[..., None, None]; grey *= soft[..., None]
b = lambda x: (np.clip(x/4+.5, 0, 1)*255+.5).astype('u1')      # -2..2
root = lambda x: (np.sqrt(np.clip(x/TOP, 0, 1))*255+.5).astype('u1')
A = np.concatenate([root(squeeze(c)), b(grey[..., 2:3])], -1)
B = np.concatenate([b(part[..., 1, :]), b(grey[..., 0:1])], -1)

W, H = round((X-1)*step*ppm), round((Z-1)*step*ppm)
g = np.fromfile(out+'.gnd', 'f4').reshape(H, W, 4); ok = g[..., 3] > .5; g = g[..., :3].copy()
def smooth(g, ok, r):                              # calms the grain without mixing in what lies under things
    s, n = np.zeros_like(g), np.zeros(ok.shape)
    for j in range(-r, r+1):
        for i in range(-r, r+1):
            w = np.exp(-(i*i+j*j)/(.5*r*r+.5)) * np.roll(ok, (j, i), (0, 1)); s += np.roll(g, (j, i), (0, 1))*w[..., None]; n += w
    return s/np.maximum(n, 1e-9)[..., None], n > 1e-6
near, wide = smooth(g, ok, 1)[0], smooth(g, ok, 6)[0]          # little light, more grain: calm the dark parts more
dim = np.clip(1.4-lum(near)/OPEN*4, 0, 1)[..., None]
g = np.where(ok[..., None], near*(1-dim)+wide*dim, g)
for _ in range(80):
    if ok.all(): break
    s, m = smooth(g, ok, 1); new = m & ~ok; g[new] = s[new]; ok = ok | new
G = np.concatenate([root(squeeze(g)), np.full((H, W, 1), 255, 'u1')], -1)
head = json.dumps({'from':[float(x0), float(y0), float(z0)], 'cells':[X, Y, Z], 'step':step, 'still':json.load(open(still))}).encode()
head += b' '*(-len(head) % 4)
with open(file, 'wb') as f: f.write(struct.pack('<I', len(head))+head); f.write(A.tobytes()); f.write(B.tobytes()); f.write(G.tobytes())
Image.fromarray(G[..., :3]).save(out+'.png')
print('volume', A.nbytes+B.nbytes, 'ground', G.nbytes, W, H)
