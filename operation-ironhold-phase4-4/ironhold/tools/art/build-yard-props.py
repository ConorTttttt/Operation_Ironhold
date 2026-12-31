#!/usr/bin/env python3
"""Builds the wrecked truck, forklift and skip in assets/props/yard-props.glb.

    pip install bpy pillow numpy
    python3 tools/art/build-yard-props.py [--quick] [--pictures FOLDER]

Everything is shaped and painted by this script, so nothing in it needs a licence.
Each prop is one draw, and all three share one picture. Coordinates are the game's:
metres, y up, with each prop standing on y=0 around its own middle. They fill the
same space as the plain boxes in index.html, which still do the stopping of players
and bullets, so change the two together. Run pack-textures.py afterwards.
"""
import math, os, sys, tempfile
from pathlib import Path
import bpy, bmesh
from mathutils import Matrix, Vector, noise

OUT = Path(__file__).resolve().parents[2] / 'assets' / 'props' / 'yard-props.glb'
QUICK = '--quick' in sys.argv
PI = math.pi
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
PROPS, MATS = {}, {}
parts = None

# ---------------------------------------------------------------- shapes
def add(name, verts, faces, mat, bevel=.012, seg=1, sharp=35):
    me = bpy.data.meshes.new(name)
    me.from_pydata([(x, -z, y) for x, y, z in verts], [], faces)
    me.materials.append(MATS[mat])
    o = bpy.data.objects.new(name, me); scene.collection.objects.link(o)
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
    o['bevel'], o['seg'], o['sharp'] = bevel, seg, sharp
    parts.append(o); return o

def box(mat, a, b, bevel=.012, turn=None, at=None):
    """Corner to corner, then turned (x, y, z) about its middle or `at`."""
    (x0, y0, z0), (x1, y1, z1) = a, b
    v = [(x, y, z) for x in (x0, x1) for y in (y0, y1) for z in (z0, z1)]
    if turn: v = spin(v, turn, at or [(p+q)/2 for p, q in zip(a, b)])
    return add('box', v, [(0,1,3,2),(4,6,7,5),(0,4,5,1),(2,3,7,6),(0,2,6,4),(1,5,7,3)], mat, bevel)

def spin(v, turn, at):
    m = Matrix.Rotation(turn[2], 3, 'Z') @ Matrix.Rotation(turn[1], 3, 'Y') @ Matrix.Rotation(turn[0], 3, 'X'); c = Vector(at)
    return [tuple(m @ (Vector(p)-c) + c) for p in v]

def slab(mat, prof, z0, z1, bevel=.012, axis='z', lean=None):
    """An outline of (x, y) pushed from z0 to z1. For axis x, the outline is (z, y). lean(x, y) moves z inwards."""
    n = len(prof); v = []
    for z in (z0, z1):
        for p, q in prof:
            w = z - math.copysign(lean(p, q), z) if lean else z
            v.append((p, q, w) if axis == 'z' else (w, q, p) if axis == 'x' else (p, w, q))
    return add('slab', v, [tuple(range(n)), tuple(range(2*n-1, n-1, -1))] + [(i, (i+1) % n, n+(i+1) % n, n+i) for i in range(n)], mat, bevel)

def rod(mat, a, b, r, n=12, r2=None, bevel=.006):
    a, b = Vector(a), Vector(b); d = (b-a).normalized(); u = d.orthogonal().normalized(); w = d.cross(u); r2 = r if r2 is None else r2
    v = [tuple(p + (u*math.cos(2*PI*i/n) + w*math.sin(2*PI*i/n))*q) for p, q in ((a, r), (b, r2)) for i in range(n)]
    return add('rod', v, [tuple(range(n)), tuple(range(2*n-1, n-1, -1))] + [(i, (i+1) % n, n+(i+1) % n, n+i) for i in range(n)], mat, bevel, 1, 50)

def lathe(mat, prof, at, n=20, axis='z', bevel=0):
    """(radius, along) turned round a line through `at`. The outline is closed unless it starts and ends on the line."""
    v, f = [], []; m = len(prof)
    for i in range(n):
        c, s = math.cos(2*PI*i/n), math.sin(2*PI*i/n)
        for r, h in prof:
            p = {'z': (r*c, r*s, h), 'x': (h, r*c, r*s), 'y': (r*c, h, r*s)}[axis]
            v.append(tuple(p[k]+at[k] for k in range(3)))
    for i in range(n):
        for j in range(m):
            k, i2 = (j+1) % m, (i+1) % n
            f.append((i*m+j, i*m+k, i2*m+k, i2*m+j))
    o = add('lathe', v, f, mat, bevel, 1, 40)
    bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(o.data); bm.free(); return o

def pipe(mat, pts, r, n=8):
    for a, b in zip(pts, pts[1:]): rod(mat, a, b, r, n, bevel=0)
    for p in pts[1:-1]: lathe(mat, [(0, -r), (r*.71, -r*.71), (r, 0), (r*.71, r*.71), (0, r)], p, n)

