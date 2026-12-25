"""Industrial depot level. usage: level.py <env_full.npy> <assets> [--lm 4096] [--spp 64] [--nobake]
Outputs level.glb (visual, uv1 = lightmap), level_col.bin/json (collision), lm_ind.webp, lm_sun.webp, probes.bin, ground_mask.png, level.json"""
import sys, json, os, time
sys.path.insert(0, os.path.dirname(__file__))
import numpy as np
from geo import Builder, V, rot
import glbio
ENV, OUT = sys.argv[1:3]
opt = lambda k, d: type(d)(sys.argv[sys.argv.index(k) + 1]) if k in sys.argv else d
LM, SPP = opt('--lm', 4096), opt('--spp', 64)
SUN = V(.6723, -.4870, .5577); SUN_E = V(3.57, 3.13, 2.23)
B = Builder(dict(dirt=.5, conc=.25, floor=.25, brick=.41, paint=.5, rust=.5, corr=.5, wood=.55, fabric=2.2, asphalt=.33), 7)
r = np.random.default_rng(11)
RED, BLUE, GREEN, BEIGE, GREY, ORANGE = (.42, .085, .055), (.06, .16, .30), (.10, .20, .12), (.55, .48, .36), (.34, .36, .37), (.62, .22, .05)
STEEL, DARK, YEL = (.22, .24, .25), (.09, .095, .10), (.62, .42, .05)

# ---------- ground
n = 24; g = np.linspace(-36, 36, n + 1)
gv = [(x, y, 0) for y in g for x in g]; B.poly(gv, [(j * (n + 1) + i, j * (n + 1) + i + 1, (j + 1) * (n + 1) + i + 1, (j + 1) * (n + 1) + i) for j in range(n) for i in range(n)], 'ground', uvs=1, uvoff=(0, 0), lm=.8)

