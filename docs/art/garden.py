"""Garden's artwork, modelled and lit in Blender.

    python docs/art/garden.py assets/garden            # pip install bpy numpy pillow

vine-frame.webp          ivy over the top of the picture frame, trailing down both sides
vine-top.webp, vine-low.webp   ivy round two corners of the yard
tunnel.webp              the mossy tunnel at the left end of the track, seen from above. The right one is its mirror image
"""
import bpy, math, os, random, sys, tempfile
from mathutils import Vector
from PIL import Image
OUT = sys.argv[-1]; ONLY = sys.argv[1] if len(sys.argv) > 2 else None

def fresh(w, h, wide, samples=80):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene; s.render.engine = 'CYCLES'; s.cycles.samples = samples; s.cycles.use_denoising = False
    s.render.film_transparent = True; s.render.resolution_x, s.render.resolution_y = w, h; s.view_settings.view_transform = 'Standard'
    cam = bpy.data.cameras.new('c'); cam.type = 'ORTHO'; cam.ortho_scale = wide if w >= h else wide * h / w; c = bpy.data.objects.new('c', cam); s.collection.objects.link(c); s.camera = c; c.location = (0, 0, 20)
    world = bpy.data.worlds.new('w'); s.world = world; world.use_nodes = True; b = world.node_tree.nodes['Background']; b.inputs[0].default_value = (.93, .97, 1, 1); b.inputs[1].default_value = .55
    sun = bpy.data.lights.new('sun', 'SUN'); sun.energy = 3.0; sun.angle = .12; o = bpy.data.objects.new('sun', sun); s.collection.objects.link(o); o.rotation_euler = Vector((.62, -.74, -1.25)).to_track_quat('-Z', 'Y').to_euler()
    return s

def paint(color, rough=.5):
    m = bpy.data.materials.new('m'); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*[((int(color[i:i + 2], 16) / 255 + .055) / 1.055) ** 2.4 for i in (1, 3, 5)], 1); b.inputs['Roughness'].default_value = rough; return m

def mesh(verts, faces, mats, index=None, smooth=True):
    me = bpy.data.meshes.new('m'); me.from_pydata(verts, [], faces); o = bpy.data.objects.new('m', me); bpy.context.scene.collection.objects.link(o)
    for m in mats: me.materials.append(m)
    for i, p in enumerate(me.polygons):
        p.use_smooth = smooth
        if index: p.material_index = index[i]
    return o

def shoot(s, name, size, q=86):
    f = os.path.join(tempfile.mkdtemp(), 'x.png'); s.render.filepath = f; bpy.ops.render.render(write_still=True)
    Image.open(f).resize(size, Image.LANCZOS).save(f'{OUT}/{name}.webp', quality=q, method=6)

def tube(points, r, mat, end=1.):
    c = bpy.data.curves.new('c', 'CURVE'); c.dimensions = '3D'; c.bevel_depth = r; c.bevel_resolution = 3; p = c.splines.new('POLY'); p.points.add(len(points) - 1)
    for i, at in enumerate(points): p.points[i].co = (*at, 1); p.points[i].radius = 1 - (1 - end) * i / (len(points) - 1)
    c.materials.append(mat); o = bpy.data.objects.new('t', c); bpy.context.scene.collection.objects.link(o); return o

IVY = [(0, 1.0), (.12, .72), (.22, .46), (.40, .50), (.66, .52), (.62, .34), (.50, .10), (.58, -.10), (.60, -.30), (.42, -.40), (.18, -.38), (0, -.28)]
def ivy(color, vein):
    """One leaf about 1.4 long, tip along +y, its stalk at the origin."""
    pts = IVY + [(-x, y) for x, y in IVY[-2:0:-1]]; m = len(pts); fine = []
    for i in range(m):
        a, b = pts[i], pts[(i + 1) % m]; fine += [(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t) for t in (0, .25, .5, .75)]
    for _ in range(2): fine = [tuple(.25 * fine[i - 1][k] + .5 * fine[i][k] + .25 * fine[(i + 1) % len(fine)][k] for k in (0, 1)) for i in range(len(fine))]
    lines = [((0, -.3), (0, .92)), ((0, -.26), (.56, .44)), ((0, -.26), (-.56, .44)), ((0, -.28), (.46, -.26)), ((0, -.28), (-.46, -.26))]
    def off(x, y):
        best = 9
        for (ax, ay), (bx, by) in lines:
            dx, dy = bx - ax, by - ay; t = max(0, min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy))); best = min(best, math.hypot(x - ax - dx * t, y - ay - dy * t) + t * .012)
        return best
    z = lambda x, y: .14 * abs(x) - .20 * x * x - .10 * (y - .2) ** 2 - .05 * math.exp(-(off(x, y) / .05) ** 2)
    rings, n, V, F, M = 16, len(fine), [], [], []
    for i in range(rings + 1):
        for x, y in fine: t = i / rings; px, py = x * t, .02 + (y - .02) * t; V.append((px, py + .3, z(px, py)))
    for i in range(rings):
        for j in range(n):
            k = (j + 1) % n; q = (i * n + j, i * n + k, (i + 1) * n + k, (i + 1) * n + j); F.append(q); cx = sum(V[a][0] for a in q) / 4; cy = sum(V[a][1] for a in q) / 4 - .3; M.append(int(off(cx, cy) < .034))
    return mesh(V, F, [paint(color, .42), paint(vein, .5)], M)

