"""Builds the PBR texture sets in assets/tex from CC0 photo sources + procedural detail.
usage: textures.py <aframe-enviropacks/asset dir> <fitout.py out dir> <out dir> [material ...]
Per material: *_c.jpg albedo, *_n.jpg normal (GL), *_o.jpg packed (R=AO G=roughness B=tint mask)"""
import sys, os
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter as G, distance_transform_edt as edt
from concurrent.futures import ProcessPoolExecutor
SRC, FO, OUT = sys.argv[1:4]; ONLY = sys.argv[4:]
os.makedirs(OUT, exist_ok=True)
def rd(p, n, gray=False):
    im = Image.open(f'{SRC}/{p}').convert('L' if gray else 'RGB').resize((n, n), Image.LANCZOS)
    return np.asarray(im, np.float32) / 255
def blur(a, s): return G(a, (s, s, 0) if a.ndim == 3 else s, mode='wrap')
def norm(a): a = a - a.min(); return a / a.max()
def st(a, lo, hi): t = np.clip((a - lo) / (hi - lo), 0, 1); return t * t * (3 - 2 * t)
def fbm(n, beta=1.8, seed=0, lo=1, aniso=(1, 1)):
    r = np.random.default_rng(seed)
    fy, fx = np.meshgrid(np.fft.fftfreq(n) * n * aniso[1], np.fft.rfftfreq(n) * n * aniso[0], indexing='ij')
    k = np.hypot(fx, fy); k[0, 0] = 1
    s = np.fft.rfft2(r.standard_normal((n, n))) * np.where(k < lo, 0, k ** -beta)
    a = np.fft.irfft2(s, (n, n)); a = (a - a.mean()) / a.std()
    return a.astype(np.float32)
def h2n(h, k):
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * k; dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * k
    v = np.stack([-dx, dy, np.ones_like(h)], -1); return v / np.linalg.norm(v, axis=-1, keepdims=True)
def n2(*ns):
    a = ns[0].copy()
    for b in ns[1:]: a = np.stack([a[..., 0] + b[..., 0], a[..., 1] + b[..., 1], a[..., 2] * b[..., 2]], -1)
    return a / np.linalg.norm(a, axis=-1, keepdims=True)
def dn(p, n): v = rd(p, n) * 2 - 1; return v / np.linalg.norm(v, axis=-1, keepdims=True)
def ao(h, s=6, k=3): return np.clip(1 - k * np.clip(blur(h, s) - h, 0, 1), 0.25, 1)
def save(name, c, nrm, a, r, t=None, q=82):
    Image.fromarray((np.clip(c, 0, 1) * 255).astype(np.uint8)).save(f'{OUT}/{name}_c.jpg', quality=q)
    Image.fromarray((np.clip(nrm * .5 + .5, 0, 1) * 255).astype(np.uint8)).save(f'{OUT}/{name}_n.jpg', quality=q, subsampling=0)
    t = np.ones_like(r) if t is None else t
    Image.fromarray((np.clip(np.stack([a, r, t], -1), 0, 1) * 255).astype(np.uint8)).save(f'{OUT}/{name}_o.jpg', quality=85, subsampling=0)
def L(c): return c @ np.array([.3, .59, .11], np.float32)
def flat(c, s): return c / (blur(c, s) + 1e-3)
def mix(a, b, m): m = m[..., None] if np.ndim(a) == 3 or np.ndim(b) == 3 or np.ndim(b) == 1 else m; return a * (1 - m) + b * m
C = lambda *v: np.array(v, np.float32)

def dirt():
    n = 2048; d = 'forrest_ground_03'
    D = [x for x in os.listdir(SRC) if x.startswith(d)][0]; f = lambda k: f'{D}/{[x for x in os.listdir(SRC+"/"+D) if k in x.lower()][0]}'
    c = rd(f('diff'), n); g = L(c)[..., None]
    c = (g + (c - g) * .72) * C(.78, .76, .74)
    m = st(fbm(n, 1.7, 3), -.2, 1.4); c = mix(c, c * C(.62, .6, .6), m)
    save('dirt', c, dn(f('nor'), n), np.ones((n, n)), rd(f('rough'), n, True) * .25 + .72 - m * .12)
