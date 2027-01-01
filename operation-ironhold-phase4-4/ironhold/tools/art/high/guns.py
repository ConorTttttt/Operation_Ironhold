#!/usr/bin/env python3
"""Paints the wear on the player's own guns for the higher graphics levels.

    python3 tools/art/high/guns.py [wear | m4_carbine | ks12_shotgun ...]     needs scipy too

guns_wear.jpg      25 cm of worn surface that repeats, shared by every gun
                   red: where finish gives way first, green: scratches and scuffs, blue: oil and hand marks
guns/<gun>.jpg     where that gun wears, worked out from the shape of its model
                   red: outside corners, green: recesses, blue: mid grey, soot above and polish from hands below

A gun's picture is laid out like its own colour picture, upside down, as three.js turns
.jpg files over. The ks12_shotgun is the exception. Nearly all its surface shares a few
pixels there, so its picture is flat views of the gun instead, a pixel to a millimetre:
see VIEWS here and in assets/textures/high/guns.js.
"""
import io, json, struct, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw
from scipy.spatial import cKDTree

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
art = __import__('bake-textures')
ROOT = Path(__file__).resolve().parents[3] / 'assets'
OUT = ROOT / 'textures' / 'high'
S = 1024
step = art.step
GUNS = ['m4_carbine', 'ks12_shotgun', 'p9_pistol', 'sr7_sniper', 'wr62_rifle', 'ds12_shotgun', 'h50_pistol', 'q9_pistol', 'sa8_sniper', 'mp5_smg', 'uzi_smg', 'ar10_rifle']

# ---- the shared wear ----
def wear():
    art.rng = rng = np.random.default_rng(81123)
    n = lambda beta, lo, hi=1e9, stretch=(1, 1): art.noise(S, S, beta, lo, hi, stretch)
    def strokes(count, length, turn, soft, width=1):
        im = Image.new('L', (S * 2, S * 2)); d = ImageDraw.Draw(im)
        for _ in range(count):
            x, y = rng.uniform(0, 2 * S, 2); a = rng.normal(0, turn); bend = rng.normal(0, .10)
            m = int(rng.lognormal(np.log(length), .55) * 2 / 12) + 2; light = rng.uniform(.25, 1) ** 1.5
            p = [(x, y)]
            for i in range(m):
                a += bend / m; x += np.cos(a) * 12; y += np.sin(a) * 12; p.append((x, y))
            for i in range(m):                                  # a scratch bites in the middle and lifts at the ends
                v = int(255 * light * np.sin(np.pi * (i + .5) / m) ** .6)
                for ox in (-2 * S, 0, 2 * S):
                    for oy in (-2 * S, 0, 2 * S):
                        d.line([(p[i][0] + ox, p[i][1] + oy), (p[i + 1][0] + ox, p[i + 1][1] + oy)], v, width)
        a = np.asarray(im.resize((S, S), Image.BOX), float) / 255
        return art.blur(a, soft) if soft else a
    # finish goes in ragged islands: broad patches, bitten into by finer ones
    give = .55 * n(2.2, 4, 40) + .40 * n(1.5, 24, 160) + .28 * n(.8, 120)
    pits = step(2.1, 3.0, n(1.0, 60, 240))
    give = .5 + .17 * give + .25 * pits
    where = step(-.4, 1.6, n(2.4, 2, 14))
    fine = strokes(620, 60, .45, 0) * (.35 + .65 * where) + strokes(420, 22, 1.6, 0) * where
    deep = strokes(34, 95, .55, .5, 3)
    rub = step(.7, 2.2, n(1.2, 10, 200, (.12, 1.5))) * step(.0, 1.4, n(2.2, 3, 12))    # a patch rubbed one way
    scratch = np.clip(1.5 * fine + 1.2 * deep + .30 * rub, 0, 1)
    # oil: soft smears with an edge to them, wiped along, and a few finger marks
    smear = .6 * n(2.6, 2, 24) + .5 * n(2.0, 5, 60, (.5, 1.4))
    oil = .5 + .20 * smear + .05 * n(1.0, 60, 300)
    y, x = np.mgrid[0:S, 0:S].astype(float)
    for _ in range(9):
        cx, cy = rng.uniform(0, S, 2); a = rng.uniform(0, np.pi); r = rng.uniform(26, 36)
        dx = (x - cx + S / 2) % S - S / 2; dy = (y - cy + S / 2) % S - S / 2
        u = dx * np.cos(a) + dy * np.sin(a); v = -dx * np.sin(a) + dy * np.cos(a)
        inside = np.exp(-((u / (r * 1.35)) ** 4 + (v / r) ** 4))
        ridge = .5 + .5 * np.sin(np.hypot(u + 14, v * 1.1) * 2 * np.pi / 5.2 + 1.2 * smear)
        oil += inside * (.10 + .13 * ridge) * rng.uniform(.5, 1)
    img = np.dstack([give, scratch, oil]) * 255
    Image.fromarray(np.clip(img, 0, 255).astype('uint8')).save(OUT / 'guns_wear.jpg', quality=90, subsampling=0, optimize=True)
    print('wear', [round(float(v), 3) for v in np.clip(img / 255, 0, 1).mean((0, 1))])

