"""Classic Paper's paper.

    python3 docs/art/paper.py RELIEF assets/classic     # numpy, opencv-python-headless, pillow

RELIEF is Untangle's public/art/classic/paper.webp: which way handmade paper faces at each point.
paper.webp   that paper lit from the top left, nearly white, with a few fibers. artwork.js multiplies it over
             any color to turn it into card. Repeats without a seam
"""
import cv2, math, sys, numpy as np
from PIL import Image

SRC, OUT = sys.argv[1:3]
N = 512; rng = np.random.default_rng(7)
n = np.asarray(Image.open(SRC).convert('RGB').resize((N, N), Image.LANCZOS)).astype(np.float32) / 127.5 - 1
light = n[..., 0] * -.50 + n[..., 1] * .62 + n[..., 2] * .6; light -= light.mean()
fibers = np.zeros((N * 3, N * 3), np.float32)
for _ in range(210):
    x, y = rng.uniform(0, N, 2); a = rng.uniform(0, 6.28); bend = rng.normal(0, .2); p = []
    for _ in range(9): p.append((x, y)); x += math.cos(a) * 3.4; y += math.sin(a) * 3.4; a += bend
    v = float(rng.choice([-1, 1]) * rng.uniform(.3, 1))
    for ox in range(3):
        for oy in range(3): cv2.polylines(fibers, [np.int32([[(px + ox * N) * 16, (py + oy * N) * 16] for px, py in p])], False, v, 1, cv2.LINE_AA, 4)
light = light - cv2.GaussianBlur(np.tile(light, (3, 3)), (0, 0), 9)[N:2 * N, N:2 * N] * .8  # keep the fine grain, not the bumps
v = 246 + light / light.std() * 3.4 + 7 * cv2.GaussianBlur(fibers, (0, 0), .7)[N:2 * N, N:2 * N]
Image.fromarray(np.clip(np.stack([v + 2, v, v - 4], 2), 0, 255).astype(np.uint8)).save(f'{OUT}/paper.webp', quality=72, method=6)