def rockset(): return 'rock_05_2k_jpg/rock_05_%s_2k.jpg'
def up(name, n, rep, sharp=.6):
    """a 512 px photo tile repeated rep x rep and enlarged to n px, re-sharpened"""
    im = Image.open(f'{FO}/{name}.png').convert('RGB'); m = n // rep; a = np.asarray(im, np.float32) / 255; a = np.pad(a, ((8, 8), (8, 8), (0, 0)), 'wrap')
    k = m / 512; a = np.asarray(Image.fromarray((a * 255).astype(np.uint8)).resize((round(528 * k),) * 2, Image.BICUBIC), np.float32)[round(8 * k):round(8 * k) + m, round(8 * k):round(8 * k) + m] / 255
    a = np.clip(a + (a - blur(a, 1.6)) * sharp, 0, 1); return np.tile(a, (rep, rep, 1))
def nup(name, n, rep, k=1): v = (up(name, n, rep, .3) * 2 - 1) * C(k, k, 1); return v / np.linalg.norm(v, axis=-1, keepdims=True)
def lin(c): return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)
def paths(n, seed, count, L, step=9, w=(1, 3), turn=.5, branch=.012, ss=1):
    """branching cracks drawn as jittered random walks on a torus"""
    from PIL import ImageDraw
    r = np.random.default_rng(seed); im = Image.new('L', (n, n)); d = ImageDraw.Draw(im); st_ = [(r.uniform(0, n, 2), r.uniform(0, 6.28), L * r.uniform(.4, 1), r.uniform(*w)) for _ in range(count)]
    while st_:
        p, a, l, wd = st_.pop(); base = a; k = 0; tot = l
        while l > 0:
            a = base + (a - base) * .55 + r.normal() * turn; q = p + np.array([np.cos(a), np.sin(a)]) * step * r.uniform(.5, 1.5); base += r.normal() * .05; ww = max(1, round(wd * (.35 + .65 * l / tot)))
            for ox in (-n, 0, n):
                for oy in (-n, 0, n):
                    if -50 < p[0] + ox < n + 50 and -50 < p[1] + oy < n + 50: d.line((p[0] + ox, p[1] + oy, q[0] + ox, q[1] + oy), fill=255, width=ww)
            p = q % n; l -= step
            if r.random() < branch and wd > .8: st_.append((p.copy(), base + r.choice((-1, 1)) * r.uniform(.6, 1.5), l * r.uniform(.3, .8), wd * .7))
    return np.asarray(im, np.float32) / 255
def pebbles(n, seed, count, rad):
    """height field of scattered stones: (height, id)"""
    r = np.random.default_rng(seed); H = np.zeros((n, n), np.float32); I = np.zeros((n, n), np.float32)
    for x, y, s in zip(r.uniform(0, n, count), r.uniform(0, n, count), rad[0] + (rad[1] - rad[0]) * r.random(count) ** 3):
        R = int(s * 1.5) + 2; g = np.arange(-R, R + 1); X, Y = np.meshgrid(g - x % 1, g - y % 1); a = r.uniform(0, 3.14); e = r.uniform(.55, 1); u = X * np.cos(a) + Y * np.sin(a); v = (Y * np.cos(a) - X * np.sin(a)) / e
        th = np.arctan2(v, u); q = np.hypot(u, v) / (s * (1 + .10 * np.cos(3 * th + r.uniform(0, 6)) + .06 * np.cos(5 * th + r.uniform(0, 6)))); h = np.sqrt(np.clip(1 - q ** 2.6, 0, 1)) * s
        ix = (g + int(x)) % n; iy = (g + int(y)) % n; w = np.ix_(iy, ix); m = h > H[w]; H[w] = np.where(m, h, H[w]); I[w] = np.where(m, r.random(), I[w])
    return H, I
