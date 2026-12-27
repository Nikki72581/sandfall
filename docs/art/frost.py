"""Winter Frost's artwork.

    python docs/art/frost.py INSIDE FROST assets/winter     # pip install bpy numpy opencv-python-headless pillow

INSIDE and FROST are Untangle's pictures of the inside of a block of ice and of frost on glass (public/art/winter).

ice.webp                  clouds and fine cracks in white, see-through, to lay over any blue
frost.webp                frost in the top left corner of the picture's glass
bank.webp, bank-up.webp   the bank of snow round the yard, lying across and standing up. Both repeat
mound.webp                a heap for its corners
cap-1.webp ... cap-3.webp settled snow for the top of a narrow cart, a long one or a siding, and the picture frame
flake-*.webp, snowflakes.webp   Spheresweeper's flakes and falling snow
tunnel.webp               the snowed-in tunnel at the left end of the track, seen from above. The right one is its mirror image
"""
import bpy, cv2, math, os, sys, tempfile, numpy as np
from mathutils import Vector, noise
from PIL import Image
INSIDE, FROST, OUT = sys.argv[-3:]
rng = np.random.default_rng(8)
def save(a, name, q=80, aq=100): Image.fromarray(np.clip(a, 0, 255).astype(np.uint8), 'RGBA').save(f'{OUT}/{name}.webp', quality=q, alpha_quality=aq, method=6)
def white(alpha): return np.dstack([np.full((*alpha.shape, 3), 255.), alpha * 255])

a = np.asarray(Image.open(INSIDE).convert('L').resize((420, 420), Image.LANCZOS)).astype(np.float32) / 255
save(white(np.clip(a * .95, 0, 1)), 'ice', 40, 88)
a = np.asarray(Image.open(FROST).convert('L')).astype(np.float32)[8:168, 8:168] / 255
yy, xx = np.mgrid[0:160, 0:160]; save(white(np.clip(a * 1.1, 0, 1) * np.clip((165 - np.hypot(xx, yy)) / 70, 0, 1)), 'frost', 70)

def waves(n, count, low, high):
    """A smooth line that joins up with itself."""
    t = np.arange(n) / n * 2 * np.pi; v = sum(np.sin(t * k + rng.uniform(0, 6.3)) * rng.uniform(.5, 1) / k ** .5 for k in rng.integers(low, high, count)); return v / np.abs(v).max()
def snow(mask, round_, name, wrap=False, q=84):
    """Snow in the shape of a mask: rounded edges, soft lumps, lit from the upper left."""
    h, w = mask.shape; m = np.tile(mask, (1, 3)) if wrap else np.pad(mask, 24); m = m.astype(np.uint8)
    d = np.minimum(cv2.distanceTransform(np.pad(m, ((4, 4), (0, 0))), cv2.DIST_L2, 5)[4:-4] / round_, 1); z = np.sqrt(np.clip(1 - (1 - d) ** 2, 0, 1)) * round_ * .8
    for s, k in ((11, .19), (4, .035)):
        r = rng.normal(size=(m.shape[0], w if wrap else m.shape[1])); r = np.tile(r, (1, 3)) if wrap else r; r = cv2.GaussianBlur(r, (0, 0), s); z += r / r.std() * k * round_ * d
    z = cv2.GaussianBlur(z, (0, 0), 1.5); gy, gx = np.gradient(z); n = np.dstack([-gx, -gy, np.ones_like(z)]); n /= np.linalg.norm(n, axis=2, keepdims=True)
    lit = np.clip(n @ (np.array([-.42, -.62, .66]) / np.linalg.norm([-.42, -.62, .66])), 0, 1)[..., None]; k = np.clip(lit * 1.28, 0, 1) ** .8
    rgb = np.array([138, 172, 201]) * (1 - k) + np.array([255, 255, 255]) * k; alpha = cv2.GaussianBlur(m.astype(np.float32), (0, 0), .9)
    out = np.dstack([rgb, alpha * 255]); out = out[:, w:2 * w] if wrap else out[24:-24, 24:-24]
    if name: save(out, name, q)
    return out
def bank(w, h): t = waves(w, 9, 5, 19), waves(w, 9, 5, 19); y = np.arange(h)[:, None]; return (y > h * .16 + t[0] * h * .10) & (y < h * .84 + t[1] * h * .10)
snow(bank(720, 48), 17, 'bank', True)
def upright(mask, name):  # the same snow standing up, still lit from the upper left
    big = np.tile(mask, (1, 3)).T; w = mask.shape[1]; Image.fromarray(np.clip(snow(np.pad(big, ((0, 0), (0, 0))), 17, None), 0, 255).astype(np.uint8)[w:2 * w], 'RGBA').save(f'{OUT}/{name}.webp', quality=84, method=6)
