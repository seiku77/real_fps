"""Soldier (rigged) + first-person hands. usage: soldier.py <ara3d-data/assets (CC0 MakeHuman data)> <assets> <sleeve.npz>"""
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
import numpy as np, mhpack, glbio, bpy, bmesh
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree
from PIL import Image
from scipy.ndimage import gaussian_filter as Gf
A, OUT, SLEEVE = sys.argv[1:4]; V = lambda *a: np.array(a, float); rng = np.random.default_rng(3)
# ---------- body
bm_, ba = mhpack.load(f'{A}/base.pack'); tm, ta = mhpack.load(f'{A}/targets.pack'); X = ba['positions'].reshape(-1, 3).astype(float).copy()
def target(n, w):
    s, k, q = tm['targets'][n]; sl = slice(s, s + k); i = np.cumsum(ta['idx'][sl].astype(np.int64)); f = lambda c: (ta[c + 'lo'][sl].astype(np.uint16) | (ta[c + 'hi'][sl].astype(np.uint16) << 8)).astype(np.int16) * q; X[i] += w * np.stack([f('x'), f('y'), f('z')], 1)
target('macrodetails/caucasian-male-young', 1); target('macrodetails/universal-male-young-averagemuscle-averageweight', .45); target('macrodetails/universal-male-young-maxmuscle-averageweight', .55)
# a couple of morph deltas overflow their 16-bit range: replace outliers with the neighbours' displacement
F0_ = ba['faceVerts'].reshape(-1, 4); D_ = X - ba['positions'].reshape(-1, 3)
for _ in range(6):
    a_ = np.zeros_like(D_); c_ = np.zeros(len(D_))
    for i in range(4):
        for j in (1, 3): np.add.at(a_, F0_[:, i], D_[F0_[:, (i + j) % 4]]); np.add.at(c_, F0_[:, i], 1)
    m_ = a_ / np.maximum(c_, 1)[:, None]; bad = (np.linalg.norm(D_ - m_, axis=1) > .10) & (c_ > 0); worst = bad & (np.linalg.norm(D_, axis=1) > np.linalg.norm(m_, axis=1) * 1.5); print('morph outliers', worst.sum()); D_[worst] = m_[worst]
X = ba['positions'].reshape(-1, 3) + D_
W = np.zeros((len(X), len(bm_['bones'])))
for i in range(len(X)): s, e = ba['wOff'][i], ba['wOff'][i + 1]; W[i, ba['wBone'][s:e]] += ba['wVal'][s:e]
W /= W.sum(1, keepdims=True) + 1e-9
J = {k: X[v].mean(0) for k, v in bm_['joints'].items()}; bi = {b['name']: i for i, b in enumerate(bm_['bones'])}; par = {b['name']: b['parent'] for b in bm_['bones']}; H = lambda n: J[n + '____head']; Tl = lambda n: J[n + '____tail']
lo = X[:13380, 1].min(); sc_ = 1.80 / (X[:13380, 1].max() - lo); xf = lambda p: (np.asarray(p) - V(0, lo, 0)) * sc_
def pack(n):
    m, p = mhpack.load(f'{A}/proxies/{n}.pack'); r = p['refs'].reshape(-1, 3); w = p['weights'].reshape(-1, 3); s = V(*[abs(X[a][i] - X[b][i]) / d for i, (a, b, d) in enumerate(m['scale'])]); P = (X[r] * w[..., None]).sum(1) + p['offsets'].reshape(-1, 3) * s; WW = np.clip((W[r] * w[..., None]).sum(1), 0, None); WW /= WW.sum(1, keepdims=True)
    return P, WW, p['faceVerts'].reshape(-1, 4), p['faceUVs'].reshape(-1, 4), p['uvs'].reshape(-1, 2), p['deleteVerts']
# finger posing (LBS) ------------------------------------------------
def rotv(ax, a): ax = ax / np.linalg.norm(ax); K = V([0, -ax[2], ax[1]], [ax[2], 0, -ax[0]], [-ax[1], ax[0], 0]); return np.eye(3) + np.sin(a) * K + (1 - np.cos(a)) * K @ K
def handframe(s):
    k = [H(f'finger{i}-1.{s}') for i in (2, 3, 4, 5)]; w = H(f'wrist.{s}'); m = np.mean(k, 0); F = m - w; F /= np.linalg.norm(F); U = k[0] - k[3]; U -= F * (U @ F); U /= np.linalg.norm(U); N = np.cross(U, F) * (1 if s == 'R' else -1); return w, m, F, U, N  # N out of the palm
def pose(s, curl, thumb, spread=0):
    """curl[finger]=(a1,a2,a3) degrees toward the palm. Returns per-bone 4x4."""
    w, m, F, U, N = handframe(s); M = {}
    def bone(n, R): h = H(n); p = M.get(par[n], np.eye(4)); L = np.eye(4); L[:3, :3] = R; L[:3, 3] = h - R @ h; M[n] = p @ L
    for f in (2, 3, 4, 5):
        d = H(f'finger{f}-2.{s}') - H(f'finger{f}-1.{s}'); d /= np.linalg.norm(d); ax = np.cross(d, N)
        for j in (1, 2, 3): R = rotv(ax, np.radians(curl[f - 2][j - 1])); R = R @ rotv(N, np.radians(spread * (f - 3.5) * (1 if s == 'R' else -1))) if j == 1 else R; bone(f'finger{f}-{j}.{s}', R)
    for j in (1, 2, 3): ax, a = thumb[j - 1]; bone(f'finger1-{j}.{s}', rotv(F * ax[0] + U * ax[1] + N * ax[2], np.radians(a)))
    return M