def asphalt():
    """3 m tile: exposed aggregate in worn binder, cracks, dust in the hollows"""
    n = 2048; R = rockset(); g = L(flat(rd(R % 'diff', n), 60)); G2 = rd('aerial_grass_rock_2k_jpg/aerial_grass_rock_diff_2k.jpg', n); g2 = L(flat(G2, 40))
    ph, pid = pebbles(n, 5, 90000, (1.3, 5.5)); worn = st(fbm(n, 1.7, 6), -1.2, 1.6); stone = st(ph, .6, 2.4) * (.25 + .6 * worn)
    cr = paths(n, 8, 7, 1300, 10, (2, 4.5), .5, .022); cr = np.maximum(cr, paths(n, 18, 12, 240, 7, (1, 2), .7, .015)); wide = blur(cr, 5); cr = np.clip(blur(cr, .8) * 1.3, 0, 1)
    v = .118 * (.75 + .25 * np.clip(g, .4, 1.8)) * (1 + .07 * fbm(n, 1.5, 11)); c = v[..., None] * C(1.02, .985, .93)
    sc = (.13 + .20 * pid ** 1.5)[..., None] * mix(np.broadcast_to(C(1.03, 1, .95), (n, n, 3)), C(.98, .94, .86), st(pid, .4, .9)); c = mix(c, sc, stone * .8)
    dust = np.clip(st(fbm(n, 1.5, 12), -.2, 2.4) * .55 * (1.15 - stone * .5) + wide * 1.0, 0, .9); c = mix(c, C(.255, .225, .185) * (.75 + .25 * np.clip(g2, .4, 1.8))[..., None], dust); c = mix(c, C(.03, .028, .025), cr * .9)
    H = np.minimum(ph, 3) * .16 * (.5 + .5 * worn) + g * .35 - cr * 3 - wide * .8 + fbm(n, .8, 13, 30) * .06; H = H * (1 - dust * .4)
    s = lambda x: np.where(x <= .0031308, x * 12.92, 1.055 * np.clip(x, 1e-6, None) ** (1 / 2.4) - .055)
    save('asphalt', s(np.clip(c, 0, 1)), h2n(H, 1.9), ao(norm(H), 4, 2), .88 - stone * .12 + dust * .08, q=84)
