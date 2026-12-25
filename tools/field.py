"""Long-range valley for the sniper mode. usage: field.py <assets> [--fast]
x right, y away from the shooter, z up, metres; the hide is at the origin on a ridge.
Outputs field.glb (buildings, hide, tree prototypes; vertex colour rgb = tint, alpha = sky visibility), field_h.bin (heights: 2 m grid, then 40 m far grid), field_m.png (R road, G ploughed field, B forest floor), field_t.bin (trees), field_col.bin, field.json"""
import sys, os, json
sys.path.insert(0, os.path.dirname(__file__))
import bpy, mathutils, numpy as np, glbio
from geo import Builder, V, rot
from scipy.ndimage import gaussian_filter as Gf, map_coordinates
from PIL import Image
OUT = sys.argv[1]; r = np.random.default_rng(23)
sm = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
# ---------- height field
N, X0, Y0, ST = 513, -512., -64., 2.; gx, gy = np.meshgrid(X0 + np.arange(N) * ST, Y0 + np.arange(N) * ST)
def noise(shape, s, seed): q = Gf(np.random.default_rng(seed).standard_normal(shape), s, mode='wrap'); return q / q.std()
ROADS = [[(420, 300), (260, 318), (150, 300), (100, 302), (40, 340), (0, 372), (-60, 392), (-160, 380), (-300, 420), (-460, 410)], [(0, 372), (10, 430), (60, 480), (130, 520), (120, 575), (30, 610), (-40, 660), (-75, 712), (-70, 740)], [(100, 302), (20, 262), (-60, 232), (-105, 205)]]
def curve(p, k=24):
    p = np.array(p, float); p = np.concatenate([[2 * p[0] - p[1]], p, [2 * p[-1] - p[-2]]]); o = []
    for a, b, c, d in zip(p, p[1:], p[2:], p[3:]):
        t = np.linspace(0, 1, k, endpoint=False)[:, None]; o.append(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t ** 2 + (3 * b - a - 3 * c + d) * t ** 3))
    return np.concatenate([*o, p[-2:-1]])
RC = [curve(p) for p in ROADS]
def dist_line(c, X, Y):
    D = np.full(X.shape, 1e9)
    for a, b in zip(c[:-1], c[1:]):
        d = b - a; t = np.clip(((X - a[0]) * d[0] + (Y - a[1]) * d[1]) / (d @ d + 1e-9), 0, 1); D = np.minimum(D, np.hypot(X - a[0] - d[0] * t, Y - a[1] - d[1] * t))
    return D
BR = curve([(-520, 268), (-330, 300), (-190, 262), (-120, 268), (-20, 300), (70, 268), (150, 262), (300, 250), (520, 285)])
def far_h(X, Y):
    """everything beyond the detailed square: wooded hills, then mountains"""
    R = np.hypot(X, Y - 400); a = np.arctan2(X, Y - 400); k = sm(520, 1500, R); q = 90 * k * (1 + .45 * np.sin(a * 5 + 1.3) + .3 * np.sin(a * 11 + .4) + .16 * np.sin(a * 23 + 2)); m = sm(1500, 3900, R) * 330 * (.55 + .3 * np.sin(a * 3 + 2.6) + .22 * np.sin(a * 9 + .7) + .12 * np.sin(a * 21) + .07 * np.sin(a * 47 + 1)) * (.35 + .65 * sm(-.6, .5, np.cos(a))); return q + np.maximum(m, 0)
def base(X, Y):
    front = np.where(Y > 4, 36 * np.exp(-(np.maximum(Y, 4) - 4) / 48), 36 - .10 * (4 - Y)); side = 1 + .10 * np.sin(X * .021 + .6)  # concave, so the brow of the ridge never hides the valley
    h = front * side + 26 * sm(0, 1, (Y - 505) / 215) + 44 * sm(0, 1, (Y - 640) / 270)
    h = h + 46 * sm(215, 470, np.abs(X + 10 * np.sin(Y * .012))) * (.6 + .4 * sm(60, 400, Y)); return h + .35 * far_h(X, Y) * sm(380, 700, np.hypot(X, Y - 400))
H = base(gx, gy); k = sm(20, 120, gy) + sm(-10, -40, gy); H += k * (noise((N, N), 26, 1) * 1.9 + noise((N, N), 9, 2) * .55 + noise((N, N), 3.4, 3) * .13) + sm(520, 640, gy) * noise((N, N), 14, 9) * 2.2
D = dist_line(BR, gx, gy); H -= 2.6 * np.exp(-(D / 5.5) ** 2) + .8 * np.exp(-(D / 16) ** 2)
road = np.minimum.reduce([dist_line(c, gx, gy) for c in RC]); Hs = Gf(H, 5); w = 1 - sm(3.2, 8.5, road); H = H * (1 - w) + (Hs + .12) * w
PADS = []
def level_pad(x, y, rad, soft=7, z=None):
    global H
    d = np.hypot(gx - x, gy - y); z = float(H[(d < rad)].mean()) if z is None else z; w = 1 - sm(rad, rad + soft, d); H = H * (1 - w) + z * w; PADS.append((x, y, rad)); return z
hz = level_pad(0, .2, 5.6, 1.5, 36.)
FARM, CHECK, VILL, TOWER, POST = (-82, 214), (106, 300), (-14, 402), (148, 528), (-66, 742)
SITES = []
def site(x, y, rad): z = level_pad(x, y, rad); SITES.append((x, y, rad)); return z
HOUSES = [(-96, 226, 12, 11, 7, 3.0, 'brick', 1), (-66, 200, -70, 14, 8, 4.6, 'wood', 0), (-46, 384, 24, 10, 7.5, 5.8, 'plaster', 1), (-20, 416, -8, 11, 7, 3.1, 'brick', 2), (14, 394, 62, 9, 7, 5.6, 'brick', 1), (34, 428, -20, 12, 7, 3.2, 'plaster', 1), (-58, 424, 80, 9, 7, 3.1, 'plaster', 2), (-86, 408, 10, 10, 7, 3.1, 'brick', 1), (62, 356, 28, 12, 7, 3.1, 'brick', 2), (168, 512, 15, 10, 6.5, 3.0, 'brick', 1), (122, 312, 4, 5.4, 4, 2.7, 'conc', 3)]
for h in HOUSES: site(h[0], h[1], np.hypot(h[3], h[4]) / 2 + 1)
site(2, 446, 11); site(142, 534, 5); site(*POST, 15); site(-30, 716, 8)
def hz_(x, y): return float(map_coordinates(H, [[(y - Y0) / ST], [(x - X0) / ST]], order=1)[0])
gz = lambda x, y: V(x, y, hz_(x, y))

