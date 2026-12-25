"""Vehicles and drones for the drone modes. usage: drone.py <assets>
x right, y forward, z up, metres; the origin is on the ground (vehicles) or in the middle (drones). Turrets, wheels and propellers are separate meshes
around their own axis. Outputs drone.glb; vertex colour rgb = tint, alpha = sky visibility, as in field.py."""
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
import bpy, mathutils, numpy as np, glbio
from geo import Builder, V, rot
OUT = sys.argv[1]; r = np.random.default_rng(5); PI = np.pi
SC = dict(paint=.45, rust=.5, fabric=.9)
OLIVE, SAND, DARK, RUBBER, GLASS, STEEL, CARBON = (.150, .165, .095), (.33, .285, .19), (.030, .031, .031), (.024, .023, .022), (.018, .024, .028), (.17, .17, .165), (.022, .023, .025)
X90, Y90 = rot(0, PI / 2), rot(0, 0, PI / 2)
def col(c, k): return tuple(np.array(c) * k)
def loft(B, st, mat, c, caps=True, **k):
    """st: [(y, [(x, z), ...])], every ring with the same number of corners, counter-clockwise seen from behind"""
    n = len(st[0][1]); v = [(x, y, z) for y, ring in st for x, z in ring]; F = [(j * n + i, j * n + (i + 1) % n, (j + 1) * n + (i + 1) % n, (j + 1) * n + i) for j in range(len(st) - 1) for i in range(n)]
    if caps: F += [tuple(range(n))[::-1], tuple(range((len(st) - 1) * n, len(st) * n))]
    c0 = np.mean(v, 0); G = []
    for f in F:
        p = np.array([v[i] for i in f]); m = np.cross(p[1] - p[0], p[2] - p[0]) if len(f) == 3 else np.cross(p[2] - p[0], p[3] - p[1]); m = m if len(f) < 5 else np.cross(p[1] - p[0], p[len(f) // 2] - p[0]); G.append(f if m @ (p.mean(0) - c0) > 0 else f[::-1])
    B.poly(v, G, mat, c, **k)
sym = lambda pts: [(-x, z) for x, z in pts] + [(x, z) for x, z in pts[::-1]]
def wheel(B, rad, w, hub):
    """axis along x"""
    h = w / 2; t = rad; B.cyl(t, w, (-h, 0, 0), 'paint', RUBBER, R=Y90, n=26, prof=[(t * .80, 0), (t * .95, .015), (t, .06), (t, w - .06), (t * .95, w - .015), (t * .80, w)], caps=(False, False))
    for i in range(26): a = i / 26 * 2 * PI; B.box((w * .92, .055, .035), (0, -np.sin(a) * (t - .012), np.cos(a) * (t - .012)), 'paint', col(RUBBER, 1.25), R=rot(0, a), col=False)
    for s in (-1, 1): B.cyl(t * .81, .05, (s * (h - .055) - .025, 0, 0), 'paint', col(hub, .8), R=Y90, n=22); B.cyl(t * .30, .07, (s * (h - .02) - .035, 0, 0), 'paint', hub, R=Y90, n=14); [B.cyl(.018, .03, (s * (h - .02) - .015, np.cos(a) * t * .5, np.sin(a) * t * .5), 'paint', STEEL, R=Y90, n=6) for a in np.arange(8) / 8 * 2 * PI]
def tube(B, pts, rad, c, n=6, mat='paint'): [B.tube(a, b, rad, mat, c, n=n) for a, b in zip(pts, pts[1:])]
def bolts(B, a, b, n, c, s=.022): [B.box((s, s, s * .6), V(*a) + (V(*b) - V(*a)) * k, 'paint', c) for k in np.linspace(0, 1, n)]

def apc():
    B = Builder(SC, 3); c = OLIVE
    S = lambda w, lo, mid, top, tw: sym([(.86 * w, lo), (1.06 * w, lo + .14), (1.42 * w, mid), (tw * w, top)])
    loft(B, [(-3.72, S(.96, .62, 1.20, 1.96, 1.16)), (-3.60, S(1, .50, 1.22, 2.05, 1.18)), (1.72, S(1, .50, 1.22, 2.05, 1.18)), (2.70, S(1, .50, 1.20, 1.62, 1.20)), (3.62, S(.93, .72, 1.06, 1.20, 1.28)), (3.74, S(.90, .80, 1.00, 1.08, 1.30))], 'paint', c)
    for s in (-1, 1):
        for y in (-2.62, -1.30, .52, 1.84): B.cyl(.70, .32, (s * 1.27 - .16, y, .62), 'paint', col(DARK, .7), R=Y90, n=20); loft(B, [(y - .74, sym([(.02, 1.04), (.02, 1.10)])), (y + .74, sym([(.02, 1.04), (.02, 1.10)]))], 'paint', c, pos=(s * 1.42, 0, 0))
        B.box((.30, 1.35, .34), (s * 1.44, -.36, 1.30), 'paint', col(c, .92), bevel=.02); B.box((.26, .9, .30), (s * 1.42, -2.95, 1.34), 'paint', SAND, bevel=.03); B.box((.05, 5.0, .05), (s * 1.47, -.8, 1.22), 'paint', col(c, .8))
        for i in range(9): B.box((.035, .035, .62), (s * 1.62, -3.5 + i * .6, 1.12), 'paint', col(c, .55))
        for k in range(5): B.box((.025, 4.9, .03), (s * 1.62, -1.1, 1.14 + k * .14), 'paint', col(c, .6))
        B.box((.24, .10, .17), (s * 1.02, 3.55, 1.20), 'paint', col(c, .7), bevel=.02); B.cyl(.062, .02, (s * 1.02, 3.60, 1.29), 'paint', (.75, .72, .62), R=rot(0, -PI / 2), n=14); tube(B, [(s * .9, 3.52, 1.2), (s * .9, 3.72, 1.44), (s * 1.16, 3.72, 1.44), (s * 1.16, 3.52, 1.2)], .012, col(c, .6))
        B.cyl(.30, .07, (s * .52, 1.35, 2.05), 'paint', col(c, .9), n=20); [B.box((.17, .10, .10), (s * .52 + np.sin(a) * .40, 1.35 + np.cos(a) * .40, 2.05), 'paint', col(c, .75), rz=-a, bevel=.01) for a in (-.7, 0, .7)]
        B.box((.44, .9, .05), (s * .55, -2.4, 2.05), 'paint', col(c, .92), bevel=.01); B.beam((s * .35, -2.4, 2.13), (s * .75, -2.4, 2.13), .02, 'paint', col(c, .6)); B.cyl(.05, .10, (s * .6, 3.72, .86), 'paint', STEEL, R=rot(0, -PI / 2), n=10)
    B.box((1.7, .06, .5), (0, 3.20, 1.30), 'paint', col(c, .85), R=rot(0, -.45), bevel=.01); B.cyl(.09, 1.5, (1.30, -2.5, 1.80), 'rust', (.5, .42, .36), R=rot(0, PI / 2), n=12); B.box((.62, .06, .95), (-.45, -3.74, .92), 'paint', col(c, .9), bevel=.02); B.box((.62, .06, .95), (.45, -3.74, .92), 'paint', col(c, .9), bevel=.02)
    for i in range(3): B.cyl(.17, .55, (-.7 + i * .5, -3.25, 2.22), 'fabric', (.30, .27, .17), R=rot(.1 * i, 0, PI / 2), n=12)
    tube(B, [(-1.0, -1.8, 2.05), (-1.02, -1.85, 4.1)], .009, DARK); tube(B, [(1.0, -1.2, 2.05), (1.03, -1.3, 3.7)], .009, DARK); tube(B, [(-1.1, 1.5, 2.06), (-1.16, 0, 2.10), (-1.12, -1.6, 2.06)], .018, STEEL)
    T = Builder(SC, 4); loft(T, [(-.95, sym([(.50, .02), (.62, .20), (.52, .46)])), (-.2, sym([(.78, 0), (.80, .22), (.60, .56)])), (.45, sym([(.70, 0), (.70, .20), (.48, .50)])), (.85, sym([(.34, .10), (.34, .20), (.26, .36)]))], 'paint', c); T.cyl(.80, .06, (0, 0, -.02), 'paint', col(c, .7), n=30)
    T.cyl(.085, .5, (0, .72, .24), 'paint', col(c, .7), R=rot(0, -PI / 2), n=14); T.cyl(.036, 1.9, (0, 1.1, .24), 'paint', STEEL, R=rot(0, -PI / 2), n=12); T.cyl(.056, .24, (0, 2.95, .24), 'paint', DARK, R=rot(0, -PI / 2), n=12); T.cyl(.02, .6, (.17, .7, .22), 'paint', DARK, R=rot(0, -PI / 2), n=8)
    T.cyl(.25, .06, (-.22, -.35, .55), 'paint', col(c, .9), n=18); T.box((.30, .34, .32), (.34, .02, .54), 'paint', col(c, .85), bevel=.03); T.box((.2, .02, .16), (.34, .20, .62), 'paint', GLASS); T.beam((.34, -.4, .5), (.34, -.4, 1.5), .02, 'paint', DARK)
    for s in (-1, 1): [T.cyl(.045, .24, (s * (.66 + .02 * i), .05 + i * .13, .30 + .02 * i), 'paint', DARK, R=rot(-s * .5, -1.1), n=10) for i in range(3)]; T.box((.22, .7, .28), (s * .78, -.45, .12), 'paint', col(c, .9), bevel=.02)
    W = Builder(SC, 5); wheel(W, .56, .36, c); return dict(apc=B, apc_turret=T, apc_wheel=W)

def tank():
    B = Builder(SC, 6); c = col(OLIVE, .92); hs = lambda w, a, b, m: sym([(w * .92, a), (w, a + .06), (w, b)])
    loft(B, [(-3.40, hs(1.05, .75, 1.20, 0)), (-3.25, hs(1.05, .50, 1.36, 0)), (2.35, hs(1.05, .48, 1.36, 0)), (3.36, hs(1.05, .86, 1.02, 0))], 'paint', col(c, .8)); loft(B, [(-3.30, sym([(1.70, 1.12), (1.70, 1.30), (1.45, 1.38)])), (1.55, sym([(1.70, 1.12), (1.70, 1.30), (1.45, 1.38)])), (3.30, sym([(1.70, .98), (1.70, 1.04), (1.45, 1.06)]))], 'paint', c)
    for s in (-1, 1):
        x = s * 1.44; path = []
        for a in np.linspace(-.35, 1.0, 7) * PI: path.append((2.92 + .33 * np.cos(a - PI / 2) * 1.0, .78 + .33 * np.sin(a - PI / 2)))
        path = [(np.cos(t) * .36 + 2.88, np.sin(t) * .36 + .72) for t in np.linspace(-1.1, PI / 2, 8)] + [(y, 1.09 - .05 * np.sin((y + 2.8) / 5.6 * PI * 3) ** 2) for y in np.linspace(2.3, -2.3, 12)] + [(np.cos(t) * .36 - 2.88, np.sin(t) * .36 + .72) for t in np.linspace(PI / 2, PI + 1.1, 8)] + [(y, .055) for y in np.linspace(-2.35, 2.35, 26)]
        P = np.array(path + path[:1]); L = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(P, axis=0).T))]); m = 84
        for q in np.arange(m) / m * L[-1]:
            y, z = np.interp(q, L, P[:, 0]), np.interp(q, L, P[:, 1]); y2, z2 = np.interp((q + .03) % L[-1], L, P[:, 0]), np.interp((q + .03) % L[-1], L, P[:, 1]); a = np.arctan2(z2 - z, y2 - y); R = rot(0, a); B.box((.54, .150, .045), V(x, y, z) - R @ V(0, 0, .022), 'paint', (.050, .046, .042), R=R, col=False); B.box((.50, .035, .03), V(x, y, z) + R @ V(0, 0, -.045), 'paint', (.075, .068, .06), R=R, col=False)
        for y in np.linspace(-2.1, 2.1, 6): B.cyl(.335, .20, (x - .10, y, .41), 'paint', col(c, .62), R=Y90, n=22); B.cyl(.27, .24, (x - .12, y, .41), 'paint', col(c, .8), R=Y90, n=20); B.cyl(.09, .30, (x - .15, y, .41), 'paint', col(c, .6), R=Y90, n=12)
        for y in (-2.88, 2.88): B.cyl(.30, .22, (x - .11, y, .72), 'paint', col(c, .6), R=Y90, n=14)
        for i in range(7): B.box((.05, .80, .46), (s * 1.75, -2.66 + i * .84, .78), 'paint', col(c, .95 + .1 * (i % 2)), R=rot(0, 0, s * .04), bevel=.012); [B.box((.09, .24, .20), (s * 1.80, -2.66 + i * .84 + u, .98), 'paint', col(c, 1.08), bevel=.012) for u in (-.27, 0, .27)] if i > 2 else 0
        B.box((.42, 1.3, .22), (s * 1.40, -2.3, 1.36), 'paint', col(c, .95), bevel=.02); B.box((.40, .8, .20), (s * 1.42, .5, 1.36), 'paint', col(c, .9), bevel=.02); B.box((.18, .16, .15), (s * 1.10, 2.75, 1.16), 'paint', DARK, bevel=.02)
    for i in range(5):
        for k in range(3): B.box((.36, .30, .09), (-.80 + i * .40, 2.05 + k * .34, 1.30 - k * .115), 'paint', col(c, 1.05 + .06 * ((i + k) % 2)), R=rot(0, -.32), bevel=.012)
    for i in range(11): B.box((1.7, .055, .05), (0, -3.05 + i * .13, 1.37), 'paint', col(c, .6), R=rot(0, .5))
    B.cyl(.21, 1.9, (-.95, -3.42, 1.32), 'wood' if 0 else 'rust', (.42, .36, .30), R=Y90, n=14); tube(B, [(-1.0, 1.7, 1.40), (-1.15, 0, 1.42), (-1.0, -1.6, 1.42)], .022, STEEL)
    T = Builder(SC, 7); ts = lambda w, h, k=.78: sym([(w * .9, 0), (w, .16), (w * k, h)])
    loft(T, [(-1.55, ts(.82, .52)), (-1.0, ts(1.22, .62)), (.1, ts(1.38, .68)), (.85, ts(1.10, .64)), (1.35, ts(.48, .52))], 'paint', c); T.cyl(1.08, .08, (0, 0, -.07), 'paint', col(c, .6), n=36)
    for s in (-1, 1):
        for i in range(4): T.box((.36, .26, .14), (s * (.52 + i * .235), 1.36 - i * .245, .15 + .02 * i), 'paint', col(c, 1.1 + .05 * (i % 2)), R=rot(-s * .80, -.45), bevel=.014); T.box((.34, .24, .12), (s * (.46 + i * .225), 1.18 - i * .24, .42 + .01 * i), 'paint', col(c, 1.05), R=rot(-s * .80, -.75), bevel=.014)
        [T.cyl(.05, .30, (s * 1.22, -.25 - i * .17, .36), 'paint', DARK, R=rot(-s * .7, -1.05), n=10) for i in range(4)]; T.box((.30, .95, .34), (s * 1.08, -.95, .20), 'paint', col(c, .95), bevel=.02)
    T.box((1.7, .45, .36), (0, -1.75, .12), 'paint', col(c, .9), bevel=.03); T.cyl(.33, .20, (-.46, -.15, .62), 'paint', col(c, .92), n=22); T.cyl(.27, .06, (-.46, -.15, .82), 'paint', col(c, .8), n=20); T.cyl(.27, .08, (.48, -.10, .64), 'paint', col(c, .8), n=20); T.box((.34, .36, .26), (.52, .55, .60), 'paint', col(c, .85), bevel=.03); T.box((.22, .02, .15), (.52, .74, .67), 'paint', GLASS)
    T.box((.44, .46, .42), (0, 1.40, .10), 'paint', col(c, .8), bevel=.05); T.cyl(.105, 1.6, (0, 1.55, .30), 'paint', col(c, .85), R=rot(0, -PI / 2), n=18); T.cyl(.135, .75, (0, 3.10, .30), 'paint', col(c, .8), R=rot(0, -PI / 2), n=18); T.cyl(.085, 1.75, (0, 3.85, .30), 'paint', col(c, .85), R=rot(0, -PI / 2), n=18); T.cyl(.10, .10, (0, 5.55, .30), 'paint', col(c, .7), R=rot(0, -PI / 2), n=18); T.cyl(.064, .012, (0, 5.645, .30), 'paint', (.006, .006, .006), R=rot(0, -PI / 2), n=16)
    T.cyl(.018, 1.0, (-.46, .1, 1.06), 'paint', DARK, R=rot(0, -PI / 2 + .06), n=8); T.box((.10, .5, .14), (-.46, -.1, .98), 'paint', DARK, bevel=.01); T.beam((-.46, -.1, .85), (-.46, -.1, 1.02), .04, 'paint', DARK); tube(T, [(.8, -1.3, .5), (.84, -1.4, 2.7)], .009, DARK)
    # welded frame and wire mesh against drones
    z = 1.62; X, Y0, Y1 = 1.45, -2.0, 1.25; fr = col(STEEL, .8)
    for s in (-1, 1): [T.beam((s * 1.02, y, .5), (s * X, y * 1.12 - .1, z), .045, 'paint', fr) for y in (-1.5, .75)]; T.beam((s * X, Y0, z), (s * X, Y1, z), .05, 'paint', fr)
    for y in (Y0, -.4, Y1): T.beam((-X, y, z), (X, y, z), .05, 'paint', fr)
    for i in range(1, 15): x = -X + i * 2 * X / 15; T.beam((x, Y0, z + .02), (x, Y1, z + .02), .010, 'paint', col(STEEL, .7))
    for i in range(1, 17): y = Y0 + i * (Y1 - Y0) / 17; T.beam((-X, y, z + .025), (X, y, z + .025), .010, 'paint', col(STEEL, .7))
    return dict(tank=B, tank_turret=T)

