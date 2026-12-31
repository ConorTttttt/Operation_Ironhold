#!/usr/bin/env python3
"""Packs the game's pictures for the graphics card, in a quarter of the memory.

usage: pip install etcpak texture2ddecoder pillow numpy
       python3 tools/art/pack-textures.py [--check]

Every model (.glb) and yard picture (.jpg) gets a .bcn file beside it. The game uses
that where the graphics card can read BC7 and BC5, and the original everywhere else,
so run this again after changing either. --check only says which files are out of date.

A .bcn file is "BCN" and a line feed, the length of a JSON note as 4 bytes, the note,
then the data: {"of": sha256 of the original, "images": [[width, height, levels, format],
...]}, with each image's levels from large to small. Pictures from .jpg files are stored
bottom row first, which is how three.js uploads them; the ones inside models top row first.

Pictures of surface direction (normal maps) use whichever format turns them the least.
BC5 keeps x and y only, and its blue reads as 0; the shader works z out again.
"""
import hashlib, io, json, struct, sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
import numpy as np

ROOT = Path(__file__).resolve().parents[2] / 'assets'

def sources():
    return sorted([*ROOT.glob('**/*.glb'), *ROOT.glob('textures/**/*.jpg')])

def pictures(path):
    """[(rgb, whether it is a normal map)]"""
    from PIL import Image
    read = lambda data: np.asarray(Image.open(io.BytesIO(data)).convert('RGB'))
    data = path.read_bytes()
    if path.suffix == '.jpg':
        return [(np.flipud(read(data)), path.stem.endswith('_n'))]
    n = struct.unpack('<I', data[12:16])[0]
    doc, body = json.loads(data[20:20+n]), 28+n
    normal = {doc['textures'][m['normalTexture']['index']]['source'] for m in doc['materials'] if 'normalTexture' in m}
    out = []
    for i, image in enumerate(doc.get('images', [])):
        v = doc['bufferViews'][image['bufferView']]; at = body + v.get('byteOffset', 0)
        out.append((read(data[at:at+v['byteLength']]), i in normal))
    return out

def blocks(rgb):
    """padded so that the smallest levels still fill a block, as RGBA"""
    h, w = rgb.shape[:2]
    bh, bw = max(4, h), max(4, w)
    px = np.full((bh, bw, 4), 255, np.uint8)
    px[..., :3] = np.clip(np.round(rgb), 0, 255)[np.minimum(np.arange(bh), h-1)][:, np.minimum(np.arange(bw), w-1)]
    return px, bw, bh

def bc7(rgb):
    import etcpak
    px, w, h = blocks(rgb)
    p = etcpak.BC7CompressBlockParams()
    p.m_uber_level = 4; p.m_max_partitions = 64
    p.m_perceptual = False; p.init_linear_weights()
    return etcpak.compress_bc7(px.tobytes(), w, h, p)

def unit(rgb):
    v = np.asarray(rgb, np.float32)/127.5 - 1
    return v / np.maximum(1e-6, np.linalg.norm(v, axis=-1, keepdims=True))

def bc5(rgb):
    import etcpak
    px, w, h = blocks((unit(rgb)+1)*127.5)
    return etcpak.compress_bc5(px.tobytes(), w, h)

def turned(rgb, fmt):
    """how far this format turns a normal map's directions, in degrees on average"""
    import texture2ddecoder as t
    h, w = rgb.shape[:2]
    data, read = (bc7(rgb), t.decode_bc7) if fmt == 'bc7' else (bc5(rgb), t.decode_bc5)
    got = np.frombuffer(read(data, w, h), np.uint8).reshape(h, w, 4)[..., 2::-1]/127.5 - 1
    if fmt == 'bc5': got[..., 2] = np.sqrt(np.maximum(0, 1 - got[..., 0]**2 - got[..., 1]**2))
    got = got / np.maximum(1e-6, np.linalg.norm(got, axis=-1, keepdims=True))
    return float(np.degrees(np.arccos(np.clip((got*unit(rgb)).sum(-1), -1, 1))).mean())

def pack(path):
    images, blobs, notes = [], [], []
    for rgb, normal in pictures(path):
        h, w = rgb.shape[:2]
        fmt = 'bc7'
        if normal:
            off = {f: turned(rgb, f) for f in ('bc7', 'bc5')}
            fmt = min(off, key=off.get); notes.append(f'{fmt}, turned {off[fmt]:.2f} degrees')
        level, n = rgb.astype(np.float32), 0
        while True:                                     # halved by averaging, as the browser does
            blobs.append((bc5 if fmt == 'bc5' else bc7)(level)); n += 1
            lh, lw = level.shape[:2]
            if lh == lw == 1: break
            if lh > 1: level = (level[0::2] + level[1::2]) / 2
            if lw > 1: level = (level[:, 0::2] + level[:, 1::2]) / 2
        images.append([w, h, n, fmt])
    note = json.dumps({'of': hashlib.sha256(path.read_bytes()).hexdigest(), 'images': images}).encode()
    note += b' ' * (-(8+len(note)) % 16)
    path.with_suffix('.bcn').write_bytes(b'BCN\n' + struct.pack('<I', len(note)) + note + b''.join(blobs))
    return path, notes

def current(path):
    out = path.with_suffix('.bcn')
    if not out.exists(): return False
    data = out.read_bytes(); n = struct.unpack('<I', data[4:8])[0]
    return json.loads(data[8:8+n])['of'] == hashlib.sha256(path.read_bytes()).hexdigest()

if __name__ == '__main__':
    old = [p for p in sources() if not current(p)]
    if '--check' in sys.argv:
        for p in old: print('out of date:', p.relative_to(ROOT))
        sys.exit(bool(old))
    with ProcessPoolExecutor() as pool:
        for p, notes in pool.map(pack, old): print('packed', p.relative_to(ROOT), *notes, flush=True)
