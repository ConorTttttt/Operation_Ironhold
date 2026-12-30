#!/usr/bin/env python3
"""Packs the supplied 20 ft container models into assets/props/containers.glb.

    python3 tools/art/build-containers.py red.glb green.glb blue.glb blue_lod1.glb

Each supplied model is two dozen meshes with eight materials. Here every mesh is
joined into one and every picture into one, so a container is a single draw, and
all three colours share the same two shapes: `near` in full detail and `far`,
which is the supplied light version. Needs numpy and pillow.
"""
import io, json, struct, sys
from pathlib import Path
import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
art = __import__('bake-textures')
OUT = Path(__file__).resolve().parents[2] / 'assets' / 'props' / 'containers.glb'
W, H, PAD = 2048, 1024, 8
# Where each picture goes in the sheet: x, y, width, height
SIDES, PLAIN, STENCIL = (0, 0, 1024, 1024), (1032, 0, 1016, 632), (1032, 640, 384, 384)
SWATCH = lambda i: (1424 + i % 3 * 200, 640 + i // 3 * 200, 184, 184)

class Model:
    def __init__(self, path):
        b = Path(path).read_bytes(); n = struct.unpack('<I', b[12:16])[0]
        self.j = json.loads(b[20:20 + n]); self.bin = b[20 + n + 8:]
        self.mats = self.j['materials']
    def view(self, i): v = self.j['bufferViews'][i]; o = v.get('byteOffset', 0); return self.bin[o:o + v['byteLength']]
    def array(self, i):
        a = self.j['accessors'][i]; k = {'VEC3': 3, 'VEC2': 2, 'SCALAR': 1}[a['type']]
        t = {5126: '<f4', 5125: '<u4', 5123: '<u2'}[a['componentType']]
        return np.frombuffer(self.view(a['bufferView']), t, a['count'] * k, a.get('byteOffset', 0)).reshape(-1, k)
    def image(self, tex): return Image.open(io.BytesIO(self.view(self.j['images'][self.j['textures'][tex['index']]['source']]['bufferView']))).convert('RGB')
    def material(self, word): return next(i for i, m in enumerate(self.mats) if word in m['name'])

SOLID = ['Reinforced', 'Bare', 'Dark', 'Rubber', 'Ochre']
def place(name):
    if 'Branded' in name: return SIDES
    if 'Painted' in name: return PLAIN
    if 'Stencil' in name: return STENCIL
    return SWATCH(next(i for i, s in enumerate(SOLID) if s in name))

def shape(m, only=''):
    """All meshes as one: positions, flat normals, sheet coordinates, shading."""
    P, N, T, C, I, at = [], [], [], [], [], 0
    for node in m.j['nodes']:
        if 'mesh' not in node or not node['name'].startswith(only): continue
        for prim in m.j['meshes'][node['mesh']]['primitives']:
            name = m.mats[prim['material']]['name']; x, y, w, h = place(name)
            p = m.array(prim['attributes']['POSITION']); uv = m.array(prim['attributes']['TEXCOORD_0']).copy()
            tri = m.array(prim['indices']).reshape(-1, 3).astype(int)
            if node['name'].startswith(('Door_Left', 'Door_Right')): tri = tri[:, ::-1]     # these faced inwards
            if 'Branded' in name: uv[p[:, 0] < 0, 0] = 1 - uv[p[:, 0] < 0, 0]               # this side's lettering was mirrored
            if x >= 1424: uv = uv - np.floor(uv.min(0)); uv = uv / max(1, uv.max()) 
            a, b, c = p[tri[:, 0]], p[tri[:, 1]], p[tri[:, 2]]; face = np.cross(b - a, c - a).astype(float)
            n = np.zeros(p.shape); [np.add.at(n, tri[:, k], face) for k in range(3)]
            n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
            P.append(p); N.append(n); I.append(tri + at); at += len(p)
            T.append(np.column_stack([(x + uv[:, 0] * w) / W, (y + uv[:, 1] * h) / H]))
            # road dirt low down, and hardware sits in the shade of the frame
            tone = .74 + .26 * np.clip(p[:, 1] / 1.9, 0, 1) ** .6
            C.append(np.repeat(tone[:, None], 3, 1))
    P, N, T, C = (np.concatenate(v).astype('<f4') for v in (P, N, T, C))
    assert at < 65536 and T.min() >= 0 and T.max() <= 1
    return P, N, T, C, np.concatenate(I).astype('<u2')

def weather(im, word):
    """Fine wear on top of the supplied paint: chalky fade, dirt runs, rust along the edges."""
    a = np.asarray(im, float); S = a.shape[0]; art.rng = np.random.default_rng(11 + len(word)); n = art.noise
    a = a * (1 + .035 * n(S, beta=.9, lo=70) + .05 * n(S, beta=2.2, lo=3))[..., None]
    y, x = np.mgrid[0:S, 0:S] / S
    low = 1 - y if word == 'Painted' else y                          # which way is down differs
    a = art.mix(a, (52, 46, 40), .40 * art.step(.4, 2.3, n(S, beta=1.9, lo=8, stretch=(1, 14))))
    edge = np.exp(-low / .10) + .5 * np.exp(-(1 - low) / .035)
    rust = art.step(1.75, 2.15, n(S, beta=2.0, lo=9) + .3 * n(S, beta=1, lo=60) + 1.6 * edge)
    halo = art.step(1.2, 2.2, n(S, beta=2.0, lo=9) + 1.6 * edge)
    a = art.mix(a, (96, 62, 42), .45 * halo); a = art.mix(a, (74, 44, 30), .8 * rust)
    return Image.fromarray(np.clip(a, 0, 255).astype('uint8'))

def sheet(m, which):
    """One picture holding every material's. which: colour or normal."""
    out = Image.new('RGB', (W, H), {'colour': (60, 60, 60), 'normal': (128, 128, 255)}[which])
    def put(im, box, grow=True):
        x, y, w, h = box; im = im.resize((w, h), Image.LANCZOS)
        if grow: out.paste(im.resize((w + 2 * PAD, h + 2 * PAD)), (x - PAD, y - PAD))  # so small mips don't bleed
        out.paste(im, (x, y))
    for word, box in (('Painted', PLAIN), ('Branded', SIDES)):
        mat = m.mats[m.material(word)]; pbr = mat['pbrMetallicRoughness']
        im = m.image({'colour': pbr['baseColorTexture'], 'normal': mat['normalTexture']}[which])
        put(weather(im, word) if which == 'colour' else im, box)
    st = m.mats[m.material('Stencil')]['pbrMetallicRoughness']
    if which == 'colour': put(m.image(st['baseColorTexture']), STENCIL, False)
    rng = np.random.default_rng(7)
    for i, word in enumerate(SOLID):
        x, y, w, h = SWATCH(i); found = [q for q in m.mats if word in q['name']]
        if not found or which == 'normal': continue
        pbr = found[0]['pbrMetallicRoughness']
        c = np.array(pbr['baseColorFactor'][:3]) * 255
        g = np.asarray(Image.fromarray(rng.integers(0, 255, (24, 24), 'uint8')).resize((w, h), Image.BICUBIC), float) / 255 - .5
        g = g * .22 + rng.normal(0, .035, (h, w))
        put(Image.fromarray(np.clip(c * (1 + g[..., None]), 0, 255).astype('uint8')), SWATCH(i))
    return out

def jpeg(im, size=None, quality=88):
    f = io.BytesIO(); (im.resize(size, Image.LANCZOS) if size else im).save(f, 'JPEG', quality=quality, subsampling=0, optimize=True); return f.getvalue()

def main(red, green, blue, light):
    models = {'red': Model(red), 'green': Model(green), 'blue': Model(blue)}; light = Model(light)
    chunks, views, accessors = [], [], []
    def view(data, target=None):
        off = sum(map(len, chunks)); chunks.append(data + b'\0' * (-len(data) % 4))
        views.append({'buffer': 0, 'byteOffset': off, 'byteLength': len(data), **({'target': target} if target else {})}); return len(views) - 1
    def accessor(a, kind, target):
        box = {'min': a.min(0).tolist(), 'max': a.max(0).tolist()} if kind == 'VEC3' else {}
        accessors.append({'bufferView': view(a.tobytes(), target), 'componentType': 5126 if a.dtype == '<f4' else 5123, 'count': len(a), 'type': kind, **box}); return len(accessors) - 1
    prims = {}
    # The light version leaves out the weld seams and repair plates. They show from a
    # distance, so without them you would see the change from one to the other.
    seams = shape(models['blue'], ('Vertical_Weld', 'Side_Repair_Plates')); base = shape(light)
    far = [np.concatenate(p) for p in zip(base[:4], seams[:4])] + [np.concatenate([base[4], seams[4] + len(base[0])]).astype('<u2')]
    for name, (P, N, T, C, I) in (('near', shape(models['blue'])), ('far', far)):
        prims[name] = {'attributes': {'POSITION': accessor(P, 'VEC3', 34962), 'NORMAL': accessor(N, 'VEC3', 34962), 'TEXCOORD_0': accessor(T, 'VEC2', 34962), 'COLOR_0': accessor(C, 'VEC3', 34962)},
                       'indices': accessor(I.reshape(-1), 'SCALAR', 34963)}
        print(name, len(I), 'triangles', P.min(0).round(3), P.max(0).round(3))
    pictures = [jpeg(sheet(m, 'colour')) for m in models.values()] + [jpeg(sheet(models['blue'], 'normal'), (1024, 512), 90)]
    images = [{'bufferView': view(p), 'mimeType': 'image/jpeg'} for p in pictures]
    n = len(models); meshes, nodes, materials = [], [], []
    for i, colour in enumerate(models):
        # no metalness or roughness picture: the game has no reflections, so
        # metal would go black, and the second hardly shows for what it costs
        materials.append({'name': 'container_' + colour, 'normalTexture': {'index': n, 'scale': .5}, 'pbrMetallicRoughness': {
            'baseColorFactor': [.62, .62, .62, 1], 'baseColorTexture': {'index': i}, 'metallicFactor': 0, 'roughnessFactor': .72}})
        for name in prims:
            meshes.append({'name': f'{colour}_{name}', 'primitives': [{**prims[name], 'material': i}]})
            nodes.append({'name': f'{colour}_{name}', 'mesh': len(meshes) - 1})
    body = b''.join(chunks)
    head = json.dumps({'asset': {'version': '2.0', 'generator': 'Ironhold build-containers.py'}, 'scene': 0, 'scenes': [{'nodes': list(range(len(nodes)))}],
        'nodes': nodes, 'meshes': meshes, 'materials': materials, 'textures': [{'source': i, 'sampler': 0} for i in range(len(images))],
        'samplers': [{'magFilter': 9729, 'minFilter': 9987, 'wrapS': 33071, 'wrapT': 33071}], 'images': images,
        'accessors': accessors, 'bufferViews': views, 'buffers': [{'byteLength': len(body)}]}, separators=(',', ':')).encode()
    head += b' ' * (-len(head) % 4); OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_bytes(struct.pack('<4sII', b'glTF', 2, 28 + len(head) + len(body)) + struct.pack('<I4s', len(head), b'JSON') + head + struct.pack('<I4s', len(body), b'BIN\0') + body)
    print(OUT, OUT.stat().st_size // 1024, 'KB')

if __name__ == '__main__':
    if len(sys.argv) != 5: sys.exit(__doc__)
    main(*sys.argv[1:])