def chassis(B, c):
    for s in (-1, 1): B.box((.11, 6.6, .22), (s * .42, -.35, .80), 'paint', DARK); [B.box((.50, 1.22 if y > 0 else 1.26, .05), (s * 1.0, y, 1.20), 'paint', col(c, .8), bevel=.015) for y in (2.25, -1.22, -2.52)]; B.cyl(.24, .85, (s * .84, .15, .84), 'paint', col(c, .7), R=rot(0, PI / 2), n=16); B.box((.40, .55, .42), (s * .85, -.35, .66), 'paint', col(c, .8), bevel=.02)
    for y in (2.25, -1.22, -2.52): B.beam((-1.0, y, .58), (1.0, y, .58), .13, 'paint', DARK, h=.13); B.cyl(.19, .26, (0, y - .13, .58), 'paint', DARK, R=rot(0, -PI / 2), n=14)
    B.box((2.42, .16, .26), (0, 3.42, .72), 'paint', col(c, .75), bevel=.02); B.box((2.2, .10, .10), (0, -3.68, .86), 'paint', col(c, .6))
    # cab and bonnet
    loft(B, [(1.72, sym([(1.12, 1.10), (1.12, 1.66)])), (3.05, sym([(.92, 1.06), (.92, 1.52)])), (3.32, sym([(.90, 1.00), (.90, 1.36)]))], 'paint', c); loft(B, [(.62, sym([(1.16, 1.06), (1.18, 1.75), (1.10, 2.58)])), (.72, sym([(1.18, 1.02), (1.20, 1.75), (1.11, 2.66)])), (1.50, sym([(1.18, 1.02), (1.20, 1.75), (1.09, 2.64)])), (1.86, sym([(1.18, 1.02), (1.20, 1.72), (1.05, 1.76)]))], 'paint', c)
    B.poly([(-.98, 1.875, 1.80), (-.05, 1.875, 1.80), (-.05, 1.555, 2.52), (-.92, 1.555, 2.52)], [(0, 3, 2, 1)], 'paint', GLASS); B.poly([(.05, 1.875, 1.80), (.98, 1.875, 1.80), (.92, 1.555, 2.52), (.05, 1.555, 2.52)], [(0, 3, 2, 1)], 'paint', GLASS)
    for s in (-1, 1):
        q = [(s * 1.206, .86, 1.80), (s * 1.206, 1.56, 1.80), (s * 1.130, 1.44, 2.46), (s * 1.130, .86, 2.46)]; B.poly(q, [(0, 1, 2, 3) if s > 0 else (3, 2, 1, 0)], 'paint', GLASS); B.box((.03, .02, 1.25), (s * 1.20, .79, 1.10), 'paint', col(c, .5)); B.box((.04, .12, .03), (s * 1.22, .95, 1.62), 'paint', DARK); B.box((.10, .28, .04), (s * 1.10, 1.15, .84), 'paint', DARK)
        tube(B, [(s * 1.18, 1.72, 1.85), (s * 1.42, 1.86, 1.95), (s * 1.42, 1.86, 2.35)], .012, DARK); B.box((.17, .035, .30), (s * 1.42, 1.84, 2.02), 'paint', DARK, bevel=.01); B.cyl(.095, .05, (s * .76, 3.33, 1.17), 'paint', (.72, .70, .62), R=rot(0, -PI / 2), n=16); loft(B, [(1.70, sym([(.28, 1.18), (.28, 1.24)])), (2.95, sym([(.28, 1.18), (.28, 1.24)])), (3.30, sym([(.28, .98), (.28, 1.02)]))], 'paint', col(c, .95), pos=(s * 1.02, 0, 0))
    for i in range(9): B.box((.035, .03, .34), (-.48 + i * .12, 3.33, 1.01), 'paint', col(c, .45))
    B.cyl(.055, 1.7, (1.22, .52, 1.1), 'rust', (.42, .36, .32), n=10); B.cyl(.50, .24, (0, .42, 1.60), 'paint', RUBBER, R=rot(0, -PI / 2), n=22)