# ---- one gun's own picture ----
def load(gun):
    b = (ROOT / 'weapons' / f'{gun}_fp.glb').read_bytes()
    n = struct.unpack('<I', b[12:16])[0]; doc = json.loads(b[20:20 + n]); body = b[28 + n:]
    def acc(i):
        a = doc['accessors'][i]; v = doc['bufferViews'][a['bufferView']]
        t = np.dtype({5126: np.float32, 5123: np.uint16, 5125: np.uint32}[a['componentType']])
        c = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}[a['type']]
        return np.ndarray((a['count'], c), t, body, v.get('byteOffset', 0) + a.get('byteOffset', 0), (v.get('byteStride') or c * t.itemsize, t.itemsize)).astype(float)
    parts, sockets = [], {}
    for nd in doc['nodes']:
        at = np.array(nd.get('translation', [0, 0, 0]), float)
        if 'mesh' not in nd: sockets[nd['name']] = at; continue
        for p in doc['meshes'][nd['mesh']]['primitives']:
            if not doc['materials'][p['material']]['name'].endswith('_Atlas') or nd['name'].startswith('Shell'): continue
            A = p['attributes']; ix = acc(p['indices']).astype(int).reshape(-1, 3)
            parts.append((nd['name'], acc(A['POSITION'])[ix] + at, acc(A['NORMAL'])[ix], acc(A['TEXCOORD_0'])[ix]))
    v = doc['bufferViews'][doc['images'][1]['bufferView']]; o = v.get('byteOffset', 0)
    orm = np.asarray(Image.open(io.BytesIO(body[o:o + v['byteLength']])).convert('RGB').resize((S, S), Image.BILINEAR), float) / 255
    return parts, sockets, orm

def unit(a): return a / np.maximum(np.linalg.norm(a, axis=-1, keepdims=True), 1e-9)

def scatter(parts, gap):
    """Points spread evenly over every surface, about `gap` metres apart."""
    rng = np.random.default_rng(5); P, N = [], []
    for _, p, n, _ in parts:
        area = np.linalg.norm(np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]), axis=1) / 2
        count = rng.poisson(area / gap ** 2); k = np.repeat(np.arange(len(p)), count)
        r = np.sqrt(rng.random(len(k))); s = rng.random(len(k))
        w = np.stack([1 - r, r * (1 - s), r * s], 1)[..., None]
        P.append((p[k] * w).sum(1)); N.append(unit((n[k] * w).sum(1)))
    return np.concatenate(P), np.concatenate(N)

def draw(tri, vals, W, H, depth=None):
    """Fills triangles given in pixels; vals at each corner. Nearest wins where depth is given."""
    out = np.zeros((H, W, vals.shape[-1])); z = np.full((H, W), -1e9); hit = np.zeros((H, W), bool)
    lo = np.floor(tri.min(1)).astype(int); hi = np.ceil(tri.max(1)).astype(int) + 1
    for t in range(len(tri)):
        a, b, c = tri[t]; det = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
        x0, y0 = np.maximum(lo[t], 0); x1, y1 = min(hi[t][0], W), min(hi[t][1], H)
        if abs(det) < 1e-9 or x1 <= x0 or y1 <= y0: continue
        y, x = np.mgrid[y0:y1, x0:x1] + .5
        u = ((x - a[0]) * (c[1] - a[1]) - (y - a[1]) * (c[0] - a[0])) / det
        v = ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])) / det
        m = (u >= -1e-6) & (v >= -1e-6) & (u + v <= 1 + 1e-6)
        if not m.any(): continue
        w = np.stack([1 - u - v, u, v], -1)
        if depth is not None: d = w @ depth[t]; m &= d > z[y0:y1, x0:x1]; z[y0:y1, x0:x1][m] = d[m]
        out[y0:y1, x0:x1][m] = w[m] @ vals[t]; hit[y0:y1, x0:x1] |= m
    return out, hit