class Kit:
    def __init__(self, seed):
        random.seed(seed); self.leaves = [ivy(c, v) for c, v in (('#5f8f33', '#a9c876'), ('#77a83c', '#bdd88a'), ('#8dbb4a', '#cfe49c'), ('#4c7a2c', '#93b765'))]
        for o in self.leaves: o.hide_render = True
        self.stem = paint('#7a6a3e', .7); self.white, self.gold = paint('#fbf7ee', .6), paint('#eeb02c', .6)
    def leaf(self, x, y, a, size, z):
        o = random.choice(self.leaves).copy(); o.hide_render = False; bpy.context.scene.collection.objects.link(o); o.location = (x, y, z); o.scale = (size,) * 3
        o.rotation_euler = (random.uniform(-.35, .25), random.uniform(-.38, .38), a - math.pi / 2)
    def daisy(self, x, y, r, z=.5):
        n = 11; V, F = [], []
        for k in range(n):
            a = k / n * 2 * math.pi + random.uniform(-.05, .05); b = len(V); nu, nv = 7, 4
            for i in range(nu + 1):
                u = i / nu; w = .23 * math.sin(math.pi * min(1, u * .84 + .1)) ** .7
                for j in range(nv + 1): v = j / nv * 2 - 1; rr = .12 + .88 * u; V.append((x + r * (rr * math.cos(a) - v * w * math.sin(a)), y + r * (rr * math.sin(a) + v * w * math.cos(a)), z + r * (.14 * math.sin(u * 2.6) - .05 * v * v)))
            for i in range(nu):
                for j in range(nv): q = b + i * (nv + 1) + j; F.append((q, q + nv + 1, q + nv + 2, q + 1))
        mesh(V, F, [self.white]); bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=12, radius=r * .30, location=(x, y, z + r * .1)); o = bpy.context.object; o.scale[2] = .6; o.data.materials.append(self.gold); bpy.ops.object.shade_smooth()
    def vine(self, path, size, gap, thin=lambda t: 1., out=0.):
        """Ivy along a line of points. `thin` fades it from 0 to 1 along the way."""
        length = [0]
        for a, b in zip(path, path[1:]): length.append(length[-1] + math.dist(a, b))
        total = length[-1]
        def at(d):
            for i in range(len(path) - 1):
                if length[i + 1] >= d: t = (d - length[i]) / (length[i + 1] - length[i]); a, b = path[i], path[i + 1]; return a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, math.atan2(b[1] - a[1], b[0] - a[0])
            return (*path[-1], 0)
        wave = lambda d: .10 * math.sin(d * 2.3) + .06 * math.sin(d * 5.1 + 1)
        for ph in (0, 2.2):
            p = []
            for i in range(int(total / .08)): d = i * .08; x, y, a = at(d); w = wave(d + ph); p.append((x - math.sin(a) * w, y + math.cos(a) * w, .12 + .05 * math.sin(d * 3 + ph)))
            tube(p, .045, self.stem, .5)
        d, side = .1, 1
        while d < total:
            x, y, a = at(d); k = thin(d / total); w = wave(d)
            if random.random() < .35 + .65 * k:
                q = a + side * random.uniform(.5, 1.5) + out; self.leaf(x - math.sin(a) * w, y + math.cos(a) * w, q, size * random.uniform(.62, 1.12) * (.55 + .45 * k), random.uniform(.15, .5))
            side = -side; d += gap * random.uniform(.6, 1.3) / (.5 + .5 * k)

if ONLY in (None, 'vines'):
    # The frame is 200 by 140 here, as in the game: a 180 by 120 picture and its border.
    s = fresh(1500, 1050, 20.6); kit = Kit(3); X, Y = 9.62, 6.62
    r = lambda c, d: [(c[0] + 1.0 * math.cos(math.radians(d[0] + (d[1] - d[0]) * i / 8)), c[1] + 1.0 * math.sin(math.radians(d[0] + (d[1] - d[0]) * i / 8))) for i in range(9)]
    path = [(-X, 1.1), (-X, Y - 1)] + r((-X + 1, Y - 1), (180, 90)) + r((X - 1, Y - 1), (90, 0)) + [(X, Y - 1), (X, 2.3)]
    kit.vine(path, .50, .30, lambda t: max(0, min(1, min(t / .22, (1 - t) / .18))) ** .8)
    for x, y, q in ((-7.7, 6.72, .42), (-2.1, 6.58, .36), (4.9, 6.75, .44), (9.55, 5.0, .36), (-9.6, 4.0, .36)): kit.daisy(x, y, q)
    shoot(s, 'vine-frame', (1200, 840))
    for name, seed, sx, sy, dots in (('vine-top', 11, 1, 1, ((2.0, -.45, .42), (.45, -2.9, .36))), ('vine-low', 12, -1, -1, ((-1.9, .5, .42), (-.5, 3.2, .36)))):
        s = fresh(700, 700, 7.4); kit = Kit(seed); o = (-3.2 * sx, 3.2 * sy); e = .45
        turn = [(o[0] + sx * (e + .9 - .9 * math.cos(q)), o[1] - sy * (e + .9 - .9 * math.sin(q))) for q in [i / 8 * math.pi / 2 for i in range(9)]]
        path = [(o[0] + sx * e, o[1] - sy * 6.1), turn[0]] + turn + [(o[0] + sx * 6.3, o[1] - sy * e)]
        kit.vine(path, .52, .30, lambda t: max(0, 1 - abs(t - .5) * 1.75) ** .7)
        for x, y, q in dots: kit.daisy(o[0] + x, o[1] + y, q)
        shoot(s, name, (460, 460))