def lorry():
    c = col(OLIVE, 1.05); B = Builder(SC, 8); chassis(B, c); B.box((2.42, 4.0, .10), (0, -1.68, 1.28), 'paint', col(c, .8))
    for s in (-1, 1): B.box((.05, 4.0, .60), (s * 1.20, -1.68, 1.36), 'paint', c); [B.box((.07, .07, .62), (s * 1.24, y, 1.35), 'paint', col(c, .8)) for y in (-3.6, -2.6, -1.6, -.6, .25)]
    B.box((2.42, .05, .60), (0, .30, 1.36), 'paint', c); B.box((2.42, .05, .58), (0, -3.69, 1.36), 'paint', c); n = 13; arc = lambda sag: [(1.215 * np.sign(np.cos(t)) * abs(np.cos(t)) ** .55, 1.80 + (1.20 - sag) * abs(np.sin(t)) ** .55) for t in np.linspace(0, PI, n)]
    st = [(-3.70 + i * .335, arc(.055 * (i % 3 != 0) + .02 * r.random())) for i in range(13)]; v = [(x, y, z) for y, q in st for x, z in q]; F = [(j * n + i, j * n + i + 1, (j + 1) * n + i + 1, (j + 1) * n + i)[::-1] for j in range(12) for i in range(n - 1)]; B.poly(v, F, 'fabric', (.27, .27, .16)); v2 = np.array(v) * (.985, 1, .995); B.poly(v2, [f[::-1] for f in F], 'fabric', (.10, .10, .065)); B.poly([(x, .30, z) for x, z in arc(.02)] + [(-1.21, .30, 1.80)], [tuple(range(n))[::-1]], 'fabric', (.25, .25, .15))
    for i in range(3): B.box((.9, .55, .40), (-.55 + .55 * (i % 2), -3.2 + i * .75, 1.40), 'paint', col(OLIVE, .9), bevel=.015)
    return dict(lorry=B)