def lbs(P, WW, M):
    T = np.tile(np.eye(4), (len(bi), 1, 1)); [T.__setitem__(bi[k], v) for k, v in M.items()]; return np.einsum('ij,jkl,il->ik', WW, T, np.concatenate([P, np.ones((len(P), 1))], 1))[:, :3]
sg = {'R': 1, 'L': -1}
thR = [((0, 0, 1), 18), ((0, 1, 0), 0), ((0, 1, 0), 0)]
def thumb(s, a, b, c, d): q = sg[s]; return [((1, 0, 0), a * q), ((0, 1, 0), b * q), ((0, 1, 0), c * q)] if True else None
GR = pose('R', [(18, 26, 14), (58, 78, 48), (62, 80, 50), (66, 80, 50)], [((1, 0, 0), -38), ((0, 1, 0), 26), ((0, 1, 0), 26)], 1)
GL = pose('L', [(44, 52, 34), (46, 54, 36), (48, 54, 36), (52, 56, 38)], [((1, 0, 0), 26), ((0, 1, 0), -8), ((0, 1, 0), -14)], 2)
REL = {}
# ---------- reduced skeleton
BN = [('hips', None, 'root'), ('spine', 'hips', 'spine04'), ('chest', 'spine', 'spine02'), ('neck', 'chest', 'neck01'), ('head', 'neck', 'head')]
for s in 'LR': BN += [(f'clav{s}', 'chest', f'clavicle.{s}'), (f'uarm{s}', f'clav{s}', f'upperarm01.{s}'), (f'farm{s}', f'uarm{s}', f'lowerarm01.{s}'), (f'hand{s}', f'farm{s}', f'wrist.{s}'), (f'thigh{s}', 'hips', f'upperleg01.{s}'), (f'shin{s}', f'thigh{s}', f'lowerleg01.{s}'), (f'foot{s}', f'shin{s}', f'foot.{s}')]
nm = [b[0] for b in BN]; src = {b[2]: i for i, b in enumerate(BN)}; src.update({'spine05': 0, 'pelvis.L': 0, 'pelvis.R': 0, 'spine03': 1, 'spine01': 2, 'neck02': 3, 'neck03': 3})
def red(n):
    while n not in src: n = par[n]
    return src[n]
MAP = np.array([red(b['name']) for b in bm_['bones']]); bones = []
for n, p, s_ in BN: h = xf(H(s_)); pi = nm.index(p) if p else -1; bones.append(dict(name=n, parent=pi, head=h.tolist(), local=(h - (np.array(bones[pi]['head']) if p else 0)).tolist()))
def reduce(WW): R = np.zeros((len(WW), len(BN))); np.add.at(R.T, MAP, WW.T); return R
hb = lambda n: np.array(bones[nm.index(n)]['head'])
# ---------- parts: dict(P,W(reduced),F tris,UV per corner,mat,col)
out = []
def add(mat, P, WR, F, uv=None, col=(1, 1, 1), smooth=True, crease=None, only=None):
    F = np.asarray(F); T = np.concatenate([F[:, [0, 1, 2]], F[:, [0, 2, 3]]]) if F.shape[1] == 4 else F; U = None if uv is None else (np.concatenate([uv[:, [0, 1, 2]], uv[:, [0, 2, 3]]]) if uv.shape[1] == 4 else uv); k = np.linalg.norm(np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]), axis=1) > 1e-10
    out.append(dict(mat=mat, P=P, W=WR, T=T[k], U=None if U is None else U[k], col=np.broadcast_to(np.asarray(col, float), (len(P), 3)), crease=crease))
def vnorm(P, T): n = np.zeros_like(P); f = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]); [np.add.at(n, T[:, i], f) for i in range(3)]; return n / (np.linalg.norm(n, axis=1, keepdims=True) + 1e-12)
def quads2(F): return np.concatenate([F[:, [0, 1, 2]], F[:, [0, 2, 3]]])
Xp = lbs(lbs(X, W, GR), W, GL); BF = ba['faceVerts'].reshape(-1, 4); BU = ba['faceUVs'].reshape(-1, 4); buv = ba['uvs'].reshape(-1, 2)
oP, oW, oF, oU, ouv, oD = pack('outfit_male_casualsuit02'); sP, sW, sF, sU, suv, sD = pack('shoes_shoes02')
RW = reduce(W); hw = RW[:, [nm.index('handL'), nm.index('handR')]].sum(1) + 0; hdw = RW[:, nm.index('head')] + RW[:, nm.index('neck')]
isbody = np.zeros(len(X), bool); isbody[:13380] = True
hands = (hw > .35) & isbody; keep = np.all(hands[BF], 1); XM = xf(Xp); n = vnorm(XM, quads2(BF[keep])); glove = XM + n * .0012
add('gear', glove, RW, BF[keep], None, (.13, .125, .115))
fc = np.all((hdw > .6)[BF] & isbody[BF], 1) & np.all(ba['regions'][BF] != 255, 1); hc = xf(X[(RW[:, nm.index('head')] > .95) & isbody]).mean(0)
# smooth the face under a balaclava
Xh = xf(X).copy(); nb = quads2(BF[fc]); 
for it in range(7):
    S_ = np.zeros_like(Xh); c = np.zeros(len(Xh)); 
    for a_, b_ in ((0, 1), (1, 2), (2, 0)): np.add.at(S_, nb[:, a_], Xh[nb[:, b_]]); np.add.at(S_, nb[:, b_], Xh[nb[:, a_]]); np.add.at(c, nb[:, a_], 1); np.add.at(c, nb[:, b_], 1)
    k = c > 0; Xh[k] = Xh[k] * .45 + S_[k] / c[k, None] * .55
