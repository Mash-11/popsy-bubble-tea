"""Photoreal Popsy can renders (Blender / Cycles).

Builds the signature Popsy can: a slim clear PET can with an aluminium can-end
and pull tab, marbled milk tea, boba pearls pressed against the wall and the
Popsy logo printed on the plastic. Renders either:

  * stills  - one transparent PNG per flavour, used by the website menu + hero
  * mockup  - styled product shots (warm paper surface, hard sun shadow)

Run with Blender's Python (pip install bpy, Python 3.11) or `blender -b -P`:

  python tools/render/popsy_can.py stills  --tex /tmp/rtex --out /tmp/cans
  python tools/render/popsy_can.py mockup  --tex /tmp/rtex --out /tmp/mock --scene row

--tex must hold logo.png (transparent logo) and marble.png (grey marbling map).
"""
import argparse
import math
import os
import random
import sys

import bpy  # noqa: I001  (bpy must load before bmesh)
import bmesh
from mathutils import Vector

# Proportions of Popsy's 500 ml clear can (photo: height ≈ 2.65 × diameter)
R = 0.7           # can radius
H = 3.7           # can height
NECK = 0.16       # short tapered shoulder under the lid
TOP_R = R * 0.94
WALL = 0.018      # PET wall thickness
PEARL_ZONE = 0.72 # height of the settled boba layer

FLAVOURS = {
    'brown-sugar': '#7a4127', 'custard': '#f1c75b', 'caramel-lotus': '#c8823f', 'taro': '#9f7fd1',
    'strawberry': '#f0719a', 'blueberry': '#7f86d6', 'classic': '#b98a6a', 'caramel-delight': '#a8673a',
    'chocolate': '#5a3424', 'oreo': '#55525a', 'raspberry': '#d9567f', 'banana': '#ecd36a',
    'pineapple': '#f2b632', 'malta-fresh': '#6b3a1e', 'matcha': '#8fb36b', 'vanilla': '#efe0bf',
}


# Syrup streaked down the inside of the can. Caramel-type drinks get brown-sugar
# syrup like the real Popsy can; fruit drinks get a darker sauce of their own colour.
CARAMEL = '#7a3a12'
SYRUP = {'brown-sugar': CARAMEL, 'caramel-lotus': CARAMEL, 'caramel-delight': CARAMEL, 'classic': CARAMEL,
         'custard': '#b0701e', 'malta-fresh': '#4a220c', 'chocolate': '#3a1c10', 'oreo': '#2a2628', 'vanilla': '#a8742e'}
# How much of the flavour colour tints the milk (the rest is cream)
TINT = {'brown-sugar': 0.18, 'caramel-lotus': 0.3, 'caramel-delight': 0.25, 'classic': 0.3, 'vanilla': 0.4}


def srgb(hexstr, a=1.0):
    h = hexstr.lstrip('#')
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    lin = [x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c]
    return (*lin, a)


# ── geometry helpers ──────────────────────────────────────────────
def lathe(name, profile, steps=96):
    """Revolve a list of (radius, z) points around Z."""
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    verts = [bm.verts.new((r, 0, z)) for r, z in profile]
    edges = [bm.edges.new((verts[i], verts[i + 1])) for i in range(len(verts) - 1)]
    bmesh.ops.spin(bm, geom=verts + edges, cent=(0, 0, 0), axis=(0, 0, 1), angle=math.tau, steps=steps, use_merge=True)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = True
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    return ob


def body_profile():
    yb = -H / 2
    pts = [(0.0, yb + 0.03)]
    for i in range(9):
        a = i / 8 * math.pi / 2
        pts.append((R - 0.08 + math.sin(a) * 0.08, yb + 0.08 - math.cos(a) * 0.08))
    ys = H / 2 - NECK
    pts.append((R, ys))
    for i in range(1, 9):
        t = i / 8
        e = t * t * (3 - 2 * t)
        pts.append((R - (R - TOP_R) * e, ys + t * NECK))
    return pts