def jam():
    c = col(SAND, .92); B = Builder(SC, 9); chassis(B, c); B.box((2.45, 3.9, 1.72), (0, -1.70, 1.34), 'paint', c, bevel=.05); B.box((2.45, 4.0, .10), (0, -1.68, 1.26), 'paint', DARK)
    for s in (-1, 1): [B.box((.03, .06, 1.6), (s * 1.235, y, 1.40), 'paint', col(c, .85)) for y in (-3.4, -2.5, -1.6, -.7, .1)]; B.box((.05, .8, .5), (s * 1.24, -2.05, 2.2), 'paint', col(c, .6), bevel=.01); [B.box((.02, .74, .025), (s * 1.27, -2.05, 2.25 + i * .06), 'paint', col(c, .35)) for i in range(7)]
    B.box((.85, .05, 1.45), (0, -3.67, 1.42), 'paint', col(c, .92), bevel=.01); B.box((1.0, .9, .34), (.55, -.4, 3.06), 'paint', col(c, .8), bevel=.03); B.cyl(.26, .05, (.55, -.4, 3.40), 'paint', DARK, n=20)
    for x, y, h in ((-.8, -3.2, 3.0), (-.8, -.3, 2.4), (.85, -3.2, 2.7)):
        B.cyl(.05, h, (x, y, 3.05), 'paint', STEEL, n=12); B.cyl(.035, .5, (x, y, 3.05 + h), 'paint', STEEL, n=10); a = 0
        for k in range(3): a = k * 2.1 + x; R = rot(a); B.box((.32, .07, .85), V(x, y, 3.0 + h * .72) + R @ V(0, .16, 0), 'paint', (.42, .42, .39), R=R, bevel=.02)
        for t in range(3): a = t * 2.09 + .5; B.tube((x, y, 3.05 + h * .7), (x + np.cos(a) * .5, y + np.sin(a) * .4, 3.07), .005, 'paint', DARK, n=4)
    for i in range(4): B.cyl(.022, 1.25, (-.15 + i * .18, -2.6, 3.06), 'paint', DARK, n=8)
    return dict(jam=B)
