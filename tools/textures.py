"""Builds the PBR texture sets in assets/tex from CC0 photo sources + procedural detail.
usage: textures.py <aframe-enviropacks/asset dir> <out dir>
Per material: *_c.jpg albedo, *_n.jpg normal (GL), *_o.jpg packed (R=AO G=roughness B=tint mask)"""
import sys, os
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter as G, distance_transform_edt as edt
from concurrent.futures import ProcessPoolExecutor
SRC, OUT = sys.argv[1], sys.argv[2]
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
def asphalt():
    n = 2048; R = rockset(); g = L(flat(rd(R % 'diff', n), 90)); h = rd(R % 'disp', n, True)
    ag = fbm(n, .35, 5, 90); ag = st(ag, .4, 2.2)
    cr = np.abs(fbm(n, 1.75, 8)); cr = 1 - st(cr, .006, .035); cr *= st(fbm(n, 1.7, 9), -.1, .5)
    v = .235 * (.55 + .45 * np.clip(g, .3, 2)) + ag * .09 + fbm(n, 1.8, 11) * .018
    v = v * (1 - .7 * cr)
    c = v[..., None] * C(1.02, 1, .96); dust = st(fbm(n, 1.5, 12), .3, 2) * .5
    c = mix(c, C(.40, .355, .295) * (.8 + .4 * norm(g))[..., None], dust * (1 - cr))
    H = blur(ag, 1) * .5 + g * .3 - cr * 1.2
    save('asphalt', c, n2(h2n(H, 1.3), h2n(h, 3)), ao(norm(H), 5, 2), .86 - ag * .1 + dust * .08)
def concrete(name, seed, floor):
    n = 2048; s = 'sandstone_cracks_2k_jpg/sandstone_cracks_%s_2k.jpg'; R = rockset()
    a = L(flat(rd(s % 'diff', n), 120)); b = L(flat(rd(R % 'diff', n), 60))
    big = fbm(n, 1.9, seed); st1 = fbm(n, 1.6, seed + 1, 2, (6, .5)) if not floor else fbm(n, 1.6, seed + 1)
    pits = st(fbm(n, .7, seed + 2, 50), 2.3, 3.0)
    v = .47 * (a * .55 + .45) * (.82 + .18 * b) * (1 + .07 * big) * (1 + .055 * st1)
    c = v[..., None] * C(1.0, .975, .93)
    stain = st(fbm(n, 1.9, seed + 3), .5, 2.2) * (.5 + .5 * st(st1, -.5, 1.5)); c = mix(c, c * C(.62, .56, .48), stain * .8)
    H = -pits * 1.0 + b * .12 + a * .25; seams = np.zeros((n, n), np.float32)
    if not floor:  # formwork panels + tie holes
        y, x = np.mgrid[0:n, 0:n] / n
        for q, k in ((x, 2), (y, 4)):
            e = np.abs((q * k) % 1 - .5); seams = np.maximum(seams, st(e, .4955, .499))
        px, py = (x * 2) % 1, (y * 4) % 1
        for cx in (.15, .85):
            r = np.hypot((px - cx) * 2, (py - .5)); hole = 1 - st(r, .018, .024); H -= hole * 2; c = mix(c, c * .35, hole)
        pt = np.random.default_rng(seed).uniform(.93, 1.07, (4, 2))[(y * 4).astype(int), (x * 2).astype(int)]; c = c * pt[..., None]
    else:
        cr = 1 - st(np.abs(fbm(n, 1.8, seed + 6)), .004, .02); cr *= st(fbm(n, 1.8, seed + 7), .2, .8); seams = cr
    c = mix(c, c * .45, np.maximum(seams, pits * .7)); H = H - seams * 1.1
    save(name, c, n2(dn(s % 'nor', n) * C(.7, .7, 1), h2n(H, 2.2)), ao(norm(H), 4, 2), .8 + .1 * norm(big) - (.22 * stain if floor else 0))