def concrete(name, seed, floor):
    n = 2048; s = 'sandstone_cracks_2k_jpg/sandstone_cracks_%s_2k.jpg'; R = rockset(); y, x = np.mgrid[0:n, 0:n] / n
    a = L(flat(rd(s % 'diff', n), 120)); b = L(flat(rd(R % 'diff', n), 60)); P = up('wall.plaster-white_diff', n, 2, .8); P2 = np.roll(up('wall.plaster-white_diff', n, 1, .5), (311, 700), (0, 1)); pl = P / P.mean((0, 1)); pl2 = P2 / P2.mean((0, 1))
    big = fbm(n, 1.9, seed); st1 = fbm(n, 1.5, seed + 1, 2, (7, .45)) if not floor else fbm(n, 1.6, seed + 1); pits = st(fbm(n, .7, seed + 2, 50), 2.2, 3.0) * st(fbm(n, 1.5, seed + 9), -.4, 1.2)
    c = C(.565, .55, .52) * pl ** .9 * pl2 ** 1.1 * (.86 + .14 * a)[..., None] * (.92 + .08 * b)[..., None] * (1 + .045 * big)[..., None]
    seams = np.zeros((n, n), np.float32); H = -pits * 1.4 + b * .10 + a * .10 + fbm(n, .75, seed + 12, 24) * .05
    if not floor:  # board-marked, formwork panels, tie holes, rain streaks
        brd = np.asarray(up('wall.concrete_diff', n, 1, .4)); brd = L(brd / brd.mean((0, 1))); c = c * (.45 + .55 * np.clip(brd, .6, 1.3))[..., None]
        for q, k in ((x, 2), (y, 4)): e = np.abs((q * k + fbm(n, 1.6, seed + 20) * .0008) % 1 - .5); seams = np.maximum(seams, st(e, .4962, .4990))
        px, py = (x * 2) % 1, (y * 4) % 1; hole = np.zeros((n, n), np.float32)
        for cx in (.15, .85): hole = np.maximum(hole, 1 - st(np.hypot((px - cx) * 2, py - .5), .017, .022))
        H -= hole * 3; drip = np.zeros((n, n), np.float32); src = np.maximum(hole, seams * (y * 4 % 1 > .9) * st(fbm(n, 1.4, seed + 15, 1, (6, .3)), .6, 1.8))
        for k in range(180): src = np.roll(src, 2, 0) * .988; drip = np.maximum(drip, src)
        c = mix(c, c * C(.58, .52, .45), np.clip(blur(drip, 2.2) * .55, 0, 1)); c = mix(c, c * .3, hole); pt = np.random.default_rng(seed).uniform(.92, 1.08, (4, 2))[(y * 4).astype(int), (x * 2).astype(int)]; c = c * pt[..., None]
        streak = st(st1, .5, 2.4); c = mix(c, c * C(.66, .61, .54), streak * .55)
    else:
        cr = paths(n, seed + 6, 5, 1500, 11, (1.5, 3.5), .5, .02); cr = np.maximum(cr, paths(n, seed + 7, 14, 220, 8, (1, 1.6), .7, .02)); wide = blur(cr, 6); seams = np.clip(blur(cr, .7) * 1.3, 0, 1); c = mix(c, c * C(.62, .57, .5), np.clip(wide * 1.6, 0, 1))
        oil = st(fbm(n, 1.9, seed + 3), .7, 2.0); c = mix(c, c * C(.50, .46, .41), oil * .7)
    c = mix(c, c * .38, np.clip(np.maximum(seams, pits * .75), 0, 1)); H = H - seams * 1.6
    save(name, c, n2(dn(s % 'nor', n) * C(.22, .22, 1), nup('wall.plaster-white_nor', n, 2, .9), h2n(H, 2.0)), ao(norm(H), 4, 1.4), np.clip(.80 + .08 * norm(big) - (.30 * oil if floor else 0), .3, 1), q=84)
def brick():
    """2 m tile from a 1 m photo tile; every brick gets its own shade so the repeat is not visible"""
    from scipy.ndimage import label
    n = 2048; c = up('wall.brick-red_diff', n, 2, .9); arm = up('wall.brick-red_arm', n, 2, .3); N = nup('wall.brick-red_nor', n, 2, 1.25); R = rockset(); g = L(flat(rd(R % 'diff', n), 30)); r = np.random.default_rng(4)
    sat = c[..., 0] - c[..., 2]; face = st(blur(arm[..., 0], 2.0) + (blur(sat, 2) - .2) * .5, .72, .86); lab, k = label(blur(face, 1.5) > .62); f = r.random((k + 1, 3)); f[0] = .5; q = blur(f[lab].astype(np.float32), 1.2)
    gl = L(c)[..., None]; c = gl + (c - gl) * .74; c = c * (1 + (.44 * (q[..., :1] - .5)) * face[..., None]); c = mix(c, c * C(.62, .58, .62), st(q[..., 1], .80, .9) * face); c = mix(c, c * C(1.10, 1.02, .90), st(q[..., 2], .7, .95) * face)
    c = c * (.84 + .16 * np.clip(g, .3, 1.9))[..., None] * C(.80, .75, .76); eff = st(fbm(n, 1.7, 25), .7, 2.4) * .42 * (.5 + .5 * g); c = mix(c, C(.60, .575, .54), np.clip(eff, 0, 1)); soot = st(fbm(n, 1.5, 26), .3, 2.6) * .22; c = c * (1 - soot * .55)[..., None]
    H = blur(arm[..., 0], 1) + g * .10 + fbm(n, .8, 27, 30) * .03; save('brick', c, n2(N, h2n(H, 1.2)), np.clip(arm[..., 0] * .75 + .28, .2, 1), np.clip(arm[..., 1] * .4 + .56, 0, 1), q=84)