def cut(o, *tools):
    for t in tools:
        m = o.modifiers.new('cut', 'BOOLEAN'); m.object = t; m.operation = 'DIFFERENCE'; m.solver = 'EXACT'
    bpy.context.view_layer.objects.active = o
    for m in list(o.modifiers): bpy.ops.object.modifier_apply(modifier=m.name)
    for t in tools: parts.remove(t); bpy.data.objects.remove(t, do_unlink=True)
    return o

def dent(o, size, much, seed=0, fine=0):
    """Pushes a sheet about, so that burnt panels aren't flat."""
    bm = bmesh.new(); bm.from_mesh(o.data)
    if fine: bmesh.ops.subdivide_edges(bm, edges=[e for e in bm.edges if e.calc_length() > fine], cuts=2, use_grid_fill=True)
    for v in bm.verts:
        p = v.co*(1/size) + Vector((seed*7.1, seed*3.3, 0)); v.co += noise.noise_vector(p)*much
    bm.to_mesh(o.data); bm.free(); return o

TYRE = [(.56,-.62),(.60,-.86),(.76,-1),(.92,-.92),(.985,-.72),(1,-.42),(.955,-.38),(.955,-.28),(1,-.24),(1,.24),(.955,.28),(.955,.38),(1,.42),(.985,.72),(.92,.92),(.76,1),(.60,.86),(.56,.62)]
def wheel(at, r, half, axis, rim='rim', side=1, tyre=True):
    if tyre: lathe('rubber', [(R*r, h*half) for R, h in TYRE], at, 24, axis)
    k = r*.575; s = side*half
    lathe(rim, [(0, .10*s), (k*.30, .10*s), (k*.36, .30*s), (k*.55, .34*s), (k*.78, .02*s), (k*.86, .55*s), (k*1.02, .66*s), (k*1.02, -.66*s), (0, -.66*s)], at, 20, axis, 0)
    for i in range(5):
        a = 2*PI*i/5; c, d = k*.45*math.cos(a), k*.45*math.sin(a)
        p = {'z': (at[0]+c, at[1]+d, at[2]+.32*s), 'x': (at[0]+.32*s, at[1]+c, at[2]+d)}[axis]
        q = {'z': (0, 0, .14*s), 'x': (.14*s, 0, 0)}[axis]
        rod('dark', p, [u+w for u, w in zip(p, q)], .014*r/.44, 6, bevel=0)

def arc(cx, cy, r, a0, a1, n): return [(cx+r*math.cos(a0+(a1-a0)*i/n), cy+r*math.sin(a0+(a1-a0)*i/n)) for i in range(n+1)]

# ---------------------------------------------------------------- paint
def paint(name, colour, rust=.4, soot=0., wear=.6, edge=(.42, .42, .40), stripes=False, grain=None, soot_from=None):
    """Colour with edges worn, rust in patches, dirt low down and in the corners. All of it is baked to one picture."""
    m = MATS[name] = bpy.data.materials.new(name); m.use_nodes = True; t = m.node_tree; N, L = t.nodes, t.links; N.clear()
    def nd(kind, **kw):
        n = N.new('ShaderNode'+kind)
        for k, v in kw.items():
            if k in n.inputs: n.inputs[k].default_value = v
            else: setattr(n, k, v)
        return n
    def mix(fac, a, b, how='MIX'):
        n = nd('Mix', data_type='RGBA', blend_type=how)
        for sock, v in ((n.inputs[0], fac), (n.inputs[6], a), (n.inputs[7], b)):
            if hasattr(v, 'links'): L.new(v, sock)
            elif isinstance(v, (int, float)): sock.default_value = v
            else: sock.default_value = (*v, 1)
        return n.outputs[2]
    def ramp(v, lo, hi, much=1):
        n = nd('MapRange', clamp=True); L.new(v, n.inputs[0]); n.inputs[1].default_value = lo; n.inputs[2].default_value = hi; n.inputs[4].default_value = much
        return n.outputs[0]
    def math_(op, a, b):
        n = nd('Math', operation=op)
        for s, v in zip(n.inputs, (a, b)):
            if hasattr(v, 'links'): L.new(v, s)
            else: s.default_value = v
        return n.outputs[0]
    geo = nd('NewGeometry'); pos = geo.outputs['Position']; xyz = nd('SeparateXYZ'); L.new(pos, xyz.inputs[0])
    def blotch(scale, detail=6, stretch=None):
        n = nd('TexNoise', Scale=scale, Detail=detail, Roughness=.62)
        if stretch:
            mp = nd('Mapping'); mp.inputs['Scale'].default_value = stretch; L.new(pos, mp.inputs[0]); L.new(mp.outputs[0], n.inputs['Vector'])
        else: L.new(pos, n.inputs['Vector'])
        return n.outputs[0]
    c = mix(ramp(blotch(3.1), .3, .7), [v*.80 for v in colour], [min(1, v*1.16) for v in colour])
    if grain: c = mix(ramp(blotch(9, 5, grain), .35, .65, .75), c, [v*.42 for v in colour])
    if stripes:
        s = math_('ADD', xyz.outputs[0], xyz.outputs[2]); w = math_('PINGPONG', s, .09)
        c = mix(ramp(w, .044, .046), c, (.028, .028, .03))
    bev = nd('Bevel', samples=4, Radius=.022); dot = nd('VectorMath', operation='DOT_PRODUCT')
    L.new(bev.outputs[0], dot.inputs[0]); L.new(geo.outputs['Normal'], dot.inputs[1])
    worn = math_('MULTIPLY', ramp(dot.outputs['Value'], .985, .86), ramp(blotch(14), .36, .60, wear))
    c = mix(worn, c, edge)
    if rust:
        r = ramp(math_('ADD', blotch(4.2, 9), math_('MULTIPLY', worn, .10)), .66-.24*rust, .72-.22*rust)
        c = mix(math_('MULTIPLY', r, .55), c, (.20, .085, .035)); 
        r2 = ramp(blotch(7.7, 10), .70-.24*rust, .75-.22*rust); c = mix(r2, c, mix(blotch(30, 4), (.055, .022, .012), (.24, .10, .04)))
        c = mix(ramp(blotch(5, 6, (6, 6, .5)), .56, .75, .35*rust), c, (.12, .055, .028))      # runs
    if soot:
        k = ramp(blotch(1.7, 5), .62-.5*soot, .80-.5*soot)
        if soot_from is not None: k = math_('MULTIPLY', k, ramp(xyz.outputs[2], soot_from-.35, soot_from+.25))
        c = mix(math_('MULTIPLY', k, .92), c, mix(blotch(22, 3), (.013, .012, .011), (.045, .04, .036)))
    c = mix(math_('MULTIPLY', ramp(xyz.outputs[2], .75, .0), ramp(blotch(6), .25, .75, .55)), c, (.115, .098, .076))   # road dirt
    ao = nd('AmbientOcclusion', samples=6, Distance=.55)
    shade = ramp(ao.outputs['AO'], 0, 1); g = nd('MapRange'); L.new(shade, g.inputs[0]); g.inputs[3].default_value = .26
    c = mix(1, c, g.outputs[0], 'MULTIPLY')
    em = nd('Emission'); L.new(c, em.inputs[0]); out = nd('OutputMaterial'); L.new(em.outputs[0], out.inputs[0])