def lid_profile():
    y = H / 2
    return [
        (0.0, y + 0.02), (TOP_R * 0.78, y + 0.02), (TOP_R * 0.86, y), (TOP_R * 0.9, y - 0.02),
        (TOP_R * 0.94, y + 0.05), (TOP_R * 1.0, y + 0.085), (TOP_R * 1.06, y + 0.07),
        (TOP_R * 1.065, y), (TOP_R * 1.03, y - 0.05), (TOP_R * 0.98, y - 0.06),
    ]


def liquid_profile(top):
    yb = -H / 2 + WALL + 0.01
    r = R - WALL - 0.006
    rl = R - WALL - 0.11    # pearl zone: the boba fill the gap to the wall
    zp = yb + PEARL_ZONE
    pts = [(0.0, yb + 0.02)]
    for i in range(9):
        a = i / 8 * math.pi / 2
        pts.append((rl - 0.07 + math.sin(a) * 0.07, yb + 0.07 - math.cos(a) * 0.07))
    pts.append((rl, zp - 0.12))
    pts.append((r, zp + 0.05))
    pts.append((r, top - 0.03))
    pts.append((r - 0.03, top))
    pts.append((0.0, top))
    return pts


def label_mesh(radius, arc, height, zc):
    me = bpy.data.meshes.new('label')
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new()
    seg = 64
    rows = []
    for j in range(2):
        z = zc - height / 2 + j * height
        row = []
        for i in range(seg + 1):
            a = -arc / 2 + arc * i / seg - math.pi / 2  # centred on -Y (towards camera)
            row.append(bm.verts.new((math.cos(a) * radius, math.sin(a) * radius, z)))
        rows.append(row)
    for i in range(seg):
        f = bm.faces.new((rows[0][i], rows[0][i + 1], rows[1][i + 1], rows[1][i]))
        for loop, (u, v) in zip(f.loops, ((i / seg, 0), ((i + 1) / seg, 0), ((i + 1) / seg, 1), (i / seg, 1))):
            loop[uv].uv = (u, v)
        f.smooth = True
    bm.normal_update()
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new('label', me)
    bpy.context.collection.objects.link(ob)
    return ob


# ── materials ────────────────────────────────────────────────────
def node_mat(name):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes['Principled BSDF']
    return m, nt, bsdf


def mat_pet():
    m, nt, b = node_mat('PET')
    b.inputs['Base Color'].default_value = (1, 1, 1, 1)
    b.inputs['Roughness'].default_value = 0.035
    b.inputs['IOR'].default_value = 1.57
    b.inputs['Transmission Weight'].default_value = 1.0
    b.inputs['Coat Weight'].default_value = 0.25
    # faint condensation / moulding irregularity so highlights break up like real plastic
    noise = nt.nodes.new('ShaderNodeTexNoise')
    noise.inputs['Scale'].default_value = 38
    noise.inputs['Detail'].default_value = 6
    bump = nt.nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = 0.035
    nt.links.new(noise.outputs['Fac'], bump.inputs['Height'])
    nt.links.new(bump.outputs['Normal'], b.inputs['Normal'])
    return m


def mat_alu():
    m, nt, b = node_mat('Alu')
    b.inputs['Base Color'].default_value = (0.86, 0.87, 0.89, 1)
    b.inputs['Metallic'].default_value = 1
    b.inputs['Roughness'].default_value = 0.2
    b.inputs['Anisotropic'].default_value = 0.6
    return m


