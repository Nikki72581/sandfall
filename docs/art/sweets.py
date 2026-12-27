"""Candy Shop's artwork.

    python docs/art/sweets.py FONDANT assets/candy     # pip install bpy numpy pillow

FONDANT is Untangle's icing (public/art/candy/fondant.webp).

icing.webp                  smooth icing, nearly white, to multiply over any color
twist.webp, twist-up.webp   a twist of pink, cream, lilac and blue for the picture frame, lying across and standing up. Both repeat
cane.webp                   the pink and cream one for the rails. Repeats
drops.webp                  five sugared drops in a row: pink, lilac, blue, mint and cream
tunnel.webp                 the iced cake over the left end of the track, seen from above. The right one is its mirror image
swirl-*.webp, wrapped.webp  Spheresweeper's sweets
"""
import bpy, math, os, random, sys, tempfile, numpy as np
from mathutils import Vector, noise
from PIL import Image
FONDANT, OUT = sys.argv[-2:]
PINK, CREAM, LILAC, BLUE, MINT = '#ee9db6', '#fff1e6', '#bfa2e2', '#97b9ea', '#a5dccb'

n = np.asarray(Image.open(FONDANT).convert('RGB').resize((512, 512), Image.LANCZOS)).astype(np.float32) / 127.5 - 1
lit = n @ (np.array([-.5, .62, .6]) / np.linalg.norm([-.5, .62, .6])); lit -= lit.mean()
Image.fromarray(np.clip(240 + lit * 95, 0, 255).astype(np.uint8)).convert('RGB').save(f'{OUT}/icing.webp', quality=72, method=6)

def fresh(w, h, wide, tall):
    bpy.ops.wm.read_factory_settings(use_empty=True); s = bpy.context.scene; s.render.engine = 'CYCLES'; s.cycles.samples = 96; s.cycles.use_denoising = False
    s.render.film_transparent = True; s.render.resolution_x, s.render.resolution_y = w, h; s.view_settings.view_transform = 'Standard'
    cam = bpy.data.cameras.new('c'); cam.type = 'ORTHO'; cam.ortho_scale = max(wide, tall); c = bpy.data.objects.new('c', cam); s.collection.objects.link(c); s.camera = c; c.location = (0, 0, 20)
    world = bpy.data.worlds.new('w'); s.world = world; world.use_nodes = True; b = world.node_tree.nodes['Background']; b.inputs[0].default_value = (1, .95, .97, 1); b.inputs[1].default_value = .66
    sun = bpy.data.lights.new('sun', 'SUN'); sun.energy = 2.3; sun.angle = .5; o = bpy.data.objects.new('sun', sun); s.collection.objects.link(o); o.rotation_euler = Vector((.62, -.74, -1.15)).to_track_quat('-Z', 'Y').to_euler(); return s
def paint(color, rough=.48):
    m = bpy.data.materials.new('m'); m.use_nodes = True; p = m.node_tree.nodes['Principled BSDF']; p.inputs['Base Color'].default_value = (*[((int(color[i:i + 2], 16) / 255 + .055) / 1.055) ** 2.4 for i in (1, 3, 5)], 1); p.inputs['Roughness'].default_value = rough; return m
def mesh(V, F, mats, index=None):
    me = bpy.data.meshes.new('m'); me.from_pydata(V, [], F); o = bpy.data.objects.new('m', me); bpy.context.scene.collection.objects.link(o)
    for m in mats: me.materials.append(m)
    for i, p in enumerate(me.polygons):
        p.use_smooth = True
        if index: p.material_index = index[i]
    return o
def shoot(s, name, size, q=86):
    f = os.path.join(tempfile.mkdtemp(), 'x.png'); s.render.filepath = f; bpy.ops.render.render(write_still=True); Image.open(f).resize(size, Image.LANCZOS).save(f'{OUT}/{name}.webp', quality=q, method=6)

def twist(length, r, colors, gap, slope, at=(0, 0, 0), turn=0., ends=0):
    """A stick of twisted candy: plump ridges `gap` apart, each its own color. The join is underneath, out of sight."""
    nu, nv = int(length / gap * 26), 96; V, F, M = [], [], []
    for i in range(nu + 1):
        x = -length / 2 + length * i / nu; e = min(1, (length / 2 - abs(x)) / ends) if ends else 1; e = math.sqrt(max(0, 1 - (1 - e) ** 2)) if ends else 1
        for j in range(nv):
            a = -math.pi / 2 + 2 * math.pi * j / nv; k = x / gap + slope * a / math.pi; rr = r * e * (1 - .15 * (abs(((k % 1) - .5) * 2)) ** 3)
            px, py = x, rr * math.cos(a); V.append((at[0] + px * math.cos(turn) - py * math.sin(turn), at[1] + px * math.sin(turn) + py * math.cos(turn), at[2] + rr * math.sin(a)))
    for i in range(nu):
        for j in range(nv):
            j2 = (j + 1) % nv; F.append((i * nv + j, (i + 1) * nv + j, (i + 1) * nv + j2, i * nv + j2)); x = -length / 2 + length * (i + .5) / nu; a = -math.pi / 2 + 2 * math.pi * (j + .5) / nv; M.append(math.floor(x / gap + slope * a / math.pi) % len(colors))
    return mesh(V, F, [paint(c) for c in colors], M)