# ---------- parts
B = Builder(dict(conc=.25, brick=.5, paint=.5, rust=.5, corr=.5, wood=.55, fabric=2.2, plaster=.25, rock=.35), 7)
STEEL, DARK, OLIVE = (.22, .24, .25), (.10, .095, .09), (.12, .13, .075)
def bags(x, y, z, rz, n=5, rows=4, lo=False):
    R = rot(rz); a, b = (9, 5) if lo else (17, 9); th = np.linspace(0, 2 * np.pi, a); ph = np.linspace(-np.pi / 2, np.pi / 2, b); sg = lambda a, e: np.sign(a) * np.abs(a) ** e
    for k in range(rows):
        for i in range(n - (k % 2)):
            w = V(.29, .19, .088) * r.uniform(.95, 1.06, 3); v, nr = [], []
            for p in ph:
                for t in th: q = V(sg(np.cos(p), .5) * sg(np.cos(t), .6), sg(np.cos(p), .5) * sg(np.sin(t), .6), sg(np.sin(p), .8)); q[2] += .13 * np.sin(q[0] * 3 + i) * (1 - abs(q[2])); v.append(q * w); m = V(np.cos(p) * np.cos(t) / w[0], np.cos(p) * np.sin(t) / w[1], np.sin(p) / w[2]); nr.append(m / np.linalg.norm(m))
            m = len(th); F = [(j * m + c, j * m + c + 1, (j + 1) * m + c + 1, (j + 1) * m + c) for j in range(len(ph) - 1) for c in range(m - 1)]
            u = (i - (n - 1 - (k % 2)) / 2) * .55 + r.normal() * .01; B.poly(v, F, 'fabric', np.array((.62, .52, .36)) * r.uniform(.72, 1.0), V(x, y, z + .085 + k * .158) + R @ V(u, r.normal() * .015, 0), R @ rot(r.normal() * .06), normals=np.array(nr), col=False)
    B.box((n * .55, .36, rows * .16), (x, y, z), 'nofabric', R=R)
def log(a, b, rad, c=(.62, .55, .48), col=True, n=12): B.tube(a, b, rad, 'wood', np.array(c) * r.uniform(.8, 1.1), n=n, col=col)
def house(x, y, rz, w, d, h, wall, ruin):
    """gabled house with real openings. ruin 1 whole, 2 roof half gone, 3 guard hut with a flat roof, 0 barn"""
    z = hz_(x, y) - .02; rz = np.radians(rz); R = rot(rz); o = V(x, y, z); P = lambda *p: tuple(o + R @ V(*p)); t = .34; hw, hd = w / 2, d / 2
    mat, col = ('conc', (1.45, 1.36, 1.18)) if wall == 'plaster' else (wall, (.8, .78, .76) if wall == 'wood' else (1, 1, 1)); st = 2 if h > 5 else 1; fh = h / st
    def ops(L, door):
        n = max(1, int(L / 3.1)); o_ = []
        for s in range(st):
            for i in range(n):
                c = L * (i + .5) / n
                if s == 0 and door and i == n // 2: o_.append((c - .55, c + .55, 0, 2.15) if ruin else (c - 1.7, c + 1.7, 0, 3.2))
                elif ruin: o_.append((c - .5, c + .5, s * fh + .95, s * fh + 2.2))
                elif s == st - 1 and i != n // 2: o_.append((c - .45, c + .45, h - 1.3, h - .5))
        return o_
    if ruin == 3: ops = lambda L, door: [(L / 2 - .5, L / 2 + .5, 0, 2.1)] if door == 2 else [(.7, L - .7, 1.05, 2.0)]
    c4 = [(-hw, -hd), (hw, -hd), (hw, hd), (-hw, hd)]; sides = [(c4[0], c4[1], w, 1 if ruin != 3 else 0), (c4[1], c4[2], d, 0), (c4[2], c4[3], w, 1 if ruin != 3 else 2), (c4[3], c4[0], d, 0)]
    for (a, b, L, door) in sides:
        A, Bq = V(*P(*a, 0)), V(*P(*b, 0)); O = ops(L, door); B.wall(A[:2], Bq[:2], h, t, mat, O, z0=z, color=col); dr = (Bq - A) / L; nn = V(dr[1], -dr[0], 0); Rw = np.stack([dr, -nn, V(0, 0, 1)], 1)
        for q in O:
            c = A + dr * (q[0] + q[1]) / 2; ww = q[1] - q[0]
            if q[2] > .3:  # sill, frame, muntins and a dark broken pane
                B.box((ww + .24, t + .12, .07), c + (0, 0, q[2] - .06), 'conc', (.95, .92, .86), R=Rw, col=False)
                if ruin in (1, 2) and wall != 'wood':
                    fc = np.array([(.62, .60, .54), (.20, .27, .22), (.30, .20, .13)][int(r.integers(3))]); hh = q[3] - q[2]
                    for u in (-ww / 2 + .035, 0, ww / 2 - .035): B.box((.05, .05, hh), c + dr * u + nn * .06 + (0, 0, q[2]), 'wood', fc * 1.6, R=Rw, col=False)
                    for u in (0, hh * .6, hh - .05): B.box((ww, .045, .05), c + nn * .06 + (0, 0, q[2] + u), 'wood', fc * 1.6, R=Rw, col=False)
                    if r.random() < .45: B.box((ww / 2, .04, hh + .05), c + dr * (ww * .78) * (1 if r.random() < .5 else -1) + nn * (t / 2 + .04) + (0, 0, q[2]), 'wood', fc * 1.4, R=Rw, col=False)
            elif ruin == 1 and r.random() < .6: B.box((ww - .06, .05, q[3] - .03), c + nn * -.02, 'wood', (.5, .42, .34), R=Rw)
            B.box((ww + .3, t + .04, .16), c + (0, 0, q[3]), 'conc' if wall != 'wood' else 'wood', (.8, .77, .72), R=Rw, col=False)
    B.box((w - .3, d - .3, .06), P(0, 0, -.02), 'wood' if ruin else 'rock', (.45, .42, .40), R=R)
    if st > 1: B.box((w - .4, d - .4, .16), P(0, 0, fh - .1), 'wood', (.4, .36, .32), R=R)
    if ruin == 3: B.box((w + .7, d + .7, .16), P(0, 0, h), 'corr', (.55, .52, .5), R=R); return
    e = .45; rise = d * (.46 if ruin else .36); rc = (.75, .34, .24) if wall != 'wood' else (.8, .62, .52); x1 = hw + e; x0 = -hw - e if ruin != 2 else -hw + w * .42
    for sg in (-1, 1): B.poly([(sg * hw + dx, yy, zz) for dx in (-t / 2, t / 2) for yy, zz in ((-hd - .1, h), (hd + .1, h), (0, h + rise * (hd / (hd + e)) + .02))], [(0, 2, 1), (3, 4, 5), (0, 1, 4, 3), (1, 2, 5, 4), (2, 0, 3, 5)], mat, col, o, R)
    for sg in (-1, 1):  # two slopes of tiles or sheet, thick enough to show an edge
        a = V(0, 0, h + rise); b = V(0, sg * (hd + e), h - rise * e / hd); n = np.cross(V(1, 0, 0), b - a); n = n / np.linalg.norm(n); n = n if n[2] > 0 else -n; k = 9; L = np.linalg.norm(b - a)
        for i in range(k if ruin and wall != 'wood' else 1):
            kk = k if ruin and wall != 'wood' else 1; p, q = a + (b - a) * i / kk, a + (b - a) * (i + 1.12 if kk > 1 else 1) / kk; u = n * (.05 if kk > 1 else .03); up = n * .035 * (1 if kk > 1 else 0); X_ = lambda s, v_: (s, v_[1], v_[2]); xj = x0 + (r.uniform(-.5, 1.1) if ruin == 2 else 0)
            v = [X_(xj, p), X_(x1, p), X_(x1, q + up), X_(xj, q + up), X_(xj, p + u), X_(x1, p + u), X_(x1, q + up + u), X_(xj, q + up + u)]; F = [(0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)]; B.poly(v, F if sg > 0 else [f[::-1] for f in F], 'brick' if ruin and wall != 'wood' else 'corr', np.array(rc) * r.uniform(.85, 1.1) * (1.15 if ruin else 1), o, R, uvs=1.1 if ruin and wall != 'wood' else None)
        for s in np.arange(-hw, hw + .1, 1.1): B.beam(P(s, 0, h + rise - .06), P(s, sg * (hd + e - .1), h - rise * e / hd - .04), .09, 'wood', (.5, .44, .38), h=.14)
    if ruin: B.box((.7, .6, rise + 1.0), P(hw * .45, hd * .32, h), 'brick', (.85, .8, .78), R=R); B.box((.86, .76, .12), P(hw * .45, hd * .32, h + rise + 1.0), 'conc', R=R, col=False)
    if ruin == 2:
        for i in range(26): a = r.uniform(0, 6.3); q = r.uniform(.2, 2.4); s = r.uniform(.15, .5); B.box((s, s * .7, s * .5), P(-hw + 1 + np.cos(a) * q, -hd - .3 + np.sin(a) * q * .7, -.05), 'brick', np.full(3, r.uniform(.7, 1.05)), R=R @ rot(a, a * .2, .2), col=s > .35)