def rgb(h): return [((v/255+.055)/1.055)**2.4 if v > 10 else v/255/12.92 for v in (h >> 16, h >> 8 & 255, h & 255)]
paint('cab', rgb(0x6f8a86), rust=.62, soot=.42, soot_from=1.15)
paint('bay', rgb(0x6f8a86), rust=.70, soot=.62)
paint('burnt', rgb(0x5a4a40), rust=.9, soot=.55, wear=.2)
paint('frame', rgb(0x4a4038), rust=.75, soot=.25, wear=.4)
paint('engine', rgb(0x4c4b48), rust=.45, soot=.6)
paint('deck', rgb(0x7d6a50), rust=0, soot=.32, wear=.3, edge=rgb(0x9a8a6c), grain=(1.2, 14, 14))
paint('chrome', rgb(0x9a9c98), rust=.5, soot=.2)
paint('rim', rgb(0xa8a59a), rust=.55, soot=.1)
paint('rubber', rgb(0x2b2b2a), rust=0, wear=.3, edge=rgb(0x55534e))
paint('dark', rgb(0x33363a), rust=.25, wear=.8, edge=rgb(0x85888a))
paint('steel', rgb(0x74797d), rust=.32, wear=.8, edge=rgb(0xb4b8ba))
paint('yellow', rgb(0xd29a1c), rust=.30, wear=.9, edge=rgb(0x6a645a))
paint('stripe', rgb(0xd29a1c), rust=.2, wear=.7, stripes=True)
paint('seat', rgb(0x26272a), rust=0, wear=.5, edge=rgb(0x6d675c))
paint('gas', rgb(0xb9bdb8), rust=.35, wear=.6)
paint('glass', rgb(0x39403e), rust=0, soot=.55, wear=0)
paint('lamp', rgb(0xd8d6c8), rust=0, wear=0)
paint('red', rgb(0x8c2018), rust=0, wear=.2)
paint('skip', rgb(0xb5652a), rust=.62, wear=1, edge=rgb(0x6b5a4c))
paint('inside', rgb(0x6a4a34), rust=.9, soot=.1)
paint('rubble', rgb(0x7d7569), rust=0, wear=.8, edge=rgb(0xb8b2a6))
paint('brick', rgb(0x94523c), rust=0, wear=.8, edge=rgb(0xb98a74))