def mat_tea(fid, tex):
    hexcol = FLAVOURS[fid]
    m, nt, b = node_mat('Tea')
    N = nt.nodes
    L = nt.links
    coord = N.new('ShaderNodeTexCoord')
    # milk: cream tinted by the flavour, softly clouded
    mp = N.new('ShaderNodeMapping')
    mp.inputs['Scale'].default_value = (1.0, 1.0, 0.45)
    L.new(coord.outputs['Object'], mp.inputs['Vector'])
    noise = N.new('ShaderNodeTexNoise')
    noise.inputs['Scale'].default_value = 2.2
    noise.inputs['Detail'].default_value = 5
    noise.inputs['Distortion'].default_value = 1.2
    L.new(mp.outputs['Vector'], noise.inputs['Vector'])
    base = srgb(hexcol)
    cream = srgb('#f1e3cc')
    t = TINT.get(fid, 0.55)
    milk = tuple(cream[i] * (1 - t) + base[i] * t for i in range(3)) + (1,)
    milk2 = tuple(cream[i] * (1 - t * 0.5) + base[i] * t * 0.5 for i in range(3)) + (1,)
    ramp = N.new('ShaderNodeValToRGB')
    e = ramp.color_ramp.elements
    e[0].position, e[0].color = 0.35, milk
    e[1].position, e[1].color = 0.65, milk2
    L.new(noise.outputs['Fac'], ramp.inputs['Fac'])
    # syrup streaks: blotches up top, drips running down (tube-projected mask)
    mp2 = N.new('ShaderNodeMapping')
    # Cycles' tube projection expects coordinates centred on 0.5
    mp2.inputs['Scale'].default_value = (0.5 / R, 0.5 / R, 1 / H)
    mp2.inputs['Location'].default_value = (0.5, 0.5, 0.5)
    mp2.inputs['Rotation'].default_value = (0, 0, (sum(map(ord, fid)) % 360) * math.pi / 180)  # each flavour's drips fall differently
    L.new(coord.outputs['Object'], mp2.inputs['Vector'])
    img = N.new('ShaderNodeTexImage')
    img.image = bpy.data.images.load(os.path.join(tex, 'drips.png'))
    img.image.colorspace_settings.name = 'Non-Color'
    img.projection = 'TUBE'
    L.new(mp2.outputs['Vector'], img.inputs['Vector'])
    syrup = srgb(SYRUP.get(fid, '#000000')) if fid in SYRUP else tuple(c * 0.55 for c in base[:3]) + (1,)
    mix = N.new('ShaderNodeMix')
    mix.data_type = 'RGBA'
    mix.inputs['B'].default_value = syrup
    L.new(img.outputs['Color'], mix.inputs['Factor'])
    L.new(ramp.outputs['Color'], mix.inputs['A'])
    L.new(mix.outputs['Result'], b.inputs['Base Color'])
    L.new(mix.outputs['Result'], b.inputs['Subsurface Radius'])
    # syrup is glossier and less milky than the tea around it
    rough = N.new('ShaderNodeMapRange')
    rough.inputs['To Min'].default_value = 0.35
    rough.inputs['To Max'].default_value = 0.12
    L.new(img.outputs['Color'], rough.inputs['Value'])
    L.new(rough.outputs['Result'], b.inputs['Roughness'])
    sss = N.new('ShaderNodeMapRange')
    sss.inputs['To Min'].default_value = 0.9
    sss.inputs['To Max'].default_value = 0.3
    L.new(img.outputs['Color'], sss.inputs['Value'])
    L.new(sss.outputs['Result'], b.inputs['Subsurface Weight'])
    b.inputs['Subsurface Scale'].default_value = 0.06
    return m


def mat_pearl():
    m, nt, b = node_mat('Pearl')
    b.inputs['Base Color'].default_value = srgb('#2a1309')
    b.inputs['Roughness'].default_value = 0.12
    b.inputs['Coat Weight'].default_value = 1
    b.inputs['Coat Roughness'].default_value = 0.05
    b.inputs['Subsurface Weight'].default_value = 0.4
    b.inputs['Subsurface Radius'].default_value = (0.5, 0.2, 0.08)
    b.inputs['Subsurface Scale'].default_value = 0.05
    return m


def mat_ink(logo_path):
    m, nt, b = node_mat('Ink')
    img = nt.nodes.new('ShaderNodeTexImage')
    img.image = bpy.data.images.load(logo_path)
    img.extension = 'CLIP'
    nt.links.new(img.outputs['Color'], b.inputs['Base Color'])
    nt.links.new(img.outputs['Alpha'], b.inputs['Alpha'])
    b.inputs['Roughness'].default_value = 0.3
    return m


def mat_paper(hexcol):
    m, nt, b = node_mat('Paper')
    b.inputs['Base Color'].default_value = srgb(hexcol)
    b.inputs['Roughness'].default_value = 0.85
    noise = nt.nodes.new('ShaderNodeTexNoise')
    noise.inputs['Scale'].default_value = 900
    bump = nt.nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = 0.06
    nt.links.new(noise.outputs['Fac'], bump.inputs['Height'])
    nt.links.new(bump.outputs['Normal'], b.inputs['Normal'])
    return m


