"""Syrup drip mask for the can renders: python3 make_drips.py tools/render/tex/drips.png"""
import math
import random
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter
W = Hh = 2048
rs = np.random.RandomState(3)
def fbm(gx, gy, octaves=5):
    out = np.zeros((Hh, W), np.float32); amp = 1; tot = 0
    for o in range(octaves):
        g = rs.rand(gy * 2**o, gx * 2**o).astype(np.float32)
        im = Image.fromarray((g * 255).astype(np.uint8))
        # wrap horizontally: pad with first column before resizing
        arr = np.asarray(im.resize((W, Hh), Image.BICUBIC)).astype(np.float32) / 255
        out += arr * amp; tot += amp; amp *= 0.5
    return out / tot
y = np.linspace(0, 1, Hh)[:, None]
n = fbm(14, 8, 6)
band = np.exp(-((y - 0.24) / 0.17) ** 2)          # syrup smeared in the top third
n2 = fbm(30, 20, 4)
blot = np.clip((n * band - 0.22) * 8, 0, 1) * np.clip((n2 - 0.36) * 5, 0, 1)
img = Image.fromarray((blot * 255).astype(np.uint8))
d = ImageDraw.Draw(img)
rnd = random.Random(11)
for _ in range(34):
    x = rnd.random() * W
    y0 = rnd.uniform(0.15, 0.32) * Hh
    length = rnd.uniform(0.12, 0.7) * Hh
    w = rnd.choice([10, 14, 18, 24, 32])
    ph = rnd.random() * 6.28; f = rnd.uniform(1.2, 3); a = rnd.uniform(25, 70); f2 = rnd.uniform(6, 11); a2 = rnd.uniform(4, 10)
    steps = int(length / 4)
    for i in range(steps):
        t = i / steps
        xx = x + math.sin(t * f + ph) * a + math.sin(t * f2 * 3 + ph * 3) * a2
        ww = w * (1 - 0.35 * t) * (0.75 + 0.3 * math.sin(t * 9 + ph * 2))
        for off in (-W, 0, W):
            d.ellipse((xx - ww + off, y0 + i * 4 - 4, xx + ww + off, y0 + i * 4 + 4), fill=230)
    xx = x + math.sin(f + ph) * a + math.sin(f2 * 3 + ph * 3) * a2
    for off in (-W, 0, W):
        d.ellipse((xx - w + off, y0 + length - w, xx + w + off, y0 + length + w * 1.2), fill=230)
img = img.filter(ImageFilter.GaussianBlur(3))
img.save(sys.argv[1] if len(sys.argv) > 1 else 'drips.png')