long = [PINK, CREAM, LILAC, CREAM, BLUE, CREAM]; gap = 1.75
s = fresh(1260, 264, 6 * gap, 2.2); twist(6 * gap * 3, 1, long, gap, 1.15); shoot(s, 'twist', (420, 88))
s = fresh(264, 1260, 2.2, 6 * gap); twist(6 * gap * 3, 1, long, gap, 1.15, turn=math.pi / 2); shoot(s, 'twist-up', (88, 420))
s = fresh(960, 320, 6, 2); twist(18, .92, [PINK, CREAM], 3, 1., ); shoot(s, 'cane', (96, 32), 90)

s = fresh(1500, 300, 12.5, 2.5); random.seed(5)  # the drops: soft domes with a dusting of sugar
for k, c in enumerate((PINK, LILAC, BLUE, MINT, CREAM)):
    V, F = [], []; nu, nv = 150, 300; X = -5 + 2.5 * k
    for i in range(nu + 1):
        for j in range(nv):
            u, a = math.pi / 2 * i / nu, 2 * math.pi * j / nv; d = Vector((math.sin(u) * math.cos(a), math.sin(u) * math.sin(a), math.cos(u))); g = max(0, noise.noise(d * 13 + Vector((k * 7, 0, 0))) - .12) * .11
            V.append((X + d.x * (1.08 + g), d.y * (1.08 + g), d.z * (.86 + g)))
    for i in range(nu):
        for j in range(nv): q = (j + 1) % nv; F.append((i * nv + j, (i + 1) * nv + j, (i + 1) * nv + q, i * nv + q))
    mesh(V, F, [paint(c, .55)])
shoot(s, 'drops', (480, 96), 88)

# The tunnel, 38 wide and 54 high in the game, the mouth on the right: a pink cake, iced, with a twist round its mouth
s = fresh(760, 1080, 3.8, 5.4); random.seed(9)
def loaf(x, y, w, h, z): return z * max(0, 1 - (abs(x) / w) ** 6 - (abs(y) / h) ** 5) ** .5
def dome(cx, w, h, z, mat, wave=0.):
    V, F = [], []; nu, nv = 110, 170
    for i in range(nu + 1):
        for j in range(nv + 1):
            a = -1 + 2 * i / nu; b = -1 + 2 * j / nv; x, y = a * (w + .3), b * (h + .3); k = 1 + wave * (.5 * math.sin(y * 3.1 + 1) + .5 * math.sin(y * 5.3)) if abs(x) > abs(y) * w / h else 1 + wave * (.5 * math.sin(x * 4.1) + .5 * math.sin(x * 6.3 + 2)); V.append((cx + x, y, loaf(x / k, y / k, w, h, z)))
    for i in range(nu):
        for j in range(nv):
            q = i * (nv + 1) + j; f = (q, q + nv + 1, q + nv + 2, q + 1)
            if max(V[t][2] for t in f) > .02: F.append(f)
    mesh(V, F, [mat])
dome(-.32, 1.42, 2.42, 1.15, paint('#d98ba6', .65)); dome(-.32, 1.16, 2.02, 1.42, paint('#fff3ea', .5), .07)
sprinkle = [paint(c, .45) for c in (PINK, LILAC, BLUE, MINT)]
for i, (x, y, a) in enumerate(((-.95, -1.3, .5), (.15, -1.45, 2.1), (-.35, -.65, 1.2), (.3, -.1, .2), (-1.0, .25, 2.5), (-.25, .75, .8), (.25, 1.4, 1.7), (-.95, 1.5, .1))):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=16, radius=1, location=(x, y, 1.46)); o = bpy.context.object; o.scale = (.19, .065, .065); o.rotation_euler[2] = a; o.data.materials.append(sprinkle[i % 4]); bpy.ops.object.shade_smooth()
twist(4.9, .40, [PINK, CREAM], .62, .9, (1.36, 0, .8), math.pi / 2, .4)
shoot(s, 'tunnel', (228, 324), 88)
