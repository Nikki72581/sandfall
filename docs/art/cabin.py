"""Woodland Cabin's artwork.

    python docs/art/cabin.py WALNUT MAPLE assets/cabin     # pip install bpy numpy pillow

WALNUT and MAPLE are Untangle's boards (public/art/cabin).

honey.webp    honey oak for the frames by day. The grain runs across, as in the next three
plank.webp    pale boards for the yard and the sidings by day
walnut.webp   for the sleepers, and everything by night
grain.webp    grain alone, nearly white. artwork.js multiplies it over the carts' paint
roof.webp     the shingled roof over the left end of the track, from above. The right one is its mirror image
"""
import bpy, math, os, random, sys, tempfile, numpy as np
from mathutils import Vector
from PIL import Image

WALNUT, MAPLE, OUT = sys.argv[-3:]
def board(name, src, tint, keep, size=512, q=78):
    a = np.asarray(Image.open(src).convert('RGB').resize((size, size), Image.LANCZOS)).astype(np.float32); a = np.array(tint, np.float32) * (1 + (a / a.mean((0, 1)) - 1) * keep)
    Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).save(f'{OUT}/{name}.webp', quality=q, method=6)
board('honey', WALNUT, (198, 146, 92), .62); board('plank', MAPLE, (228, 194, 150), .85); board('walnut', WALNUT, (112, 74, 47), .85)
a = np.asarray(Image.open(WALNUT).convert('L').resize((256, 256), Image.LANCZOS)).astype(np.float32)
Image.fromarray(np.clip(243 + (a / a.mean() - 1) * 40, 0, 255).astype(np.uint8)).convert('RGB').save(f'{OUT}/grain.webp', quality=74, method=6)

# ---- the roof: 38 wide and 54 high in the game, its ridge along the track and the mouth on the right
random.seed(4); bpy.ops.wm.read_factory_settings(use_empty=True)
s = bpy.context.scene; s.render.engine = 'CYCLES'; s.cycles.samples = 96; s.cycles.use_denoising = False
s.render.film_transparent = True; s.render.resolution_x, s.render.resolution_y = 760, 1080; s.view_settings.view_transform = 'Standard'
cam = bpy.data.cameras.new('c'); cam.type = 'ORTHO'; cam.ortho_scale = 5.4; c = bpy.data.objects.new('c', cam); s.collection.objects.link(c); s.camera = c; c.location = (0, 0, 20)
world = bpy.data.worlds.new('w'); s.world = world; world.use_nodes = True; b = world.node_tree.nodes['Background']; b.inputs[0].default_value = (1, .95, .88, 1); b.inputs[1].default_value = .5
sun = bpy.data.lights.new('sun', 'SUN'); sun.energy = 3.1; sun.angle = .1; o = bpy.data.objects.new('sun', sun); s.collection.objects.link(o); o.rotation_euler = Vector((.62, -.74, -1.25)).to_track_quat('-Z', 'Y').to_euler()

def wood(color):
    m = bpy.data.materials.new('m'); m.use_nodes = True; t = m.node_tree; p = t.nodes['Principled BSDF']; p.inputs['Roughness'].default_value = .75
    lin = [((int(color[i:i + 2], 16) / 255 + .055) / 1.055) ** 2.4 for i in (1, 3, 5)]
    tex = t.nodes.new('ShaderNodeTexNoise'); tex.inputs['Scale'].default_value = 5; tex.inputs['Detail'].default_value = 5; mp = t.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (7, .7, 1); co = t.nodes.new('ShaderNodeTexCoord')
    ramp = t.nodes.new('ShaderNodeValToRGB'); ramp.color_ramp.elements[0].position = .3; ramp.color_ramp.elements[1].position = .7; ramp.color_ramp.elements[0].color = (*[v * .62 for v in lin], 1); ramp.color_ramp.elements[1].color = (*[min(1, v * 1.25) for v in lin], 1)
    for a, z in ((co.outputs['Object'], mp.inputs[0]), (mp.outputs[0], tex.inputs[0]), (tex.outputs[0], ramp.inputs[0]), (ramp.outputs[0], p.inputs['Base Color'])): t.links.new(a, z)
    return m
def slab(at, size, turn, mat, bevel=.03):
    bpy.ops.mesh.primitive_cube_add(size=1, location=at); o = bpy.context.object; o.scale = size; bpy.ops.object.transform_apply(location=False, rotation=False, scale=True); o.rotation_euler = turn; o.data.materials.append(mat)
    d = o.modifiers.new('b', 'BEVEL'); d.width = bevel; d.segments = 3; bpy.ops.object.shade_smooth(); return o
tones = [wood(x) for x in ('#a86f42', '#b97d4c', '#96603a', '#c58a56', '#8a5733')]; beam, dark = wood('#7a4c2c'), wood('#5d3820')
pitch = .52; rows = 5; deep = 2.36
for side in (1, -1):
    for r in range(rows):  # from the eaves up, each row over the one below
        d = deep - (r + .5) * deep / rows * .98; x = -1.62 + (random.uniform(.0, .3) if r % 2 else 0)
        while x < 1.12:
            w = random.uniform(.34, .56); w = min(w, 1.2 - x); y = side * d
            if w > .12: slab((x + w / 2, y, 1.35 - d * math.tan(pitch) + .06 * r * .2 + random.uniform(0, .02)), (w - .035, deep / rows * 1.62 + random.uniform(-.05, .05), .085), (-side * (pitch - .10), 0, random.uniform(-.02, .02)), random.choice(tones))
            x += w
for side in (1, -1): slab((-.22, side * 1.17, .62), (2.72, 2.55, .06), (-side * pitch, 0, 0), dark)  # boards under the shingles
slab((-.22, 0, 1.52), (2.9, .30, .16), (0, 0, 0), beam, .06)
for side in (1, -1): slab((1.36, side * 1.17, 1.02), (.34, 2.62, .22), (-side * pitch, 0, 0), beam, .06)  # the gable's boards, over the mouth
slab((1.36, 0, 1.68), (.38, .42, .16), (0, 0, 0), dark, .06)
f = os.path.join(tempfile.mkdtemp(), 'x.png'); s.render.filepath = f; bpy.ops.render.render(write_still=True)
Image.open(f).resize((228, 324), Image.LANCZOS).save(f'{OUT}/roof.webp', quality=88, method=6)
