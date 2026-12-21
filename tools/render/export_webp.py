"""Turn the Blender PNG renders into the site's webp assets.

  python3 tools/render/export_webp.py /tmp/cans public/assets/cans
"""
import pathlib
import sys

from PIL import Image

src, dst = map(pathlib.Path, sys.argv[1:3])
for size, w, q in (('lg', 840, 80), ('sm', 360, 82)):
    (dst / size).mkdir(parents=True, exist_ok=True)
    for png in sorted(src.glob('*.png')):
        im = Image.open(png).convert('RGBA')
        if im.width != w:
            im = im.resize((w, round(im.height * w / im.width)), Image.LANCZOS)
        out = dst / size / f'{png.stem}.webp'
        im.save(out, 'WEBP', quality=q, method=6)
        print(out, out.stat().st_size // 1024, 'KB')