def texels(parts):
    """Where on the gun each pixel of its colour picture is: place, direction, part."""
    tri = np.concatenate([p[3] for p in parts]) * 2 * S
    vals = np.concatenate([np.concatenate([p[1], p[2], np.full(p[1].shape[:2] + (1,), i)], -1) for i, p in enumerate(parts)])
    out, hit = draw(tri, vals, 2 * S, 2 * S)
    f = lambda a: a.reshape(S, 2, S, 2, -1).sum((1, 3))
    n = f(hit[..., None].astype(float))[..., 0]; mean = f(out * hit[..., None]) / np.maximum(n, 1)[..., None]
    # slivers that miss every pixel centre
    mid = tri.mean(1) / 2; ix = np.clip(mid.astype(int), 0, S - 1); miss = n[ix[:, 1], ix[:, 0]] == 0
    mean[ix[miss, 1], ix[miss, 0]] = vals.mean(1)[miss]; n[ix[miss, 1], ix[miss, 0]] = 1
    mean[..., 6] = np.round(mean[..., 6])
    return mean, n > 0

# Flat views, for the ks12_shotgun: (part 0 all but the forend, 1 the forend; axis looked along; its sign; left and top in the picture)
VIEWS = [(0, 0, 1, 0, 0), (0, 0, -1, 0, 216), (0, 1, 1, 0, 432), (0, 1, -1, 0, 512), (0, 2, 1, 0, 592), (0, 2, -1, 80, 592),
         (1, 0, 1, 200, 592), (1, 0, -1, 200, 648), (1, 1, 1, 200, 704), (1, 1, -1, 200, 764), (1, 2, 1, 600, 592), (1, 2, -1, 600, 648)]
LOW = [np.array([-.050, -.136, -.612]), np.array([-.029, -.040, -.428])]     # least x, y, z in view, for each
HIGH = [np.array([.029, .077, .355]), np.array([.029, .012, -.092])]
def flat_views(parts):
    mean = np.zeros((S, S, 7)); hit = np.zeros((S, S), bool)
    for part, axis, sign, left, top in VIEWS:
        ps = [(i, p) for i, p in enumerate(parts) if p[0].startswith('Forend') == bool(part)]
        p = np.concatenate([q[1] for _, q in ps]); n = np.concatenate([q[2] for _, q in ps])
        ids = np.concatenate([np.full(q[1].shape[:2] + (1,), i) for i, q in ps])
        a, b = [(2, 1), (2, 0), (0, 1)][axis]; q = p - LOW[part]; size = np.ceil((HIGH[part] - LOW[part]) * 1000).astype(int)
        front = unit(np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]))[:, axis] * sign > .02
        o, h = draw(np.stack([q[..., a], q[..., b]], -1)[front] * 1000, np.concatenate([p, n, ids], -1)[front], size[a], size[b], p[front][..., axis] * sign)
        mean[top:top + size[b], left:left + size[a]] = o; hit[top:top + size[b], left:left + size[a]] = h
    return mean, hit

def fill(img, hit):
    """Carries the edges of each piece outwards, so that small sizes stay clean."""
    a, m = img * hit[..., None], hit.astype(float); levels = [(a, m)]
    while len(m) > 4:
        k = len(m) // 2; a = a.reshape(k, 2, k, 2, -1).sum((1, 3)); m = m.reshape(k, 2, k, 2).sum((1, 3)); levels.append((a, m))
    out = np.zeros((4, 4, img.shape[-1]))
    for a, m in reversed(levels):
        if len(m) > len(out): out = out.repeat(2, 0).repeat(2, 1)
        out = np.where((m > 0)[..., None], a / np.maximum(m, 1e-6)[..., None], out)
    return out

def bend(P, N, tree, Q, QN, r, k):
    """How much of the surface within r metres drops away from here, and how much rises: corners and recesses."""
    out = np.zeros((len(P), 2))
    for i in range(0, len(P), 40000):
        s = slice(i, i + 40000); d, j = tree.query(P[s], k, distance_upper_bound=r, workers=2)
        ok = np.isfinite(d) & (d > r * .08); j = np.where(ok, j, 0)
        lean = ((Q[j] - P[s][:, None]) * N[s][:, None]).sum(-1) / np.maximum(d, 1e-9)
        same = (QN[j] * N[s][:, None]).sum(-1)
        ok &= (same > -.6) & ((same < .95) | (lean > -.22))         # not the far side of a thin plate, nor what a plate covers
        n = np.maximum(ok.sum(1), 4)
        out[s, 0] = (np.clip((-lean - .22) / .5, 0, 1) * ok).sum(1) / n
        out[s, 1] = (np.clip((lean - .15) / .5, 0, 1) * ok).sum(1) / n
    return out.T

