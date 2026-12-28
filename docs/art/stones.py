"""Zen Stone's artwork.

    python docs/art/stones.py SANDSTONE BASALT PEBBLE assets/zen     # pip install bpy numpy opencv-python-headless pillow

SANDSTONE and BASALT are Untangle's stone, PEBBLE is Spheresweeper's (public/art/zen).

stone.webp, basalt.webp   the frame and sidings by day and by night
skin.webp                 stone alone, nearly white, to multiply over the carts' paint
rake.webp                 raked sand. Repeats. Light and shade only, on a middle gray, like the next one
rings.webp                sand raked in circles, for round a rock
pebbles.webp              river stones: six lying across, and under them six standing up
rock.webp                 a mossy rock
bamboo.webp               a rail. Repeats
tunnel.webp               the boulder over the left end of the track, seen from above. The right one is its mirror image
lotus-*.webp, ripples.webp, bamboo-shadow.webp   the same as Spheresweeper's
"""
import bpy, cv2, math, os, random, sys, tempfile, numpy as np
from mathutils import Vector, noise
from PIL import Image
SAND, BASALT, PEBBLE, OUT = sys.argv[-4:]
def save(a, name, q=76): Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).save(f'{OUT}/{name}.webp', quality=q, method=6)
def load(f, n): return np.asarray(Image.open(f).convert('RGB').resize((n, n), Image.LANCZOS)).astype(np.float32)
a = load(PEBBLE, 384); save(np.array([203, 196, 183], np.float32) * (1 + (a / a.mean((0, 1)) - 1) * .9), 'stone')
a = load(BASALT, 384); save(np.array([84, 81, 76], np.float32) * (1 + (a / a.mean((0, 1)) - 1) * .8), 'basalt')
a = load(PEBBLE, 256).mean(2); save(np.repeat((244 + (a / a.mean() - 1) * 120)[..., None], 3, 2), 'skin', 70)

# ---- sand. Grooves 5.6 apart in the game, at 3 dots to one
rng = np.random.default_rng(4)
def light(h, grain=.55):
    h = h + cv2.GaussianBlur(rng.normal(size=h.shape), (0, 0), .8) * grain; gy, gx = np.gradient(h); n = np.dstack([-gx, -gy, np.full_like(h, 2.6)]); n /= np.linalg.norm(n, axis=2, keepdims=True); L = np.array([-.42, -.62, .66]); v = n @ (L / np.linalg.norm(L)); return 128 + (v - v.mean()) * 185
G = 16.8; W, H = 1008, round(G * 24); y, x = np.mgrid[0:H, 0:W].astype(np.float32); ridge = lambda d: 1.9 * (np.abs(np.sin(np.pi * d / G)) ** .8)
bend = 15 * np.sin(2 * np.pi * x / W + .6) + 6 * np.sin(4 * np.pi * x / W + 2) + 5 * np.sin(2 * np.pi * (x / W + y / H))
v = light(np.tile(ridge(y + bend), (3, 3)))[H:2 * H, W:2 * W]; save(np.repeat(v[..., None], 3, 2), 'rake', 60)
R = 200; y, x = np.mgrid[-R:R, -R:R].astype(np.float32); d = np.hypot(x, y); v = light(ridge(d)); alpha = np.clip((G * 7 - d) / 5, 0, 1) * 255; save(np.dstack([v, v, v, alpha]), 'rings', 80)

def fresh(w, h, wide, tall):
    bpy.ops.wm.read_factory_settings(use_empty=True); s = bpy.context.scene; s.render.engine = 'CYCLES'; s.cycles.samples = 96; s.cycles.use_denoising = False
    s.render.film_transparent = True; s.render.resolution_x, s.render.resolution_y = w, h; s.view_settings.view_transform = 'Standard'
    cam = bpy.data.cameras.new('c'); cam.type = 'ORTHO'; cam.ortho_scale = max(wide, tall); c = bpy.data.objects.new('c', cam); s.collection.objects.link(c); s.camera = c; c.location = (0, 0, 20)
    world = bpy.data.worlds.new('w'); s.world = world; world.use_nodes = True; b = world.node_tree.nodes['Background']; b.inputs[0].default_value = (1, .97, .92, 1); b.inputs[1].default_value = .5
    sun = bpy.data.lights.new('sun', 'SUN'); sun.energy = 2.9; sun.angle = .25; o = bpy.data.objects.new('sun', sun); s.collection.objects.link(o); o.rotation_euler = Vector((.62, -.74, -1.1)).to_track_quat('-Z', 'Y').to_euler(); return s