def metal(name, seed, rust, corr=0):
    n = 1024 if not corr else 1024; R = rockset(); g = L(flat(rd(R % 'diff', n), 40)); g2 = L(flat(rd(R % 'diff', 2048)[:n, :n], 30))
    a = fbm(n, 1.45, seed) * .75 + (g - 1) * 1.6 + fbm(n, 1.5, seed + 1, 2, (.5, 4)) * .45
    m = st(a, rust, rust + .35); edge = st(a, rust - .5, rust) - m
    rc = mix(np.broadcast_to(C(.19, .085, .045), (n, n, 3)), C(.40, .19, .08), st(fbm(n, 1.0, seed + 3) + (g2 - 1) * 2, -1, 1.6))
    rc = rc * (.6 + .4 * np.clip(g, .4, 1.7))[..., None]
    p = .80 * (1 + .035 * fbm(n, 1.6, seed + 4)) * (1 - .10 * edge); sc = np.zeros((n, n), np.float32)
    streak = st(fbm(n, 1.5, seed + 6, 1, (.35, 7)), .3, 2) * .30
    c = p[..., None] * C(1, 1, 1); c = mix(c, C(.46, .33, .23), np.clip(streak + edge * .35, 0, 1)); c = mix(c, rc, m)
    H = -m * .35 + g * m * .4 + blur(m, 2) * -.1; N = h2n(H, 3.5)
    A = np.ones((n, n), np.float32)
    if corr:
        x = np.mgrid[0:n, 0:n][1] / n * corr * 2 * np.pi; N = n2(np.stack([np.sin(x) * .75, 0 * x, np.ones_like(x)], -1) / 1.25, N); A = .72 + .28 * np.cos(x)
        c = c * (.86 + .14 * np.cos(x))[..., None]
    save(name, c, N, A, .42 + .1 * norm(g) + .42 * m + .1 * streak, 1 - np.clip(m + streak * .6, 0, 1))
def planks():
    n = 2048; d = 'brown_planks_04_2k_jpg/brown_planks_04_%s_2k.jpg'; c = rd(d % 'diff', n); g = L(c)[..., None]; y = np.mgrid[0:n, 0:n][0] / n; big = fbm(n, 1.8, 31)
    c = (g + (c - g) * .80) * C(1.02, .95, .86); c = c * (1 + .10 * big)[..., None]; c = mix(c, c * C(.60, .54, .48), st(fbm(n, 1.6, 32, 1, (.35, 3)), .4, 2.2) * .7)
    save('wood', c, dn(d % 'nor', n), rd(d % 'ao', n, True), np.clip(rd(d % 'rough', n, True) * .5 + .45, 0, 1))
def sleeve():
    """34 cm tile of camouflage ripstop for the first-person jacket"""
    n = 1024; y, x = np.mgrid[0:n, 0:n]; r = np.random.default_rng(2); lin_ = up('fabric.linen_diff', n, 2, 1); wv = L(lin_ / lin_.mean((0, 1))); s = lambda q: np.where(q <= .0031308, q * 12.92, 1.055 * np.clip(q, 1e-6, None) ** (1 / 2.4) - .055)
    f = lambda sd, lo=2: fbm(n, 1.75, sd, lo, (1, 1.7)) + .10 * fbm(n, 1.0, sd + 50, 20)
    c = np.broadcast_to(C(.150, .128, .082), (n, n, 3)).copy(); e = .05
    for sd, col, th in ((1, C(.205, .175, .118), .35), (2, C(.082, .088, .050), .30), (3, C(.105, .112, .066), .75), (4, C(.058, .040, .026), 1.15), (5, C(.27, .235, .165), 1.5)): c = mix(c, col, st(f(sd), th, th + e))
    c = c * (1 + .16 * fbm(n, 1.4, 9) * .5)[..., None]; g = np.maximum(((x % 21) < 2).astype(np.float32), ((y % 21) < 2).astype(np.float32)); thr = (.5 + .5 * np.sin((x + y) * np.pi / 2)) * .5 + r.random((n, n)) * .5
    c = c * (.80 + .20 * thr + .10 * g)[..., None] * (.6 + .4 * np.clip(wv, .6, 1.4))[..., None]; fade = st(fbm(n, 1.6, 12), .6, 2.4) * .35; c = mix(c, C(.21, .185, .145), fade)
    H = g * .55 + blur(thr, .6) * .5 + fbm(n, 1.2, 14, 6) * .10; nr = n2(nup('fabric.linen_nor', n, 2, .8), h2n(H, .55)); Image.fromarray((np.clip(s(c), 0, 1) * 255).astype(np.uint8)).save(f'{OUT}/sleeve_c.jpg', quality=86); Image.fromarray((np.clip(nr * .5 + .5, 0, 1) * 255).astype(np.uint8)).save(f'{OUT}/sleeve_n.jpg', quality=82, subsampling=0)