nn = vnorm(Xh, nb); add('gear', Xh + nn * .005, RW, BF[fc], None, (.052, .054, .050))
OP = xf(oP); add('cloth', OP, reduce(oW), oF, ouv[oU]); add('boot', xf(sP), reduce(sW), sF, suv[sU])
# ---------- gear, modelled around the clothed torso
tri = quads2(oF); armw = reduce(oW)[:, [i for i, b in enumerate(BN) if b[0][:4] in ('uarm', 'farm', 'hand')]].sum(1); body = BVHTree.FromPolygons(OP.tolist(), tri[np.all(armw[tri] < .35, 1)].tolist()); headbvh = BVHTree.FromPolygons((Xh + nn * .005).tolist(), nb.tolist())
def hit(o, d, b=body): r = b.ray_cast(Vector(o), Vector(d)); return None if r[0] is None else np.array(r[0])
ch = hb('chest'); hip = hb('hips'); nk = hb('neck'); cz = (hit((0, ch[1], 1), (0, 0, -1))[2] + hit((0, ch[1], -1), (0, 0, 1))[2]) / 2
def surf(th, y, off, torso=True):
    """point on clothed torso at azimuth th (0=front +z), height y"""
    d = V(np.sin(th), 0, np.cos(th)); o = V(0, y, cz); p = hit(o + d * .30, -d) if abs(np.sin(th)) < .95 or True else None
    if p is None or np.hypot(*(p - o)[[0, 2]]) > .26: p = o + d * .17
    return p + d * off
RG = lambda n, k=1.0: (lambda w: (w.__setitem__(nm.index(n), k), w)[1])(np.zeros(len(BN)))
def blend(y): t = np.clip((y - hip[1] - .10) / (ch[1] - hip[1] - .02), 0, 1); w = np.zeros((len(y), len(BN))); w[:, nm.index('spine')] = 1 - t; w[:, nm.index('chest')] = t; return w
def bev(verts, faces, b=.006, seg=2):
    bm = bmesh.new(); v = [bm.verts.new(tuple(p)) for p in verts]; [bm.faces.new([v[i] for i in f]) for f in faces]; bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bmesh.ops.bevel(bm, geom=[e for e in bm.edges if e.calc_face_angle(0) > .5], offset=b, segments=seg, affect='EDGES', profile=.5, clamp_overlap=True); bmesh.ops.triangulate(bm, faces=bm.faces); bm.verts.index_update(); P = np.array([p.co for p in bm.verts]); T = np.array([[q.index for q in f.verts] for f in bm.faces]); bm.free(); return P, T
def shell(ths, y0, y1, ny, off, t, mat, col, w=None):
    """padded panel wrapped on the torso"""
    ys = np.linspace(0, 1, ny); G = np.array([[surf(a, y0(a) + (y1(a) - y0(a)) * v, 0) for a in ths] for v in ys]); 
    for _ in range(2): G[1:-1, 1:-1] = (G[1:-1, 1:-1] * 2 + G[:-2, 1:-1] + G[2:, 1:-1] + G[1:-1, :-2] + G[1:-1, 2:]) / 6
    dv = np.array([V(np.sin(a), 0, np.cos(a)) for a in ths]); O = G + dv[None] * (off + t); I = G + dv[None] * off; ny_, nx = G.shape[:2]; idx = lambda j, i, k: (j * nx + i) + k * nx * ny_; F = []
    for j in range(ny_ - 1):
        for i in range(nx - 1): F += [(idx(j, i, 0), idx(j, i + 1, 0), idx(j + 1, i + 1, 0), idx(j + 1, i, 0)), (idx(j, i + 1, 1), idx(j, i, 1), idx(j + 1, i, 1), idx(j + 1, i + 1, 1))]
    for j in range(ny_ - 1): F += [(idx(j, 0, 1), idx(j, 0, 0), idx(j + 1, 0, 0), idx(j + 1, 0, 1)), (idx(j, nx - 1, 0), idx(j, nx - 1, 1), idx(j + 1, nx - 1, 1), idx(j + 1, nx - 1, 0))]
    for i in range(nx - 1): F += [(idx(0, i + 1, 0), idx(0, i, 0), idx(0, i, 1), idx(0, i + 1, 1)), (idx(ny_ - 1, i, 0), idx(ny_ - 1, i + 1, 0), idx(ny_ - 1, i + 1, 1), idx(ny_ - 1, i, 1))]
    P, T = bev(np.concatenate([O.reshape(-1, 3), I.reshape(-1, 3)]), F, min(.007, t * .45)); add(mat, P, blend(P[:, 1]) if w is None else np.tile(w, (len(P), 1)), T, None, col, crease=40); return P
CB = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
def block(c, R, s, mat, col, w, b=.006, taper=1.0, seg=2):
    x, y, z = np.array(s) / 2; v = V(*[(i * x * (taper if k > 0 else 1), j * y, k * z) for k in (-1, 1) for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))]) @ np.asarray(R).T + c; P, T = bev(v, CB, b, seg); add(mat, P, blend(P[:, 1]) if w is None else np.tile(w, (len(P), 1)), T, None, col, crease=40)
def onvest(th, y, s, off, col, mat='gear', b=.006, tilt=0, w=None, **k):
    p = surf(th, y, off + s[2] / 2); d = V(np.sin(th), 0, np.cos(th)); r = np.cross(V(0, 1, 0), d); R = np.stack([r, V(0, 1, 0), d], 1) @ rotv(V(0, 0, 1), tilt); block(p, R, s, mat, col, w, b, **k)