def stone_wall(pts, h=.95, t=.5):
    for a, b in zip(pts[:-1], pts[1:]):
        L = np.hypot(b[0] - a[0], b[1] - a[1]); k = max(1, int(L / 2.2))
        for i in range(k):
            p, q = [V(*a) + (V(*b) - V(*a)) * s / k for s in (i, i + 1)]; za, zb = hz_(*p), hz_(*q); rz = np.arctan2(q[1] - p[1], q[0] - p[0]); g = h * r.uniform(.82, 1.08) * (.35 if r.random() < .07 else 1); d = V(-np.sin(rz), np.cos(rz)) * t / 2; v = [(*(c + s * d * f), zz + e) for f, e in ((1.15, -.4), (.8, g)) for c, zz, s in ((p, za, -1), (q, zb, -1), (q, zb, 1), (p, za, 1))]
            B.poly(v, [(3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], 'rock', np.full(3, r.uniform(.85, 1.1)))
def fence(pts, h=1.1):
    for a, b in zip(pts[:-1], pts[1:]):
        L = np.hypot(b[0] - a[0], b[1] - a[1]); k = max(1, int(L / 2.6)); q = [gz(*(V(*a) + (V(*b) - V(*a)) * i / k)) for i in range(k + 1)]
        for p in q: B.box((.11, .11, h + .1), p - (0, 0, .1), 'wood', np.full(3, r.uniform(.6, .9)), rz=r.uniform(-.2, .2), col=False)
        for p, s in zip(q[:-1], q[1:]):
            for zz in (.45, .92): B.beam(p + (0, 0, zz + r.normal() * .03), s + (0, 0, zz + r.normal() * .03), .035, 'wood', np.full(3, r.uniform(.6, .9)), h=.11)
def crate(x, y, z, s=.8, h=.6, rz=0, c=OLIVE):
    R = rot(rz); cc = np.array(c) * 5; B.box((s, s * .7, h), (x, y, z), 'wood', cc, R=R, bevel=.01)
    for u in (-.38, .38): B.box((.07, s * .7 + .04, h + .03), V(x, y, z) + R @ V(u * s, 0, -.005), 'wood', cc * .8, R=R, col=False)
def drum(x, y, z, c): B.cyl(.29, .88, (x, y, z), 'paint', c, n=18); B.cyl(.302, .03, (x, y, z + .29), 'paint', c, n=18, col=False); B.cyl(.302, .03, (x, y, z + .58), 'paint', c, n=18, col=False)
def rockpile(x, y, s, n=7):
    for i in range(n):
        a = r.uniform(0, 6.3); q = s * r.uniform(0, 1); e = s * r.uniform(.35, .9); v = np.array([(np.cos(t) * np.cos(p), np.sin(t) * np.cos(p), np.sin(p)) for p in np.linspace(-1.2, 1.4, 5) for t in np.arange(7) / 7 * 6.283]); v *= (1 + r.uniform(-.2, .2, (len(v), 1))); F = [(j * 7 + i_, j * 7 + (i_ + 1) % 7, j * 7 + 7 + (i_ + 1) % 7, j * 7 + 7 + i_) for j in range(4) for i_ in range(7)] + [tuple(range(28, 35))]; p = V(x + np.cos(a) * q, y + np.sin(a) * q); B.poly(v * (e, e * r.uniform(.6, 1), e * .62), F, 'rock', np.full(3, r.uniform(.8, 1.15)), gz(*p) + (0, 0, e * .15), rot(a), uvs=.4)
def truck(x, y, rz):
    """burnt-out lorry"""
    z = hz_(x, y); R = rot(rz); o = V(x, y, z); P = lambda *p: o + R @ V(*p); c = (.62, .5, .42)
    B.box((2.1, 6.2, .18), P(0, 0, .78), 'rust', c, R=R); B.box((2.1, 1.0, .75), P(0, 2.65, .95), 'rust', c, R=R, bevel=.08); B.box((2.15, .08, 1.0), P(0, 2.1, .95), 'rust', c, R=R); B.box((2.15, .08, 1.7), P(0, .75, .95), 'rust', c, R=R)
    for s in (-1, 1): B.box((.07, 1.4, .8), P(s * 1.05, 1.42, .95), 'rust', c, R=R); [B.box((.08, .08, .9), P(s * 1.05, u, 1.75), 'rust', c, R=R, col=False) for u in (.8, 2.05)]; B.box((.06, 3.6, .55), P(s * 1.05, -1.3, .95), 'rust', c, R=R); [B.cyl(.46, .28, P(s * .82 - .14, u, .46), 'rust', DARK, R=R @ rot(0, 0, np.pi / 2), n=18) for u in (2.3, -1.2, -2.3)]; [B.box((.06, .06, 1.7), P(s * 1.0, u, .95), 'rust', c, R=R, col=False) for u in (-3, -1.3, .5)]
    B.box((2.2, 1.45, .07), P(0, 1.42, 2.62), 'rust', c, R=R); [B.beam(P(-1, u, 2.65), P(1, u, 2.65), .06, 'rust', c) for u in (-3, -1.3, .5)]

# ---------- the hide: a dug-in log post on the brow
Z = 36.
for i in range(23): B.box((.235, 4.7, .05), (-2.64 + i * .24, -.35, Z - .035), 'wood', np.array((.70, .62, .54)) * r.uniform(.75, 1.1), col=False)
B.box((6.4, 5.2, .1), (0, -.3, Z - .10), 'none')
for k in range(2): bags(0, 1.72 + k * .36, Z - .02, 0, 10, 6 - k)
bags(-2.72, .1, Z - .02, np.pi / 2, 6, 6); bags(2.72, .1, Z - .02, np.pi / 2, 6, 6); bags(-2.2, -2.55, Z - .02, 0, 3, 8); bags(2.2, -2.55, Z - .02, 0, 3, 8)
B.box((5.0, .30, .055), (0, 1.62, Z + .945), 'wood', (.62, .54, .46), bevel=.008)  # shooting shelf along the parapet
for s in (-1, 1):
    for y in (1.75, -.4, -2.5): log((s * 2.72, y, Z - .1), (s * 2.72, y, Z + 2.35), .085)
    log((s * 2.72, -2.9, Z + 2.40), (s * 2.72, 2.35, Z + 2.30), .095); [B.box((.045, 4.4, .19), (s * 2.86, -.4, Z + 1.05 + i * .2), 'wood', np.array((.6, .53, .46)) * r.uniform(.8, 1.05)) for i in range(6)]
for i in range(27): y = -2.85 + i * .2; log((-3.05 + r.normal() * .06, y, Z + 2.50 - y * .019), (3.05 + r.normal() * .06, y, Z + 2.50 - y * .019), .096, col=False, n=9)
B.box((6.2, 5.4, .1), (0, -.25, Z + 2.52), 'none')
for i in range(8): B.box((5.9, .72, .012), (0, -2.6 + i * .7, Z + 2.62 - i * .013), 'fabric', np.array((.28, .27, .17)) * r.uniform(.8, 1.1), R=rot(r.normal() * .01, .02), col=False)
crate(-2.05, -1.9, Z, .95, .5, .1); crate(-2.1, -1.9, Z + .5, .75, .36, -.15, (.10, .095, .06)); crate(2.05, -.2, Z, .9, .42, 1.5); drum(2.3, -1.95, Z, (.17, .19, .11))
B.box((1.05, .52, .05), (-2.0, .85, Z + .74), 'wood', (.7, .6, .5), bevel=.006); [B.box((.06, .06, .74), (-2.0 + a * .45, .85 + b * .2, Z), 'wood', (.6, .5, .42), col=False) for a in (-1, 1) for b in (-1, 1)]
B.box((.34, .25, .20), (-2.2, .85, Z + .79), 'paint', (.13, .145, .085), bevel=.012); B.tube((-2.32, .92, Z + .99), (-2.38, .96, Z + 2.2), .004, 'paint', DARK, n=5); [B.cyl(.018, .02, (-2.28 + i * .07, .73, Z + .89), 'paint', DARK, R=rot(0, np.pi / 2), n=10, col=False) for i in range(3)]
# ---------- farm, village, checkpoint, tower, hill post
for h in HOUSES: house(*h)
stone_wall([(-112, 210), (-108, 192), (-84, 184), (-56, 186)]); stone_wall([(-52, 214), (-60, 232), (-84, 242)]); fence([(-52, 190), (-20, 196), (-6, 214), (-14, 236)]); fence([(-120, 236), (-150, 250), (-176, 240)])
for i in range(9): x, y = [(-74, 222), (-72.4, 222.6), (-73.2, 222.2), (-40, 208), (-30, 218), (-26, 204), (-130, 226), (-138, 214), (-22, 226)][i]; z = hz_(x, y); B.cyl(.72, 1.25, (x, y, z + .68 + (1.15 if i == 2 else 0)), 'hay', (.62, .50, .27), R=rot(r.uniform(0, 3)) @ rot(0, np.pi / 2) @ np.eye(3), n=20)
z = hz_(-88, 206); B.cyl(.85, .85, (-88, 206, z), 'rock', n=20, inner=.62); [B.box((.12, .12, 1.9), (-88 + s, 206, z), 'wood', (.6, .5, .4)) for s in (-.8, .8)]; log((-88.9, 206, z + 1.85), (-87.1, 206, z + 1.85), .07)
for p, a, n in (((99, 294.5), .1, 6), ((112.5, 295.5), -.15, 5), ((93.5, 304), 1.4, 4), ((116, 306), 1.7, 4)): bags(*p, hz_(*p) - .04, a, n, 6, True)
for x, y in ((98, 299), (101.5, 304)): z = hz_(x, y); B.poly([(sx * 1.2, a, b) for sx in (-1, 1) for a, b in ((-.3, 0), (.3, 0), (.12, .82), (-.12, .82))], [(3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], 'conc', (.9, .9, .88), (x, y, z), rot(.5))
z = hz_(109, 299); B.box((.18, .18, 1.1), (109, 299.4, z), 'paint', (.3, .3, .3)); [B.box((.7, .07, .10), (108.6 - i * .7, 299.4, z + 1.02 + i * .012), 'paint', (.62, .08, .06) if i % 2 else (.75, .74, .7), col=False) for i in range(9)]
for x, y in ((118, 302), (118.7, 302.4), (90, 296)): drum(x, y, hz_(x, y), (.32, .14, .06))
truck(74, 316, 1.05); truck(-34, 398, -.5); truck(-52, 668, 2.2); crate(114, 298, hz_(114, 298), 1.0, .6, .3); crate(96, 306, hz_(96, 306), .9, .6, 1)
x, y = 2, 446; z = hz_(x, y); R = rot(.18); P = lambda *p: V(x, y, z) + R @ V(*p)  # chapel with a square bell tower
for a, b, L, O in ((( -4, -7), (4, -7), 8, [(3.2, 4.8, 0, 2.7)]), ((4, -7), (4, 8), 15, [(q, q + 1, 2.0, 4.6) for q in (2, 5.4, 8.8, 12)]), ((4, 8), (-4, 8), 8, [(3.4, 4.6, 2.4, 4.8)]), ((-4, 8), (-4, -7), 15, [(q, q + 1, 2.0, 4.6) for q in (2, 5.4, 8.8, 12)])): B.wall(P(*a, 0)[:2], P(*b, 0)[:2], 6, .6, 'conc', O, z0=z, color=(1.5, 1.42, 1.24))
for sg in (-1, 1): v = [(xx, yy, zz + k) for k in (0, .12) for xx, zz in ((0, 10.4), (sg * 4.7, 5.6)) for yy in (-4.2, 8.5)]; F = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]; B.poly(v, F if sg < 0 else [f[::-1] for f in F], 'brick', (.62, .33, .25), (x, y, z), R, uvs=1.1)
B.poly([(xx, 8.1 + k, zz) for k in (0, -.5) for xx, zz in ((-4.2, 6), (4.2, 6), (0, 10.2))], [(0, 2, 1), (3, 4, 5), (0, 1, 4, 3), (1, 2, 5, 4), (2, 0, 3, 5)], 'conc', (1.5, 1.42, 1.24), (x, y, z), R); B.box((7, 14, .1), P(0, .5, 0), 'conc', (.6, .58, .55), R=R)
for a, b in (((-2.2, -8.4), (2.2, -8.4)), ((2.2, -8.4), (2.2, -4)), ((2.2, -4), (-2.2, -4)), ((-2.2, -4), (-2.2, -8.4))): B.wall(P(*a, 0)[:2], P(*b, 0)[:2], 15, .55, 'conc', [(1.6, 2.8, 11.2, 13.6), (1.9, 2.5, 6, 7.4)] + ([(1.5, 2.9, 0, 2.7)] if a[1] == b[1] else []), z0=z, color=(1.5, 1.42, 1.24))
B.box((4.0, 4.0, .2), P(0, -6.2, 10.6), 'wood', (.5, .45, .4), R=R); B.box((5.1, 5.1, .25), P(0, -6.2, 15), 'conc', (1.2, 1.15, 1), R=R); B.poly([(-2.5, -2.5, 0), (2.5, -2.5, 0), (2.5, 2.5, 0), (-2.5, 2.5, 0), (0, 0, 6.5)], [(0, 1, 4), (1, 2, 4), (2, 3, 4), (3, 0, 4), (3, 2, 1, 0)], 'corr', (.42, .5, .46), P(0, -6.2, 15.25), R); B.box((.08, .08, 1.7), P(0, -6.2, 21.6), 'rust', STEEL, R=R, col=False); B.box((.8, .08, .08), P(0, -6.2, 22.7), 'rust', STEEL, R=R, col=False)
stone_wall([(-9, 434), (-11, 456), (8, 462), (16, 444), (12, 436)], 1.05); stone_wall([(-32, 372), (-10, 380), (6, 384)]); stone_wall([(24, 412), (48, 408), (54, 430)]); fence([(-100, 396), (-76, 392), (-66, 372)]); fence([(70, 342), (92, 352), (84, 378), (50, 372)])
for i in range(13): x_, y_ = (-7 + (i % 5) * 3.1, 448 + (i // 5) * 3.6); x_ -= 14 if i % 2 else 0; z_ = hz_(x_, y_); B.box((.55, .14, r.uniform(.6, 1.1)), (x_, y_, z_ - .05), 'rock', (1, 1, 1), R=rot(r.normal() * .1, r.normal() * .09), col=True)
x, y = 142, 534; z = hz_(x, y)  # water tower
for a in range(4): t0, t1 = np.pi / 4 + a * np.pi / 2, np.pi / 4 + (a + 1) * np.pi / 2; q = lambda t, k: V(x + np.cos(t) * (3.0 - k * .9), y + np.sin(t) * (3.0 - k * .9), z + k * 12); B.beam(q(t0, 0), q(t0, 1), .22, 'rust', (.7, .6, .55), col=True); [(B.beam(q(t0, k), q(t1, k), .1, 'rust', (.7, .6, .55)), B.beam(q(t0, k), q(t1, k - .33), .05, 'rust', (.7, .6, .55))) for k in (.33, .66, 1)]
B.cyl(3.3, .15, (x, y, z + 12), 'rust', (.7, .6, .55), n=28); B.cyl(2.5, 4.2, (x, y, z + 12.15), 'paint', (.46, .50, .48), n=28, prof=[(1.2, -.6), (2.5, 0), (2.5, 3.6), (2.62, 3.66), (0, 5.0)], caps=(True, False)); [B.tube((x + np.cos(a) * 3.2, y + np.sin(a) * 3.2, z + 12), (x + np.cos(a) * 3.2, y + np.sin(a) * 3.2, z + 13.1), .025, 'rust', STEEL, n=5) for a in np.arange(14) / 14 * 6.283]; [B.tube((x + np.cos(a) * 3.2, y + np.sin(a) * 3.2, z + h_), (x + np.cos(a + .449) * 3.2, y + np.sin(a + .449) * 3.2, z + h_), .022, 'rust', STEEL, n=5) for a in np.arange(14) / 14 * 6.283 for h_ in (12.55, 13.1)]
rockpile(128, 514, 1.6); stone_wall([(130, 540), (124, 526), (134, 512)]); crate(150, 520, hz_(150, 520), 1.1, .8, .4); truck(178, 530, .4)
x, y = POST  # hill post: sandbag ring, bunker, aerial
for a in np.radians([-100, -72, -44, -16, 12, 168, 196, 224]): p = (x + np.cos(a) * 8.6, y + np.sin(a) * 8.6); bags(*p, hz_(*p) - .05, a + np.pi / 2, 7, 6, True)
z = hz_(x, y + 5); B.wall((x - 3.6, y + 3), (x + 3.6, y + 3), 2.3, .45, 'conc', [(1.2, 5.2, 1.15, 1.75), (5.8, 6.8, 0, 2.0)], z0=z); B.wall((x + 3.6, y + 3), (x + 3.6, y + 8), 2.3, .45, 'conc', z0=z); B.wall((x + 3.6, y + 8), (x - 3.6, y + 8), 2.3, .45, 'conc', z0=z); B.wall((x - 3.6, y + 8), (x - 3.6, y + 3), 2.3, .45, 'conc', z0=z); B.box((8.2, 6, .4), (x, y + 5.5, z + 2.3), 'conc', (.95, .95, .92)); [bags(x - 2.6 + i * 2.6, y + 2.75, z + 2.7, 0, 5, 2, True) for i in range(3)]
z = hz_(x + 7, y + 6); B.tube((x + 7, y + 6, z), (x + 7, y + 6, z + 13), .06, 'paint', (.4, .42, .4), n=8, col=True); [B.tube((x + 7, y + 6, z + 11), (*(V(x + 7, y + 6) + V(np.cos(a), np.sin(a)) * 6), hz_(x + 7 + np.cos(a) * 6, y + 6 + np.sin(a) * 6)), .008, 'paint', DARK, n=4) for a in (.3, 2.4, 4.5)]
for i in range(4): crate(x - 4 + i * 1.1, y - 3 - (i % 2), hz_(x - 4 + i * 1.1, y - 3 - (i % 2)), .9, .55, i)
drum(x + 5, y - 1, hz_(x + 5, y - 1), (.17, .19, .11)); drum(x + 5.7, y - .6, hz_(x + 5.7, y - .6), (.32, .14, .06)); bags(-30, 712, hz_(-30, 712) - .05, 0, 9, 6, True); bags(-35, 714, hz_(-35, 714) - .05, 1.2, 5, 6, True); bags(-25, 714, hz_(-25, 714) - .05, -1.2, 5, 6, True)
for q in ((-120, 690, 2.4), (20, 700, 2.0), (-150, 620, 2.2), (70, 660, 2.6), (-10, 640, 1.6), (200, 420, 2.2), (-190, 330, 2.2), (30, 150, 1.4), (-60, 140, 1.6), (90, 215, 1.5), (60, 560, 1.8), (-110, 560, 2.2), (6, 30, 1.0), (-9, 24, 1.2)): rockpile(*q)
prev = None  # power line along the road
for i in range(0, len(RC[0]), 9):
    c = RC[0][i]; d = RC[0][min(i + 1, len(RC[0]) - 1)] - RC[0][max(i - 1, 0)]; a = np.arctan2(d[1], d[0]); p = c + V(-np.sin(a), np.cos(a)) * 6.5
    if prev is not None and np.hypot(*(p - prev[0])) < 36: continue
    q = gz(*p); log(q - (0, 0, .3), q + (0, 0, 7.6), .12, (.5, .45, .4), n=8); B.box((1.7, .1, .12), q + (0, 0, 7.1), 'wood', (.5, .45, .4), rz=a + np.pi / 2, col=False); tip = [q + rot(a + np.pi / 2) @ V(s, 0, 7.28) for s in (-.75, 0, .75)]
    if prev is not None:
        for u, v_ in zip(prev[1], tip): s = [u + (v_ - u) * t - V(0, 0, 4 * 1.1 * t * (1 - t)) for t in np.linspace(0, 1, 9)]; [B.tube(m, n_, .014, 'paint', DARK, n=3) for m, n_ in zip(s[:-1], s[1:])]
    prev = (p, tip)

# ---------- trees: spruce, bare birch, thicket. Twigs and needles are cards on an atlas drawn below (2 x 2 cells)
def card(o, d, up, L, w, cell, bend=0, dark=1., roll=0):
    """a strip from o along d, curved down by bend; returns verts, normals, uvs, faces"""
    d = d / np.linalg.norm(d); s = np.cross(d, up); s = s / (np.linalg.norm(s) + 1e-9); n = np.cross(s, d); s, n = s * np.cos(roll) + n * np.sin(roll), n * np.cos(roll) - s * np.sin(roll); v, u, c = [], [], []; k = 3; cx, cy = cell
    for i in range(k):
        t = i / (k - 1); p = o + d * L * t - V(0, 0, 1) * bend * L * t * t
        for e in (-1, 1): v.append(p + s * e * w / 2); u.append((cx + .5 * (.02 + .96 * t), cy + .5 * (.5 + .48 * e))); c.append(dark * (.55 + .45 * t))
    return np.array(v), np.array(u), np.array(c), [(0, 2, 3), (0, 3, 1), (2, 4, 5), (2, 5, 3)]
def tree(kind, seed):
    q = np.random.default_rng(seed); W, F = [[], [], [], [], 0], [[], [], [], [], 0]
    def add(T, v, n, u, c, f): T[0].append(v); T[1].append(n); T[2].append(u); T[3].append(np.stack([np.ones(len(v))] * 3 + [c], 1)); T.append(np.array(f) + T[4]); T[4] += len(v)
    def limb(a, b, ra, rb, n=5):
        a, b = V(*a), V(*b); d = (b - a) / np.linalg.norm(b - a); x_ = np.cross(d, V(.3, .9, .2)); x_ /= np.linalg.norm(x_); y_ = np.cross(d, x_); t = np.arange(n + 1) / n * 2 * np.pi; rn = np.cos(t)[:, None] * x_ + np.sin(t)[:, None] * y_; L = np.linalg.norm(b - a); v = np.concatenate([a + rn * ra, b + rn * rb]); u = np.concatenate([np.stack([t / 6.283 * max(1, round(ra * 6)), np.zeros(n + 1)], 1), np.stack([t / 6.283 * max(1, round(ra * 6)), np.full(n + 1, L * .5)], 1)]); add(W, v, np.concatenate([rn, rn]), u, np.full(len(v), .8), [f for i in range(n) for f in ((i, i + 1, n + 2 + i), (i, n + 2 + i, n + 1 + i))])
    def leaf(o, d, L, w, cell, bend, cen, dark=1., up=V(0, 0, 1), roll=0): v, u, c, f = card(V(*o), V(*d), up, L, w, cell, bend, dark, roll); n = v - cen; n = n / np.linalg.norm(n, axis=1, keepdims=True) + (0, 0, .45); add(F, v, n / np.linalg.norm(n, axis=1, keepdims=True), u, c, f)
    if kind == 'spruce':
        h = q.uniform(15, 19); rad = h * q.uniform(.17, .22); limb((0, 0, -.5), (0, 0, h * .55), .24, .13, 7); limb((0, 0, h * .55), (0, 0, h * .97), .13, .02); z_ = h * .10; k = 0
        while z_ < h * .97:
            t = z_ / h; rr = rad * (1 - t) ** .8 * q.uniform(.82, 1.12) + .18; n = 8 if t < .5 else 6 if t < .8 else 5; k += 1
            for i in range(n):
                if q.random() < .06: continue
                a = i / n * 6.283 + k * 1.1 + q.normal() * .12; L = rr * q.uniform(.85, 1.12); leaf((0, 0, z_ + q.normal() * .1), (np.cos(a), np.sin(a), .10 + t * .75), L, L * .66 + .35, (0, 0), .30 * (1 - t), V(0, 0, z_ - rr * .3), .50 + .5 * t, roll=(.75 if (i + k) % 2 else -.75) + q.normal() * .15)
            z_ += .30 + .52 * (1 - t) * h / 17
    elif kind == 'birch':
        h = q.uniform(12, 15); p = V(0, 0, -.4); tr = [p]; [tr.append(V(tr[-1][0] + q.normal() * .22, tr[-1][1] + q.normal() * .22, h * (i + 1) / 7)) for i in range(7)]
        for i in range(7): limb(tr[i], tr[i + 1], .17 * (1 - i / 7.4), .17 * (1 - (i + 1) / 7.4), 6)
        for i in range(34):
            t = q.uniform(.24, .98); s = t * 7; b = tr[min(int(s), 6)] + (tr[min(int(s), 6) + 1] - tr[min(int(s), 6)]) * (s % 1); a = i * 2.4 + q.normal() * .3; L = (1 - t) ** .7 * h * .30 + .7; d = V(np.cos(a), np.sin(a), q.uniform(.7, 1.3)); d /= np.linalg.norm(d); e = b + d * L; limb(b, e, .05 * (1.15 - t), .012, 3)
            for m in range(4 if L > 1.4 else 2):
                o_ = b + d * L * (.38 + .62 * m / 3.2); aa = a + q.uniform(-1.3, 1.3); LL = q.uniform(.9, 1.7) * (.6 + .4 * (1 - t)); leaf(o_, (np.cos(aa), np.sin(aa), q.uniform(-.1, .9)), LL, LL * .85, (.5, 0) if q.random() < .62 else (0, .5), .35, V(0, 0, h * .55), .95, V(q.normal(), q.normal(), .6))
    else:
        for i in range(15): a = q.uniform(0, 6.283); L = q.uniform(1.0, 2.1); o_ = V(q.normal() * .3, q.normal() * .3, -.05); leaf(o_, (np.cos(a) * .55, np.sin(a) * .55, 1), L, L * .8, (0, .5) if i % 3 else (.5, 0), .10, V(0, 0, 0), .9, V(q.normal(), q.normal(), .2))
        limb((0, 0, -.1), (.1, .05, .7), .03, .01, 3)
    fin = lambda T: dict(P=np.concatenate(T[0]), N=np.concatenate(T[1]), U=np.concatenate(T[2]), C=np.clip(np.concatenate(T[3]), 0, 1), I=np.concatenate(T[5:]).reshape(-1, 3)); return fin(W), fin(F)
TREES = [('spruce', 1), ('spruce', 2), ('spruce', 5), ('birch', 3), ('birch', 8), ('bush', 4), ('bush', 6)]
def atlas():
    """needles, bare twigs, twigs with the last leaves, drawn 3x too large"""
    from PIL import ImageDraw
    S, K = 512, 3; im = Image.new('RGBA', (S * 2 * K, S * 2 * K), (0, 0, 0, 0)); q = np.random.default_rng(3); C = S * K; pal = lambda c, j: tuple(int(np.clip(x * j, 0, 255)) for x in c) + (255,)
    d = ImageDraw.Draw(im)
    def twig(o, x, y, a, L, w, dep, leaf):
        n = 6
        for i in range(n):
            x2, y2 = x + np.cos(a) * L / n, y + np.sin(a) * L / n; d.line([(x, y), (x2, y2)], pal((92, 74, 62), q.uniform(.8, 1.15)), max(2, int(w * (1 - i / n * .7)))); x, y = x2, y2; a += q.normal() * .10
            if dep and i: s = q.choice([-1, 1]); twig(o, x, y, a + s * q.uniform(.4, .8), L * q.uniform(.38, .62), w * .6, dep - 1, leaf); (dep > 1 and twig(o, x, y, a - s * q.uniform(.4, .8), L * q.uniform(.3, .5), w * .5, dep - 1, leaf))
            if leaf and dep < 2 and q.random() < leaf: ll = q.uniform(16, 30); b = q.uniform(0, 6.3); p = [(x + np.cos(b) * ll * t - np.sin(b) * ll * .42 * u, y + np.sin(b) * ll * t + np.cos(b) * ll * .42 * u) for t, u in ((0, 0), (.35, .8), (.7, .6), (1, 0), (.7, -.6), (.35, -.8))]; d.polygon(p, pal([(140, 104, 58), (112, 74, 44), (150, 124, 72), (96, 66, 44)][int(q.integers(4))], q.uniform(.75, 1.1)))
    # needles: a main stem along +u with side shoots, each a brush of short strokes
    def shoot(x, y, a, L, w0):
        n = int(L / 5)
        for i in range(n):
            t = i / n; px, py = x + np.cos(a) * L * t, y + np.sin(a) * L * t
            for s in (-1, 1): ll = w0 * (1 - .45 * t) * q.uniform(.7, 1.1); b = a + s * q.uniform(.55, .95); d.line([(px, py), (px + np.cos(b) * ll, py + np.sin(b) * ll)], pal((52, 72, 38), q.uniform(.55, 1.25)), 5)
        d.line([(x, y), (x + np.cos(a) * L, y + np.sin(a) * L)], pal((74, 58, 42), 1), 6)
    cy = C * 1.5
    for i in range(22):
        t = i / 22; px = C * (.03 + .90 * t)
        for s in (-1, 1): L = C * .47 * (1 - t) ** .55 * min(1, .55 + t * 3) * q.uniform(.8, 1.05); shoot(px, cy, s * q.uniform(.75, 1.0), L, 44)
    shoot(C * .02, cy, 0, C * .94, 48)
    twig(im, C * 1.03, C * 1.5, 0, C * .80, 20, 3, 0); twig(im, C * 1.03, C * 1.5, .1, C * .6, 14, 3, 0); twig(im, C * .03, C * .5, 0, C * .78, 20, 3, .42); twig(im, C * .03, C * .5, -.12, C * .6, 14, 3, .42)
    im = im.crop((0, 0, 2 * C, 2 * C)); a = np.asarray(im, np.float32) / 255; al = a[..., 3:]; m = a.reshape(2 * S, K, 2 * S, K, 4); A = m[..., 3:].mean((1, 3)); c = (m[..., :3] * m[..., 3:]).sum((1, 3)) / (m[..., 3:].sum((1, 3)) + 1e-6)
    from scipy.ndimage import distance_transform_edt as edt
    idx = edt(A[..., 0] < .05, return_distances=False, return_indices=True); c = c[idx[0], idx[1]]; Image.fromarray((np.concatenate([c, A], -1) * 255 + .5).astype(np.uint8)).save(f'{OUT}/tex/twig.png', optimize=True)
atlas()
# ---------- where the trees stand: woods on the side hills and behind the hide, rows along fields, nothing in the lines of sight
tri = np.concatenate([c[0] for c in B.col]); bvh = mathutils.bvhtree.BVHTree.FromPolygons(tri.tolist(), np.arange(len(tri)).reshape(-1, 3).tolist())
inst = []; cell = {}; f1 = noise((N, N), 16, 41); f2 = noise((N, N), 5, 42); at = lambda A, x, y: A[int(np.clip(round((y - Y0) / ST), 0, N - 1)), int(np.clip(round((x - X0) / ST), 0, N - 1))]; eye = V(0, 1, 37.7)
KEY = [(*FARM, 34), (*CHECK, 30), (*VILL, 62), (2, 446, 20), (*TOWER, 30), (*POST, 34), (-30, 716, 20), (0, 0, 9), (30, 200, 12), (60, 480, 10)]
def dens(x, y):
    d = 0
    if y < 0 or abs(x) > 40 + y * .55: d = .9 * float(y < 60 or abs(x) > 200)
    d = max(d, .85 * sm(170, 260, abs(x + 12 * np.sin(y * .02))) * (.45 + .55 * sm(-.3, .5, at(f1, x, y)))); d = max(d, .95 * sm(800, 850, y + 14 * at(f1, x, y))); d = max(d, .8 * float(520 < y < 800 and at(f1, x, y) > .95)); d = max(d, .55 * float(120 < y < 520 and at(f1, x, y) > 1.55)); return d
def put(k, x, y, s): inst.append((x, hz_(x, y) if abs(x) < 510 and -62 < y < 958 else float(far_h(np.array(x), np.array(y))), y, r.uniform(0, 6.28), s, k, r.uniform(.75, 1.2))); cell.setdefault((int(x // 4), int(y // 4)), []).append((x, y))
def free(x, y, dmin): return all((x - a) ** 2 + (y - b) ** 2 > dmin * dmin for i in range(-1, 2) for j in range(-1, 2) for a, b in cell.get((int(x // 4) + i, int(y // 4) + j), ()))
def ok(x, y, k, s):
    if min(dist_line(c, np.array(x), np.array(y)) for c in RC) < 5: return False
    h = [17, 17, 17, 13.5, 13.5, 1.8, 1.8][k] * s; zt = hz_(x, y) + h
    for a, b, q in KEY:
        if np.hypot(x - a, y - b) < q * (.35 if k > 4 else 1): return False
        L = np.hypot(a, b - 1)
        if L < 20 or k > 4: continue
        t = (x * a + (y - 1) * (b - 1)) / (L * L)
        if .02 < t < 1 and abs(x * (b - 1) - (y - 1) * a) / L < q * .85 * t + 2.5 and zt > eye[2] + (hz_(a, b) + .3 - eye[2]) * t: return False  # would stand in front of the site
    return True
tries = 0
while len(inst) < 5200 and tries < 90000:
    tries += 1; x, y = r.uniform(-500, 500), -60 + 1010 * r.uniform(0, 1) ** 1.0
    if r.random() > dens(x, y): continue
    birch = at(f2, x, y) > .75 or (y < 520 and abs(x) < 170); k = int(r.integers(3, 5)) if birch else int(r.integers(0, 3)); s = r.uniform(.62, 1.15)
    if free(x, y, 2.7) and ok(x, y, k, s): put(k, x, y, s)
n1 = len(inst)
for c, kinds, gap in ((curve([(-190, 150), (-120, 160), (-60, 150)]), (3, 4), 9), (curve([(170, 380), (150, 430), (165, 470)]), (0, 1), 7), (curve([(60, 215), (130, 225), (190, 215)]), (3, 4), 11), (curve([(-200, 470), (-120, 500), (-60, 520)]), (0, 2), 7)):
    acc = 0
    for a, b in zip(c[:-1], c[1:]):
        acc += np.hypot(*(b - a))
        if acc > gap * r.uniform(.7, 1.3): acc = 0; k = int(r.choice(kinds)); s = r.uniform(.7, 1.1); q = b + r.normal(0, 1, 2); (free(*q, 3) and ok(*q, k, s) and put(k, *q, s))
for i in range(5): [(ok(-128 + i * 7.5 + r.normal(), 196 - j * 8 + r.normal(), 3, .5) and put(3 + (i + j) % 2, -128 + i * 7.5 + r.normal() * .6, 196 - j * 8 + r.normal() * .6, r.uniform(.42, .55))) for j in range(4)]
got = 0; tries = 0
while got < 620 and tries < 30000:
    tries += 1; x, y = r.uniform(-300, 300), r.uniform(12, 880); w_ = .08 + .5 * float(dist_line(BR, np.array(x), np.array(y)) < 9) + .5 * float(at(f2, x, y) > 1.1) + .35 * dens(x, y)
    if r.random() < w_ and free(x, y, 1.6) and ok(x, y, 5, 1) and bvh.find_nearest(mathutils.Vector((x, y, hz_(x, y) + .5)), 1.2)[0] is None: put(int(r.integers(5, 7)), x, y, r.uniform(.6, 1.25)); got += 1
nf = 0
while nf < 11000:  # the hills beyond: only ever seen from the hide, as flat pictures
    a = r.uniform(-1.25, 1.25); d = r.uniform(860, 1800); x, y = np.sin(a) * d, np.cos(a) * d
    if abs(x) < 505 and y < 955: continue
    put(int(r.integers(0, 3)), x, y, r.uniform(.8, 1.4)); nf += 1
print('trees near', n1, 'all', len(inst), flush=True)
# trunks stop bullets
for x, z, y, a, s, k, t in inst:
    if k < 5 and abs(x) < 300 and -60 < y < 900: B.cyl(.17 * s, 5, (x, y, z - .2), 'nowood', n=5, caps=(False, False))
# ---------- mask
M = 1024; mx, my = np.meshgrid(-512 + (np.arange(M) + .5), -64 + (np.arange(M) + .5)); rd = np.minimum.reduce([dist_line(c, mx, my) for c in RC]); n8 = noise((M, M), 7, 5); n2 = noise((M, M), 2.2, 6)
R_ = np.clip(1 - sm(1.9, 3.6, rd + n2 * .35), 0, 1); 
for x, y, q in SITES: R_ = np.maximum(R_, .8 * (1 - sm(q * .8, q + 5, np.hypot(mx - x, my - y) + n8 * 1.6)))
R_ = np.maximum(R_, .9 * (1 - sm(4, 8, np.hypot(mx, my) + n8 * .6))); G_ = np.zeros((M, M)); PL = [((-10, 190), (60, 250), .5), ((150, 330), (215, 400), .25), ((-190, 395), (-100, 470), -.15), ((-230, 175), (-140, 225), .1), ((60, 380), (130, 450), -.35), ((-140, 285), (-60, 365), .2)]
for (x0, y0), (x1, y1), a in PL: cx, cy = (x0 + x1) / 2, (y0 + y1) / 2; u = (mx - cx) * np.cos(a) + (my - cy) * np.sin(a); v = -(mx - cx) * np.sin(a) + (my - cy) * np.cos(a); m = np.clip(np.minimum((x1 - x0) / 2 - np.abs(u), (y1 - y0) / 2 - np.abs(v)) / 1.5 + .5, 0, 1); G_ = np.maximum(G_, m * (.55 + .45 * (np.sin(v * 2.1) * .5 + .5)))
G_ *= 1 - R_; tc = np.zeros((M, M))
for x, z, y, a, s, k, t in inst:
    i, j = int(y + 64), int(x + 512)
    if 0 <= i < M and 0 <= j < M: tc[i, j] += 1 if k < 5 else .2
F_ = np.clip(Gf(tc, 3.4) * 26, 0, 1); far = np.clip(Gf(np.pad(F_, 0), 8), 0, 1); Image.fromarray((np.stack([R_, G_, np.maximum(F_, far * .7) * (1 - R_)], -1) * 255).astype(np.uint8)[::-1]).save(f'{OUT}/field_m.png', optimize=True)
# ---------- write
tri = np.concatenate([c[0] for c in B.col]); names = sorted({c[1] for c in B.col}); mid = np.concatenate([np.full(len(c[0]) // 3, names.index(c[1]), np.uint8) for c in B.col]); t3 = lambda a: np.stack([a[..., 0], a[..., 2], -a[..., 1]], -1).astype(np.float32)
open(f'{OUT}/field_col.bin', 'wb').write(t3(tri).tobytes() + mid.tobytes())
FN, FS = 257, 40.; fx, fy = np.meshgrid((np.arange(FN) - 128) * FS, (np.arange(FN) - 128) * FS + 400); FH = np.maximum(base(np.clip(fx, -512, 512), np.clip(fy, -64, 960)) * np.exp(-np.maximum(np.maximum(np.abs(fx) - 512, 0), np.maximum(fy - 960, -64 - fy)).clip(0) / 260), 0) + far_h(fx, fy) + noise((FN, FN), 1.6, 77) * np.clip(np.hypot(fx, fy - 400) / 900 - .6, 0, 1) * 9
q16 = lambda h: np.round((h + 20) * 64).clip(0, 65535).astype('<u2'); open(f'{OUT}/field_h.bin', 'wb').write(q16(H).tobytes() + q16(FH).tobytes()); print('height', H.min(), H.max(), 'far', FH.max())
I = np.array(inst); np.stack([I[:, 0], I[:, 1], -I[:, 2], I[:, 3], I[:, 4], I[:, 5], I[:, 6]], 1).astype('<f4').tofile(f'{OUT}/field_t.bin')
# sky visibility per vertex: short rays against the buildings themselves
vis = [p for p in B.prims if not p['mat'].startswith('no')]; full = np.concatenate([p['P'][p['I']].reshape(-1, 3) for p in vis]); bv = mathutils.bvhtree.BVHTree.FromPolygons(full.tolist(), np.arange(len(full)).reshape(-1, 3).tolist()); dirs = np.random.default_rng(1).normal(size=(28, 3)); dirs /= np.linalg.norm(dirs, axis=1, keepdims=True); dirs[:, 2] = np.abs(dirs[:, 2]) * 1.1 + .02; dirs /= np.linalg.norm(dirs, axis=1, keepdims=True)
print('tris', sum(len(p['I']) for p in vis), 'col', len(mid), flush=True)
for p in vis:
    n = p['N'] / np.linalg.norm(p['N'], axis=1, keepdims=True); key, inv = np.unique(np.round(np.concatenate([p['P'], n * .3], 1), 2), axis=0, return_inverse=True); out = np.zeros(len(key)); idx = np.zeros(len(key), int); idx[inv.ravel()] = np.arange(len(inv.ravel())); near = abs(p['P'][:, 0]).max() < 8 and abs(p['P'][:, 1]).max() < 8; far_ = 4.0
    for a, i in enumerate(idx):
        q0, n0 = p['P'][i], n[i]; c0 = p['P'].mean(0); q0 = q0 + (c0 - q0) * .04 + n0 * .03; s = w_ = 0.
        for d in dirs if '--fast' not in sys.argv else ():
            c = max(0., d @ n0) + .15 * max(0., d[2])
            if c < .02: continue
            w_ += c; s += c * (bv.ray_cast(mathutils.Vector(q0), mathutils.Vector(d), far_)[0] is None)
        out[a] = s / w_ if w_ > .3 else .55
    p['A'] = .12 + .88 * out[inv.ravel()]
groups = {}
for p in vis: c = p['P'].mean(0); near = np.hypot(c[0], c[1]) < 9; groups.setdefault((p['mat'], 'hide' if near else 'far' + str(int(c[1] // 260)) + ('r' if c[0] > 40 else 'l')), []).append(p)
prims = []
def weld(d):
    """one copy of equal corners"""
    a = d['attrs']; row = np.concatenate([np.round(a['POSITION'], 4), a['NORMAL'], np.round(a['TEXCOORD_0'], 4), a['COLOR_0'] // 6], 1).astype(np.float32); _, i, j = np.unique(row, axis=0, return_index=True, return_inverse=True); d['attrs'] = {k: v[i] for k, v in a.items()}; d['index'] = j.ravel()[d['index']]; return d
for (m, k), ps in groups.items():
    off = np.cumsum([0] + [len(p['P']) for p in ps]); cat = lambda key: np.concatenate([p[key] for p in ps]); U = cat('U').copy(); U[:, 1] *= -1; C = np.concatenate([cat('C') / 1.6, cat('A')[:, None]], 1)
    prims.append(dict(name=f'{m}_{k}', mat=m, index=np.concatenate([p['I'] + o for p, o in zip(ps, off)]), attrs=dict(POSITION=t3(cat('P')), NORMAL=np.round(t3(cat('N') / np.linalg.norm(cat('N'), axis=1, keepdims=True)) * 127).astype(np.int8), TEXCOORD_0=U.astype(np.float32), COLOR_0=np.round(np.clip(C, 0, 1) * 255).astype(np.uint8))))
for i, (k, s) in enumerate(TREES):
    for nm, g in zip(('bark', 'leaf'), tree(k, s)): prims.append(dict(name=f'tree{i}_{nm}', mat=nm, index=g['I'], attrs=dict(POSITION=t3(g['P']), NORMAL=np.round(t3(g['N']) * 127).astype(np.int8), TEXCOORD_0=(g['U'] * (1, -1) + (0, 1)).astype(np.float32), COLOR_0=np.round(g['C'] * 255).astype(np.uint8)))); 
    print(k, sum(len(p['index']) for p in prims[-2:]), 'tris')
prims = [weld(p) for p in prims]; glbio.write(f'{OUT}/field.glb', prims)
json.dump(dict(surf=names, tris=len(mid), n=N, step=ST, x0=X0, y0=Y0, fn=FN, fstep=FS, fy=400, trees=len(inst), sites=dict(farm=FARM, check=CHECK, village=VILL, chapel=(2, 446), tower=TOWER, trench=(-30, 716), post=POST), kinds=[k for k, _ in TREES], roads=[[[round(float(a), 1), round(float(-b), 1)] for a, b in c[::4]] for c in RC]), open(f'{OUT}/field.json', 'w'))