def brick():
    n = 2048; rows, cols = 24, 8; R = rockset(); g = L(flat(rd(R % 'diff', n), 40))
    r = np.random.default_rng(4); y, x = np.mgrid[0:n, 0:n].astype(np.float32)
    wx = blur(r.standard_normal((n, n)).astype(np.float32), 14); wx /= wx.std(); wy = blur(r.standard_normal((n, n)).astype(np.float32), 14); wy /= wy.std()
    X = x + wx * 1.0; Y = y + wy * 1.0; rh = n / rows; cw = n / cols
    ry = np.floor(Y / rh); fy = Y / rh - ry; Xo = X / cw + (ry % 2) * .5; cx = np.floor(Xo); fx = Xo - cx
    ry = ry.astype(int) % rows; cx = cx.astype(int) % cols
    dy = np.minimum(fy, 1 - fy) * rh; dx = np.minimum(fx, 1 - fx) * cw
    m = 7.0; q = 5.0; e = np.where((dx < m + q) & (dy < m + q), q - np.hypot(np.minimum(dx - m - q, 0), np.minimum(dy - m - q, 0)), np.minimum(dx, dy) - m)
    e = e + fbm(n, 1.1, 21, 8) * .9
    b = st(e, -1.5, 3.5); id1 = r.uniform(0, 1, (rows, cols))[ry, cx]; id2 = r.uniform(0, 1, (rows, cols))[cx * 0 + ry, cx]
    id3 = r.uniform(0, 1, (rows, cols))[ry, (cx + 3) % cols]
    col = mix(np.broadcast_to(C(.40, .165, .105), (n, n, 3)), C(.52, .27, .17), id1); col = mix(col, C(.27, .12, .09), st(id3, .72, 1) * .8)
    col = col * (.72 + .28 * np.clip(g, .3, 1.9))[..., None] * (1 + .06 * fbm(n, 1.3, 22))[..., None]
    mort = (C(.44, .41, .37) * (.75 + .25 * g[..., None])) * (1 + .05 * fbm(n, 1.2, 23))[..., None]
    c = mix(mort, col, b)
    eff = st(fbm(n, 1.7, 25), .5, 2.3) * .5; c = mix(c, C(.60, .57, .53) * (.7 + .3 * g[..., None]), eff)
    soot = st(fbm(n, 1.4, 26), .4, 2.4) * .4; col = None; gl = L(c)[..., None]; c = gl + (c - gl) * .74; c = c * (1 - soot * .6)[..., None]
    H = b * (1 + .18 * (id1 - .5)) + (g - 1) * .10 * b + fbm(n, .9, 27, 20) * .03
    save('brick', c, h2n(H, 6), ao(blur(H, 1), 9, 1.6), .93 - .1 * b * id1)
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
    n = 1024; d = 'WoodFloor041_2K-JPG/WoodFloor041_2K_'
    c = rd(d + 'Color.jpg', 2048)[:n, :n]
    c = np.asarray(Image.open(f'{SRC}/{d}Color.jpg').convert('RGB').resize((n, n), Image.LANCZOS), np.float32) / 255
    g = L(c)[..., None]; c = (g + (c - g) * .65) * C(1.25, 1.2, 1.12)
    save('wood', c, dn(d + 'Normal.jpg', n), rd(d + 'AmbientOcclusion.jpg', n, True), np.clip(rd(d + 'Roughness.jpg', n, True) * .5 + .45, 0, 1))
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
JOBS = [(dirt,), (asphalt,), (concrete, 'conc', 40, False), (concrete, 'floor', 60, True), (brick,), (metal, 'paint', 100, .95), (metal, 'rust', 120, -.6), (metal, 'corr', 140, .75, 8), (planks,), (fabric,), (decals,)]
def run(j): j[0](*j[1:]); return j[0].__name__
if __name__ == '__main__':
    with ProcessPoolExecutor(4) as ex:
        for r in ex.map(run, JOBS): print(r, flush=True)