VC, PC, DK, HC = (.215, .195, .135), (.235, .21, .145), (.06, .06, .055), (.20, .185, .135)
top, bot = nk[1] - .055, hip[1] + .175; fr = np.linspace(-.80, .80, 13); cut_ = lambda a, w_: np.clip((abs(a) - w_) / .3, 0, 1)
shell(fr, lambda a: bot, lambda a: top - .075 * cut_(a, .45) ** 1.3, 7, .006, .026, 'gear', VC); shell(np.pi + fr, lambda a: bot + .01, lambda a: top + .02 - .06 * cut_(a - np.pi, .5), 7, .006, .026, 'gear', VC)
for s in (-1, 1):
    shell(np.pi / 2 * s + np.linspace(-.85, .85, 9), lambda a: bot + .02, lambda a: bot + .15, 4, .004, .014, 'gear', VC)
    q = [surf(s * .43, top - .03, .02), surf(s * .47, top + .03, .018), V(s * .098, nk[1] + .055, cz + .055), V(s * .103, nk[1] + .068, cz - .01), V(s * .100, nk[1] + .045, cz - .075), surf(np.pi - s * .45, top + .0, .02)]
    for i, p in enumerate(q[2:5]): h = hit((p[0], p[1] + .15, p[2]), (0, -1, 0)); q[2 + i] = V(p[0], h[1] + .013, p[2]) if h is not None else p
    q = np.array(q); tt = np.linspace(0, 5, 17); C = np.stack([np.interp(tt, range(6), q[:, i]) for i in range(3)], 1); C[1:-1] = (C[1:-1] * 2 + C[:-2] + C[2:]) / 4; v, f = [], []
    for i, p in enumerate(C): t = C[min(i + 1, 16)] - C[max(i - 1, 0)]; t /= np.linalg.norm(t); x = V(1, 0, 0) - t * t[0]; x /= np.linalg.norm(x); u = np.cross(t, x); u = u if u @ (p - V(0, nk[1] - .1, cz)) > 0 else -u; v += [p + x * .030, p + x * .030 + u * .013, p - x * .030 + u * .013, p - x * .030]
    for i in range(16): f += [(4 * i + j, 4 * i + (j + 1) % 4, 4 * i + 4 + (j + 1) % 4, 4 * i + 4 + j) for j in range(4)]
    P, T = bev(v, f + [(0, 1, 2, 3), (64, 65, 66, 67)], .004, 1); add('gear', P, np.tile(RG('chest'), (len(P), 1)), T, None, VC, crease=40)
for i, a in enumerate((-.40, 0, .40)): onvest(a, bot + .085, (.078, .135, .034), .030, np.array(PC) * (1 - .06 * i)); onvest(a, bot + .148, (.066, .05, .024), .034, DK, 'hard', .003); onvest(a, bot + .105, (.030, .10, .040), .031, np.array(PC) * .8, b=.003)
onvest(0, top - .085, (.16, .085, .022), .030, PC); onvest(0, top - .06, (.13, .012, .004), .052, np.array(VC) * .7, b=.001)
for k in range(4): [onvest(a, bot + .175 + k * .024, (.10, .012, .004), .031, np.array(VC) * .72, b=.0015) for a in (-.42, .42)]
onvest(.98, bot + .10, (.062, .13, .042), .020, DK, 'hard', .008); p = surf(.98, bot + .15, .045); P, T = bev([p + V(i * .004, y, j * .004) for y in (0, .23) for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))], [(0, 1, 2, 3), (4, 7, 6, 5), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)], .001, 1); add('hard', P, np.tile(RG('chest'), (len(P), 1)), T, None, (.02, .02, .02))
onvest(-1.0, bot + .09, (.10, .12, .055), .018, PC, b=.012); onvest(np.pi, bot + .19, (.22, .28, .055), .030, np.array(PC) * .95, b=.02, seg=3); onvest(np.pi, bot + .27, (.17, .05, .02), .088, VC); onvest(np.pi - .75, bot + .08, (.09, .11, .06), .024, PC, b=.012); onvest(np.pi + .75, bot + .08, (.09, .11, .06), .024, np.array(PC) * .9, b=.012)
# belt
P = shell(np.linspace(-np.pi, np.pi, 30), lambda a: hip[1] + .055, lambda a: hip[1] + .098, 2, .004, .009, 'gear', DK, RG('hips'))
for a, s in ((-1.25, (.085, .15, .05)), (1.9, (.10, .15, .07)), (-2.2, (.07, .10, .045)), (.75, (.06, .09, .035))): onvest(a, hip[1] + .035, s, .014, np.array(PC) * rng.uniform(.8, 1.05), w=RG('hips'), b=.011)
# knee pads, elbow, holster
for s in 'LR':
    k = hb(f'shin{s}'); o = [np.array(p) for p in (0,)]; c = V(k[0], k[1] + .012, k[2]); G = []
    for v in np.linspace(-1, 1, 7):
        for u in np.linspace(-1, 1, 7): d = V(np.sin(u * 1.0), 0, np.cos(u * 1.0)); p = hit(c + V(0, v * .085, 0) + d * .3, -d); r2 = min(1, (u * u) ** 2 * .55 + (v * v) ** 2 * .55); G.append((p if p is not None else c + d * .07) + d * (.006 + .017 * (1 - r2)))
    F = [(j * 7 + i, j * 7 + i + 1, (j + 1) * 7 + i + 1, (j + 1) * 7 + i) for j in range(6) for i in range(6)]; P = np.array(G); w = np.zeros((49, len(BN))); w[:, nm.index(f'shin{s}')] = np.repeat(np.linspace(.95, .35, 7), 7); w[:, nm.index(f'thigh{s}')] = 1 - w[:, nm.index(f'shin{s}')]; add('hard', P, w, F, None, (.085, .082, .066)); add('hard', P * 1.0, w, np.array(F)[:, ::-1], None, (.05, .05, .04))
