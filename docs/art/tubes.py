"""Neon's artwork.

    python docs/art/tubes.py assets/neon     # pip install bpy numpy pillow

metal.webp     brushed metal, nearly white, to multiply over any color. Repeats
tunnel.webp    the metal housing over the left end of the track, seen from above. artwork.js adds its light, and mirrors it for the right end
star-*.webp    Spheresweeper's neon stars
"""
import bpy, math, os, sys, tempfile, numpy as np
from mathutils import Vector
from PIL import Image
OUT = sys.argv[-1]; rng = np.random.default_rng(2)
N = 256; f = np.fft.fft2(rng.normal(size=(N, N))); fx, fy = np.fft.fftfreq(N)[None], np.fft.fftfreq(N)[:, None]
a = np.fft.ifft2(f * np.exp(-(fx * 90) ** 2 - (fy * 1.6) ** 2)).real; a /= a.std()
Image.fromarray(np.repeat(np.clip(238 + a * 7, 0, 255)[..., None], 3, 2).astype(np.uint8)).save(f'{OUT}/metal.webp', quality=74, method=6)

bpy.ops.wm.read_factory_settings(use_empty=True); s = bpy.context.scene; s.render.engine = 'CYCLES'; s.cycles.samples = 160; s.cycles.use_denoising = False
s.render.film_transparent = True; s.render.resolution_x, s.render.resolution_y = 760, 1080; s.view_settings.view_transform = 'Standard'
cam = bpy.data.cameras.new('c'); cam.type = 'ORTHO'; cam.ortho_scale = 5.4; c = bpy.data.objects.new('c', cam); s.collection.objects.link(c); s.camera = c; c.location = (0, 0, 20)
world = bpy.data.worlds.new('w'); s.world = world; world.use_nodes = True; b = world.node_tree.nodes['Background']; b.inputs[0].default_value = (.62, .60, .82, 1); b.inputs[1].default_value = .42
def lamp(at, size, power, color):
    l = bpy.data.lights.new('l', 'AREA'); l.energy = power; l.size = size[0]; l.shape = 'RECTANGLE'; l.size_y = size[1]; l.color = color; o = bpy.data.objects.new('l', l); s.collection.objects.link(o); o.location = at; o.rotation_euler = (-Vector(at)).to_track_quat('-Z', 'Y').to_euler()
lamp((-4, 5, 7), (3, 6), 620, (1, .97, 1)); lamp((5, -3, 5), (2, 6), 170, (.45, .85, 1)); lamp((-5, -5, 5), (3, 3), 130, (1, .45, .85))
def metal(color, rough):
    m = bpy.data.materials.new('m'); m.use_nodes = True; p = m.node_tree.nodes['Principled BSDF']; p.inputs['Base Color'].default_value = (*[((int(color[i:i + 2], 16) / 255 + .055) / 1.055) ** 2.4 for i in (1, 3, 5)], 1); p.inputs['Metallic'].default_value = .75; p.inputs['Roughness'].default_value = rough; return m
def block(at, size, mat, bevel, seg=8):
    bpy.ops.mesh.primitive_cube_add(size=1, location=at); o = bpy.context.object; o.scale = size; bpy.ops.object.transform_apply(location=False, scale=True); o.data.materials.append(mat); d = o.modifiers.new('b', 'BEVEL'); d.width = bevel; d.segments = seg; bpy.ops.object.shade_smooth()
shell, dark, bright = metal('#8f89ae', .34), metal('#2a2442', .4), metal('#c9c6dc', .26)
block((-.30, 0, .4), (2.62, 4.9, .9), shell, .38)
block((-.42, 0, .84), (1.72, 3.7, .10), dark, .05, 4)
for k in range(5): block((-.42, -1.36 + .68 * k, .92), (1.46, .32, .22), shell, .09, 5)  # fins
block((1.20, 0, .62), (.92, 5.05, .95), bright, .30)
block((1.20, 0, 1.08), (.40, 4.3, .10), dark, .05, 4)  # the groove for the light
for y in (-2.32, 2.32):
    bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=.12, depth=.12, location=(-1.22, y * .93, .86)); o = bpy.context.object; o.data.materials.append(bright); d = o.modifiers.new('b', 'BEVEL'); d.width = .03; d.segments = 3
f = os.path.join(tempfile.mkdtemp(), 'x.png'); s.render.filepath = f; bpy.ops.render.render(write_still=True); Image.open(f).resize((228, 324), Image.LANCZOS).save(f'{OUT}/tunnel.webp', quality=88, method=6)
