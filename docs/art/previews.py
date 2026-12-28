"""The pictures of each theme in Settings, cut from pictures of the game itself.

    python3 docs/art/previews.py SHOTS assets/previews     # pillow

SHOTS holds LOOK-light.png and LOOK-dark.png for every theme: scene 1 before the first tap, on a 402 by 874 phone, at two pixels per point.
Make them again whenever a theme's artwork changes.
"""
import glob, os, sys
from PIL import Image

SHOTS, OUT = sys.argv[1:3]
os.makedirs(OUT, exist_ok=True)
for f in sorted(glob.glob(f'{SHOTS}/*.png')):
    Image.open(f).convert('RGB').crop((284, 1238, 796, 1490)).resize((402, 198), Image.LANCZOS).save(f'{OUT}/{os.path.basename(f)[:-4]}.webp', quality=82, method=6)