th = hb('thighR'); d = V(-1, 0, .15); d /= np.linalg.norm(d); p = hit(V(th[0], hip[1] - .13, th[2]) + d * .4, -d); R = np.stack([np.cross(V(0, 1, 0), d), V(0, 1, 0), d], 1); block(p + d * .022, R, (.075, .17, .036), 'hard', DK, RG('thighR'), .008); block(p + d * .026 + V(0, .10, -.01), R @ rotv(V(0, 0, 1), -.25), (.05, .085, .028), 'hard', (.02, .02, .02), RG('thighR'), .008)
# ---------- helmet, goggles, headset, neck gaiter
hc = np.array([(Xh[np.unique(nb)][:, 0].max() + Xh[np.unique(nb)][:, 0].min()) / 2, 0, 0]); hv = Xh[np.unique(nb)]; hv = hv[hv[:, 1] > hb('head')[1] + .02]; tp = hv[:, 1].max(); eye = xf(H('eye.L'))[1]; upz = hv[hv[:, 1] > eye + .03]; hz = (upz[:, 2].max() + upz[:, 2].min()) / 2; rx, rz = (upz[:, 0].max() - upz[:, 0].min()) / 2 + .026, (upz[:, 2].max() - upz[:, 2].min()) / 2 + .026; cy = eye + .030; ry = tp - cy + .024; WH = RG('head')
def helm(r_, e0, col, mat='hard', n=36, m=12, both=True):
    G = []
    for i in range(n + 1):
        a = i / n * 2 * np.pi; fz = np.cos(a); sx = np.sin(a); rim = np.interp(np.degrees(np.arccos(np.clip(fz, -1, 1))), [0, 38, 62, 85, 118, 140, 180], [.020, .016, -.004, -.004, -.034, -.060, -.066])
        for j in range(m + 1):
            t = j / m; phi0 = np.arcsin(np.clip(rim / ry, -.9, .9)); phi = phi0 + (np.pi / 2 - phi0) * t; c = np.cos(phi) if phi > 0 else 1 - .10 * (phi * 1.3) ** 2; q = V(sx * rx * c, ry * np.sin(phi), fz * rz * c) * 1.0; nn_ = q / V(rx, ry, rz) ** 2; nn_ /= np.linalg.norm(nn_); G.append(V(0, cy, hz) + q + nn_ * r_)
    F = [(i * (m + 1) + j, (i + 1) * (m + 1) + j, (i + 1) * (m + 1) + j + 1, i * (m + 1) + j + 1) for i in range(n) for j in range(m)]; return np.array(G), np.array(F)
Go, Fo = helm(0, 0, HC); Gi, Fi = helm(-.011, 0, HC); Tl_ = lambda G: np.tile(WH, (len(G), 1)); add('hard', Go, Tl_(Go), Fo, None, HC); add('hard', Gi, Tl_(Gi), Fi[:, ::-1], None, DK); n_ = 13; ri = np.array([(i * n_, (i + 1) * n_, (i + 1) * n_ + len(Go), i * n_ + len(Go)) for i in range(36)]); g2 = np.concatenate([Go, Gi]); add('hard', g2, Tl_(g2), ri[:, ::-1], None, np.array(HC) * .55)
hs = lambda a, y, off=0.0: (lambda s_: V(np.sin(a) * rx * s_, y, np.cos(a) * rz * s_) + V(0, cy, hz) + V(np.sin(a), 0, np.cos(a)) * off)(np.sqrt(max(0, 1 - (y / ry) ** 2)))
Ry = lambda a: np.stack([V(np.cos(a), 0, -np.sin(a)), V(0, 1, 0), V(np.sin(a), 0, np.cos(a))], 1)
block(hs(0, .058, .006), Ry(0) @ rotv(V(1, 0, 0), -.42), (.044, .046, .016), 'hard', DK, WH, .003); block(hs(0, .060, .018), Ry(0) @ rotv(V(1, 0, 0), -.42), (.026, .028, .012), 'hard', (.03, .03, .03), WH, .002)
for s in (-1, 1):
    a = s * np.pi / 2; block(hs(a, .032, .008), Ry(a) @ rotv(V(0, 0, 1), -.10 * s), (.135, .020, .013), 'hard', DK, WH, .003); block(hs(a * 1.02, -.030, .014) , Ry(a), (.066, .080, .036), 'hard', (.075, .078, .058), WH, .014, seg=3); block(hs(a * 1.02, -.030, .035), Ry(a), (.044, .055, .010), 'hard', DK, WH, .004)
for a in (np.pi, np.pi - .5, np.pi + .5): block(hs(a, .03, .006), Ry(a), (.05, .035, .010), 'gear', np.array(HC) * .7, WH, .003)
block(hs(.62, .085, .006), Ry(.62) @ rotv(V(1, 0, 0), -.75), (.06, .045, .006), 'gear', np.array(HC) * .75, WH, .002); block(hs(-.62, .085, .006), Ry(-.62) @ rotv(V(1, 0, 0), -.75), (.06, .045, .006), 'gear', np.array(HC) * .75, WH, .002)
# goggles: lens band + frame around the eyes
def band(y0, y1, off, amax, col, mat, bulge=.0, ns=17):
    G = []
    for a in np.linspace(-amax, amax, ns):
        for t in np.linspace(0, 1, 5): y = y0 + (y1 - y0) * t; d = V(np.sin(a), 0, np.cos(a)); p = hit(V(0, y, hz) + d * .3, -d, headbvh); p = p if p is not None else V(0, y, hz) + d * .09; G.append(p + d * (off + bulge * np.sin(t * np.pi)))
    G = np.array(G).reshape(ns, 5, 3); g = G.copy(); 
    for _ in range(4): g[1:-1] = (g[:-2] + g[2:] + g[1:-1] * 2) / 4
    F = [(i * 5 + j, (i + 1) * 5 + j, (i + 1) * 5 + j + 1, i * 5 + j + 1) for i in range(ns - 1) for j in range(4)]; g = g.reshape(-1, 3); add(mat, g, Tl_(g), F, None, col); return g