upright(bank(720, 48), 'bank-up')
yy, xx = np.mgrid[0:96, 0:96] - 47.5; turn = np.arctan2(yy, xx); snow(np.hypot(xx, yy) < 36 + 3 * np.sin(turn * 3 + 1) + 2 * np.sin(turn * 5), 26, 'mound')
for name, w, h, low, high, ends in (('cap-1', 150, 40, 2, 4, 10), ('cap-2', 400, 40, 2, 7, 10), ('cap-3', 1280, 48, 4, 15, 16)):
    x = np.arange(w); y = np.arange(h)[:, None]; e = np.sqrt(np.clip(np.minimum(x, w - 1 - x) / (ends * 2.2), 0, 1)); low_edge = h * (.60 + .14 * waves(w, 6, low, high)) * (.35 + .65 * e) + h * .08
    snow((y > 3 + (1 - e) * h * .30) & (y < low_edge) & (x > 2) & (x < w - 3), 11, name)

# ---- the tunnel: 38 wide and 54 high in the game, the mouth on the right
bpy.ops.wm.read_factory_settings(use_empty=True); s = bpy.context.scene; s.render.engine = 'CYCLES'; s.cycles.samples = 96; s.cycles.use_denoising = False
s.render.film_transparent = True; s.render.resolution_x, s.render.resolution_y = 760, 1080; s.view_settings.view_transform = 'Standard'
cam = bpy.data.cameras.new('c'); cam.type = 'ORTHO'; cam.ortho_scale = 5.4; c = bpy.data.objects.new('c', cam); s.collection.objects.link(c); s.camera = c; c.location = (0, 0, 20)
world = bpy.data.worlds.new('w'); s.world = world; world.use_nodes = True; b = world.node_tree.nodes['Background']; b.inputs[0].default_value = (.70, .85, 1, 1); b.inputs[1].default_value = .62
sun = bpy.data.lights.new('sun', 'SUN'); sun.energy = 2.5; sun.angle = .2; o = bpy.data.objects.new('sun', sun); s.collection.objects.link(o); o.rotation_euler = Vector((.70, -.80, -.95)).to_track_quat('-Z', 'Y').to_euler()
def paint(color, rough):
    m = bpy.data.materials.new('m'); m.use_nodes = True; p = m.node_tree.nodes['Principled BSDF']; p.inputs['Base Color'].default_value = (*[((int(color[i:i + 2], 16) / 255 + .055) / 1.055) ** 2.4 for i in (1, 3, 5)], 1); p.inputs['Roughness'].default_value = rough; return m
blocks = [paint(x, .28) for x in ('#8fb9d0', '#a9cbdd', '#7ba8c2', '#9cc3d7')]; n = 7
for k in range(n):  # blocks of ice round the mouth
    u = (k + .5) / n * 2 - 1; bpy.ops.mesh.primitive_cube_add(size=1, location=(1.02 + .40 * (1 - u * u) ** .5, u * 2.12, .62 + .22 * (1 - u * u))); o = bpy.context.object; o.scale = (.72, .59, .7); o.rotation_euler[2] = -u * .34; o.data.materials.append(blocks[k * 3 % 4])
    b = o.modifiers.new('b', 'BEVEL'); b.width = .08; b.segments = 4; bpy.ops.object.shade_smooth()
def heap(x, y):
    h = 1.55 * max(0, 1 - (abs(x + .22) / (1.47 + .10 * noise.noise((0, y * 1.5, 3)))) ** 4 - (abs(y) / (2.42 + .08 * noise.noise((x * 2, 0, 5)))) ** 5) ** .5
    return h * (1 + .13 * noise.noise((x * 1.1, y * 1.1, 1))) + (.035 * noise.noise((x * 3.4, y * 3.4, 2)) if h > .1 else 0)
V, F = [], []; nu, nv = 120, 190
for i in range(nu + 1):
    for j in range(nv + 1): x, y = -1.85 + 3.3 * i / nu, -2.62 + 5.24 * j / nv; V.append((x, y, heap(x, y)))
for i in range(nu):
    for j in range(nv):
        q = i * (nv + 1) + j; f = (q, q + nv + 1, q + nv + 2, q + 1)
        if max(V[a][2] for a in f) > .02: F.append(f)
me = bpy.data.meshes.new('m'); me.from_pydata(V, [], F); o = bpy.data.objects.new('m', me); s.collection.objects.link(o); me.materials.append(paint('#f4f9fd', .8))
for p in me.polygons: p.use_smooth = True
f = os.path.join(tempfile.mkdtemp(), 'x.png'); s.render.filepath = f; bpy.ops.render.render(write_still=True); Image.open(f).resize((228, 324), Image.LANCZOS).save(f'{OUT}/tunnel.webp', quality=88, method=6)
