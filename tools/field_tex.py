"""Textures of the sniper valley. usage: field_tex.py <aframe-enviropacks/asset dir> <assets>
sky2.jpg: the same sky with the trees, houses and wires of the original panorama painted out. tex/grass_*, tex/rock_*: meadow and rock."""
import sys, numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter as Gf, maximum_filter
SRC, OUT = sys.argv[1:3]; rd = lambda p, n: np.asarray(Image.open(f'{SRC}/{p}').convert('RGB').resize((n, n), Image.LANCZOS), np.float32) / 255
def st(a, lo, hi): t = np.clip((a - lo) / (hi - lo), 0, 1); return t * t * (3 - 2 * t)
sv = lambda a, p, q: Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)).save(f'{OUT}/{p}', quality=q)
Q = lambda a, b, s: np.asarray(Image.fromarray(noise((288, 1024), (a / 4, b / 4), s)).resize((4096, 1152), Image.BICUBIC))
def noise(shape, s, seed): q = Gf(np.random.default_rng(seed).standard_normal(shape).astype(np.float32), s, mode=('nearest', 'wrap')); return q / q.std()
# ---- sky
a = np.asarray(Image.open(f'{OUT}/sky.jpg').convert('RGB').resize((4096, 1152), Image.LANCZOS), np.float32) / 255; H, W = a.shape[:2]; l = a.mean(-1)
x = np.arange(W) / W; open_ = st(x, .425, .47) * (1 - st(x, .625, .67)); wire = maximum_filter(l, 13) - l > .035; wire[:int(H * .12)] = False; wire[:, int(W * .46):int(W * .97)] = False; wire = maximum_filter(wire, 7)  # above the trees the photograph is used as it is
yy = np.arange(H)[:, None]; top = H * (.40 + .30 * open_); m = st(yy, top[None], top[None] + 90); m = np.maximum(m, Gf(wire.astype(np.float32), 1.5) * 1.6).clip(0, 1); q4 = lambda v: v.reshape(H // 4, 4, W // 4, 4, -1).mean((1, 3)); good = q4((m < .01).astype(np.float32)); A4 = q4(a * (m < .01)[..., None]); f = np.zeros_like(A4); left = np.ones_like(good)
for s in (3, 9, 24, 50, 100):  # fill from the nearest clean sky, widening the search
    w = Gf(good, (s, s, 0), mode=('nearest', 'wrap', 'nearest')); c = Gf(A4, (s, s, 0), mode=('nearest', 'wrap', 'nearest')); k = st(w, .02, .25) * left; f += c / (w + 1e-4) * k; left = left - k
f = f + left * (f.sum((0, 1)) / (1 - left).sum()); f = Gf(f, (4, 14, 0), mode=('nearest', 'wrap', 'nearest')); f = np.stack([np.asarray(Image.fromarray(f[..., i]).resize((W, H), Image.BICUBIC)) for i in range(3)], -1); hz = np.array((.70, .79, .87), np.float32); e = st(yy[..., None] / H, .45, .88); f = f * (1 - e * .8) + hz * e * .8
cl = np.clip(noise((H, W), (5, 46), 4) * .5 + Q(16, 120, 5) * .8 + noise((H, W), (2.2, 18), 6) * .22 - .75, 0, 1.6) * st(yy / H, .30, .52) * (1 - st(yy / H, .74, .88)) * (1 - st(np.abs(np.arange(W)[None] / W - .6), .16, .05)); o = a * (1 - m[..., None]) + f * m[..., None]; o = o + (np.array((.93, .95, .97), np.float32) - o) * (cl * .34)[..., None]; sv(o, 'sky2.jpg', 88)
# ---- meadow and rock, calmer and drier than the photographs
g = rd('aerial_grass_rock_2k_jpg/aerial_grass_rock_diff_2k.jpg', 1024); L = g.mean(-1, keepdims=True); w = Gf(L, (90, 90, 0), mode='wrap'); g = g * (L.mean() / w) ** .7; L = g.mean(-1, keepdims=True); g = L + (g - L) * .62; sv(g * (1.02, .98, 1.12), 'tex/grass_c.jpg', 82); sv(rd('aerial_grass_rock_2k_jpg/aerial_grass_rock_nor_2k.jpg', 1024), 'tex/grass_n.jpg', 80)
g = rd('mossy_rock_2k_jpg/mossy_rock_diff_2k.jpg', 1024); L = g.mean(-1, keepdims=True); sv((L + (g - L) * .55) * (1.05, 1, .98), 'tex/rock_c.jpg', 82); sv(rd('mossy_rock_2k_jpg/mossy_rock_nor_2k.jpg', 1024), 'tex/rock_n.jpg', 80); sv(np.stack([rd('mossy_rock_2k_jpg/mossy_rock_ao_2k.jpg', 1024)[..., 0], rd('mossy_rock_2k_jpg/mossy_rock_rough_2k.jpg', 1024)[..., 0], np.zeros((1024, 1024))], -1), 'tex/rock_o.jpg', 80)