band(eye - .034, eye + .034, .010, .98, (.035, .035, .033), 'hard', .003); band(eye - .024, eye + .025, .0165, .80, (.012, .013, .015), 'lens', .004); band(eye - .013, eye + .015, .006, 2.6, (.05, .05, .045), 'gear')
G = []
for a in np.arange(29) / 28 * 2 * np.pi:
    for b in np.arange(9) / 8 * 2 * np.pi: r_ = .079 + .010 * np.sin(a * 3 + 1) * .5 + .006 * np.sin(a * 7); d = V(np.sin(a), 0, np.cos(a) * 1.05); G.append(V(0, nk[1] + .040 - .014 * np.cos(a) + .004 * np.sin(5 * a), nk[2] + .010) + d * (r_ + .024 * np.cos(b)) + V(0, .036 * np.sin(b) + .006 * np.sin(4 * a + b * 2), 0))
add('gear', np.array(G), np.tile(RG('neck') * .5 + RG('chest') * .5, (len(G), 1)), [(i * 9 + j, (i + 1) * 9 + j, (i + 1) * 9 + j + 1, i * 9 + j + 1) for i in range(28) for j in range(8)], None, (.16, .15, .11))
# ---------- per-vertex AO + corner normals -> GLB
AP = np.concatenate([p['P'] for p in out]); o_ = np.cumsum([0] + [len(p['P']) for p in out]); AT = np.concatenate([p['T'] + o for p, o in zip(out, o_)]); allb = BVHTree.FromPolygons(AP.tolist(), AT.tolist()); dirs = rng.normal(size=(28, 3)); dirs /= np.linalg.norm(dirs, axis=1, keepdims=True)
def aof(P, N, dist=.22):
    r_ = np.zeros(len(P))
    for i, (p, n) in enumerate(zip(P, N)): d = dirs * np.sign(dirs @ n)[:, None]; w = np.abs(dirs @ n); o = Vector(p + n * .004); r_[i] = sum(w_ for d_, w_ in zip(d, w) if allb.ray_cast(o, Vector(d_), dist)[0] is None) / w.sum()
    return r_
def finish(parts, posfix=lambda p: p, ao=True, skin=True):
    g = {}
    for p in parts:
        T = p['T']; P = p['P']; fn = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]); fl = fn / (np.linalg.norm(fn, axis=1, keepdims=True) + 1e-12); N = vnorm(P, T)[T]
        if p['crease']:
            key = {}; [key.setdefault(tuple(np.round(P[v], 5)), []).append(i) for i, t in enumerate(T) for v in t]; c = np.cos(np.radians(p['crease']))
            for i, t in enumerate(T):
                for k, v in enumerate(t): L = key[tuple(np.round(P[v], 5))]; q = fl[L] @ fl[i] > c; s = fn[L][q].sum(0); N[i, k] = s / (np.linalg.norm(s) + 1e-12)
        C = p['P'][T].reshape(-1, 3); Nn = N.reshape(-1, 3); 
        if p['U'] is None: ax = np.abs(np.repeat(fl, 3, 0)).argmax(1); UV = np.where((ax == 0)[:, None], C[:, [2, 1]], np.where((ax == 1)[:, None], C[:, [0, 2]], C[:, [0, 1]])) * 2.6
        else: UV = p['U'].reshape(-1, 2) * (1, -1) + (0, 1)
        W4 = p['W'][T].reshape(-1, len(BN)); ix = np.argsort(-W4, 1)[:, :4]; ww = np.take_along_axis(W4, ix, 1); ww /= ww.sum(1, keepdims=True)
        rec = np.concatenate([C, Nn, UV, p['col'][T].reshape(-1, 3), ix, ww], 1); g.setdefault(p['mat'], []).append(rec)
    prims = []
    for m, L in g.items():
        r_ = np.concatenate(L); u, inv = np.unique(np.round(r_, 4), axis=0, return_inverse=True); a = aof(u[:, :3], u[:, 3:6]) if ao else np.ones(len(u)); wq = np.round(u[:, 15:19] * 255).astype(int); wq[:, 0] += 255 - wq.sum(1); at = dict(POSITION=posfix(u[:, :3]).astype(np.float32), NORMAL=u[:, 3:6].astype(np.float32), TEXCOORD_0=u[:, 6:8].astype(np.float32), COLOR_0=np.concatenate([np.clip(u[:, 8:11], 0, 1) * 255, a[:, None] * 255], 1).round().astype(np.uint8))
        if skin: at.update(JOINTS_0=u[:, 11:15].astype(np.uint8), WEIGHTS_0=wq.astype(np.uint8))
        prims.append(dict(name=m, mat=m, index=inv.reshape(-1, 3), attrs=at))
    return prims
def hframe(s, M, r_):
    """grasp frame at the centre of the held cylinder: x = out of the palm, y = thumb side, z = +-knuckles (kept right-handed)"""
    w, m, F, U, N = handframe(s); o = xf(w + (m - w) * .80 + N * 0) + N * (.018 + r_); return o, np.stack([N, U, F if s == 'R' else -F], 1)