# ---------- helpers
def container(x, y, rz, L=6.06, color=RED, z=0, open_=False, jitter=1):
    W, H = 2.44, 2.59; rz = np.radians(rz) + r.normal() * .02 * jitter; R = rot(rz); o = V(x, y, z); P = lambda *p: tuple(o + R @ V(*p))
    c = np.array(color) * r.uniform(.85, 1.12); hx, hy = L / 2, W / 2; f = .12; d = c * .8
    for sx in (-1, 1):
        for sy in (-1, 1): B.box((f, f, H), P(sx * (hx - f / 2), sy * (hy - f / 2), 0), 'paint', d, R=R, lm=.5, col=False)
    for sy in (-1, 1):
        for zz in (0, H - f): B.box((L - 2 * f, f, f), P(0, sy * (hy - f / 2), zz), 'paint', d, R=R, lm=.5, col=False)
    for zz in (0, H - f): B.box((f, W - 2 * f, f), P(-hx + f / 2, 0, zz), 'paint', d, R=R, lm=.5, col=False); B.box((f, W - 2 * f, f), P(hx - f / 2, 0, zz), 'paint', d, R=R, lm=.5, col=False)
    def corr(a0, a1, z0, z1, place, flip=False):
        """trapezoid corrugation from a0..a1; place(a, depth, z) -> local"""
        k = max(int(round((a1 - a0) / .28)), 1); p = (a1 - a0) / k; t = []
        for i in range(k): t += [(a0 + p * i, 0), (a0 + p * (i + .25), 0), (a0 + p * (i + .5), .036), (a0 + p * (i + .75), .036)]
        t.append((a1, 0)); v = [place(a, e, zz) for zz in (z0, z1) for a, e in t]; m = len(t)
        F = [(i, i + 1, m + i + 1, m + i) for i in range(m - 1)]; B.poly(v, [q[::-1] for q in F] if flip else F, 'paint', c, o, R, col=False)
    corr(-hx + f, hx - f, f, H - f, lambda a, e, zz: (a, -hy + .02 + e, zz)); corr(-hx + f, hx - f, f, H - f, lambda a, e, zz: (a, hy - .02 - e, zz), True)
    corr(-hy + f, hy - f, f, H - f, lambda a, e, zz: (-hx + .03 + e, a, zz), True)
    B.box((L - .1, W - .1, .03), P(0, 0, H - .05), 'paint', c, R=R, col=False)
    if open_:
        T = .06
        corr(-hx + f, hx - f, f, H - f, lambda a, e, zz: (a, -hy + T + e, zz), True); corr(-hx + f, hx - f, f, H - f, lambda a, e, zz: (a, hy - T - e, zz)); corr(-hy + f, hy - f, f, H - f, lambda a, e, zz: (-hx + T + e, a, zz))
        B.box((L - .2, W - .2, .1), P(0, 0, .03), 'wood', (.8, .72, .62), R=R)
        for q in [((L, .08, H), (0, hy - .04, 0)), ((L, .08, H), (0, -hy + .04, 0)), ((.08, W, H), (-hx + .04, 0, 0)), ((L, W, .08), (0, 0, H - .08))]:
            sx, sy, sz = q[0]; vv = [(i * sx / 2, j * sy / 2, k * sz) for k in (0, 1) for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
            B.collider(vv, [(3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], 'paint', P(*q[1]), R)
    else:
        vv = [(i * hx, j * hy, k * (H - .02)) for k in (0, 1) for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))]; B.collider(vv, [(4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], 'paint', tuple(o), R)
    for s in (-1, 1):  # doors
        if open_: a = np.radians(105 + 12 * s) * s; Rd = R @ rot(-a * 1.0); hinge = V(hx, s * hy, 0); mid = lambda u, w, zz: tuple(o + R @ hinge + Rd @ V(-w, -s * u, zz))
        else: Rd = R; mid = lambda u, w, zz: P(hx - w, s * (hy - u), zz)
        dw = hy - .04; B.box((.05, dw + .036, H - .24), mid(dw / 2 + .021, .04, .12), 'paint', c, R=Rd, bevel=.008, col=open_)
        for i in range(4): B.box((.03, dw - .2, .22), mid(dw / 2 + .04, .02 if not open_ else .005, .35 + i * .55), 'paint', c * .92, R=Rd, lm=.4, col=False)
        for u in (.35, .85):
            p0 = V(*mid(u, -.02, .1)); B.tube(p0, p0 + V(0, 0, H - .2), .018, 'paint', (.4, .4, .4), n=8, lm=.3); q0 = V(*mid(u - .1, -.03, 1.05)); B.box((.02, .3, .035), q0, 'paint', (.35, .35, .35), R=Rd, lm=.3, col=False)
def barrel(x, y, color=BLUE, z=0, tip=None):
    pf = [(.285, 0), (.292, .015), (.285, .03), (.285, .28), (.297, .30), (.285, .32), (.285, .56), (.297, .58), (.285, .60), (.285, .85), (.292, .865), (.285, .88)]
    R = rot(r.uniform(0, 6)); p = (x, y, z)
    if tip is not None: R = rot(tip) @ rot(0, np.pi / 2) @ rot(r.uniform(0, 6)); p = (x, y, z + .29)
    c = np.array(color) * r.uniform(.8, 1.15); B.cyl(0, 0, p, 'rust' if r.random() < .35 else 'paint', c, R=R, n=22, prof=pf, caps=(True, False), lm=.8, col=False)
    rim = [(.285, .88), (.270, .88), (.270, .862), (.0, .862)]; B.cyl(0, 0, p, 'paint', c * .9, R=R, n=22, prof=rim, caps=(False, False), lm=.6, col=False)
    B.cyl(.03, .02, tuple(V(*p) + R @ V(.17, 0, .862)), 'paint', (.3, .3, .3), R=R, n=8, lm=.3, col=False)
    k = 10; vv = [(.29 * np.cos(a), .29 * np.sin(a), h) for h in (0, .88) for a in np.arange(k) / k * 2 * np.pi]
    B.collider(vv, [(i, (i + 1) % k, k + (i + 1) % k, k + i) for i in range(k)] + [tuple(range(k, 2 * k)), tuple(range(k))[::-1]], 'paint', p, R)
def crate(x, y, s=1.0, z=0, rz=None, h=None, col=(1, .95, .85)):
    rz = r.uniform(-.2, .2) if rz is None else rz; h = h or s; R = rot(rz); o = V(x, y, z); c = np.array(col) * r.uniform(.72, 1.05); t = .035; b = .1
    B.box((s - t, s - t, h - t), o + (0, 0, t / 2), 'wood', c * .85, R=R, col=False); B.box((s, s, h), o, 'none', R=R)
    for a in range(4):
        Ra = R @ rot(a * np.pi / 2); P = lambda *p: o + Ra @ V(*p); f = -s / 2
        for u in (-1, 1): B.box((b, t, h), P(u * (s / 2 - b / 2 - .001), f + t / 2 - .002, 0), 'wood', c * r.uniform(.85, 1.1), R=Ra, bevel=.006, lm=.6, col=False)
        for zz in (0, h - b): B.box((s - 2 * b, t, b), P(0, f + t / 2 - .002, zz), 'wood', c * r.uniform(.85, 1.1), R=Ra, bevel=.006, lm=.6, col=False)
        L = np.hypot(s - 2 * b, h - 2 * b); an = np.arctan2(h - 2 * b, s - 2 * b); Rb = Ra @ rot(0, 0, -an) ; B.box((L - .06, t * .8, b), P(0, f + t / 2 + .004, h / 2) - Rb @ V(0, 0, b / 2), 'wood', c * .95, R=Rb, bevel=.005, lm=.6, col=False)
    for u in (-1, 1): B.box((b, s, t), o + R @ V(u * (s / 2 - b / 2), 0, h - t + .004), 'wood', c * 1.02, R=R, bevel=.005, lm=.6, col=False)
def pallet(x, y, z=0, rz=0, col=True):
    R = rot(rz); o = V(x, y, z); c = np.array((1.05, .95, .8)) * r.uniform(.7, 1.05)
    for i in range(7): B.box((1.2, .1, .02), o + R @ V(0, -.45 + i * .15, .12), 'wood', c * r.uniform(.8, 1.1), R=R, lm=.5, col=False)
    for u in (-.55, 0, .55): B.box((.1, 1, .1), o + R @ V(u, 0, .02), 'wood', c * .8, R=R, lm=.4, col=False)
    if col: B.box((1.2, 1, .14), o, 'none', R=R)
def jersey(x, y, rz, L=3.0):
    R = rot(np.radians(rz)); w = [(-.3, 0), (.3, 0), (.3, .08), (.15, .33), (.08, .82), (-.08, .82), (-.15, .33), (-.3, .08)]; m = len(w); v = [(sx * L / 2, a, b) for sx in (-1, 1) for a, b in w]
    F = [(i, m + i, m + (i + 1) % m, (i + 1) % m)[::-1] for i in range(1, m)] + [tuple(range(m))[::-1], tuple(range(m, 2 * m))]
    B.poly(v, F, 'conc', (.95, .95, .95), (x, y, 0), R, uvs=.33)
def sandbags(x, y, rz, n=5, rows=4):
    R = rot(np.radians(rz)); th = np.linspace(0, 2 * np.pi, 13); ph = np.linspace(-np.pi / 2, np.pi / 2, 7); sg = lambda a, e: np.sign(a) * np.abs(a) ** e
    for k in range(rows):
        for i in range(n - (k % 2)):
            w = V(.29, .19, .085) * r.uniform(.95, 1.06, 3); v, nr = [], []
            for p in ph:
                for t in th:
                    q = V(sg(np.cos(p), .5) * sg(np.cos(t), .6), sg(np.cos(p), .5) * sg(np.sin(t), .6), sg(np.sin(p), .8)); q[2] += .13 * np.sin(q[0] * 3 + i) * (1 - abs(q[2])); v.append(q * w); nq = V(np.cos(p) * np.cos(t) / w[0], np.cos(p) * np.sin(t) / w[1], np.sin(p) / w[2]); nr.append(nq / np.linalg.norm(nq))
            m = len(th); F = [(j * m + a, j * m + a + 1, (j + 1) * m + a + 1, (j + 1) * m + a) for j in range(len(ph) - 1) for a in range(m - 1)]
            u = (i - (n - 1 - (k % 2)) / 2) * .55 + r.normal() * .01
            B.poly(v, F, 'fabric', np.array((.62, .52, .36)) * r.uniform(.8, 1.1), V(x, y, .085 + k * .158) + R @ V(u, r.normal() * .015, 0), R @ rot(r.normal() * .06), normals=np.array(nr), lm=.7, col=False)
    B.box((n * .55, .36, rows * .16), (x, y, 0), 'nofabric', R=R)
def rail(pts, h=1.05):
    for a, b in zip(pts[:-1], pts[1:]):
        a, b = V(*a), V(*b); L = np.linalg.norm(b - a); k = max(int(L / 1.5), 1)
        for zz in (h, h * .55): B.tube(a + (0, 0, zz), b + (0, 0, zz), .021, 'paint', YEL, n=8, lm=.3)
        for i in range(k + 1): p = a + (b - a) * i / k; B.tube(p, p + (0, 0, h), .021, 'paint', YEL, n=8, lm=.3)
        d = (b - a) / L; q = V(-d[1], d[0], 0); q /= np.linalg.norm(q) + 1e-9; vv = [a, b, b + (0, 0, h), a + (0, 0, h)]; vv += [p + q * .05 for p in vv]; B.collider(vv, [(0, 1, 2, 3), (7, 6, 5, 4)], 'none')
def stairs(p, d, w, H, run, k, mat='conc', color=(1, 1, 1), open_=False):
    d = V(*d, 0); q = V(-d[1], d[0], 0); R = np.stack([q * -1, d, V(0, 0, 1)], 1); p = V(*p); s = run / k; e = H / k
    for i in range(k):
        z0 = e * i if open_ else max(0, e * (i - 1)); B.box((w, s + (.02 if open_ else 0), .04 if open_ else e * (i + 1) - z0), p + d * (s * (i + .5)) + (0, 0, e * (i + 1) - .04 if open_ else z0), mat, color, R=R, lm=.7, col=False, bevel=0 if open_ else .012)
    if open_:
        for u in (-1, 1): B.beam(p + q * u * w / 2, p + q * u * w / 2 + d * run + (0, 0, H), .05, 'paint', STEEL, h=.22)
    a, b = p - q * w / 2, p + q * w / 2; t = d * run + V(0, 0, H); B.collider([a, b, b + t, a + t], [(0, 1, 2, 3), (3, 2, 1, 0)], mat); u = V(0, 0, -.25)
    for z in (a, b): B.collider([z, z + t, z + t + u, z + u], [(0, 1, 2, 3), (3, 2, 1, 0)], mat)
def rubble(x, y, rad, n, big=.35, mats=('conc', 'brick')):
    for i in range(n):
        a = r.uniform(0, 6.3); d = rad * r.uniform(0, 1) ** .7; s = big * r.uniform(.15, 1) ** 1.6 * (1.2 - d / rad * .8); h = max(0, (1 - d / rad)) * big * 1.1
        v = r.uniform(-1, 1, (3, 8)).T; v = np.array([(i & 1, (i >> 1) & 1, i >> 2) for i in range(8)]) - .5; v = (v + r.uniform(-.14, .14, (8, 3))) * V(1, r.uniform(.5, 1), r.uniform(.35, .8)) * s
        F = [(0, 2, 3, 1), (4, 5, 7, 6), (0, 1, 5, 4), (1, 3, 7, 5), (3, 2, 6, 7), (2, 0, 4, 6)]
        B.poly(v, F, mats[int(r.random() * len(mats))], np.full(3, r.uniform(.7, 1.05)), (x + np.cos(a) * d, y + np.sin(a) * d, h * .7 + s * .15), rot(*r.uniform(0, 6, 3)), lm=.6, col=s > .25)

# ---------- perimeter
for i, (a, b) in enumerate([((-34, -34), (34, -34)), ((34, -34), (34, 34)), ((34, 34), (-34, 34)), ((-34, 34), (-34, -34))]):
    a, b = V(*a), V(*b); d = (b - a) / 68; R = rot(np.arctan2(d[1], d[0]))
    for k in range(17):
        c = a + d * (k * 4 + 2)
        if i == 0 and k == 9: continue
        t = r.uniform(.86, 1.06); h = 2.9 - (.0 if r.random() > .12 else .5); B.box((3.8, .12, h), (*c, 0), 'conc', (t, t, t), R=R, lm=.7, uvs=.5, skip='z-'); B.box((3.8, .16, .1), (*(c), h), 'conc', (t, t, t), R=R, lm=.4, col=False)
    for k in range(18): c = a + d * k * 4; B.box((.24, .26, 3.1), (*c, 0), 'conc', (.85, .85, .85), R=R, lm=.5, bevel=.02); q = V(*c, 3.1); o = R @ V(0, -.35, .45); B.beam(q, q + o, .04, 'rust', STEEL)
    for j in range(3): o = R @ V(0, -.35, .45) * (j + 1) / 3; B.tube(V(*a, 3.1) + o, V(*b, 3.1) + o, .005, 'rust', STEEL, n=4, lm=.12)
B.box((3.9, .07, 2.6), (4, -34, .1), 'corr', BLUE, col=True)
for x in (2.1, 4, 5.9): B.box((.08, .12, 2.7), (x, -34, .05), 'rust', STEEL, col=False)

# ---------- warehouse  x -28..-4, y 4..28
W0, W1, D0, D1, EV, RG = -28, -4, 4, 28, 6.2, 9.2
win = lambda ss, z0=3.5, z1=5.3: [(a, b, z0, z1) for a, b in ss]
OP = dict(S=[(9, 14, 0, 4.5)] + win([(1.6, 4.4), (5, 7.8), (16, 18.8), (19.4, 22.2)]), E=[(9, 14, 0, 4.5)] + win([(1.6, 4.4), (5, 7.8), (15.4, 18.2), (18.8, 21.6)]), N=[(4, 5.5, 0, 2.3)] + win([(7, 9.8), (10.6, 13.4), (16, 18.8)]), W=win([(2, 4.8), (8, 10.8), (14, 16.8), (20, 22.8)], 4.3, 5.6))
SEG = dict(S=((W0, D0), (W1, D0)), E=((W1, D0), (W1, D1)), N=((W1, D1), (W0, D1)), W=((W0, D1), (W0, D0)))
glass = []
for k, (a, b) in SEG.items():
    B.wall(a, b, EV, .38, 'brick', OP[k]); doors = [(o[0], o[1], 0, .7) for o in OP[k] if o[2] == 0]; B.wall(a, b, .7, .48, 'conc', doors)
    a, b = V(*a), V(*b); d = (b - a) / 24; R = rot(np.arctan2(d[1], d[0])); at = lambda s, off, z: tuple(V(*(a + d * s), 0) + R @ V(0, off, 0) + V(0, 0, z))
    for s in np.arange(0, 24.1, 4): B.box((.45, .62, EV + .1), at(s, 0, 0), 'conc', (.9, .9, .9), R=R, lm=.7) if not any(o[2] == 0 and o[0] < s < o[1] for o in OP[k]) else None
    for s0, s1, z0, z1 in OP[k]:
        m, w = (s0 + s1) / 2, s1 - s0
        if z0 > 0:
            B.box((w + .3, .5, .1), at(m, 0, z0 - .1), 'conc', (.95, .95, .95), R=R, lm=.5, col=False); B.box((w + .4, .42, .22), at(m, 0, z1), 'conc', (.85, .85, .85), R=R, lm=.5, col=False)
            nx, nz = 5, 3
            for i in range(nx + 1): B.box((.04, .05, z1 - z0), at(s0 + w * i / nx, 0, z0), 'rust', DARK, R=R, lm=.3, col=False)
            for j in range(nz + 1): B.box((w, .05, .04), at(m, 0, z0 + (z1 - z0 - .04) * j / nz), 'rust', DARK, R=R, lm=.3, col=False)
            for i in range(nx):
                for j in range(nz):
                    if r.random() < .42: glass.append([at(s0 + w * (i + u) / nx, 0, z0 + (z1 - z0) * (j + v) / nz) for u, v in ((0, 0), (1, 0), (1, 1), (0, 1))])
        else:
            B.box((w + .8, .5, .45), at(m, 0, z1), 'conc', (.8, .8, .8), R=R, lm=.6, col=False)
            if w > 3:
                B.tube(at(s0 - .1, .42, z1 + .2), at(s1 + .1, .42, z1 + .2), .26, 'corr', BEIGE, n=16, lm=.5); B.box((w, .05, .55), at(m, .3, z1 - .5), 'corr', BEIGE, R=R, lm=.6, col=False)
                for s in (s0, s1): B.box((.12, .16, z1), at(s, .27, 0), 'rust', YEL, R=R, lm=.5, col=False)
for k, (a, b) in SEG.items(): m = (V(*a) + V(*b)) / 2; B.box((24.38 if k in 'SN' else .38, .38 if k in 'SN' else 23.6, .22), (*m, EV), 'conc', (.85, .85, .85), lm=.6, col=False)
for y, s in ((D0, 1), (D1, -1)):  # gables
    v = [(W0, y - .19, EV + .21), (W1, y - .19, EV + .21), (-16, y - .19, RG + .19), (W0, y + .19, EV + .21), (W1, y + .19, EV + .21), (-16, y + .19, RG + .19)]; B.poly(v, [(0, 1, 2), (5, 4, 3)], 'brick', uvoff=(0, 0))
sl = np.hypot(12.5, 3.125); c, s = 12.5 / sl, 3.125 / sl; holes = {(1, 3, 1), (1, 6, 0), (1, 7, 1), (0, 4, 1), (1, 1, 0), (0, 8, 0)}
for side in (0, 1):
    up = V(c, 0, s) if side == 0 else V(-c, 0, s); xa = V(0, -1, 0) if side == 0 else V(0, 1, 0); R = np.stack([xa, up, np.cross(xa, up)], 1); e = V(-28.5 if side == 0 else -3.5, 0, 6.29)
    for i in range(10):
        for j in range(2):
            if (side, i, j) in holes: continue
            y = 3.5 + 2.5 * (i + .5); p = e + up * (sl / 2 * (j + .5)) + V(0, y, .02 * (i % 2)); t = r.uniform(.75, 1.1); B.box((2.56, sl / 2 + .1, .03), p, 'corr', np.array(GREY) * t * 1.25, R=R @ rot(r.normal() * .004), lm=.7)
for y in np.arange(4, 28.1, 4):  # trusses
    if y in (4, 28): continue
    q = (-27.7, y, EV - .1); w = (-4.3, y, EV - .1); t = (-16, y, RG - .12); B.beam(q, w, .1, 'rust', STEEL, h=.14); B.beam(q, t, .1, 'rust', STEEL, h=.14); B.beam(w, t, .1, 'rust', STEEL, h=.14)
    for i in range(1, 6):
        for sg in (-1, 1): x = -16 + sg * i * 1.95; h = RG - .12 - i * 1.95 * .25; B.beam((x, y, EV - .1), (x, y, h), .06, 'rust', STEEL, lm=.3); B.beam((x, y, EV - .1), (x - sg * 1.95, y, h + 1.95 * .25), .05, 'rust', STEEL, lm=.3)
    B.beam((-16, y, EV - .1), t, .08, 'rust', STEEL, lm=.3)
for i in range(7):
    for sg in (-1, 1): x = -16 + sg * (i * 1.9 + .4); h = RG - (i * 1.9 + .4) * .25 - .02; B.beam((x, 4, h), (x, 28, h), .06, 'rust', STEEL, h=.1, lm=.25)
B.beam((-14, 4.3, 5.7), (-14, 27.7, 5.7), .22, 'paint', YEL, h=.4); B.box((.7, .9, .5), (-14, 17, 5.1), 'paint', YEL, bevel=.03, lm=.5, col=False); B.tube((-14, 17, 5.1), (-14, 17, 2.9), .012, 'rust', DARK, n=6); B.box((.16, .3, .4), (-14, 17, 2.6), 'paint', YEL, bevel=.05, lm=.4, col=False)
# mezzanine
B.box((4.3, 15.8, .12), (-25.65, 19.9, 2.92), 'paint', GREY, uvs=.8); 
for y in (12.2, 16, 20, 24, 27.6): B.box((.16, .16, 2.9), (-23.7, y, 0), 'paint', STEEL, lm=.5); B.beam((-27.8, y, 2.82), (-23.5, y, 2.82), .12, 'paint', STEEL, h=.2)
rail([(-23.55, 12, 3.04), (-23.55, 27.7, 3.04)]); rail([(-23.55, 12.05, 3.04), (-26.1, 12.05, 3.04)])
stairs((-26.9, 6.6, 0), (0, 1), 1.4, 3.04, 5.4, 15, 'paint', STEEL, True); rail([(-26.15, 6.6, 0), (-26.15, 12, 3.04)])
# racks
for y in (19.5, 25.4):
    for x in np.arange(-21, -8.9, 3):
        for q in (-.5, .5): B.box((.1, .08, 4.2), (x, y + q, 0), 'paint', BLUE, lm=.4)
        for zz in np.arange(.3, 4, .6): B.beam((x, y - .5, zz), (x, y + .5, zz + (.3 if int(zz * 10) % 2 else -.0)), .035, 'paint', BLUE, lm=.2)
    for zz in (.15, 1.6, 3.05):
        for q in (-.5, .5): B.beam((-21, y + q, zz), (-9, y + q, zz), .05, 'paint', ORANGE, h=.12, lm=.35)
        B.box((12, 1.0, .03), (-15, y, zz + .06), 'wood', (.8, .75, .65), lm=.6)
        for x in np.arange(-20.4, -9, 1.02):
            k = r.random(); zt = zz + .09
            if k < .30: crate(x, y, .8 * r.uniform(.8, 1.05), zt)
            elif k < .55: B.box((r.uniform(.5, .8), .7, r.uniform(.35, .9)), (x, y, zt), 'fabric', np.array((.55, .42, .28)) * r.uniform(.7, 1.1), rz=r.normal() * .08, bevel=.012, lm=.7, uvs=.4)
            elif k < .68: barrel(x, y, [RED, BLUE, GREEN][int(r.random() * 3)], zt)
# machine
B.box((3.2, 1.8, .3), (-7, 22, 0), 'conc', bevel=.03); B.box((2.6, 1.4, 1.3), (-7, 22, .3), 'paint', GREEN, bevel=.05); B.box((.7, 1.2, 1.9), (-7.9, 22, 1.6), 'paint', GREEN, bevel=.05); B.box((2.2, 1.1, .6), (-6.8, 22, 2.9), 'paint', GREEN, bevel=.06)
B.cyl(.32, .7, (-6.2, 22, 2.25), 'rust', STEEL); B.cyl(.5, .3, (-8.55, 22, 1.7), 'rust', STEEL, R=rot(0, 0, -np.pi / 2), n=28); B.box((.5, .35, .9), (-5.4, 21.1, 1.1), 'paint', GREY, bevel=.02)
for x in (-9.6, -7.2): B.box((1.9, .8, .06), (x, 5.2, .84), 'wood', bevel=.008); [B.box((.07, .07, .84), (x + a, 5.2 + b, 0), 'rust', STEEL, lm=.4, col=False) for a in (-.85, .85) for b in (-.33, .33)]; B.box((1.8, .7, .03), (x, 5.2, .25), 'wood', lm=.5, col=False)
B.box((.5, .4, .3), (-9.9, 5.2, .9), 'paint', RED, bevel=.02); B.box((.26, .3, .28), (-7, 5.25, .9), 'paint', GREEN, bevel=.02)
crate(-18, 13, 1.2); crate(-16.7, 13.1, 1.0); crate(-17.4, 13, .8, 1.2); crate(-12, 9.5, 1.1); crate(-12.1, 10.7, 1.1); crate(-12, 10, .8, 1.1); crate(-21.5, 9, 1.2); sandbags(-19, 7.6, 0, 5, 5); sandbags(-8.3, 14.2, 90, 5, 5)
for p in ((-6.2, 8.2, RED), (-5.5, 7.9, RED), (-5.8, 7.2, BLUE), (-22, 17.5, GREEN), (-21.4, 17.9, GREEN), (-10.3, 17, BLUE)): barrel(*p)
barrel(-20, 15.6, BLUE, tip=.7); pallet(-9, 11, rz=.3); pallet(-9, 11, .14, .35); pallet(-9.02, 11, .28, .25); pallet(-24.8, 5.4, rz=.1)
rubble(-21, 11.8, 1.0, 26, .22); rubble(-9.5, 26.9, .9, 20, .2)

# ---------- container yard
for a in [(10.5, 24.8, 0, 12.19, BLUE), (24.5, 25.2, 180, 12.19, GREY), (5.6, 15, 90, 12.19, RED), (12.6, 17.6, 90, 6.06, GREEN), (12.8, 9.6, -90, 6.06, BEIGE), (19.8, 15.4, 90, 12.19, ORANGE), (27.6, 14.8, 90, 12.19, BLUE), (10.5, 2.2, 0, 12.19, GREY), (29, 2.4, 90, 6.06, RED), (28.2, -8, 90, 6.06, GREEN)]: container(a[0], a[1], a[2], a[3], a[4])
container(8.2, 24.7, 0, 6.06, GREEN, 2.6); container(5.6, 12.2, 90, 6.06, BEIGE, 2.6); container(19.8, 17.6, -90, 6.06, BLUE, 2.6); container(24, 25.1, 0, 12.19, RED, 2.6); container(13, 2.2, 180, 6.06, RED, 2.6)
container(20.5, 1.4, -168, 6.06, BLUE, 0, True)
crate(9.2, 12.2, 1.2); crate(9.3, 13.5, 1.0); crate(9.2, 12.8, .8, 1.2); crate(16.4, 20.5, 1.2); crate(16.2, 9, 1.1); crate(24, 20, 1.2); crate(24, 18.7, 1.1); crate(23.8, 8.8, 1.2); crate(16.2, 5.3, 1.0); crate(1, 23, 1.2); crate(1.1, 24.3, 1.0)
for p in ((9, 19, RED), (9.6, 19.3, BLUE), (9.2, 19.7, RED), (16.3, 13.2, BLUE), (24.2, 12.4, YEL), (23.6, 12.7, YEL), (0.5, 9.5, BLUE), (31, 20, RED), (31.4, 20.6, GREEN)): barrel(*p)
barrel(16.8, 16.4, RED, tip=1.2); pallet(24.2, 5.3); pallet(24.2, 5.3, .14, .1); pallet(2, 27, rz=.4); jersey(1, 16, 90); jersey(15.8, -3.2, 5); jersey(24.6, -3.6, -4)

# ---------- concrete frame building (SW)  x -30..-14, y -27..-15
cx, cy = (-29.8, -24.6, -19.4, -14.2), (-26.8, -21, -15.2)
for x in cx:
    for y in cy:
        B.box((.42, .42, 3.1), (x, y, 0), 'conc', lm=.8, uvs=.5); 
        if x < -19: B.box((.42, .42, 3.0), (x, y, 3.32), 'conc', lm=.8, uvs=.5)
        elif not (x > -15 and y > -16): B.box((.42, .42, r.uniform(.5, 1.6)), (x, y, 3.32), 'conc', lm=.7, uvs=.5); [B.tube((x + a, y + b, 3.4), (x + a + r.normal() * .06, y + b + r.normal() * .06, 5.1 + r.uniform(-.3, .4)), .011, 'rust', (.3, .18, .1), n=5, lm=.2) for a in (-.14, .14) for b in (-.14, .14)]
B.box((13.9, 12.4, .22), (-20.95, -21, 3.1), 'conc', uvs=.5); B.box((2.1, 5.4, .22), (-28.95, -24.5, 3.1), 'conc', uvs=.5); B.box((10.9, 12.4, .22), (-24.65, -21, 6.3), 'conc', uvs=.5)
for y in cy: B.box((15.4, .3, .32), (-22, y, 2.78), 'conc', (.95, .95, .95), lm=.6, col=False, uvs=.5) if y != -15.2 else B.box((13.2, .3, .32), (-20.8, y, 2.78), 'conc', (.95, .95, .95), lm=.6, col=False, uvs=.5)
stairs((-28.95, -15.6, 0), (0, -1), 1.7, 3.32, 5.7, 17); 
B.wall((-24.6, -15.2), (-19.4, -15.2), 2.78, .24, 'brick', [(3.2, 4.4, 0, 2.1), (.7, 2.2, 1, 2.2)]); B.wall((-14.2, -26.8), (-14.2, -21), 2.78, .24, 'brick', [(2, 4, 1, 2.1)]); B.wall((-29.8, -26.8), (-14.2, -26.8), 2.78, .24, 'brick', [(2, 4, 1, 2.2), (7, 9, 1, 2.2), (12, 13.6, 1, 2.2)]); B.wall((-29.8, -15.2), (-29.8, -26.8), 2.78, .24, 'brick', [(7, 9, 1, 2.2)]); B.wall((-19.4, -21), (-19.4, -26.8), 2.78, .2, 'brick', [(1, 2.2, 0, 2.1)])
B.wall((-28, -15.2), (-14.2, -15.2), .95, .2, 'brick', [(6.6, 8.4, .0, .95)], z0=3.32); B.wall((-14.2, -26.8), (-14.2, -15.2), .95, .2, 'brick', [(3.8, 5.6, .3, .95)], z0=3.32); B.wall((-29.8, -26.8), (-14.2, -26.8), .95, .2, 'brick', [(9, 11, .2, .95)], z0=3.32); B.wall((-29.8, -15.2), (-29.8, -26.8), 2.98, .24, 'brick', [(6.6, 8.6, 1, 2.2)], z0=3.32)
sandbags(-17.4, -15.9, 0, 4, 2); rail([(-27.95, -15.3, 3.32), (-27.95, -21.1, 3.32)])
crate(-22, -24, 1.0); crate(-23.1, -24.2, .8); crate(-17, -19, 1.1); crate(-25.5, -18, .9, 3.32); crate(-24, -24.5, 1.1, 3.32); barrel(-16, -25, GREEN); barrel(-22, -18, RED, 3.32); rubble(-15.5, -13.7, 1.7, 60, .42); rubble(-26, -24.5, 1.2, 25, .25); rubble(-18, -24, 1.0, 22, .2, ('conc',))

# ---------- south yard
for x, y, a in ((-6, -9, 12), (-2.6, -8.7, -4), (4.6, -6.5, 90), (9.5, -10, 0), (-9, -17, 80), (15, -14, 40), (1, -20, 5), (-4.8, -22.5, 90), (12, -25, 95)): jersey(x, y, a)
sandbags(0.8, -13.2, 0, 6, 5); sandbags(-1.2, -14.1, 90, 4, 5); sandbags(20.2, -10.6, 100, 5, 5); sandbags(7.2, -18, 30, 5, 4)
for i, (x, y) in enumerate(((24, -20.5), (24, -27.5))):  # silos
    B.cyl(2.9, .35, (x, y, 0), 'conc', n=28); B.cyl(0, 0, (x, y, .35), 'corr' if i else 'paint', BEIGE, n=36, prof=[(2.45, 0), (2.45, 2.4), (2.5, 2.42), (2.45, 2.44), (2.45, 4.9), (2.5, 4.92), (2.45, 4.94), (2.45, 7.6), (.5, 8.7)], caps=(False, True), lm=.8); B.cyl(.3, .5, (x, y, 9.05), 'rust', STEEL, n=14, lm=.4, col=False)
    for u in (-.22, .22): B.tube((x - 2.62, y + u, .3), (x - 2.62, y + u, 8.4), .022, 'paint', YEL, n=6, lm=.2)
    for zz in np.arange(.6, 8.2, .3): B.tube((x - 2.62, y - .22, zz), (x - 2.62, y + .22, zz), .014, 'paint', YEL, n=5, lm=.15)
B.tube((24, -23.1, 2.4), (24, -24.9, 2.4), .28, 'rust', STEEL, n=16, col=True)
for zz in (.55, .95): B.tube((-13.2, 1.6 + zz, zz), (-29, 1.6 + zz, zz), .14, 'rust', GREY, n=14, lm=.6, col=True)
for x in (-28, -24, -20, -16): B.box((.25, 1.4, .4), (x, 2.4, 0), 'conc', lm=.5)
for j, k in ((0, 4), (1, 3), (2, 2)):  # concrete pipes
    for i in range(k): B.tube((8.6, -15.2 - (i + j / 2) * 1.12 + 1, .55 + j * .96), (11.1, -15.2 - (i + j / 2) * 1.12 + 1, .55 + j * .96), .55, 'conc', (.95, .95, .95), n=28, lm=.8, col=True, inner=.44)
for sy in (-1, 1): B.box((1.0, .2, .22), (9.85, -14.2 + (.62 if sy > 0 else -4.0), 0), 'wood', bevel=.01, lm=.4)
def tyre(x, y, z, R=None, rad=.5, w=.28): B.cyl(0, 0, (x, y, z), 'fabric', (.055, .055, .057), R=R, n=28, prof=[(rad * .58, 0), (rad * .9, 0), (rad, .05), (rad, w - .05), (rad * .9, w), (rad * .58, w), (rad * .56, w * .5), (rad * .58, 0)], caps=(False, False), lm=.6, col=True, uvs=1.5)
# flatbed trailer
tx, ty = 17.5, -20.5; Rt = rot(np.radians(82)); T = lambda *p: tuple(V(tx, ty, 0) + Rt @ V(*p))
B.box((9, 2.4, .1), T(0, 0, 1.15), 'wood', (.8, .7, .6), R=Rt); [B.box((9, .16, .3), T(0, s * .5, .85), 'rust', DARK, R=Rt) for s in (-1, 1)]; [B.box((9.05, .06, .18), T(0, s * 1.2, 1.09), 'paint', RED, R=Rt, lm=.5, col=False) for s in (-1, 1)]
for x in (-3.4, -2.2):
    B.tube(T(x, -1.1, .5), T(x, 1.1, .5), .07, 'rust', DARK, n=10)
    for s in (-1, 1): tyre(*T(x, s * 1.15 + .14, .5), R=Rt @ rot(0, np.pi / 2)); B.cyl(.28, .1, T(x, s * 1.0 + .05, .5), 'rust', BEIGE, R=Rt @ rot(0, np.pi / 2), n=16, lm=.4, col=False)
for s in (-1, 1): B.box((.12, .12, .95), T(3.2, s * .6, .0), 'rust', DARK, R=Rt)
crate(*T(-2.8, .3, 0)[:2], 1.3, 1.25, rz=1.4); crate(*T(-1.3, -.2, 0)[:2], 1.1, 1.25, rz=1.5); crate(*T(1.8, .2, 0)[:2], 1.2, 1.25, rz=1.35)
for i in range(4): tyre(-11.5 + r.normal() * .04, -8 + r.normal() * .04, i * .27)
tyre(-12.6, -8.3, 0); tyre(-12.55, -8.25, .27)
R90 = rot(0, np.pi / 2)  # cable drum
for yy in (0, .95): B.cyl(.95, .07, (-3.2, -16 + yy, .95), 'wood', (.9, .8, .7), R=R90, n=28)
B.cyl(.55, .95, (-3.2, -15.05, .95), 'fabric', (.05, .05, .055), R=R90, n=24, caps=(False, False), uvs=1)
B.box((2.6, 1.3, 1.5), (-8, 1.6, .12), 'paint', YEL, bevel=.05); [B.box((.08, 1.0, .03), (-8.9 + i * .16, .935, .5 + 0), 'paint', DARK, R=rot(0, np.pi / 2) , lm=.3, col=False) for i in range(0)]; B.box((1.1, .02, .8), (-8.4, .94, .5), 'rust', DARK, lm=.5, col=False); B.tube((-7.2, 1.6, 1.6), (-7.2, 1.6, 2.2), .06, 'rust', STEEL)
B.box((2.8, 1.5, .14), (-8, 1.6, 0), 'conc'); B.box((3.6, 1.7, 1.25), (14.5, -31.5, .12), 'paint', GREEN, bevel=.04); B.box((3.7, 1.8, .06), (14.5, -31.5, 1.36), 'paint', DARK, bevel=.01)
crate(3.5, -25.5, 1.2); crate(4.8, -25.6, 1.0); crate(-7, -28, 1.2); crate(-7.1, -26.7, 1.1); crate(29, -15, 1.2); crate(29.1, -16.4, 1.0); crate(-31, -4, 1.2); crate(-29.8, -4.2, 1.0); crate(-30.5, -4.1, .9, 1.2); crate(-20, -6.4, 1.2); crate(-18.7, -6.2, 1.0)
for p in ((-10, -24.5, BLUE), (-10.5, -25, RED), (30.6, -30, BLUE), (31, -29.3, RED), (-31.5, -10, GREEN), (-31, -10.6, BLUE), (19.5, -31, RED)): barrel(*p)
pallet(-24, -9, rz=.5); pallet(6.4, -30, rz=.2); pallet(6.4, -30, .14, .3); rubble(-31.5, 1, 1.6, 40, .35); rubble(31.5, -21, 1.5, 34, .3); rubble(-1, 32, 1.4, 30, .3)
for x, y, a in ((0.5, 2.5, 0), (-12.5, -11.5, np.pi), (17, -8.5, np.pi / 2)):  # lamp posts
    B.box((.5, .5, .3), (x, y, 0), 'conc', bevel=.03); B.tube((x, y, .3), (x, y, 7), .075, 'paint', GREY, n=12, lm=.5, col=True); e = V(np.cos(a), np.sin(a), 0) * 1.4; B.tube((x, y, 6.9), V(x, y, 7.3) + e, .045, 'paint', GREY, n=8); B.box((.7, .28, .12), V(x, y, 7.25) + e * 1.15, 'paint', GREY, rz=a, bevel=.03, lm=.3, col=False)
for x in (-22, 4, 30):  # power poles outside
    B.cyl(.17, 10, (x, 37, 0), 'conc', n=12, r2=.12, lm=.3, col=False); B.box((2.4, .12, .14), (x, 37, 9.2), 'rust', STEEL, lm=.3, col=False)
for u in (-1.05, 0, 1.05):
    pr = None
    for x in np.linspace(-60, 60, 41): t = ((x + 22) % 26) / 26; p = V(x + u * .0, 37 + u * .0, 9.45 - 1.1 * 4 * t * (1 - t)) + V(0, u * .8, 0); pr is None or B.tube(pr, p, .012, 'paint', DARK, n=4, lm=.05); pr = p

# ---------- ground mask + puddles (R asphalt, G concrete, B water)
from scipy.ndimage import gaussian_filter as Gf
from PIL import Image
M = 1024; yy, xx = np.mgrid[0:M, 0:M]; gx = (xx + .5) / M * 72 - 36; gy = 36 - (yy + .5) / M * 72
def nz(s, sd): q = Gf(np.random.default_rng(sd).standard_normal((M, M)), s, mode='wrap'); return q / q.std()
rect = lambda x0, x1, y0, y1, f=.4: np.clip(np.minimum(np.minimum(gx - x0, x1 - gx), np.minimum(gy - y0, y1 - gy)) / f + .5, 0, 1)
asp = np.maximum.reduce([rect(-3, 33, -5, 30, 1.2), rect(0, 8, -34, 0, 1.0), rect(-32, 8, -12, 3.5, 1.2)]); w = np.clip(asp + (nz(14, 1) * .16 + nz(4, 2) * .10) * (asp > .02) * 1.0 - .1, 0, 1); w = np.clip((w - .35) * 3.2, 0, 1)
con = np.maximum.reduce([rect(-28.3, -3.7, 3.7, 28.3, .1), rect(-30.2, -13.8, -27.2, -14.8, .2), rect(-19.6, -13.4, .4, 4, .2), rect(-4, .2, 12.4, 18.6, .2)])
inside = np.maximum(rect(-28, -4, 4, 28, .1), rect(-30, -14, -27, -15, .1)); pu = np.clip((nz(22, 5) + nz(7, 6) * .28 - 1.35) * 3.5, 0, 1) * (1 - inside * .75) * np.clip(w + con + .35, 0, 1)
Image.fromarray((np.stack([w * (1 - con), con, pu], -1) * 255).astype(np.uint8)).save(f'{OUT}/ground_mask.png')

# ---------- pack + merge
vis = [p for p in B.prims if not p['mat'].startswith('no')]; B.prims = vis
print('prims', len(vis), 'tris', sum(len(p['I']) for p in vis)); f = B.pack(LM, 30 * LM / 4096, 2 if LM > 2048 else 1); print('lightmap pack', f)
tri = np.concatenate([c[0] for c in B.col]); names = sorted({c[1] for c in B.col}); mid = np.concatenate([np.full(len(c[0]) // 3, names.index(c[1]), np.uint8) for c in B.col])
q = np.stack([tri[:, 0], tri[:, 2], -tri[:, 1]], 1).astype(np.float32); open(f'{OUT}/level_col.bin', 'wb').write(q.tobytes() + mid.tobytes())
groups = {}
for p in vis:
    c = p['P'].mean(0); big = p['mat'] == 'ground'; groups.setdefault((p['mat'], 0 if big else int(c[0] > -2) + 2 * int(c[1] > 2)), []).append(p)
t3 = lambda a: np.stack([a[:, 0], a[:, 2], -a[:, 1]], 1).astype(np.float32); prims = []
for (m, k), ps in groups.items():
    off = np.cumsum([0] + [len(p['P']) for p in ps]); cat = lambda key: np.concatenate([p[key] for p in ps])
    L = cat('L'); L[:, 1] = 1 - L[:, 1]; U = cat('U'); U[:, 1] = -U[:, 1]
    prims.append(dict(name=f'{m}_{k}', mat=m, index=np.concatenate([p['I'] + o for p, o in zip(ps, off)]), attrs=dict(POSITION=t3(cat('P')), NORMAL=t3(cat('N')), TEXCOORD_0=U.astype(np.float32), TEXCOORD_1=np.round(np.clip(L, 0, 1) * 65535).astype(np.uint16), COLOR_0=np.concatenate([np.round(np.clip(cat('C'), 0, 1) * 255), np.full((off[-1], 1), 255)], 1).astype(np.uint8))))
gp = np.array(glass).reshape(-1, 3); gi = np.concatenate([[(4 * i, 4 * i + 1, 4 * i + 2), (4 * i, 4 * i + 2, 4 * i + 3)] for i in range(len(glass))]); gn = np.cross(gp[1::4] - gp[0::4], gp[2::4] - gp[0::4]); gn = np.repeat(gn / np.linalg.norm(gn, axis=1, keepdims=True), 4, 0)
prims.append(dict(name='glass', mat='glass', index=gi, attrs=dict(POSITION=t3(gp), NORMAL=t3(gn))))
glbio.write(f'{OUT}/level.glb', prims)

# ---------- Blender: bake
import bpy, mathutils
bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.max_bounces = 5; sc.cycles.diffuse_bounces = 5; sc.cycles.use_denoising = False; sc.render.bake.margin = 3; sc.render.threads_mode = 'AUTO'; sc.cycles.sample_clamp_indirect = 6
ALB = dict(conc=(.38, .37, .35), floor=(.36, .35, .33), brick=(.27, .145, .11), paint=(.62, .60, .58), rust=(.36, .28, .23), corr=(.6, .57, .54), wood=(.21, .155, .10), fabric=(.4, .38, .35), ground=(.16, .135, .11))
def mesh(name, P, I, uv, cols, img):
    me = bpy.data.meshes.new(name); me.vertices.add(len(P)); me.vertices.foreach_set('co', P.ravel()); me.loops.add(I.size); me.loops.foreach_set('vertex_index', I.ravel()); me.polygons.add(len(I)); me.polygons.foreach_set('loop_start', np.arange(0, I.size, 3)); me.update(calc_edges=True)
    me.uv_layers.new(name='LM').data.foreach_set('uv', uv[I.ravel()].ravel()); a = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT'); a.data.foreach_set('color', np.concatenate([cols, np.ones((len(cols), 1))], 1).ravel())
    ob = bpy.data.objects.new(name, me); sc.collection.objects.link(ob); m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; b = nt.nodes.get('Principled BSDF') or next(x for x in nt.nodes if x.type == 'BSDF_PRINCIPLED'); at = nt.nodes.new('ShaderNodeAttribute'); at.attribute_name = 'Col'; nt.links.new(at.outputs['Color'], b.inputs['Base Color']); b.inputs['Roughness'].default_value = 1
    for k in ('Specular IOR Level',): b.inputs[k].default_value = 0
    t = nt.nodes.new('ShaderNodeTexImage'); t.image = img; nt.nodes.active = t; me.materials.append(m); return ob
im = bpy.data.images.new('LM', LM, LM, alpha=False, float_buffer=True)
off = np.cumsum([0] + [len(p['P']) for p in vis]); P = np.concatenate([p['P'] for p in vis]); I = np.concatenate([p['I'] + o for p, o in zip(vis, off)]); L = np.concatenate([p['L'] for p in vis]); C = np.concatenate([p['C'] * ALB[p['mat']] for p in vis]); lvl = mesh('level', P, I, L, C, im)
# ambient-cube probes: 6 tiny quads per grid point, 2x2 texels each
NX, NY, NZ, ST, X0, Z = 35, 35, 3, 2.0, -34.0, (.9, 2.4, 5.0); PS = 512; quads, uvs = [], []; k = 0
AXS = [V(1, 0, 0), V(-1, 0, 0), V(0, 0, 1), V(0, 0, -1), V(0, -1, 0), V(0, 1, 0)]  # +x -x +y -y +z -z in three.js space
bvh = mathutils.bvhtree.BVHTree.FromPolygons(P.tolist(), I.tolist()); moved = 0
for iz in range(NZ):
    for iy in range(NY):
        for ix in range(NX):
            c = V(X0 + ix * ST, X0 + iy * ST, Z[iz])
            for tr in range(12):  # push out of solids
                hit = bvh.find_nearest(mathutils.Vector(c), .35)
                if hit[0] is None: 
                    h = bvh.ray_cast(mathutils.Vector(c), mathutils.Vector((.01, .02, 1)))
                    if h[0] is None or h[1].z < 0: break
                c = V(X0 + ix * ST, X0 + iy * ST, Z[iz]) + r.uniform(-1, 1, 3) * (.9, .9, .3) * (tr + 2) / 8; moved += 1
            for a in AXS:
                u = np.cross(a, V(.3, .5, .81)); u /= np.linalg.norm(u); w = np.cross(a, u); q = c + a * .012; e = .01; quads += [q - u * e - w * e, q + u * e - w * e, q + u * e + w * e, q - u * e + w * e]; tx_, ty_ = (k % (PS // 2)) * 2, (k // (PS // 2)) * 2; uvs += [(tx_, ty_), (tx_ + 2, ty_), (tx_ + 2, ty_ + 2), (tx_, ty_ + 2)]; k += 1
n = len(quads) // 4; PI = np.concatenate([np.stack([np.arange(n) * 4, np.arange(n) * 4 + 1, np.arange(n) * 4 + 2], 1), np.stack([np.arange(n) * 4, np.arange(n) * 4 + 2, np.arange(n) * 4 + 3], 1)])
pim = bpy.data.images.new('PR', PS, PS, alpha=False, float_buffer=True); prb = mesh('probes', np.array(quads), PI, np.array(uvs) / PS, np.full((len(quads), 3), .3), pim)
for a in ('visible_diffuse', 'visible_glossy', 'visible_shadow', 'visible_transmission'): setattr(prb, a, False)
env = np.roll(np.load(ENV), 1024, 1)[::-1]; ei = bpy.data.images.new('ENV', 2048, 1024, float_buffer=True); ei.colorspace_settings.name = 'Non-Color'; ei.pixels.foreach_set(np.concatenate([env, np.ones((1024, 2048, 1), np.float32)], -1).astype(np.float32).ravel())
w = bpy.data.worlds.new('W'); sc.world = w; w.use_nodes = True; nt = w.node_tree; et = nt.nodes.new('ShaderNodeTexEnvironment'); et.image = ei; bg = next(x for x in nt.nodes if x.type == 'BACKGROUND'); nt.links.new(et.outputs[0], bg.inputs[0])
sd = bpy.data.lights.new('Sun', 'SUN'); so = bpy.data.objects.new('Sun', sd); sc.collection.objects.link(so); so.rotation_mode = 'QUATERNION'; so.rotation_quaternion = mathutils.Vector(-SUN).to_track_quat('-Z', 'Y'); sd.angle = np.radians(.6)
def bake(ob, img, direct, indirect, spp, sun, bgs):
    sd.energy = float(sun[1]); sd.color = sun / sun[1]; bg.inputs[1].default_value = bgs; sc.cycles.samples = spp
    for o in sc.objects: o.select_set(False)
    ob.select_set(True); bpy.context.view_layer.objects.active = ob; f = {'DIRECT'} if direct else set()
    if indirect: f.add('INDIRECT')
    t = time.time(); bpy.ops.object.bake(type='DIFFUSE', pass_filter=f, use_clear=True); a = np.empty(img.size[0] * img.size[1] * 4, np.float32); img.pixels.foreach_get(a); print('bake', ob.name, img.size[0], spp, round(time.time() - t, 1), 's', flush=True); return a.reshape(img.size[1], img.size[0], 4)[..., :3][::-1]
if '--nobake' not in sys.argv:
    ONE = V(1, 1, 1); s_ = bake(lvl, im, True, False, max(8, SPP // 4), ONE, 0.0) * np.pi; a = bake(lvl, im, True, True, SPP, SUN_E, 1.0) * np.pi; ind = np.maximum(a - s_ * SUN_E, 0); np.savez(f'{OUT}/../.lm_raw.npz', ind=ind.astype(np.float16), sun=s_[..., 1].astype(np.float16))
    p1 = bake(prb, pim, True, False, 64, ONE, 0.0) * np.pi; p2 = bake(prb, pim, True, True, 256, SUN_E, 1.0) * np.pi; pr = np.maximum(p2 - p1 * SUN_E, 0)[::-1]; pr = pr.reshape(PS // 2, 2, PS // 2, 2, 3).mean((1, 3)).reshape(-1, 3)[:n].reshape(NZ, NY, NX, 6, 3); pr.astype('<f2').tofile(f'{OUT}/probes.bin'); print('probe mean', pr.mean((0, 1, 2)))

# ---------- grass + scatter
sunv = mathutils.Vector(SUN); inst = []; tries = 0
mask = np.asarray(Image.open(f'{OUT}/ground_mask.png'), np.float32) / 255; dens = nz(9, 77)
while len(inst) < 5200 and tries < 60000:
    tries += 1; x, y = r.uniform(-33.6, 33.6, 2); mx, my = int((x + 36) / 72 * M), int((36 - y) / 72 * M); hrd = mask[my, mx, 0] + mask[my, mx, 1]
    h = bvh.find_nearest(mathutils.Vector((x, y, .35)), 1.0); near = h[3] if h[0] is not None and h[0].z > .05 else 1.0
    if near < .06 or r.random() > np.clip((1 - hrd) * (.25 + .5 * np.clip(dens[my, mx], -.4, 1.5)) + (.55 if near < .35 and mask[my, mx, 1] < .5 else 0), 0, 1): continue
    dn = bvh.ray_cast(mathutils.Vector((x, y, 2.0)), mathutils.Vector((0, 0, -1)))
    if dn[0] is None or dn[0].z > .02: continue
    lit = sum(bvh.ray_cast(mathutils.Vector((x, y, zz)), sunv)[0] is None for zz in (.06, .16, .3)) / 3; op = sum(bvh.ray_cast(mathutils.Vector((x, y, .1)), mathutils.Vector(d), 6)[0] is None for d in ((0, 0, 1), (.7, 0, .7), (-.7, 0, .7), (0, .7, .7), (0, -.7, .7))) / 5
    inst.append((x, -y, r.uniform(0, 6.28), r.uniform(.5, 1.25) * (1.25 if near < .4 else 1), lit, .25 + .75 * op))
np.array(inst, '<f4').tofile(f'{OUT}/grass.bin'); print('grass', len(inst), 'tries', tries)
json.dump(dict(sun=[float(SUN[0]), float(SUN[2]), float(-SUN[1])], surf=names, tris=len(mid), probes=dict(n=[NX, NY, NZ], step=ST, x0=X0, z=Z), grass=len(inst)), open(f'{OUT}/level.json', 'w'))