def truckwheel(): W = Builder(SC, 10); wheel(W, .58, .30, col(OLIVE, 1.0)); return dict(lorry_wheel=W)

def quad():
    """ten-inch racing frame with a charge strapped under it; nose = +y"""
    s = dict(paint=2.2, rust=2, fabric=6); B = Builder(s, 11); A = .150
    for k in range(4):
        a = PI / 4 + k * PI / 2; R = rot(a - PI / 2); e = V(np.cos(a), np.sin(a)) * A * 1.18; B.box((.026, .19, .0065), V(e[0] * .53, e[1] * .53, 0), 'paint', CARBON, R=R, bevel=.001); B.box((.042, .042, .0065), (e[0], e[1], 0), 'paint', CARBON, R=R, bevel=.004); B.cyl(.0165, .022, (e[0], e[1], .0065), 'paint', (.10, .10, .11), n=18, prof=[(.0145, 0), (.0168, .003), (.0168, .016), (.0150, .022)]); B.cyl(.0175, .004, (e[0], e[1], .010), 'paint', (.42, .10, .05), n=18); B.cyl(.004, .016, (e[0], e[1], .026), 'paint', STEEL, n=8); B.box((.018, .055, .008), V(e[0] * .60, e[1] * .60, .0065), 'paint', (.05, .05, .055), R=R, bevel=.002); tube(B, [(e[0] * .82, e[1] * .82, .009), (e[0] * .45, e[1] * .45, .010)], .0022, DARK, n=5)
    for z, h in ((0, .006), (.036, .004)): B.box((.052, .200, h), (0, 0, z), 'paint', CARBON, bevel=.001)
    for x in (-.021, .021): [B.cyl(.0028, .032, (x, y, .005), 'paint', (.45, .12, .06), n=8) for y in (-.09, -.03, .03, .09)]
    B.box((.038, .070, .020), (0, -.02, .009), 'paint', (.03, .07, .05)); [B.box((.010, .012, .004), (-.010 + .02 * (i % 2), -.045 + i * .013, .029), 'paint', DARK) for i in range(5)]
    B.box((.046, .150, .046), (0, -.012, .041), 'paint', (.055, .055, .062), bevel=.004); B.box((.047, .050, .0465), (0, -.03, .0412), 'paint', (.52, .40, .06), bevel=.004); [B.box((.050, .016, .0485), (0, y, .0405), 'fabric', (.05, .05, .05)) for y in (.032, -.065)]; tube(B, [(.012, -.085, .062), (.018, -.112, .058), (.010, -.095, .020)], .0032, (.45, .03, .02), n=6); tube(B, [(-.006, -.085, .062), (.004, -.115, .055), (-.004, -.095, .020)], .0032, DARK, n=6); B.box((.018, .012, .010), (.012, -.112, .050), 'paint', (.60, .45, .03))
    B.box((.026, .022, .026), (0, .106, .010), 'paint', DARK, R=rot(0, .35), bevel=.003); B.cyl(.0095, .016, (0, .112, .024), 'paint', DARK, R=rot(0, -PI / 2 + .35), n=16); B.cyl(.0070, .001, (0, .1275, .0295), 'paint', GLASS, R=rot(0, -PI / 2 + .35), n=14); [B.box((.004, .040, .034), (x, .105, .004), 'paint', CARBON, R=rot(0, .2)) for x in (-.018, .018)]
    tube(B, [(0, -.098, .038), (0, -.125, .10)], .0022, DARK); B.cyl(.0085, .026, (0, -.125, .10), 'paint', (.55, .10, .05), n=14, prof=[(.004, 0), (.0085, .006), (.0085, .020), (.005, .026)]); tube(B, [(.02, -.09, .02), (.075, -.15, .035)], .0014, DARK); tube(B, [(-.02, -.09, .02), (-.075, -.15, .035)], .0014, DARK)
    # shaped charge, tail tube, tape, contact wires in front of the lens
    c = (.135, .150, .075); F = rot(0, -PI / 2); B.cyl(.037, .24, (0, -.115, -.048), 'paint', c, R=F, n=24, prof=[(.012, 0), (.014, .055), (.032, .085), (.0365, .11), (.0365, .165), (.030, .200), (.012, .245), (.007, .262)]); B.cyl(.0372, .010, (0, .015, -.048), 'paint', (.45, .36, .10), R=F, n=24, caps=(False, False)); [B.cyl(.0385, .020, (0, y, -.048), 'fabric', (.025, .025, .03), R=F, n=20) for y in (-.012, .048)]; [B.box((.080, .012, .003), (0, y, -.010), 'fabric', (.55, .55, .50)) for y in (-.004, .056)]
    for x in (-1, 1): tube(B, [(x * .006, .10, -.045), (x * .012, .165, -.030), (x * .010, .225, -.012), (x * .003, .236, .004)], .0011, (.30, .17, .08), n=6); tube(B, [(x * .006, .09, -.044), (x * .020, .05, -.020), (x * .012, .02, .008)], .0013, (.5, .04, .03) if x > 0 else (.04, .08, .4), n=5)
    P = Builder(s, 12); P.cyl(.0085, .010, (0, 0, -.003), 'paint', DARK, n=12)
    for k in range(3):
        a0 = k * 2 * PI / 3; st = []
        for q in np.linspace(.07, 1, 9): w = .0145 * (1 - .55 * q ** 2) * (1 if q > .1 else .6); t = .62 * (1 - q * .72); st.append([(np.cos(t) * w * u, np.sin(t) * w * u + .0012) for u in (-1, 1)] + [q * .127])
        v = [(p[0], s_[2], p[1]) for s_ in st for p in s_[:2]]; F_ = [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(8)]; P.poly(v, F_, 'paint', (.06, .06, .065), R=rot(a0)); P.poly(v, [f[::-1] for f in F_], 'paint', (.04, .04, .045), R=rot(a0))
    return dict(quad=B, quad_prop=P)