# ---------------------------------------------------------------- the wrecked truck: front is +x
def truck():
    # ladder frame, axles, exhaust
    for z in (-.42, .42): slab('frame', [(-2.5,.42),(2.95,.42),(3.05,.48),(3.05,.56),(-2.5,.56)], z-.04, z+.04)
    for x in (-2.35, -1.2, -.1, .9, 2.0, 2.95): box('frame', (x-.05,.44,-.40), (x+.05,.53,.40))
    rod('frame', (-1.45,.44,-.86), (-1.45,.44,.86), .055); lathe('frame', [(0,-.16),(.10,-.15),(.17,-.06),(.17,.06),(.10,.15),(0,.16)], (-1.45,.44,0), 14)
    rod('frame', (2.5,.42,-.84), (2.5,.42,.84), .045); rod('frame', (-1.4,.47,.05), (1.2,.52,.05), .035, 8)
    for z in (-.60, .60):                                        # leaf springs
        for i in range(3): slab('frame', [(-1.45-.62+.16*i,.56-.03*i),(-1.45,.50-.03*i),(-1.45+.62-.16*i,.56-.03*i),(-1.45+.62-.16*i,.585-.03*i),(-1.45,.525-.03*i),(-1.45-.62+.16*i,.585-.03*i)], z-.035, z+.035, 0)
    pipe('burnt', [(1.6,.40,-.25),(.6,.36,-.25),(.2,.36,-.55),(-.9,.36,-.55)], .035)
    lathe('burnt', [(0,-.3),(.07,-.3),(.09,-.26),(.09,.26),(.07,.3),(0,.3)], (.35,.36,-.42), 12, 'x')
    # flatbed
    for i in range(9):
        z = -.92+i*.23; short = .55 if i == 5 else 0
        if i != 7: box('deck', (-2.54+short,.655,z-.105), (.02,.70,z+.105), .008, (.012*math.sin(i*5), .006*math.sin(i*3), .008*math.sin(i*7)))
    for x in (-2.3,-1.7,-1.1,-.5): box('frame', (x-.035,.57,-1.0), (x+.035,.655,1.0))
    for z in (-1.02,1.02): box('frame', (-2.56,.60,z-.03), (.05,.70,z+.03))
    box('frame', (-2.60,.60,-1.05), (-2.54,.70,1.05))
    def gate(x0, x1, z, **k):
        for y in (.76,.90,1.04): box('cab', (x0,y-.058,z-.018), (x1,y+.058,z+.018), .008, **k)
        for x in (x0+.08,(x0+x1)/2,x1-.08): box('frame', (x-.025,.62,z+.018), (x+.025,1.10,z+.045), .006, **k)
    gate(-2.52,.02,1.0, turn=(0,0,.012), at=(-1.2,.7,1))
    for y in (.76,.90,1.04): box('cab', (-2.575,y-.058,-.98), (-2.54,y+.058,.98), .008)
    for z in (-.8,0,.8): box('frame', (-2.60,.62,z-.025), (-2.572,1.10,z+.025), .006)
    for y in (0,.14,.28): box('cab', (-.94,.55-y-.055,-1.12-y*.35), (.10,.55-y+.055,-1.085-y*.35), .008, (.34,0,.02))   # this side has dropped
    # headboard behind the cab
    for z in (-.9,-.3,.3,.9): rod('frame', (.05,.68,z), (.05,1.50,z), .024, 8)
    for y in (1.10,1.48): rod('frame', (.05,y,-.93), (.05,y,.93), .024, 8)
    # cab. The glass is sooted over, because the box that stops bullets here has no windows
    lean = lambda x, y: .11*(y-1.12)/.6                           # the part above the doors leans in
    top = [(.14,1.12),(.22,1.60),(.30,1.69),(.44,1.73),(1.32,1.73),(1.46,1.69),(1.55,1.62),(1.935,1.12)]
    slab('cab', [(.14,.50),(.14,1.12),(1.935,1.12),(1.98,1.06),(1.98,.50)], -.95, .95, .008)
    upper = slab('cab', top, -.95, .95, 0, lean=lean)
    cut(upper, slab('cab', [(.20,1.0),(.30,1.56),(.48,1.66),(1.30,1.66),(1.46,1.58),(1.90,1.0)], -.90, .90, 0, lean=lean),
        slab('cab', [(.36,1.15),(.40,1.56),(1.37,1.56),(1.66,1.15)], -1.2, 1.2, 0),                              # side windows
        slab('cab', [(-.76,1.20),(.76,1.20),(.70,1.61),(-.70,1.61)], 1.52, 2.3, 0, 'x'),                         # windscreen
        slab('cab', [(-.60,1.22),(.60,1.22),(.56,1.55),(-.56,1.55)], 0, .32, 0, 'x')); upper['bevel'] = .008      # rear window
    slab('glass', [(.185,1.10),(.265,1.60),(.46,1.69),(1.31,1.69),(1.50,1.60),(1.885,1.10)], -.925, .925, 0, lean=lean)
    for s in (-1, 1):                                            # door edges, handles, sill, pillar
        z = s*.952
        for a, b in (((.30,.60),(.30,1.12)),((1.62,.60),(1.62,1.12)),((.30,.60),(1.62,.60))):
            box('dark', (min(a[0],b[0])-.007,min(a[1],b[1])-.007,z-.004), (max(a[0],b[0])+.007,max(a[1],b[1])+.007,z+.004), 0)
        box('chrome', (.40,1.00,z-.01), (.56,1.03,z+s*.035), .006)
        box('cab', (.16,.885,z-.012), (1.96,.92,z+.012), .008)    # swage line
        box('frame', (.16,.44,s*.80-.10), (1.70,.50,s*.80+.13), .01)
        rod('chrome', (1.50,1.14,s*.95), (1.56,1.22,s*1.07), .010, 6); box('dark', (1.52,1.16,s*1.07-.06), (1.56,1.36,s*1.07+.06), .012)
    # wings with wheel arches, bonnet gone, engine showing
    arch = arc(2.5,.44,.56,PI,0,10)
    for s in (-1, 1):
        w = slab('bay', [(1.98,.50),(1.94,.50)]+[p for p in arch if p[1] > .50]+[(3.06,.50),(3.16,.54),(3.18,.92),(3.10,1.05),(1.98,1.10)], s*.62, s*.95, .02)
        dent(w, .5, .018, s)
        slab('bay', [(p, q) for p, q in arc(2.5,.44,.585,PI*.98,.02*PI,12)]+[(p, q) for p, q in arc(2.5,.44,.545,.02*PI,PI*.98,12)], s*.93, s*1.01, .006)
        lathe('chrome', [(0,-.05),(.115,-.05),(.125,0),(.115,.03),(.09,.035),(.075,-.02),(0,-.03)], (3.16,.80,s*.76), 16, 'x')
    lathe('lamp', [(0,-.01),(.085,-.01),(.07,.025),(0,.04)], (3.165,.80,-.76), 14, 'x')
    slab('burnt', [(-.60,.50),(.60,.50),(.60,1.02),(-.60,1.04)], 1.985, 2.02, .008, 'x')     # bulkhead
    for z in (-.60,.60): box('burnt', (2.0,.55,z-.02), (3.1,1.0,z+.02))
    box('engine', (2.12,.50,-.20), (2.78,.80,.20), .02); box('engine', (2.14,.80,-.13), (2.76,.93,.13), .02); box('burnt', (2.18,.93,-.08), (2.72,.99,.08), .02)
    for i in range(4): pipe('burnt', [(2.22+i*.15,.84,.13),(2.22+i*.15,.84,.25),(2.24+i*.14,.70,.29)], .024, 6)
    lathe('engine', [(0,-.05),(.17,-.05),(.18,0),(.17,.05),(0,.05)], (2.45,1.05,-.03), 16, 'y')
    rod('engine', (2.45,.93,-.03), (2.45,1.02,-.03), .05, 10); rod('dark', (2.80,.66,0), (2.86,.66,0), .10, 14)
    for a in range(4): box('dark', (2.86,.655,-.17), (2.872,.70,.17), .004, (a*PI/2+.3,0,0), (2.86,.66,0))
    box('engine', (2.10,.72,-.52), (2.36,.90,-.32), .015); pipe('dark', [(2.6,.9,-.1),(2.75,1.0,-.3),(2.3,.95,-.42)], .013, 6)
    box('burnt', (2.96,.54,-.50), (3.02,1.0,.50), .012)           # radiator, grille, bumper
    for i in range(6): box('chrome', (3.07,.60+i*.066,-.60), (3.10,.632+i*.066,.60), .006, (0,0,.02*math.sin(i*9)))
    box('bay', (3.02,.985,-.63), (3.14,1.06,.63), .02); 
    slab('chrome', [(3.13,.42),(3.22,.44),(3.24,.52),(3.22,.60),(3.13,.61)], -1.0, 1.0, .015)
    # bonnet folded back against the screen
    h = box('bay', (1.62,1.30,-.74), (2.66,1.325,.66), .008, (.06,.05,2.10), (1.98,1.12,0)); dent(h, .45, .05, 4, .3)
    # wheels: this corner sits on the sandbags without one, and a rear one is down to the rim
    wheel((2.5,.44,-.98), .44, .15, 'z', side=-1); wheel((-1.45,.44,-.98), .44, .15, 'z', side=-1)
    wheel((-1.45,.44,.98), .44, .15, 'z', 'burnt', 1, False)
    lathe('burnt', [(0,-.09),(.15,-.09),(.16,-.06),(.16,.04),(.07,.05),(.06,.09),(0,.09)], (2.5,.44,.80), 16)