# ── the can ──────────────────────────────────────────────────────
def build_can(fid, tex, seed=5, name='can'):
    root = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(root)

    def own(ob):
        ob.parent = root
        return ob

    body = own(lathe('body', body_profile()))
    sol = body.modifiers.new('wall', 'SOLIDIFY')
    sol.thickness = WALL
    sol.offset = -1
    body.modifiers.new('sub', 'SUBSURF').levels = 1
    body.data.materials.append(mat_pet())
    # thin clear plastic barely bends light: let lamps reach the tea without caustics
    body.visible_shadow = False

    top = H / 2 - NECK - 0.1
    tea = own(lathe('tea', liquid_profile(top)))
    tea.data.materials.append(mat_tea(fid, tex))

    lid = own(lathe('lid', lid_profile()))
    s2 = lid.modifiers.new('t', 'SOLIDIFY')
    s2.thickness = 0.012
    lid.data.materials.append(mat_alu())

    # pull tab: bevelled plate with a finger hole
    bpy.ops.mesh.primitive_cube_add(size=1)
    tab = bpy.context.active_object
    tab.name = 'tab'
    tab.scale = (0.16, 0.34, 0.014)
    tab.location = (0, 0.05 + 0.17 - 0.07, H / 2 + 0.045)
    bpy.ops.object.transform_apply(scale=True)
    bev = tab.modifiers.new('b', 'BEVEL')
    bev.width = 0.055
    bev.segments = 6
    bev.limit_method = 'ANGLE'
    bpy.ops.mesh.primitive_cylinder_add(radius=0.048, depth=0.2, location=(0, 0.05 + 0.34 * 0.66 - 0.07, H / 2 + 0.045))
    hole = bpy.context.active_object
    hole.scale = (1, 1.5, 1)
    boo = tab.modifiers.new('h', 'BOOLEAN')
    boo.object = hole
    hole.hide_render = True
    hole.hide_viewport = True
    tab.data.materials.append(mat_alu())
    own(tab)
    own(hole)

    # boba pearls pressed against the wall, settled at the bottom
    pearl_mat = mat_pearl()
    rnd = random.Random(seed)
    bpy.ops.mesh.primitive_uv_sphere_add(radius=1, segments=24, ring_count=16)
    proto = bpy.context.active_object
    proto.data.materials.append(pearl_mat)
    bpy.ops.object.shade_smooth()
    pr = 0.1
    placed = []
    yb = -H / 2 + WALL + 0.02
    ring = R - WALL - pr - 0.002
    for _ in range(20000):
        if len(placed) >= 150:
            break
        a = rnd.random() * math.tau
        high = False
        z = yb + pr + rnd.random() * ((PEARL_ZONE - pr) if not high else 1.6)
        r = ring - (rnd.random() * 0.25 if high else rnd.random() * 0.004)
        if z < yb + pr * 2.2:
            r = min(r, ring - 0.02)
        p = Vector((math.cos(a) * r, math.sin(a) * r, z))
        if all((p - q).length > pr * 1.9 for q in placed):
            placed.append(p)
    # fill the core of the pearl layer so it reads as solid when seen through the plastic
    for _ in range(600):
        a = rnd.random() * math.tau
        r = rnd.random() * (ring - pr * 2)
        z = yb + pr + rnd.random() * (PEARL_ZONE - pr * 2)
        p = Vector((math.cos(a) * r, math.sin(a) * r, z))
        if all((p - q).length > pr * 1.97 for q in placed):
            placed.append(p)
    for p in placed:
        ob = proto.copy()
        ob.location = p
        s = pr * (0.9 + rnd.random() * 0.2)
        ob.scale = (s, s, s * 0.94)
        bpy.context.collection.objects.link(ob)
        own(ob)
    bpy.data.objects.remove(proto)

    # the printed black ring badge, as on the real can
    arc = 2.25
    lab = own(label_mesh(R + 0.0015, arc, arc * R, -0.12))
    lab.data.materials.append(mat_ink(os.path.join(tex, 'badge.png')))
    lab.visible_shadow = False
    return root