def lin(c): return (*[((int(c[i:i + 2], 16) / 255 + .055) / 1.055) ** 2.4 for i in (1, 3, 5)], 1)
def paint(c, rough=.6):
    m = bpy.data.materials.new('m'); m.use_nodes = True; p = m.node_tree.nodes['Principled BSDF']; p.inputs['Base Color'].default_value = lin(c); p.inputs['Roughness'].default_value = rough; return m
def stone(c, scale=3., rough=.62):
    m = paint(c, rough); t = m.node_tree; p = t.nodes['Principled BSDF']; co = t.nodes.new('ShaderNodeTexCoord'); mix = None; base = lin(c)
    for k, lo, hi, s in ((.16, .35, .7, scale), (.5, .66, .74, scale * 9)):  # clouds, then flecks
        n = t.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = s; n.inputs['Detail'].default_value = 4; r = t.nodes.new('ShaderNodeMapRange'); r.inputs[1].default_value = lo; r.inputs[2].default_value = hi; r.inputs[4].default_value = k
        q = t.nodes.new('ShaderNodeMixRGB'); q.inputs[1].default_value = base; q.inputs[2].default_value = tuple(v * (.45 if s > scale else 1.9) for v in base[:3]) + (1,)
        if mix: t.links.new(mix.outputs[0], q.inputs[1])
        t.links.new(co.outputs['Object'], n.inputs[0]); t.links.new(n.outputs[0], r.inputs[0]); t.links.new(r.outputs[0], q.inputs[0]); mix = q
    t.links.new(mix.outputs[0], p.inputs['Base Color']); return m
def mesh(V, F, mats, index=None):
    me = bpy.data.meshes.new('m'); me.from_pydata(V, [], F); o = bpy.data.objects.new('m', me); bpy.context.scene.collection.objects.link(o)
    for m in mats: me.materials.append(m)
    for i, p in enumerate(me.polygons):
        p.use_smooth = True
        if index: p.material_index = index[i]
    return o
def shoot(s, name, size, q=86):
    f = os.path.join(tempfile.mkdtemp(), 'x.png'); s.render.filepath = f; bpy.ops.render.render(write_still=True); Image.open(f).resize(size, Image.LANCZOS).save(f'{OUT}/{name}.webp', quality=q, method=6)
def pebble(at, size, mat, seed, turn=0., lumps=.16, square=1.):
    """A smooth, slightly uneven stone."""
    V, F = [], []; nu, nv = 60, 96
    for i in range(nu + 1):
        for j in range(nv):
            u, a = math.pi * i / nu, 2 * math.pi * j / nv; d = Vector((math.sin(u) * math.cos(a), math.sin(u) * math.sin(a), math.cos(u))); k = 1 + lumps * noise.noise(d * 1.1 + Vector((seed * 9.1, 0, 0))) + lumps * .3 * noise.noise(d * 2.6 + Vector((0, seed * 5.3, 0)))
            q = [math.copysign(abs(v) ** square, v) * k * z for v, z in zip(d, size)]; V.append((at[0] + q[0] * math.cos(turn) - q[1] * math.sin(turn), at[1] + q[0] * math.sin(turn) + q[1] * math.cos(turn), at[2] + q[2]))
    for i in range(nu):
        for j in range(nv): t = (j + 1) % nv; F.append((i * nv + j, (i + 1) * nv + j, (i + 1) * nv + t, i * nv + t))
    return mesh(V, F, [mat])