def glove():
    """leather grain: neutral albedo (tinted per vertex), normal, roughness"""
    n = 512; a = up('fabric.leather_diff', n, 1, .4); g = L(a / a.mean((0, 1))); wear = fbm(n, 1.6, 3); c = np.clip(.60 * (.35 + .65 * g) * (1 + .07 * wear), 0, 1); arm = up('fabric.leather_arm', n, 1, .2)
    save('glove', np.repeat(c[..., None], 3, 2), nup('fabric.leather_nor', n, 1, 1.5), np.clip(arm[..., 0], 0, 1), np.clip(.40 + .45 * norm(arm[..., 1]) + .05 * wear, .3, .95), q=86)
def fabric():
    n = 1024; d = [x for x in os.listdir(SRC) if x.startswith('Fabric026')][0]; fs = os.listdir(f'{SRC}/{d}'); f = lambda k: f'{d}/' + [x for x in fs if k in x][0]
    g = L(flat(rd(f('Color'), n), 60)); c = (.62 * (.45 + .55 * g))[..., None] * C(1, .97, .92) * (1 + .05 * fbm(n, 1.7, 77))[..., None]
    save('fabric', c, dn(f('Normal'), n), np.clip(.6 + .4 * g, 0, 1), np.full((n, n), .93, np.float32))