# ── scene ────────────────────────────────────────────────────────
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def render_settings(w, h, samples, transparent):
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = samples
    sc.cycles.use_adaptive_sampling = True
    sc.cycles.adaptive_threshold = 0.02
    sc.cycles.use_denoising = True
    sc.cycles.denoiser = 'OPENIMAGEDENOISE'
    sc.cycles.max_bounces = 16
    sc.cycles.transmission_bounces = 16
    sc.cycles.transparent_max_bounces = 16
    sc.cycles.glossy_bounces = 6
    sc.cycles.caustics_reflective = False
    sc.cycles.caustics_refractive = False
    sc.cycles.blur_glossy = 1.0
    sc.render.resolution_x, sc.render.resolution_y = w, h
    sc.render.resolution_percentage = 100
    sc.render.film_transparent = transparent
    sc.cycles.film_transparent_glass = transparent
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGBA' if transparent else 'RGB'
    sc.view_settings.view_transform = 'AgX'
    sc.view_settings.look = 'AgX - Medium High Contrast'


def world(hdri, strength, rot=0.0):
    w = bpy.data.worlds.new('w')
    bpy.context.scene.world = w
    w.use_nodes = True
    nt = w.node_tree
    env = nt.nodes.new('ShaderNodeTexEnvironment')
    env.image = bpy.data.images.load(hdri)
    mp = nt.nodes.new('ShaderNodeMapping')
    mp.inputs['Rotation'].default_value = (0, 0, rot)
    tc = nt.nodes.new('ShaderNodeTexCoord')
    nt.links.new(tc.outputs['Generated'], mp.inputs['Vector'])
    nt.links.new(mp.outputs['Vector'], env.inputs['Vector'])
    bg = nt.nodes['Background']
    bg.inputs['Strength'].default_value = strength
    nt.links.new(env.outputs['Color'], bg.inputs['Color'])


def area(name, loc, rot, size, energy, color=(1, 1, 1), shape='RECTANGLE', size_y=None):
    d = bpy.data.lights.new(name, 'AREA')
    d.energy = energy
    d.color = color
    d.shape = shape
    d.size = size[0]
    d.size_y = size[1]
    ob = bpy.data.objects.new(name, d)
    ob.location = loc
    ob.rotation_euler = rot
    bpy.context.collection.objects.link(ob)
    return ob


def look_at(ob, target):
    d = Vector(target) - ob.location
    ob.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()


def camera(loc, target, lens, w, h):
    cd = bpy.data.cameras.new('cam')
    cd.lens = lens
    cd.sensor_fit = 'VERTICAL' if h > w else 'HORIZONTAL'
    cd.sensor_width = 36
    cd.sensor_height = 36
    cam = bpy.data.objects.new('cam', cd)
    cam.location = loc
    bpy.context.collection.objects.link(cam)
    look_at(cam, target)
    bpy.context.scene.camera = cam
    return cam


HDRI_DIR = bpy.utils.system_resource('DATAFILES', path='studiolights/world')


def studio_lights():
    world(os.path.join(HDRI_DIR, 'studio.exr'), 0.55, rot=1.2)
    # two tall strip boxes give the long vertical highlights you see on real cans
    area('stripL', (-3.2, -1.6, 0.4), (math.radians(90), 0, math.radians(-62)), (0.9, 7), 170, (1, 0.97, 0.93))
    area('stripR', (3.4, -0.6, 0.6), (math.radians(90), 0, math.radians(80)), (0.6, 7), 120, (1, 0.93, 0.86))
    key = area('key', (-2.5, -5, 3), (0, 0, 0), (3, 3), 520, (1, 0.96, 0.9))
    look_at(key, (0, 0, 0))
    rim = area('rim', (1.5, 4, 3.5), (0, 0, 0), (2, 2), 380, (1, 0.85, 0.6))
    look_at(rim, (0, 0, 0.5))
    top = area('top', (0, 0, 6), (0, 0, 0), (2, 2), 120)
    look_at(top, (0, 0, 0))