def moss(spots, count, seed):
    """Tufts of moss on rounded spots: (x, y, radius, height of the ground there)."""
    random.seed(seed); tufts = []
    for c in ('#7f9a45', '#93ac52', '#6c863a', '#a5bb63'):
        V, F = [], []
        for _ in range(30):
            a, t = random.uniform(0, 6.283), random.uniform(.1, .95); L, w = random.uniform(.10, .16), .017; dx, dy, dz = math.cos(a) * math.sin(t), math.sin(a) * math.sin(t), math.cos(t); b = len(V)
            V += [(-math.sin(a) * w, math.cos(a) * w, 0), (math.sin(a) * w, -math.cos(a) * w, 0), (dx * L, dy * L, dz * L)]; F.append((b, b + 1, b + 2))
        o = mesh(V, F, [paint(c, .9)]); o.hide_render = True; tufts.append(o)
    for x, y, r, z in spots:
        for _ in range(int(count * r * r)):
            a, d = random.uniform(0, 6.283), math.sqrt(random.random()); o = random.choice(tufts).copy(); o.hide_render = False; bpy.context.scene.collection.objects.link(o)
            o.location = (x + r * d * math.cos(a), y + r * d * math.sin(a), z(x + r * d * math.cos(a), y + r * d * math.sin(a)) + .22 * r * (1 - d * d)); o.scale = (random.uniform(.8, 1.3),) * 3; o.rotation_euler[2] = random.uniform(0, 6.28)

tones = ('#a39a8a', '#8b8a86', '#b9aa93', '#97908a', '#c4b8a4', '#7f7d7a')
s = fresh(1680, 640, 21, 8)  # across: cells of 3.5 by 3; standing: cells of 3.5 by 5
for k, c in enumerate(tones):
    w, h = 1.42 + .12 * math.sin(k * 2.4), .98 + .08 * math.cos(k * 3.1); m = stone(c, 1.3); X = -8.75 + 3.5 * k
    pebble((X, 2.5, 0), (w, h, .72), m, k + 1, .06 * math.sin(k * 5)); pebble((X, -1.5, 0), (h, w, .72), m, k + 11, .06 * math.cos(k * 4))
shoot(s, 'pebbles', (672, 256), 88)

s = fresh(900, 900, 4.2, 4.2); pebble((0, 0, 0), (1.62, 1.30, 1.0), stone('#97928a', 1.4), 8, .35, .15)
moss([(-.35, .30, .62, lambda x, y: 1.0 * math.sqrt(max(.05, 1 - (x / 1.62) ** 2 - (y / 1.3) ** 2)) - .04)], 520, 2); shoot(s, 'rock', (176, 176), 88)

s = fresh(1500, 240, 12.5, 2); V, F, M = [], [], []; nu, nv = 900, 64  # bamboo: a joint every 6.25
for i in range(nu + 1):
    x = -18.75 + 37.5 * i / nu; d = abs(((x / 6.25) % 1) - .5) * 6.25; r = .80 + .12 * math.exp(-(max(0, d - .10) / .16) ** 2) - .07 * math.exp(-(d / .06) ** 2) + .03 * math.exp(-(d / 1.2) ** 2)
    for j in range(nv): a = 2 * math.pi * j / nv; V.append((x, r * math.cos(a), r * math.sin(a)))
for i in range(nu):
    x = -18.75 + 37.5 * (i + .5) / nu; d = abs(((x / 6.25) % 1) - .5) * 6.25
    for j in range(nv): t = (j + 1) % nv; F.append((i * nv + j, (i + 1) * nv + j, (i + 1) * nv + t, i * nv + t)); M.append(1 if d < .16 else 2 if d < .5 else 0)
mesh(V, F, [paint('#9aa556', .42), paint('#d3cf97', .5), paint('#a9b166', .42)], M); shoot(s, 'bamboo', (250, 40), 88)

s = fresh(760, 1080, 3.8, 5.4)  # the tunnel, 38 wide and 54 high in the game, the mouth on the right
pebble((-.28, 0, 0), (1.50, 2.42, 1.35), stone('#a49d90', .9), 6, 0, .09, .72)
for k, c in enumerate(('#8d8982', '#a79d8c', '#94908a', '#b0a592', '#87847f')):
    u = (k - 2) / 2; pebble((1.18 + .24 * (1 - u * u), u * 1.92, .85 + .2 * (1 - u * u)), (.40, .50, .5), stone(c, 1.6), k + 20, -u * .3, .10, .8)
top = lambda x, y: 1.35 * max(.02, 1 - (abs(x + .28) / 1.5) ** 2.8 - (abs(y) / 2.42) ** 2.8) ** .36
moss([(-.75, 1.25, .62, top), (-.15, 1.62, .36, top), (-1.0, .72, .40, top)], 480, 5); shoot(s, 'tunnel', (228, 324), 88)
