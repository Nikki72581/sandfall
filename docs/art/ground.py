"""Garden's turf and wood. Every picture repeats without a seam.

    python3 docs/art/ground.py WALNUT MAPLE assets/garden     # numpy, opencv-python-headless, pillow

WALNUT and MAPLE are Untangle's boards (public/art/cabin).

turf.webp    short grass from above
oak.webp     the frames and the sleepers. The grain runs across
plank.webp   the sidings, pale
"""
import cv2, math, sys, numpy as np
from PIL import Image

WALNUT, MAPLE, OUT = sys.argv[1:4]
N = 512
rng = np.random.default_rng(4)
def band(lo, hi):
    f = np.fft.fft2(rng.normal(size=(N, N))); r = np.hypot(np.fft.fftfreq(N)[None], np.fft.fftfreq(N)[:, None])
    g = np.fft.ifft2(f * np.exp(-(r * lo) ** 2) * (1 - np.exp(-(r * hi) ** 2))).real
    return (g / g.std()).astype(np.float32)
patches = band(26, 90)
grass = np.zeros((N, N, 3), np.float32); grass[:] = (104, 146, 58)
big = np.tile(grass, (3, 3, 1)).copy()
order = rng.permutation(30000)
for n in range(30000):  # blades, the later ones on top and lighter
    x, y = rng.uniform(0, N, 2); a = rng.normal(-1.57, .75); L = rng.uniform(5, 11); lean = rng.normal(0, .5)
    k = n / 30000 * .75 + .10 * patches[int(y) % N, int(x) % N] + rng.normal(0, .12)
    c = np.array((112, 156, 62)) + (np.array((178, 211, 108)) - np.array((112, 156, 62))) * np.clip(k, 0, 1)
    p = [(x + math.cos(a + lean * t) * L * t, y + math.sin(a + lean * t) * L * t) for t in (0, .5, 1)]
    for ox in (0, N, 2 * N):
        for oy in (0, N, 2 * N):
            if N - 14 < x + ox < 2 * N + 14 and N - 14 < y + oy < 2 * N + 14: cv2.polylines(big, [np.int32([[(px + ox) * 16, (py + oy) * 16] for px, py in p])], False, c.tolist(), 1, cv2.LINE_AA, 4)
g = big[N:2 * N, N:2 * N]; soft = cv2.GaussianBlur(np.tile(g, (3, 3, 1)), (0, 0), 1.0)[N:2 * N, N:2 * N]
g = soft * .55 + g * .45; g = g.mean((0, 1)) + (g - g.mean((0, 1))) * .8
Image.fromarray(np.clip(g, 0, 255).astype(np.uint8)).save(f'{OUT}/turf.webp', quality=74, method=6)
for name, src, tint, keep, size in (('oak', WALNUT, (146, 104, 68), .85, 512), ('plank', MAPLE, (226, 204, 168), .55, 512)):
    a = np.asarray(Image.open(src).convert('RGB').resize((size, size), Image.LANCZOS)).astype(np.float32); m = a.mean((0, 1)); a = np.array(tint, np.float32) * (1 + (a / m - 1) * keep)
    Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).save(f'{OUT}/{name}.webp', quality=78, method=6)