def decals():
    """2x2 atlas: concrete crater, metal hole, wood hole, dirt/scorch. RGBA + normal."""
    n = 256; A = np.zeros((n * 2, n * 2, 4), np.float32); N = np.zeros((n * 2, n * 2, 3), np.float32); N[..., 2] = 1
    y, x = np.mgrid[0:n, 0:n] / n * 2 - 1; r = np.hypot(x, y); th = np.arctan2(y, x)
    def ang(seed, k=9):
        g = np.random.default_rng(seed); s = 0
        for i in range(1, k): s = s + g.normal() / i ** .7 * np.cos(i * th + g.uniform(0, 6.3))
        return s
    f = fbm(n, 1.1, 90) * .5
    # concrete
    R = r * (1 + .09 * ang(1)) + f * .03; cr = 1 - st(R, .36, .50); hole = 1 - st(R, .09, .16); halo = (1 - st(R, .4, .95)) * .30
    c = np.zeros((n, n, 4)); c[..., :3] = (.66 * (1 + .15 * f))[..., None] * C(1, .97, .92); c[..., :3] = mix(c[..., :3].astype(np.float32), C(.07, .065, .06), hole); c[..., :3] = mix(c[..., :3], C(.16, .15, .14), (1 - cr) * (1 - hole)); c[..., 3] = np.clip(cr + halo * (.6 + f * .5), 0, 1)
    A[:n, :n] = c; N[:n, :n] = h2n((-cr * 1.0 - hole * 1.2 + f * cr * .25).astype(np.float32), 9)
    # metal
    R = r * (1 + .05 * ang(2)); hole = 1 - st(R, .15, .19); rim = np.exp(-((R - .24) / .055) ** 2); br = (1 - st(R, .30, .42))
    c = np.zeros((n, n, 4)); c[..., :3] = mix(np.broadcast_to(C(.55, .54, .52), (n, n, 3)), C(.015, .015, .015), hole); c[..., 3] = np.clip(br + (1 - st(R, .3, .8)) * .25, 0, 1); c[..., :3] = mix(c[..., :3].astype(np.float32), C(.10, .09, .08), st(R, .33, .5))
    A[:n, n:] = c; N[:n, n:] = h2n((rim * .9 - hole).astype(np.float32), 8)
    # wood
    R = np.hypot(x * 1.7, y * .8) * (1 + .22 * ang(3, 14)); sp = 1 - st(R, .26, .36); hole = 1 - st(r * (1 + .06 * ang(4)), .11, .16)
    c = np.zeros((n, n, 4)); gr = .5 + .5 * np.sin(x * 60 + f * 5); c[..., :3] = mix(np.broadcast_to(C(.62, .45, .27), (n, n, 3)) * (.75 + .25 * gr)[..., None], C(.03, .02, .015), hole); c[..., 3] = np.maximum(sp, hole)
    A[n:, :n] = c; N[n:, :n] = h2n((-sp * .6 - hole).astype(np.float32), 7)
    # scorch / dirt
    R = r * (1 + .12 * ang(5)) + f * .1; c = np.zeros((n, n, 4)); c[..., :3] = C(.055, .045, .036); c[..., 3] = (1 - st(R, .05, .85)) * np.clip(.75 + f * .4, 0, 1)
    A[n:, n:] = c; N[n:, n:] = h2n((-(1 - st(R, 0, .5))).astype(np.float32), 5)
    Image.fromarray((np.clip(A, 0, 1) * 255).astype(np.uint8)).save(f'{OUT}/decal_c.png'); Image.fromarray((np.clip(N * .5 + .5, 0, 1) * 255).astype(np.uint8)).save(f'{OUT}/decal_n.jpg', quality=92, subsampling=0)
    # smoke atlas 2x2 (white, alpha) + blob noise
    S_ = np.zeros((512, 512, 4), np.float32); S_[..., :3] = 1
    for i in range(4):
        q = fbm(n, 1.55, 200 + i); a = (1 - st(r + q * .13, .15, .92)) * (1 - st(r, .8, .99)) * np.clip(.62 + .3 * fbm(n, 1.4, 210 + i), 0, 1)
        lit = .72 + .28 * norm(-y + q * .3); yy, xx = divmod(i, 2); S_[yy*n:yy*n+n, xx*n:xx*n+n, 3] = a; S_[yy*n:yy*n+n, xx*n:xx*n+n, :3] = lit[..., None]
    Image.fromarray((np.clip(S_, 0, 1) * 255).astype(np.uint8)).save(f'{OUT}/smoke.png')
    # tileable macro noise: 4 independent fbm channels
    q = np.stack([np.clip(fbm(512, b, 300 + i) * .18 + .5, 0, 1) for i, b in enumerate((1.9, 1.5, 1.2, 1.7))][:3], -1)
    Image.fromarray((q * 255).astype(np.uint8)).save(f'{OUT}/noise.png')
JOBS = [(dirt,), (asphalt,), (concrete, 'conc', 40, False), (concrete, 'floor', 60, True), (brick,), (metal, 'paint', 100, .95), (metal, 'rust', 120, -.6), (metal, 'corr', 140, .75, 8), (planks,), (fabric,), (sleeve,), (glove,), (decals,)]
JOBS = [j for j in JOBS if not ONLY or j[0].__name__ in ONLY or (len(j) > 1 and j[1] in ONLY)]
def run(j): j[0](*j[1:]); return j[0].__name__
if __name__ == '__main__':
    with ProcessPoolExecutor(4) as ex:
        for r in ex.map(run, JOBS): print(r, flush=True)