fR, fL = hframe('R', GR, .017), hframe('L', GL, .026); prims = finish(out); print({p['name']: len(p['index']) for p in prims}); ex = lambda f: dict(o=f[0].tolist(), R=f[1].tolist())
import json
json.dump(dict(handR=ex(fR), handL=ex(fL), eye=[0, float(eye), float(hz + rz)], bones=[(b['name'], b['head']) for b in bones]), open(f'{OUT}/soldier.json', 'w')); glbio.write(f'{OUT}/soldier.glb', prims, bones)
# ---------- first-person hands in grasp frame
SL = np.load(SLEEVE)
def glovemesh(P, F, s):
    """subdivided glove: suede palm and finger tips, softer back, stitched seams between them"""
    u, inv = np.unique(F, return_inverse=True); me = bpy.data.meshes.new('g'); me.from_pydata(P[u].tolist(), [], inv.reshape(-1, 4).tolist()); ob = bpy.data.objects.new('g', me); bpy.context.scene.collection.objects.link(ob); m = ob.modifiers.new('s', 'SUBSURF'); m.levels = m.render_levels = 1
    ev = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh(); Q = np.array([v.co for v in ev.vertices]); f = np.array([p.vertices[:] for p in ev.polygons]); bpy.data.objects.remove(ob); n = vnorm(Q, quads2(f))
    w, m_, F_, U, N = handframe(s); N, F_, U = (xf(v) - xf(V(0, 0, 0)) for v in (N, F_, U)); r_ = np.random.default_rng(8); D = r_.normal(size=(30, 3)); ph = r_.uniform(0, 6.28, 30); nz = lambda k: np.cos(Q @ (D * k).T + ph).sum(1) / np.sqrt(15)
    side = n @ N; e = side + nz(55) * .10; palm = np.clip((e + .12) / .05, 0, 1)[:, None]; seam = np.exp(-((e + .12) / .035) ** 2)[:, None]; fold = np.abs(nz(150)); fold2 = np.abs(nz(70)); wr_ = (1 - np.clip(fold / .5, 0, 1)) * .0007 + (1 - np.clip(fold2 / .35, 0, 1)) * .0009
    Q = Q + n * (.0006 - wr_ - seam[:, 0] * .0008)[:, None]; c = V(.075, .070, .058) * (1 - palm) + V(.030, .028, .026) * palm; c = c * (1 - .45 * seam) * (1 - .35 * np.clip(wr_ / .0012, 0, 1))[:, None] * (1 + .08 * nz(30))[:, None]; return Q, f, np.clip(c * 1.5, 0, 1)
fp = []
for s, (o, R) in (('R', fR), ('L', fL)):
    k = nm.index(f'hand{s}'); a = nm.index(f'farm{s}'); out.clear(); sel = np.all(isbody[BF], 1) & np.all(RW[BF][:, :, k] > .06, 1); GP, GF, GC = glovemesh(glove, BF[sel], s); add('glove', GP, np.tile(RG(f'hand{s}'), (len(GP), 1)), GF, None, GC)
    w, m, F, U, N = handframe(s)
    for f in (2, 3, 4, 5):  # knuckle armour + finger pads
        Mx = (GR if s == 'R' else GL); kn = (Mx[f'finger{f}-1.{s}'] @ np.append(H(f'finger{f}-2.{s}'), 1))[:3]; h1 = H(f'finger{f}-1.{s}'); d1 = xf(kn) - xf(h1); L1 = np.linalg.norm(d1); d1 /= L1; ax = np.cross(d1, N); ax /= np.linalg.norm(ax); up = np.cross(ax, d1); up = up if up @ N < 0 else -up; block(xf(h1) + up * .0165, np.stack([ax, d1, np.cross(ax, d1)], 1), (.017, .026, .007), 'hard', (.05, .05, .048), RG(f'hand{s}'), .003); block(xf(h1) + d1 * L1 * .6 + up * .0125, np.stack([ax, d1, np.cross(ax, d1)], 1), (.013, .020, .005), 'hard', (.06, .06, .055), RG(f'hand{s}'), .002)
    fa = xf(H(f'lowerarm01.{s}')); wr = xf(w); dz = fa - wr; dz /= np.linalg.norm(dz); q = np.array([wr + dz * .012 * 0 + rotv(dz, t) @ (np.cross(dz, V(0, 1, 0)) / np.linalg.norm(np.cross(dz, V(0, 1, 0)))) * (.0335 if j in (0, 3) else .0365) + dz * z for j, z in enumerate((-.004, .004, .030, .042)) for t in np.arange(17) / 16 * 2 * np.pi]); add('gear', q, np.tile(RG(f'hand{s}'), (len(q), 1)), [f_ for j in range(3) for i in range(16) for f_ in [(j * 17 + i, j * 17 + i + 1, (j + 1) * 17 + i + 1, (j + 1) * 17 + i)]], None, (.075, .072, .065)); q0 = out[-1]; nn_ = vnorm(q0['P'], q0['T']); 
    if ((nn_ * (q0['P'] - wr)).sum()) < 0: q0['T'] = q0['T'][:, ::-1]
    # sleeve: a wrinkled camouflage tube from the glove cuff to past the elbow
    ex_ = np.cross(dz, V(0, 1, 0)); ex_ /= np.linalg.norm(ex_); ey_ = np.cross(dz, ex_); q = SL['P']; nz_, nt = q.shape[:2]; sgx = 1 if s == 'R' else -1
    q = np.concatenate([q[:1] * (.80, .80, 1) + (0, 0, .010), q[:1] * (.93, .93, 1) - (0, 0, .001), q], 0); cav = np.concatenate([np.full((2, nt), -.004), SL['cav']]); tv = np.concatenate([np.full((2, nt), SL['T'][0, 0]), SL['T']]); nz_ += 2
    SP = (wr - dz * .012 + dz * q[..., 2:3] + ex_ * q[..., :1] * sgx + ey_ * q[..., 1:2] * .95).reshape(-1, 3); shade = np.clip(1 + cav * 42, .52, 1.12); hem = 1 - .28 * (np.abs(tv * float(SL['L']) - .020) < .0022); cc = np.repeat((shade * hem).reshape(-1, 1), 3, 1) * .86
    q = np.array([(j * nt + i, j * nt + (i + 1) % nt, (j + 1) * nt + (i + 1) % nt, (j + 1) * nt + i) for j in range(nz_ - 1) for i in range(nt)]); v_ = tv[:, 0] * float(SL['L']) / .34; uvq = np.array([[(i / nt, v_[j]), ((i + 1) / nt, v_[j]), ((i + 1) / nt, v_[j + 1]), (i / nt, v_[j + 1])] for j in range(nz_ - 1) for i in range(nt)]); add('sleeve', SP, np.tile(RG(f'hand{s}'), (len(SP), 1)), q, uvq, cc); q0 = out[-1]
    if (vnorm(q0['P'], q0['T']) * (q0['P'] - wr - dz * ((q0['P'] - wr) @ dz)[:, None])).sum() < 0: q0['T'] = q0['T'][:, ::-1]
    allb = BVHTree.FromPolygons(np.concatenate([p['P'] for p in out]).tolist(), np.concatenate([p['T'] + o2 for p, o2 in zip(out, np.cumsum([0] + [len(p['P']) for p in out]))]).tolist()); pr = finish(out, skin=False)
    for p in pr: q = p['attrs']; q['TEXCOORD_0'] = q['TEXCOORD_0'] * (4.2 if p['mat'] == 'gear' else 2.3 if p['mat'] == 'glove' else 1); q['POSITION'] = ((q['POSITION'] - o) @ R).astype(np.float32); q['NORMAL'] = (q['NORMAL'] @ R).astype(np.float32); p['name'] = f'{s}_{p["name"]}'; fp.append(p)
    print(s, 'wrist', (wr - o) @ R, 'elbow', (fa - o) @ R, {p['name']: len(p['index']) for p in pr})