def ball(P, at, rx, ry, rz):
    """1 at a point, fading to 0 at these distances."""
    return step(1, 0, np.sqrt((((P - at) / [rx, ry, rz]) ** 2).sum(1)))

def gun(name):
    parts, sockets, orm = load(name); flatview = name == 'ks12_shotgun'
    mean, hit = flat_views(parts) if flatview else texels(parts)
    P, N, part = mean[hit][:, :3], unit(mean[hit][:, 3:6]), mean[hit][:, 6].astype(int)
    is_part = lambda *w: np.isin(part, [i for i, p in enumerate(parts) if p[0].startswith(w)])
    pistol = 'pistol' in name; size = .8 if pistol else 1
    Q, QN = scatter(parts, .0008 * size)
    small = bend(P, N, cKDTree(Q), Q, QN, .0026 * size, 40)
    keep = slice(None, None, 7); big = bend(P, N, cKDTree(Q[keep]), Q[keep], QN[keep], .0075 * size, 50)
    ao = np.ones(len(P)) if flatview else orm[..., 0][hit]
    edge = step(.02, .34, small[0]) * (.62 + .38 * step(.05, .35, big[0])) + .16 * step(.10, .40, big[0])
    edge *= 1 - step(.12, .45, small[1]) * .9                     # a corner down in a recess is safe
    cave = np.clip(.75 * step(.04, .36, small[1]) + .40 * step(.10, .45, big[1]) + .75 * step(.80, .30, ao), 0, 1)
    edge *= .35 + .65 * step(.35, .75, ao)

    # hands, holsters and moving parts rub some corners more than others
    muzzle, out, grip = sockets['Socket_Muzzle'], sockets['Socket_Ejection'], sockets.get('Hand_Right', sockets.get('Socket_RightHand'))
    left, sight = sockets.get('Hand_Left', sockets.get('Socket_LeftHand')), sockets['Socket_ADS']
    zone = np.full(len(P), .78)
    zone += .45 * step(.05, 0, P[:, 2] - muzzle[2])                                            # the front end
    zone += .35 * is_part('Bolt', 'Handle', 'Decorative_ChargingHandle', 'Slide')
    zone += .30 * ball(P, [0, grip[1] + .055, grip[2] - .03], .05, .05, .07)                     # trigger guard and magazine well
    zone += .25 * ball(P, [0, left[1] + .04, left[2]], .08, .07, .10)
    if pistol: zone += .35 * step(.02, .05, P[:, 2]) * is_part('Slide')                        # where it is pulled back
    # nothing new in the line of sight; a sniper's own scope is hidden while aiming
    calm = 0 if 'sniper' in name else np.maximum(ball(P, sight, .035, .030, .06), step(.022, .010, np.abs(P[:, 1] - sight[1])) * step(.022, .012, np.abs(P[:, 0])))
    edge = np.clip(edge * zone, 0, 1) * (1 - .75 * calm); cave *= 1 - .5 * calm

    reach = .035 if pistol else .075
    soot = 1.0 * step(reach, 0, P[:, 2] - muzzle[2]) * (1 - .6 * step(0, .03, muzzle[2] - P[:, 2]))
    soot = np.maximum(soot, .85 * ball(P, out - [out[0] * .3, 0, 0], .020, .024, .055 if not pistol else .035))
    hands = ball(P, [0, grip[1] + .01, grip[2] - .005], .06, .075, .055) + .7 * ball(P, [0, left[1] + .045, left[2]], .08, .075, .10) * (0 if pistol else 1)
    if name in ('sr7_sniper', 'sa8_sniper', 'm4_carbine', 'ks12_shotgun', 'ds12_shotgun', 'wr62_rifle', 'ar10_rifle'):
        hands = hands + .5 * step(.22, .29, P[:, 2]) * step(.2, .8, N[:, 1])                      # a cheek on the stock
    zones = np.clip(.5 + .5 * soot - .42 * np.clip(hands, 0, 1) * (1 - soot), 0, 1)

    img = np.zeros((S, S, 3)); img[hit] = np.stack([edge, cave, zones], 1)
    img = fill(img, hit); img[..., :2] = np.clip(img[..., :2], 0, 1)
    img = img[::-1]                                               # glTF counts v downwards
    (OUT / 'guns').mkdir(exist_ok=True)
    Image.fromarray(np.clip(img * 255 + .5, 0, 255).astype('uint8')).save(OUT / 'guns' / f'{name}.jpg', quality=92, subsampling=0, optimize=True)
    print(name, len(P), 'pixels; corners %.3f recesses %.3f' % (edge.mean(), cave.mean()))

if __name__ == '__main__':
    for n in sys.argv[1:] or ['wear', *GUNS]: wear() if n == 'wear' else gun(n)