# ---------------------------------------------------------------- the forklift: forks point to +z
def forklift():
    side = [(-.80,.30),(-.88,.42),(-.90,.70),(-.84,.92),(-.70,1.00),(-.28,1.00),(-.22,.94),(-.18,.62),(.28,.58),(.34,.96),(.56,1.00),(.64,.92),(.66,.40),(.55,.30)]
    slab('yellow', side, -.44, .44, .035, 'x')
    slab('yellow', [(-.94,.24),(-1.02,.40),(-1.04,.74),(-.96,.96),(-.82,1.02),(-.62,1.02),(-.62,.24)], -.50, .50, .06, 'x')
    slab('stripe', [(-1.052,.42),(-1.058,.56),(-1.04,.56),(-1.03,.42)], -.42, .42, .004, 'x')
    for s in (-1, 1):
        box('dark', (s*.30,.34,-.20) if s > 0 else (-.56,.34,-.20), (.56,.38,.30) if s > 0 else (-.30,.38,.30), .01)          # step
        box('dark', (s*.441-.004,.66,-.66), (s*.441+.004,.86,-.34), .004)
        for i in range(4): box('yellow', (s*.446-.006,.68+i*.045,-.64), (s*.446+.006,.70+i*.045,-.36), .003, (0,0,s*.4))
        slab('yellow', arc(.62,.32,.40,0,PI,10)+arc(.62,.32,.36,PI,0,10), s*.42, s*.62, .006, 'x')
        rod('yellow', (s*.42,.98,.58), (s*.40,2.16,.36), .030, 8); rod('yellow', (s*.42,.98,-.72), (s*.40,2.16,-.62), .030, 8)   # guard posts
        rod('yellow', (s*.40,2.18,-.68), (s*.40,2.18,.60), .032, 8)
        lathe('lamp', [(0,0),(.055,0),(.05,.03),(0,.045)], (s*.40,2.06,.44), 12, 'z'); lathe('dark', [(0,-.06),(.05,-.05),(.066,0),(.066,.014),(0,.014)], (s*.40,2.06,.44), 12, 'z')
        box('red', (s*.44-.05,.80,-1.01), (s*.44+.05,.88,-.985), .008)
        wheel((s*.55,.30,.62), .30, .11, 'x', 'rim', s); wheel((s*.44,.24,-.62), .24, .09, 'x', 'rim', s)
    for z in (-.66,.58): rod('yellow', (-.40,2.18,z), (.40,2.18,z), .032, 8)
    for i in range(7): box('yellow', (-.39,2.165,-.53+i*.165-.012), (.39,2.195,-.53+i*.165+.012), .004)
    # seat, wheel, levers, gas bottle
    slab('seat', [(-.50,1.00),(-.50,1.09),(-.42,1.12),(-.08,1.14),(-.02,1.10),(-.02,1.02),(-.10,.99)], -.24, .24, .025, 'x')
    slab('seat', [(-.50,1.06),(-.60,1.46),(-.57,1.50),(-.49,1.49),(-.40,1.10)], -.23, .23, .03, 'x')
    rod('dark', (0,.96,.44), (0,1.24,.27), .024, 8)
    ring = [(.155+.013*math.cos(a), .013*math.sin(a)) for a in [2*PI*i/6 for i in range(6)]]
    st = lathe('dark', ring, (0,0,0), 18, 'y'); st.data.transform(Matrix.Translation((0,-.265,1.25)) @ Matrix.Rotation(.55,4,'X'))
    for a in (0, 2.1, 4.2): c = Vector((.15*math.cos(a), .15*math.sin(a)*math.sin(.55), -.15*math.sin(a)*math.cos(.55))); rod('dark', (0,1.25,.265), (c.x,1.25+c.y,.265+c.z), .010, 6, bevel=0)
    box('dark', (-.40,.97,.40), (.40,1.12,.56), .03)
    for x in (.20,.26,.32): rod('steel', (x,1.10,.46), (x,1.27,.41), .007, 6, bevel=0); lathe('red' if x < .25 else 'dark', [(0,-.02),(.018,0),(0,.02)], (x,1.28,.41), 8, 'y')
    lathe('gas', [(0,-.36),(.09,-.35),(.145,-.29),(.155,-.22),(.155,.22),(.145,.29),(.09,.35),(0,.36)], (0,1.18,-.80), 18, 'x')
    for x in (-.2,.2): lathe('dark', [(.156,-.02),(.166,-.02),(.166,.02),(.156,.02)], (x,1.18,-.80), 18, 'x'); box('dark', (x-.03,1.0,-.90), (x+.03,1.05,-.70), .006)
    # mast: outer channels, inner rails, rams, chain, carriage, forks
    for s in (-1, 1):
        slab('dark', [(s*.40,.94),(s*.31,.94),(s*.31,.97),(s*.37,.97),(s*.37,1.07),(s*.31,1.07),(s*.31,1.10),(s*.40,1.10)], .06, 2.56, .004, 'y')
        slab('steel', [(s*.305,.965),(s*.27,.965),(s*.27,1.075),(s*.305,1.075)], .10, 2.50, .004, 'y')
        rod('steel', (s*.215,.12,1.0), (s*.215,1.45,1.0), .034, 10); rod('chrome', (s*.215,1.45,1.0), (s*.215,2.42,1.0), .020, 8)
        box('dark', (s*.12-.012,.36,1.035), (s*.12+.012,2.44,1.047), .002)
        f = [(1.16,.62),(1.16,.10),(1.18,.055),(1.92,.045),(1.92,.032),(1.14,.032),(1.115,.06),(1.115,.62)]
        slab('steel', f, s*.28-.06, s*.28+.06, .006, 'x')
    for y in (.16, 1.30, 2.50): box('dark', (-.40,y-.05,.93), (.40,y+.05,.96), .008)
    box('steel', (-.30,2.40,.97), (.30,2.48,1.07), .01)
    for y in (.22,.56): box('dark', (-.46,y-.045,1.09), (.46,y+.045,1.125), .008)
    for x in (-.26,.26): box('dark', (x-.03,.18,1.075), (x+.03,.62,1.10), .006)
    for x in (-.44,-.22,0,.22,.44): box('dark', (x-.014,.58,1.10), (x+.014,1.22,1.125), .004)
    box('dark', (-.455,1.20,1.10), (.455,1.235,1.125), .005)