glbio.write(f'{OUT}/hands.glb', fp)
# ---------- cloth texture
Tn = 1024; im = lambda n: np.asarray(Image.open(f'{A}/textures/{n}').convert('RGB').resize((Tn, Tn), Image.LANCZOS), np.float32) / 255
def fbm(n, beta, seed, asp=(1, 1)): r_ = np.random.default_rng(seed); fy, fx = np.meshgrid(np.fft.fftfreq(n) * n * asp[1], np.fft.rfftfreq(n) * n * asp[0], indexing='ij'); k = np.hypot(fx, fy); k[0, 0] = 1; q = np.fft.irfft2(np.fft.rfft2(r_.standard_normal((n, n))) * k ** -beta, (n, n)); return ((q - q.mean()) / q.std()).astype(np.float32)
st = lambda v, lo_, hi: (lambda t: t * t * (3 - 2 * t))(np.clip((v - lo_) / (hi - lo_), 0, 1)); d = im('outfit_male_casualsuit02.jpg') @ V(.3, .59, .11); nmap = im('outfit_male_casualsuit02_normal.jpg') * 2 - 1; y, x = np.mgrid[0:Tn, 0:Tn] / Tn; pants = st(y, .405, .43) * st(.80 - x, 0, .02); hp = np.clip(d / (Gf(d, 22) + .02), .5, 1.6); hp = 1 + (hp - 1) * pants
weave = (np.sin(x * Tn * np.pi / 1.5) * np.sin(y * Tn * np.pi / 1.5)).astype(np.float32); base = np.array((.165, .150, .098)); c = np.broadcast_to(base, (Tn, Tn, 3)).copy()
for sd, col, th_ in ((1, (.115, .118, .070), .25), (2, (.225, .195, .135), .55), (3, (.085, .072, .048), .95)): m_ = st(fbm(Tn, 1.55, 40 + sd, (1, 1.5)), th_, th_ + .10)[..., None]; c = c * (1 - m_) + np.array(col) * m_
rid = -np.abs(fbm(Tn, 1.55, 60, (.55, 1.25))); rid2 = -np.abs(fbm(Tn, 1.6, 61, (1.2, .6))); H_ = (Gf(rid, 2.0) * 1.0 + Gf(rid2, 2.2) * .6) * (1 - pants) * 5; gx = (np.roll(H_, -1, 1) - np.roll(H_, 1, 1)); gy = (np.roll(H_, -1, 0) - np.roll(H_, 1, 0)); N_ = np.stack([nmap[..., 0] * 1.3 - gx + weave * .03, nmap[..., 1] * 1.3 + gy, np.ones_like(H_)], -1); N_ /= np.linalg.norm(N_, axis=-1, keepdims=True)
c = c * (hp * (1 + .05 * weave) * (1 + .07 * fbm(Tn, 1.2, 70)) * (1 + .035 * np.clip(H_, -3, 1)))[..., None]; dirt = st(fbm(Tn, 1.6, 71) + pants * st(y, .7, 1) * 1.6, .7, 2.4)[..., None] * .5; c = c * (1 - dirt) + np.array((.20, .165, .12)) * dirt
s8 = lambda v: (np.clip(v, 0, 1) * 255 + .5).astype(np.uint8); srgb = lambda v: np.clip(v, 1e-5, 1) ** (1 / 2.2); Image.fromarray(s8(srgb(c))).save(f'{OUT}/tex/cloth_c.jpg', quality=88); Image.fromarray(s8(N_ * .5 + .5)).save(f'{OUT}/tex/cloth_n.jpg', quality=88, subsampling=0); b = im('outfit_shoes02.jpg').resize if False else Image.open(f'{A}/textures/outfit_shoes02.jpg').convert('RGB').resize((512, 512)); b.save(f'{OUT}/tex/boot_c.jpg', quality=88)
print(os.path.getsize(f'{OUT}/soldier.glb'), os.path.getsize(f'{OUT}/hands.glb'))
