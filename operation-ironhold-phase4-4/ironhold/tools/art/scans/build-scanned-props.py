#!/usr/bin/env python3
"""Makes the scanned tyre in assets/props/scanned-props.glb, and its
sharper pictures for High and Ultra in assets/textures/high/scan_*.jpg.

    pip install bpy numpy pillow
    python3 tools/art/scans/fetch.py FOLDER && python3 tools/art/scans/build-scanned-props.py FOLDER

It is squeezed into the plain shape it stands in for in index.html, tyreShape(1.34, 0.34) turned on its
side. That shape still stops players and bullets, so change the two together.
Run pack-textures.py afterwards.
"""
import sys, tempfile
from pathlib import Path
import numpy as np
from PIL import Image
import bpy
from mathutils import Matrix

SRC, ROOT = Path(sys.argv[1]), Path(__file__).resolve().parents[3]/'assets'
TMP = Path(tempfile.mkdtemp())
lin = lambda v: np.where(v <= .04045, v/12.92, ((v+.055)/1.055)**2.4)
srgb = lambda v: np.where(v <= .0031308, v*12.92, 1.055*np.clip(v, 1e-9, None)**(1/2.4)-.055)
read = lambda p: np.asarray(Image.open(p).convert('RGB').resize((1024, 1024), Image.LANCZOS), np.float32)/255
def pictures(a):
    d = SRC/a/'textures'; one = lambda k: read(next(d.glob(f'*{k}*')))
    return lin(one('_diff_')), one('_arm_')[..., :1], one('_nor_gl_')

def tyre():
    c, ao, n = pictures('old_tyre'); c = c*(.5+.5*ao)
    c = c.mean()*(c/c.mean())**.72                                       # its dust would glare in this sun
    return c*(lin(np.float32(0x2c/255))/c.mean()), n

THINGS = {'tyre':('old_tyre', tyre, (2.68, .62, 2.68), 860)}
bpy.ops.wm.read_factory_settings(use_empty=True)
made = []
for name, (a, paint, size, tris) in THINGS.items():
    c, n = paint(); files = {}
    for k, v in (('', srgb(np.clip(c, 0, 1))), ('_n', n)):
        im = Image.fromarray((np.clip(v, 0, 1)*255+.5).astype(np.uint8))
        # models hold their pictures upside down compared with the yard's
        im.transpose(Image.FLIP_TOP_BOTTOM).save(ROOT/'textures'/'high'/f'scan_{name}{k}.jpg', quality=92, subsampling=0)
        files[k] = TMP/f'{name}{k}.jpg'; im.resize((512, 512), Image.LANCZOS).save(files[k], quality=93, subsampling=0)
    before = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=str(SRC/a/f'{a}.gltf'))
    new = [o for o in bpy.data.objects if o not in before]; mesh = [o for o in new if o.type == 'MESH']
    for o in mesh: o.data.transform(o.matrix_world); o.parent = None; o.matrix_world = Matrix()
    bpy.ops.object.select_all(action='DESELECT')
    for o in mesh: o.select_set(True)
    o = bpy.context.view_layer.objects.active = mesh[0]
    if len(mesh) > 1: bpy.ops.object.join()
    for p in new:
        if p not in mesh: bpy.data.objects.remove(p)
    had = sum(len(p.vertices)-2 for p in o.data.polygons)
    if had > tris*1.05:
        w = o.modifiers.new('weld', 'WELD'); w.merge_threshold = 1e-5; bpy.ops.object.modifier_apply(modifier=w.name)
        m = o.modifiers.new('fewer', 'DECIMATE'); m.ratio = tris/had; bpy.ops.object.modifier_apply(modifier=m.name)
    v = np.array([p.co for p in o.data.vertices]); lo, hi = v.min(0), v.max(0)
    print(name, 'was', (hi-lo).round(3), had, 'triangles, now', sum(len(p.vertices)-2 for p in o.data.polygons))
    o.data.transform(Matrix.Diagonal([*(np.array(size)/(hi-lo)), 1]) @ Matrix.Translation(-(lo+hi)/2))
    m = bpy.data.materials.new('scan_'+name); m.use_nodes = True; t = m.node_tree; b = t.nodes['Principled BSDF']
    b.inputs['Roughness'].default_value = .95; b.inputs['Metallic'].default_value = 0
    i = t.nodes.new('ShaderNodeTexImage'); i.image = bpy.data.images.load(str(files[''])); t.links.new(i.outputs[0], b.inputs['Base Color'])
    i = t.nodes.new('ShaderNodeTexImage'); i.image = bpy.data.images.load(str(files['_n'])); i.image.colorspace_settings.name = 'Non-Color'
    k = t.nodes.new('ShaderNodeNormalMap'); t.links.new(i.outputs[0], k.inputs['Color']); t.links.new(k.outputs[0], b.inputs['Normal'])
    o.data.materials.clear(); o.data.materials.append(m); o.name = o.data.name = name; made.append(o)
bpy.ops.object.select_all(action='DESELECT')
for o in made: o.select_set(True)
bpy.ops.export_scene.gltf(filepath=str(ROOT/'props'/'scanned-props.glb'), use_selection=True, export_yup=True,
    export_image_format='AUTO', export_animations=False)
print((ROOT/'props'/'scanned-props.glb').stat().st_size)