# ---------------------------------------------------------------- the skip: long side along x
def skip():
    def tray(mat, x0, x1, z0, z1, y0, y1, slope): return add('tray', [(x, y0, z) for x in (-x0, x0) for z in (-z0, z0)] + [(x, y1, z) for x in (-x1, x1) for z in (-z1, z1)], [(0,1,3,2),(4,6,7,5),(0,4,5,1),(2,3,7,6),(0,2,6,4),(1,5,7,3)], mat, slope)
    t = tray('skip', 1.25, 1.46, .70, .775, .10, 1.24, 0)
    cut(t, tray('inside', 1.22, 1.445, .665, .74, .15, 1.30, 0)); t['bevel'] = .01
    for s in (-1, 1):
        rod('skip', (-1.48,1.24,s*.785), (1.48,1.24,s*.785), .042, 10); rod('skip', (s*1.47,1.24,-.785), (s*1.47,1.24,.785), .042, 10)   # rim
        for x in (-.82,-.28,.28,.82):                              # ribs
            slab('skip', [(x-.045,.12),(x+.045,.12),(x+.045+x*.10,1.20),(x-.045+x*.10,1.20)], s*.70, s*.80, .01, lean=lambda p, q: .07*(1.24-q)/1.14)
        for x in (-.55,.55):                                       # lifting pins
            rod('dark', (x,.98,s*.72), (x,.98,s*.83), .055, 12); rod('dark', (x,.98,s*.72), (x,.98,s*.785), .09, 14)
        for z in (-.38,.38): slab('skip', [(s*1.24,.12),(s*1.31,.12),(s*1.50,1.20),(s*1.44,1.20)], z-.04, z+.04, .01)
        box('frame', (-1.2,.02,s*.45-.06), (1.2,.11,s*.45+.06), .01)
        box('stripe', (s*1.22-.17,1.03,-.786), (s*1.22+.17,1.15,-.755), .004); box('stripe', (s*1.22-.17,1.03,.755), (s*1.22+.17,1.15,.786), .004)
    import random; r = random.Random(5)
    n = 13; v = []
    for i in range(n):
        for j in range(8):
            x = -1.31+2.62*i/(n-1); z = -.71+1.42*j/7; edge = min(1, (1-abs(x)/1.33)*4, (1-abs(z)/.73)*3)
            v.append((x, 1.02+.17*max(0, edge)+.09*noise.noise(Vector((x*2.3, z*2.3, 4)))+r.uniform(-.02,.02), z))
    v += [(p[0]*.8, .8, p[2]*.9) for p in v]; m = n*8; g = []
    for i in range(n-1):
        for j in range(7): a = i*8+j; g += [(a, a+1, a+9, a+8), (m+a, m+a+8, m+a+9, m+a+1)]
    ring = [i*8 for i in range(n)] + [(n-1)*8+j for j in range(1, 8)] + [i*8+7 for i in range(n-2, -1, -1)] + list(range(6, 0, -1))
    g += [(a, b, m+b, m+a) for a, b in zip(ring, ring[1:]+ring[:1])]
    add('heap', v, g, 'rubble', 0, 1, 60)
    for i in range(26):
        x, z = r.uniform(-1,1) if i % 4 == 3 else r.uniform(-1.2,1.2), r.uniform(-.55,.55); s = r.uniform(.05,.15); m = ('brick','rubble','brick','deck')[i % 4]
        a = (.11,.036,.054) if m == 'brick' else (s,s*.5,s*.8) if m == 'rubble' else (.32,.014,.05)
        o = box(m, (x-a[0],1.18-a[1],z-a[2]), (x+a[0],1.18+a[1],z+a[2]), .008, (r.uniform(-.5,.5),r.uniform(0,6),r.uniform(-.4,.4)))
        if m == 'rubble': dent(o, .12, .05, i)