def stills(args):
    ids = args.only.split(',') if args.only else list(FLAVOURS)
    os.makedirs(args.out, exist_ok=True)
    for fid in ids:
        reset()
        w, h = 840, 1792
        render_settings(w, h, args.samples, True)
        can = build_can(fid, args.tex)
        can.rotation_euler = (0, 0, -0.18)
        studio_lights()
        camera((0, -13.2, 1.15), (0, 0, 0.12), 100, w, h)
        bpy.context.scene.render.filepath = os.path.join(args.out, f'{fid}.png')
        bpy.ops.render.render(write_still=True)
        print('rendered', fid, flush=True)


def parts_of(root):
    parts = {'tea': [], 'pearls': [], 'shell': [], 'badge': [], 'lid': []}
    for ob in root.children:
        if ob.type != 'MESH' or ob.hide_render:
            continue
        mat = ob.data.materials[0].name if ob.data.materials else ''
        key = {'Tea': 'tea', 'Pearl': 'pearls', 'PET': 'shell', 'Ink': 'badge', 'Alu': 'lid'}.get(mat.split('.')[0])
        if key:
            parts[key].append(ob)
    return parts


def layers(args):
    """One transparent render per component (same camera as the stills) for the exploded view,
    plus a line-drawing 'sketch' of the can for the before/after slider."""
    fid = args.only or 'brown-sugar'
    os.makedirs(args.out, exist_ok=True)
    w, h = 840, 1792
    for layer in (args.layers or 'sketch,tea,pearls,shell,badge,lid').split(','):
        reset()
        render_settings(w, h, args.samples, True)
        can = build_can(fid, args.tex)
        can.rotation_euler = (0, 0, -0.18)
        studio_lights()
        camera((0, -13.2, 1.15), (0, 0, 0.12), 100, w, h)
        parts = parts_of(can)
        if layer == 'sketch':
            sc = bpy.context.scene
            for ob in parts['badge']:
                ob.hide_render = True
            white = bpy.data.materials.new('white')
            white.use_nodes = True
            white.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (1, 1, 1, 1)
            white.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = 1
            vl = sc.view_layers[0]
            vl.material_override = white
            # flat white fill (turned into transparency afterwards, see export_webp.py --sketch)
            nt = white.node_tree
            em = nt.nodes.new('ShaderNodeEmission')
            em.inputs['Strength'].default_value = 1.0
            nt.links.new(em.outputs['Emission'], nt.nodes['Material Output'].inputs['Surface'])
            sc.view_settings.view_transform = 'Standard'
            sc.view_settings.look = 'None'
            sc.render.use_freestyle = True
            sc.render.line_thickness_mode = 'ABSOLUTE'
            fs = vl.freestyle_settings
            vis = fs.linesets[0] if fs.linesets else fs.linesets.new('vis')
            vis.select_by_visibility = True
            vis.visibility = 'VISIBLE'
            vis.linestyle = vis.linestyle or bpy.data.linestyles.new('vis')
            vis.linestyle.color = (0.13, 0.07, 0.04)
            vis.linestyle.thickness = 4.2
            hid = fs.linesets.new('hidden')
            hid.select_by_visibility = True
            hid.visibility = 'HIDDEN'
            hid.select_crease = hid.select_border = True
            hid.linestyle = bpy.data.linestyles.new('hid')
            hid.linestyle.color = (0.13, 0.07, 0.04)
            hid.linestyle.alpha = 0.6
            hid.linestyle.thickness = 2.2
            sc.render.film_transparent = True
            # flat white fill so only the drawing reads
            sc.world.node_tree.nodes['Background'].inputs['Strength'].default_value = 1.0
            for ob in bpy.data.objects:
                if ob.type == 'LIGHT':
                    ob.hide_render = True
        else:
            for key, obs in parts.items():
                for ob in obs:
                    if key == layer:
                        continue
                    if layer == 'pearls' and key == 'tea':
                        ob.is_holdout = True   # pearls only where they show past the tea
                    else:
                        ob.hide_render = True
        bpy.context.scene.render.filepath = os.path.join(args.out, f'{layer}.png')
        bpy.ops.render.render(write_still=True)
        print('rendered layer', layer, flush=True)