def hexa():
    """larger carrier with landing legs and a release under the body"""
    s = dict(paint=1.2, rust=1, fabric=3); B = Builder(s, 13); g = (.36, .37, .36); B.cyl(.17, .12, (0, 0, -.03), 'paint', g, n=26, prof=[(.10, -.03), (.165, 0), (.175, .04), (.150, .085), (.08, .115), (.02, .122)]); B.box((.16, .26, .08), (0, -.02, -.10), 'paint', DARK, bevel=.01); B.cyl(.012, .10, (0, -.06, .08), 'paint', DARK, n=10); B.cyl(.045, .02, (0, -.06, .18), 'paint', (.62, .62, .60), n=18)
    for k in range(6):
        a = PI / 6 + k * PI / 3; d = V(np.cos(a), np.sin(a), 0); B.tube(d * .12, d * .56, .014, 'paint', CARBON, n=10); B.cyl(.030, .045, d * .56 - V(0, 0, .015), 'paint', (.09, .09, .10), n=18); B.cyl(.006, .02, d * .56 + V(0, 0, .03), 'paint', STEEL, n=8); B.cyl(.012, .010, d * .56 - V(0, 0, .028), 'paint', (.6, .05, .03) if k in (1, 2) else (.04, .4, .1), n=10)
    for x in (-1, 1): tube(B, [(x * .10, 0, -.04), (x * .24, 0, -.30)], .010, CARBON, n=8); B.tube((x * .24, -.22, -.30), (x * .24, .22, -.30), .010, 'paint', CARBON, n=8)
    B.cyl(.038, .05, (0, .13, -.14), 'paint', DARK, R=rot(0, -PI / 2), n=16); B.cyl(.024, .004, (0, .18, -.14), 'paint', GLASS, R=rot(0, -PI / 2), n=14)
    c = (.13, .145, .075); [(B.cyl(.034, .16, (x, -.03, -.30), 'paint', c, n=18, prof=[(.004, 0), (.018, .018), (.033, .05), (.034, .10), (.020, .13), (.016, .16)]), [B.box((.003, .042, .05), (x, -.03, -.155), 'paint', c, rz=q) for q in (0, PI / 2)]) for x in (-.05, .05)]
    P = Builder(s, 14); P.cyl(.014, .014, (0, 0, -.004), 'paint', DARK, n=12)
    for k in range(2):
        st = [(q * .23, .020 * (1 - .5 * q * q), .5 * (1 - .7 * q)) for q in np.linspace(.06, 1, 9)]; v = [(np.cos(t) * w * u, y, np.sin(t) * w * u) for y, w, t in st for u in (-1, 1)]; F_ = [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(8)]; P.poly(v, F_, 'paint', (.06, .06, .065), R=rot(k * PI)); P.poly(v, [f[::-1] for f in F_], 'paint', (.04, .04, .045), R=rot(k * PI))
    return dict(hexa=B, hexa_prop=P)

