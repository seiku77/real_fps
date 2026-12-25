"""Packs scanned surfaces and stones (Poly Haven, CC0) for the battlefields. usage: scan.py <folder of downloads> ; writes assets/scan
<name>_c.jpg colour, <name>_n.jpg normal x, normal y, height; sets for props also get <name>_o.jpg (roughness in green)."""
import sys, os
import numpy as np
from PIL import Image
S, OUT = sys.argv[1], os.path.join(os.path.dirname(__file__), '..', 'assets', 'scan'); os.makedirs(OUT, exist_ok=True)
rd = lambda n, m, k='RGB': np.asarray(Image.open(f'{S}/{n}_{m}.jpg').convert(k)).astype(np.float32)
def save(a, n, q=88): Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).save(f'{OUT}/{n}.jpg', quality=q, subsampling=0, optimize=True)
for n, k in {'damp_beach_sand': 'sand', 'coast_sand_02': 'dune', 'ganges_river_pebbles': 'shingle', 'leafy_grass': 'turf', 'brown_mud_dry': 'soil', 'brown_mud': 'ash', 'dark_rock_02': 'basalt', 'burned_ground_01': 'burnt'}.items():
    h = rd(n, 'disp', 'L'); lo, hi = np.percentile(h, [.5, 99.5]); h = (h - lo) / max(hi - lo, 1) * 255; m = rd(n, 'nor_gl'); m[..., 2] = h; save(rd(n, 'diff'), k + '_c', 84); save(m, k + '_n', 86)
for n, k, turn in [('concrete_layers_02', 'conc', 0), ('hessian_230', 'burlap', 0), ('wood_planks_grey', 'plank', 1)]:
    c, m, r = rd(n, 'diff'), rd(n, 'nor_gl'), rd(n, 'rough', 'L')
    if turn: c, m, r = np.rot90(c), np.rot90(m).copy(), np.rot90(r); x, y = m[..., 0].copy(), m[..., 1].copy(); m[..., 0] = 255 - y; m[..., 1] = x  # the grain runs along u
    save(c, k + '_c', 86); save(m, k + '_n', 86); save(np.dstack([np.full_like(r, 255), r, np.zeros_like(r)]), k + '_o', 80)
for f in sorted(os.listdir(OUT)): print(f, os.path.getsize(f'{OUT}/{f}') // 1000, 'KB')
