#!/usr/bin/env python3
"""Makes the scanned pictures for High and Ultra in assets/textures/high/.

    pip install numpy pillow scipy
    python3 tools/art/scans/fetch.py FOLDER && python3 tools/art/scans/build-scans.py FOLDER

concrete, concrete_top   cast concrete: boarded sides, floated tops
ground                   the four bays of the yard slab; joints and cracks stay the painted ones
rust                     pipes, gas bottles and scrap (rust.js)
They keep the size and average colour of the painted pictures they replace, so memory use and how
well soldiers stand out stay the same. concrete.py and ground.py still paint the rest of each surface;
run them first, then this once. Run pack-textures.py afterwards.
"""
import sys
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates

SRC, OUT = Path(sys.argv[1]), Path(__file__).resolve().parents[3]/'assets'/'textures'/'high'
rng = np.random.default_rng(11)
lin = lambda v: np.where(v <= .04045, v/12.92, ((v+.055)/1.055)**2.4)
srgb = lambda v: np.where(v <= .0031308, v*12.92, 1.055*np.clip(v, 1e-9, None)**(1/2.4)-.055)
read = lambda p: np.asarray(Image.open(p).convert('RGB'), np.float32)/255
colour = lambda p: lin(read(p)).astype(np.float32)
def save(name, v, normal=False):
    v = v*.5+.5 if normal else srgb(np.clip(v, 0, 1))
    Image.fromarray((np.clip(v, 0, 1)*255+.5).astype(np.uint8)).save(OUT/f'{name}.jpg', quality=92, subsampling=0)

def scan(name, metres, out_metres, size, at=(0, 0)):
    """A square of a scan as (colour with its crevices, normal), tiled if the scan is smaller. at: where it starts, metres."""
    c, a = colour(SRC/f'{name}_Diffuse.jpg'), read(SRC/f'{name}_AO.jpg')[..., :1]
    n = read(SRC/f'{name}_nor_gl.jpg')*2-1; c = c*(.45+.55*a)
    k = c.shape[0]; step = out_metres/size/metres*k                     # scan pixels per pixel made
    pts = [((np.arange(size)+.5)*step + o/metres*k - .5) for o in at]
    grid = np.meshgrid(*pts, indexing='ij')
    def take(v):
        if step > 1: v = gaussian_filter(v, (step*.38, step*.38, 0), mode='wrap')
        return np.stack([map_coordinates(v[..., i], grid, order=1, mode='grid-wrap') for i in range(3)], -1)
    return take(c), take(n)

def noise(size, cells):
    """Smooth, tiling, 0 to 1"""
    v = gaussian_filter(rng.standard_normal((size, size)), size/cells/2, mode='wrap')
    return ((np.argsort(np.argsort(v.ravel())))/v.size).reshape(size, size).astype(np.float32)[..., None]
step = lambda a, b, v: (lambda t: t*t*(3-2*t))(np.clip((v-a)/(b-a), 0, 1))
def flatten(c, sigma, keep):
    """Evens out broad light and dark patches, which would show the picture repeating."""
    l = c.mean(-1, keepdims=True); return c*((l.mean()/gaussian_filter(l, (sigma, sigma, 0), mode='wrap'))**(1-keep))
def like(c, target, grey=0):
    """The average colour of `target`, channel by channel"""
    if grey: c = c*(1-grey)+c.mean(-1, keepdims=True)*grey
    for _ in range(4): c = np.clip(c*(target/c.mean((0, 1))), 0, 1)
    return c
unit = lambda n: n/np.maximum(1e-6, np.linalg.norm(n, axis=-1, keepdims=True))
painted = {n:colour(OUT/f'{n}.jpg') for n in ('concrete', 'concrete_top', 'ground')} if '--from' not in sys.argv else \
          {n:colour(Path(sys.argv[sys.argv.index('--from')+1])/f'{n}.jpg') for n in ('concrete', 'concrete_top', 'ground')}
FROM = Path(sys.argv[sys.argv.index('--from')+1]) if '--from' in sys.argv else OUT
painted_n = read(FROM/'ground_n.jpg')*2-1

# ---- cast sides: 4 m of boards, two scans grown into one another
S = 2048
a, an = scan('concrete_layers_02', 2, 4, S); b, bn = scan('concrete_wall_007', 2, 4, S, (.55, .3))
mean = painted['concrete'].mean((0, 1))
a, b = like(flatten(a, 260, .5), mean, .3), like(flatten(b, 260, .5), mean, .3)
m = step(.52, .66, noise(S, 7)*.8+noise(S, 40)*.2)
save('concrete', like((a*(1-m)+b*m)*(.86+.28*noise(S, 5)), mean))
n = unit(an*(1-m)+bn*m); n = n[:S//2*2].reshape(S//2, 2, S//2, 2, 3).mean((1, 3)); save('concrete_n', unit(n), True)

# ---- floated tops: 2.4 m, shader uses cUv/2.4
S = 1024
c, n = scan('brushed_concrete', 2.4, 2.4, S)
save('concrete_top', like(flatten(c, 150, .5), painted['concrete_top'].mean((0, 1)), .4)); save('concrete_top_n', unit(n), True)

# ---- the yard slab: four bays of 4.2 m, each its own piece of concrete
H = 1024; g = painted['ground'].copy(); gn = painted_n.copy()
BAYS = [('concrete_floor_damaged_01', 5, (.3, .5), .75), ('dirty_concrete', 4.3, (.2, .9), .6), ('brushed_concrete', 2.5, (0, .4), .5), ('concrete_floor_worn_001', 3, (.7, .1), .3)]
y, x = np.mgrid[0:H, 0:H]; edge = np.minimum(np.minimum(x, y), np.minimum(H-1-x, H-1-y))[..., None]/H*4.22
for i, (name, metres, at, grey) in enumerate(BAYS):
    s = np.s_[i//2*H:(i//2+1)*H, i%2*H:(i%2+1)*H]
    was = painted['ground'][s]; mean = was[60:-60, 60:-60].mean((0, 1))
    c, n = scan(name, metres, 4.22, H, at)
    c = like(flatten(c, 170, .45), mean, grey)
    c = mean*(c/mean)**.85                                               # stains no stronger than the painted ones
    l = was.mean(-1, keepdims=True); crack = np.clip(l/gaussian_filter(l, (9, 9, 0)), 0, 1)**1.3
    broad = gaussian_filter(was, (60, 60, 0))/mean
    c = like(c*np.where(crack < .8, crack, 1)*broad**.6, mean)
    keep = 1-step(.05, .22, edge)
    g[s] = was*keep+c*(1-keep)
    k2 = keep[::2, ::2]; t = np.s_[i//2*H//2:(i//2+1)*H//2, i%2*H//2:(i%2+1)*H//2]
    n = n.reshape(H//2, 2, H//2, 2, 3).mean((1, 3)); w = gn[t].copy(); n[..., :2] = n[..., :2]*.8+w[..., :2]*.6
    gn[t] = unit(w*k2+n*(1-k2))
save('ground', g); save('ground_n', gn, True)

# ---- rust: 2.2 m
S = 1024
c, n = scan('rust_coarse_01', 2.2, 2.2, S)
paint = colour(OUT.parent/'paint.jpg').mean((0, 1))*lin(np.array([0x6b, 0x50, 0x40])/255)
c = flatten(c, 110, .55); c = c*(paint.mean()/c.mean()); save('rust', c); save('rust_n', unit(n), True)
print('made')