parts = {}
for f in (apc, tank, lorry, jam, truckwheel, quad, hexa): parts.update(f())
dirs = np.random.default_rng(1).normal(size=(40, 3)); dirs /= np.linalg.norm(dirs, axis=1, keepdims=True); t3 = lambda a: np.stack([a[..., 0], a[..., 2], -a[..., 1]], -1).astype(np.float32); prims = []
for name, B in parts.items():
    small = name.startswith(('quad', 'hexa')); far = .12 if small else 1.5; eps = .0012 if small else .02; tri = np.concatenate([p['P'][p['I']].reshape(-1, 3) for p in B.prims])
    if name in ('apc', 'tank', 'lorry', 'jam'): g = 9.; tri = np.concatenate([tri, [(-g, -g, 0), (g, -g, 0), (g, g, 0), (-g, -g, 0), (g, g, 0), (-g, g, 0)]])
    bv = mathutils.bvhtree.BVHTree.FromPolygons(tri.tolist(), np.arange(len(tri)).reshape(-1, 3).tolist()); groups = {}
    for p in B.prims:
        n = p['N'] / np.linalg.norm(p['N'], axis=1, keepdims=True); c0 = p['P'].mean(0); a = np.zeros(len(n)); memo = {}
        for i, (q, m) in enumerate(zip(p['P'], n)):
            k = tuple(np.round([*(q / eps), *(m * 3)]).astype(int))
            if k not in memo: s = (c0 - q) - m * ((c0 - q) @ m); s *= min(.05, 2.5 * eps / max(1e-6, np.linalg.norm(s))); q0 = mathutils.Vector(q + s + m * eps); D = [d if d @ m > 0 else -d for d in dirs]; w = [abs(d @ m) for d in D]; memo[k] = sum(u * (bv.ray_cast(q0, mathutils.Vector(d), far)[0] is None) for u, d in zip(w, D)) / sum(w)
            a[i] = memo[k]
        p['A'] = .10 + .90 * a; groups.setdefault(p['mat'], []).append(p)
    for m, ps in groups.items():
        off = np.cumsum([0] + [len(p['P']) for p in ps]); cat = lambda key: np.concatenate([p[key] for p in ps]); U = cat('U').copy(); U[:, 1] *= -1; C = np.concatenate([cat('C') / 1.6, cat('A')[:, None]], 1); at = dict(POSITION=t3(cat('P')), NORMAL=np.round(t3(cat('N') / np.linalg.norm(cat('N'), axis=1, keepdims=True)) * 127).astype(np.int8), TEXCOORD_0=U.astype(np.float32), COLOR_0=np.round(np.clip(C, 0, 1) * 255).astype(np.uint8)); ix = np.concatenate([p['I'] + o for p, o in zip(ps, off)])
        row = np.concatenate([np.round(at['POSITION'], 5), at['NORMAL'], np.round(at['TEXCOORD_0'], 4), at['COLOR_0'] // 6], 1).astype(np.float32); _, i, j = np.unique(row, axis=0, return_index=True, return_inverse=True); prims.append(dict(name=f'{name}-{m}', mat=m, index=j.ravel()[ix.ravel()], attrs={k: v[i] for k, v in at.items()}))
    print(name, len(tri) // 3, 'tris', flush=True)
glbio.write(f'{OUT}/drone.glb', prims)
