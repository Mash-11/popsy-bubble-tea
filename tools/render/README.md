# Popsy can renders

Photoreal Popsy cans made in Blender (Cycles), used by the hero, menu, drink sheet and cart.

## Switch back to the live 3D can

- Whole site: set `CAN_STYLE_DEFAULT = '3d'` in `src/config.js` and push.
- Just to compare: open the site with `?cans=3d` (or `?cans=photo`).
- Everything before the renders: commit `b31340c`.

## Re-render

```sh
uv venv -p 3.11 .bpy && VIRTUAL_ENV=.bpy uv pip install bpy
# textures live in tools/render/tex
.bpy/bin/python tools/render/popsy_can.py stills --tex tools/render/tex --out /tmp/cans --samples 64
python3 tools/render/export_webp.py /tmp/cans public/assets/cans/v3   # new folder per set, then bump CAN_SET in src/config.js
.bpy/bin/python tools/render/popsy_can.py mockup --tex tools/render/tex --out /tmp/mock --scene row   # also: scatter, lineup
```

Flavour colours live in `FLAVOURS` in `popsy_can.py` and match `shared/store.js`.
