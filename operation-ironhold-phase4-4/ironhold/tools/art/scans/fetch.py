#!/usr/bin/env python3
"""Fetches the scans that build-scans.py and build-scanned-props.py use, from Poly Haven.

    python3 tools/art/scans/fetch.py FOLDER

Everything on Poly Haven is CC0: free to use, change and pass on, with no credit needed
(https://polyhaven.com/license). The files come through its public API, and each one is
checked against the checksum the API gives. The scans aren't kept in this repository,
only the small pictures and models made from them.
"""
import hashlib, json, sys, urllib.request
from pathlib import Path

SURFACES = ['concrete_layers_02', 'concrete_wall_007', 'brushed_concrete', 'concrete_floor_worn_001', 'dirty_concrete',
            'concrete_floor_damaged_01', 'rust_coarse_01', 'rusty_metal_04']
MODELS = {'barrel_03':'2k', 'old_tyre':'2k', 'cardboard_box_01':'2k'}

def get(url):
    return urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent':'yard-art-fetch/1.0'}), timeout=60).read()

def save(entry, path):
    if path.exists() and hashlib.md5(path.read_bytes()).hexdigest() == entry['md5']: return
    data = get(entry['url'])
    if hashlib.md5(data).hexdigest() != entry['md5']: sys.exit(f'{path.name}: not the file Poly Haven describes')
    path.parent.mkdir(parents=True, exist_ok=True); path.write_bytes(data); print(path)

if __name__ == '__main__':
    out = Path(sys.argv[1])
    files = lambda a: json.loads(get('https://api.polyhaven.com/files/'+a))
    for a in SURFACES:
        f = files(a)
        for k in ('Diffuse', 'nor_gl', 'AO'): save(f[k]['2k']['jpg'], out/f'{a}_{k}.jpg')
    for a, size in MODELS.items():
        g = files(a)['gltf'][size]['gltf']; root = (out/a).resolve()
        save(g, root/f'{a}.gltf')
        for name, entry in g['include'].items():
            path = (root/name).resolve()
            if not path.is_relative_to(root): sys.exit('odd file name: '+name)
            save(entry, path)