if ONLY in (None, 'tunnel'):
    # 38 wide and 54 high in the game: the mouth is on the right.
    s = fresh(760, 1080, 3.8, 96); random.seed(6)
    stones = [paint(c, .85) for c in ('#b3a58e', '#a09279', '#c4b69e', '#918470')]; hollow = paint('#120d08', 1.)
    def block(x, y, w, h, turn, mat, z=.55):
        bpy.ops.mesh.primitive_cube_add(size=1, location=(x, y, z)); o = bpy.context.object; o.scale = (w, h, .7); o.rotation_euler[2] = turn; o.data.materials.append(mat)
        b = o.modifiers.new('b', 'BEVEL'); b.width = .07; b.segments = 4; t = bpy.data.textures.new('n', 'CLOUDS'); t.noise_scale = .35
        q = o.modifiers.new('q', 'SUBSURF'); q.subdivision_type = 'SIMPLE'; q.levels = q.render_levels = 4; d = o.modifiers.new('d', 'DISPLACE'); d.texture = t; d.strength = .06; bpy.ops.object.shade_smooth()
    n = 7
    for k in range(n):  # the ring of stones round the mouth, bowed a little towards the track
        u = (k + .5) / n * 2 - 1; block(1.02 + .40 * (1 - u * u) ** .5, u * 2.12, .72, .60, -u * .34, stones[(k * 3) % 4], .62 + .22 * (1 - u * u))
    greens = [paint(c, .9) for c in ('#8fbb48', '#7dab3e', '#a6cb58', '#6b9835', '#bcdb74')]
    V, F = [], []; nu, nv = 40, 60  # the mound under the moss
    hill = lambda x, y: 1.15 * max(0, 1 - ((x + .1) / 1.55) ** 4 - (abs(y) / 2.42) ** 5) ** .5
    for i in range(nu + 1):
        for j in range(nv + 1): x, y = -1.68 + 2.75 * i / nu, -2.45 + 4.9 * j / nv; V.append((x, y, hill(x, y) - .02))
    for i in range(nu):
        for j in range(nv):
            q = i * (nv + 1) + j; f = (q, q + nv + 1, q + nv + 2, q + 1)
            if sum(hill(*V[a][:2]) for a in f) > .1: F.append(f)
    mesh(V, F, [greens[3]])
    tufts = []
    for g in greens:
        V, F = [], []
        for _ in range(26):  # a tuft of moss: a handful of short blades
            a, t = random.uniform(0, 6.283), random.uniform(.1, .9); L, w = random.uniform(.10, .17), .016; dx, dy, dz = math.cos(a) * math.sin(t), math.sin(a) * math.sin(t), math.cos(t); b = len(V)
            V += [(-math.sin(a) * w, math.cos(a) * w, 0), (math.sin(a) * w, -math.cos(a) * w, 0), (dx * L * .6 + math.sin(a) * w, dy * L * .6 - math.cos(a) * w, dz * L * .7), (dx * L, dy * L, dz * L * .85), (dx * L * .6 - math.sin(a) * w, dy * L * .6 + math.cos(a) * w, dz * L * .7)]; F.append((b, b + 1, b + 2, b + 3, b + 4))
        o = mesh(V, F, [g]); o.hide_render = True; tufts.append(o)
    for _ in range(3600):
        x, y = random.uniform(-1.66, 1.05), random.uniform(-2.42, 2.42); h = hill(x, y)
        if h < .12: continue
        lump = .5 + .5 * math.sin(x * 3.1 + 1) * math.sin(y * 2.7); o = tufts[min(4, max(0, int(lump * 5 + random.uniform(-1.2, 1.2))))].copy(); o.hide_render = False; bpy.context.scene.collection.objects.link(o)
        o.location = (x, y, h - .02 + .16 * lump); o.scale = (random.uniform(.8, 1.25),) * 3; o.rotation_euler[2] = random.uniform(0, 6.28)
    kit = Kit(5)
    for x, y, a, q in ((-.9, -1.7, 2.6, .36), (-.4, -2.0, .4, .32), (.5, 2.05, 1.2, .3), (-1.2, .9, 2.2, .3)): kit.leaf(x, y, a, q, 1.25)
    kit.daisy(-.55, 1.45, .26, 1.35)
    shoot(s, 'tunnel', (228, 324), 88)
