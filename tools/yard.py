"""Packs scanned surfaces (Poly Haven, CC0) for the factory. usage: yard.py <folder of downloads: name_diff/nor/rough/ao/disp.jpg> [names] ; writes assets/yard
walls:  <k>_c colour, <k>_n normal x, normal y, height, <k>_o AO, roughness, spare
metal:  _c rust, _o AO, roughness, how early a spot rusts (even histogram: a threshold t leaves a share t of the surface rusty)
ground: g_<k>_c, g_<k>_n layers for a texture array
The light maps were baked with the older pictures, so every surface keeps their mean brightness."""
import sys, os
import numpy as np
from concurrent.futures import ProcessPoolExecutor
from PIL import Image
from scipy.ndimage import gaussian_filter as G, distance_transform_edt as edt
S = sys.argv[1]; R = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets'); OUT = f'{R}/yard'; os.makedirs(OUT, exist_ok=True); N = 2048
def rd(n, m, k='RGB'): return np.asarray(Image.open(f'{S}/{n}_{m}.jpg').convert(k).resize((N, N), Image.LANCZOS), np.float32) / 255
lin = lambda c: np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4); srgb = lambda c: np.where(c <= .0031308, c * 12.92, 1.055 * np.clip(c, 1e-6, None) ** (1 / 2.4) - .055)
Y = np.array([.2126, .7152, .0722], np.float32); W = lambda a, s: G(a, (s, s, 0) if a.ndim == 3 else s, mode='wrap')
def old(n): return lin(np.asarray(Image.open(f'{R}/tex/{n}_c.jpg').convert('RGB').resize((256, 256), Image.BOX), np.float32) / 255).mean((0, 1))
def save(a, n, q): Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)).save(f'{OUT}/{n}.jpg', quality=q, subsampling=0 if n.endswith('_n') else 2, optimize=True)
def height(n): h = rd(n, 'disp', 'L'); a, b = np.percentile(h, [1, 99]); return np.clip((h - a) / max(b - a, 1e-3), 0, 1)
def even(c, s, k):
    """takes large blotches out so that a repeat does not show"""
    m = c @ Y; f = W(m, s); return c * ((f.mean() / np.maximum(f, 1e-3)) ** k)[..., None]
def match(c, ref, hue, sat=1, gain=1):
    """same mean brightness as the older picture, hue: 0 its own colour .. 1 the older one"""
    l = (c @ Y)[..., None]; c = l + (c - l) * sat; m = c.mean((0, 1)); t = m * (ref @ Y) / (m @ Y); t = t * (1 - hue) + ref * hue; return c * (t / m) * gain
def wall(k, n, ref, hue=.3, sat=1, gain=1, flat=.5):
    c = match(even(lin(rd(n, 'diff')), 180, flat), old(ref), hue, sat, gain); m = rd(n, 'nor'); m[..., 2] = height(n); ao = rd(n, 'ao', 'L') if os.path.exists(f'{S}/{n}_ao.jpg') else np.ones((N, N), np.float32)
    save(srgb(c), k + '_c', 84); save(m, k + '_n', 86); save(np.dstack([ao, rd(n, 'rough', 'L'), m[..., 2]]), k + '_o', 82)