# ---------------------------------------------------------------- finish: bevel, smooth, one mesh each
for k, (name, build) in enumerate((('truck', truck), ('forklift', forklift), ('skip', skip))):
    parts = []; build()
    for o in parts:
        bpy.context.view_layer.objects.active = o
        if o['bevel'] > 0:
            m = o.modifiers.new('b', 'BEVEL'); m.width = o['bevel']; m.segments = o['seg']; m.limit_method = 'ANGLE'; m.angle_limit = math.radians(40); m.use_clamp_overlap = True
            bpy.ops.object.modifier_apply(modifier='b')
        for p in o.data.polygons: p.use_smooth = True
        o.data.set_sharp_from_angle(angle=math.radians(o['sharp'] if o['bevel'] <= 0 else 50))
        m = o.modifiers.new('n', 'WEIGHTED_NORMAL'); m.keep_sharp = True; bpy.ops.object.modifier_apply(modifier='n')
    bpy.ops.object.select_all(action='DESELECT')
    for o in parts: o.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]; bpy.ops.object.join()
    o = bpy.context.object; o.name = o.data.name = name; o.location.x = k*8
    m = o.modifiers.new('t', 'TRIANGULATE'); m.keep_custom_normals = True; bpy.ops.object.modifier_apply(modifier='t')
    PROPS[name] = o; print(name, len(o.data.polygons), 'triangles', [round(v, 2) for v in o.dimensions])