MOCKUPS = {
    # three cans lying side by side on warm paper, top-down, low sun from the left
    # three cans standing in front of a warm wall, low sun throwing long shadows (front view)
    'row': dict(stand=True, cans=[('custard', (-1.6, 0), 0.12), ('taro', (0, 0), -0.05), ('strawberry', (1.6, 0), 0.08)],
                cam=((0, -11.5, 2.1), 50), target=(0, 0, 1.95), sun_from=(-7, -9, 8.5)),
    # scattered, angled like a lifestyle flat lay
    'scatter': dict(cans=[('brown-sugar', (-1.54, 0.37), math.radians(-34)), ('matcha', (0.16, 0.25), math.radians(-30)),
                          ('blueberry', (1.17, -0.97), math.radians(-27))],
                    cam=((0.1, 0.1, 12), 50), sun_from=(-6, 5, 7)),
    # hero line-up of five flavours
    'lineup': dict(cans=[('chocolate', (-3.0, 0), 0.1), ('matcha', (-1.5, 0), -0.1), ('brown-sugar', (0, 0), 0.0),
                         ('taro', (1.5, 0), 0.15), ('strawberry', (3.0, 0), -0.05)],
                   cam=((0, -14, 2.1), 50), target=(0, 0, 1.95), stand=True, sun_from=(-7, -9, 8.5)),
}


def mockup(args):
    spec = MOCKUPS[args.scene]
    reset()
    w, h = 1600, 1200
    render_settings(w, h, args.samples, False)
    stand = spec.get('stand', False)
    paper = mat_paper(args.paper)
    if stand:
        bpy.ops.mesh.primitive_plane_add(size=60, location=(0, 0, 0))
        bpy.context.active_object.data.materials.append(paper)
        bpy.ops.mesh.primitive_plane_add(size=60, location=(0, 1.3, 0), rotation=(math.radians(90), 0, 0))
        bpy.context.active_object.data.materials.append(paper)
    else:
        bpy.ops.mesh.primitive_plane_add(size=60, location=(0, 0, -R - 0.002))
        bpy.context.active_object.data.materials.append(paper)
    for i, (fid, (x, y), spin) in enumerate(spec['cans']):
        c = build_can(fid, args.tex, seed=5 + i, name=fid)
        holder = bpy.data.objects.new(f'h{i}', None)
        bpy.context.collection.objects.link(holder)
        c.parent = holder
        if stand:
            c.rotation_euler = (0, 0, spin)          # turn each can a touch so the logos don't look pasted on
            holder.location = (x, y, H / 2 + WALL)
        else:
            c.rotation_euler = (math.radians(-90), 0, 0)  # lid to the top of the frame, logo up
            holder.location = (x, y, 0)
            holder.rotation_euler = (0, 0, spin)
    world(os.path.join(HDRI_DIR, 'interior.exr'), 0.35)
    bpy.context.scene.view_settings.exposure = -0.45
    sd = bpy.data.lights.new('sun', 'SUN')
    sd.energy = 4.2
    sd.angle = math.radians(1.2)
    sd.color = (1, 0.93, 0.82)
    sun = bpy.data.objects.new('sun', sd)
    sun.location = spec['sun_from']
    bpy.context.collection.objects.link(sun)
    look_at(sun, (0, 0, 0))
    (cx, cy, cz), lens = spec['cam']
    camera((cx, cy, cz), spec.get('target', (cx, cy, 0)), lens, w, h)
    bpy.context.scene.render.filepath = os.path.join(args.out, f'popsy-mockup-{args.scene}.png')
    bpy.ops.render.render(write_still=True)
    print('rendered mockup', args.scene, flush=True)


if __name__ == '__main__':
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
    ap = argparse.ArgumentParser()
    ap.add_argument('mode', choices=['stills', 'mockup', 'layers'])
    ap.add_argument('--tex', required=True)
    ap.add_argument('--out', required=True)
    ap.add_argument('--only', default='')
    ap.add_argument('--scene', default='row', choices=list(MOCKUPS))
    ap.add_argument('--paper', default='#ead8c0')
    ap.add_argument('--samples', type=int, default=128)
    ap.add_argument('--layers', default='')
    a = ap.parse_args(argv)
    {'stills': stills, 'mockup': mockup, 'layers': layers}[a.mode](a)