def metal():
    c = lin(rd('rusty_metal_04', 'diff')); red = c[..., 0] / (c.sum(-1) + 1e-3); a = W(red, 1.0); lo, hi = np.percentile(a, [8, 92]); m = a > (lo + hi) / 2
    t = np.pad(m, 200, 'wrap'); cut = lambda q: np.minimum(edt(q)[200:-200, 200:-200], 200); d = cut(t) - cut(~t) # inside rust: positive
    v = d + W(a, 14) * 160 + (a - lo) / (hi - lo) * 5; q = np.argsort(np.argsort(v[::4, ::4].ravel())); s = np.sort(v[::4, ::4].ravel()); early = np.interp(v, s, np.linspace(0, 1, len(s))) # rank: 1 rusts first
    r = lin(rd('rusty_metal_05', 'diff')); e = lin(rd('rust_coarse_01', 'diff')); rr = r[..., 0] / (r.sum(-1) + 1e-3); k = np.clip((W(rr, 3) - .47) / .09, 0, 1)[..., None]; rust = r * k + e * (r @ Y).mean() / (e @ Y).mean() * (1 - k); rust = even(rust, 220, .6); rust = rust * (.040 / (rust @ Y).mean()) * .9
    n = rd('rusty_metal_04', 'nor'); n2 = rd('rusty_metal_05', 'nor'); n[..., :2] = np.clip(n[..., :2] + (n2[..., :2] - .5) * .5, 0, 1); n[..., 2] = height('rusty_metal_04')
    save(srgb(rust), 'metal_c', 84); save(n, 'metal_n', 86); save(np.dstack([rd('rusty_metal_04', 'ao', 'L') if os.path.exists(f'{S}/rusty_metal_04_ao.jpg') else np.ones((N, N)), rd('rusty_metal_05', 'rough', 'L'), early]), 'metal_o', 88)
def ground(k, n, ref, hue=.3, sat=1, gain=1, flat=.7, crack=False):
    c = match(even(lin(rd(n, 'diff')), 160, flat), old(ref), hue, sat, gain); m = rd(n, 'nor'); m[..., 2] = height(n)
    if crack: # the drawn cracks of the older picture
        o = lin(np.asarray(Image.open(f'{R}/tex/asphalt_c.jpg').convert('RGB').resize((N, N), Image.LANCZOS), np.float32) / 255) @ Y; q = np.clip((.62 - o / W(o, 14)) / .3, 0, 1); q = np.clip(W(q, 1.2) * 1.6, 0, 1) * np.clip((W(q, 6) - .05) / .08, 0, 1); c = c * (1 - .8 * q[..., None]); m[..., 2] *= 1 - q; gy, gx = np.gradient(W(q, 1.5)); m[..., 0] += gx * 1.6; m[..., 1] -= gy * 1.6
    save(srgb(c), f'g_{k}_c', 82); save(m, f'g_{k}_n', 84)
def litter():
    c = np.asarray(Image.open(f'{R}/tex/dirt_c.jpg'), np.float32) / 255; m = (np.asarray(Image.open(f'{R}/tex/dirt_n.jpg').convert('RGB'), np.float32) / 255).copy(); l = c @ Y; m[..., 2] = np.clip(.5 + (l - W(l, 12)) * 3, 0, 1); save(c, 'g_litter_c', 84); save(m, 'g_litter_n', 84)
JOBS = dict(metal=(metal,), brick=(wall, 'brick', 'red_brick', 'brick', .35, .86), conc=(wall, 'conc', 'dirty_concrete', 'conc', .1, .9, 1, .75), conc2=(wall, 'conc2', 'concrete_layers_02', 'conc', .15, 1, 1, .6), wood=(wall, 'wood', 'wood_planks', 'wood', .45, .8), fabric=(wall, 'fabric', 'hessian_230', 'fabric', .5, .8),
    dirt=(ground, 'dirt', 'dirt', 'dirt', .5), gravel=(ground, 'gravel', 'rocky_trail', 'dirt', .35, .75, 1.35), asphalt=(ground, 'asphalt', 'worn_asphalt', 'asphalt', .75, .7, 1.05, .7, True), slab=(ground, 'slab', 'damaged_concrete_floor', 'floor', .75, .8, 1, .45), litter=(litter,))
def run(k): f, *a = JOBS[k]; f(*a)
if __name__ == '__main__':
    with ProcessPoolExecutor(5) as p: list(p.map(run, sys.argv[2:] or JOBS))
    for f in sorted(os.listdir(OUT)): print(f, os.path.getsize(f'{OUT}/{f}') // 1000, 'KB')