# the truck has the left half of the picture, the other two share the right
def unwrap(objs, u0):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0, scale_to_bounds=False)
    bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.average_islands_scale()
    bpy.ops.uv.pack_islands(rotate=True, margin_method='FRACTION', margin=.0022, shape_method='AABB' if QUICK else 'CONCAVE'); bpy.ops.object.mode_set(mode='OBJECT')
    for o in objs:
        for d in o.data.uv_layers.active.data: d.uv.x = u0+d.uv.x*.5
unwrap([PROPS['truck']], 0); unwrap([PROPS['forklift'], PROPS['skip']], .5)

W, H = (1024, 512) if QUICK else (2048, 1024)
bpy.ops.mesh.primitive_plane_add(size=60); ground = bpy.context.object            # so that the undersides get dark
scene.render.engine = 'CYCLES'; scene.cycles.device = 'CPU'; scene.cycles.samples = 4 if QUICK else 24; scene.cycles.use_denoising = False
scene.view_settings.view_transform = 'Standard'
img = bpy.data.images.new('yard_props', W, H)
for m in MATS.values(): n = m.node_tree.nodes.new('ShaderNodeTexImage'); n.image = img; m.node_tree.nodes.active = n
bpy.ops.object.select_all(action='DESELECT')
for o in PROPS.values(): o.select_set(True)
bpy.context.view_layer.objects.active = PROPS['truck']
bpy.ops.object.bake(type='EMIT', margin=5, use_clear=True)
tmp = Path(tempfile.mkdtemp()); img.filepath_raw = str(tmp/'yard_props.png'); img.file_format = 'PNG'; img.save()
from PIL import Image
Image.open(tmp/'yard_props.png').convert('RGB').save(tmp/'yard_props.jpg', quality=90, subsampling=0)
bpy.data.objects.remove(ground)

final = bpy.data.materials.new('yard_props'); final.use_nodes = True; b = final.node_tree.nodes['Principled BSDF']
b.inputs['Roughness'].default_value = .78; b.inputs['Metallic'].default_value = 0; final.use_backface_culling = True
n = final.node_tree.nodes.new('ShaderNodeTexImage'); n.image = bpy.data.images.load(str(tmp/'yard_props.jpg')); final.node_tree.links.new(n.outputs[0], b.inputs['Base Color'])
for o in PROPS.values():
    o.data.materials.clear(); o.data.materials.append(final); o.location.x = 0
    for p in o.data.polygons: p.material_index = 0
bpy.ops.export_scene.gltf(filepath=str(OUT), export_format='GLB', use_selection=True, export_image_format='AUTO', export_yup=True, export_animations=False)
print(OUT, OUT.stat().st_size//1024, 'KB')

if '--pictures' in sys.argv:
    to = Path(sys.argv[sys.argv.index('--pictures')+1]); to.mkdir(parents=True, exist_ok=True)
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); sun.data.energy = 3.2; sun.data.angle = .02; sun.rotation_euler = (.9, .1, .9); scene.collection.objects.link(sun)
    scene.world = bpy.data.worlds.new('w'); scene.world.use_nodes = True; scene.world.node_tree.nodes['Background'].inputs[0].default_value = (.55,.6,.68,1)
    bpy.ops.mesh.primitive_plane_add(size=60); cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); scene.collection.objects.link(cam); scene.camera = cam
    scene.render.resolution_x, scene.render.resolution_y = 960, 540; scene.cycles.samples = 12; scene.cycles.use_denoising = True
    for name, o in PROPS.items():
        for q in PROPS.values(): q.hide_render = q is not o
        for i, (x, y, z) in enumerate({'truck': [(4.6,1.7,3.6),(-4.4,1.9,-3.4)], 'forklift': [(2.6,1.7,3.6),(-2.8,1.9,-2.8)], 'skip': [(2.4,2.1,3.2),(-3.2,1.4,1.6)]}[name]):
            cam.location = (x, -z, y); cam.data.lens = 30; cam.rotation_euler = (Vector((.3 if name == 'truck' else 0, 0, .85))-cam.location).to_track_quat('-Z', 'Y').to_euler()
            scene.render.filepath = str(to/f'{name}{i}.png'); bpy.ops.render.render(write_still=True)
