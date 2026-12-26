"""Sleeves of the player's own arms in the yard: the tubes of hands.glb made finer, bunched into real zigzag folds, with ripstop, seams, wear and dirt.
usage: arms.py [assets] ; writes yard/arms.glb, yard/sleeve_c.jpg, yard/sleeve_n.jpg"""
import sys, os, json, struct
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np, glbio
from scipy.ndimage import gaussian_filter as gf, map_coordinates as mc
from PIL import Image
A = sys.argv[1] if len(sys.argv) > 1 else 'assets'; st = lambda v, a, b: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1)); V = lambda *a: np.array(a, float)
raw = open(f'{A}/hands.glb', 'rb').read(); n = struct.unpack('<I', raw[12:16])[0]; J = json.loads(raw[20:20 + n]); B = raw[28 + n:]; DT = {5126: 'f4', 5125: 'u4', 5123: 'u2', 5121: 'u1', 5120: 'i1'}; K = dict(SCALAR=1, VEC2=2, VEC3=3, VEC4=4)
def acc(i): a = J['accessors'][i]; v = J['bufferViews'][a['bufferView']]; k = K[a['type']]; dt = np.dtype(DT[a['componentType']]); return np.ndarray((a['count'], k), dt, B, v.get('byteOffset', 0) + a.get('byteOffset', 0), (v.get('byteStride', k * dt.itemsize), dt.itemsize)).copy()
sf = lambda q, k: (lambda v: v / v.std())(gf(q, k, mode='wrap'))
TILE, NT, STEP = .34, 120, .0027  # metres of cloth in one picture; corners round the arm; metres between rings
def fbm(n, beta, seed, lo=1, asp=(1, 1)): r = np.random.default_rng(seed); fy, fx = np.meshgrid(np.fft.fftfreq(n) * n * asp[1], np.fft.rfftfreq(n) * n * asp[0], indexing='ij'); k = np.hypot(fx, fy); k0 = k.copy(); k[0, 0] = 1; q = np.fft.irfft2(np.fft.rfft2(r.standard_normal((n, n))) * k ** -beta * (k0 >= lo), (n, n)); return (q - q.mean()) / q.std()
NS = [(lambda q: q / q.std())(gf(fbm(256, 1.9, 30 + i, 2), 5, mode='wrap')) for i in range(6)]
nz = lambda i, u, s, f=1.: mc(NS[i], [np.asarray(s) / .60 * 256 * f, np.asarray(u) * 256 * round(f)], order=3, mode='grid-wrap')  # u: 0..1 round the arm, s: metres along it
def folds(u, s, seed, big=True):
    """height of the cloth in metres"""
    i = seed; u_ = u + .030 * nz((i + 1) % 6, u, s); s_ = s + .0090 * nz((i + 2) % 6, u, s)
    ridge = lambda x, k=1.6: ((.5 + .5 * np.cos(2 * np.pi * x)) ** k - .30)  # round backs, narrower than the hollows between them
    wave = lambda n, p: np.sin(2 * np.pi * (n * u_ + p)); elbow = st(s, .13, .33); cuff = np.exp(-((s - .055) / .026) ** 2); gate = np.clip(.75 + .55 * nz((i + 5) % 6, u, s), .10, 1.4)
    zig = ridge(s_ / .047 + .30 * wave(2, .1 * i + s * 2.2) + .10 * wave(3, s * 5)); zig2 = ridge(s_ / .027 + .34 * wave(2, .4 + s * 6) + .12 * wave(1, .2), 1.3); spiral = ridge(1 * u_ + s_ / .125 + .10 * wave(2, .3), 3.)
    return zig * (.0022 + .0078 * elbow) * gate + zig2 * (.0050 * cuff + .0022 * elbow * (1.4 - gate)) + spiral * .0042 * (1 - .6 * elbow) * st(s, .03, .09) + .0014 * nz((i + 2) % 6, u, s)
prims = []
for m in J['meshes']:
    if not m['name'].endswith('sleeve'): continue
    q = m['primitives'][0]['attributes']; P, UV = acc(q['POSITION']).astype(float), acc(q['TEXCOORD_0']).astype(float); vs = np.unique(np.round(UV[:, 1], 4)); u0 = np.round(UV[:, 0] * 60).astype(int) % 60; r0 = np.abs(UV[:, 1][:, None] - vs[None]).argmin(1); G = np.zeros((len(vs), 60, 3)); c = np.zeros((len(vs), 60)); np.add.at(G, (r0, u0), P); np.add.at(c, (r0, u0), 1); assert c.min() > 0, (m['name'], (c == 0).sum()); G /= c[..., None]; rev = np.linalg.norm(G[0].mean(0)) > np.linalg.norm(G[-1].mean(0)); vs, G = (vs[::-1], G[::-1]) if rev else (vs, G)  # from the wrist to the elbow
    s0 = np.abs(vs - vs[0]) * TILE; S = np.arange(0, s0[-1], STEP); U = np.arange(NT) / NT; ri = np.interp(S, s0, np.arange(len(vs))); Q = np.stack([mc(np.pad(G[..., k], ((0, 0), (4, 4)), 'wrap'), np.meshgrid(ri, U * 60 + 4, indexing='ij'), order=3 if k > 9 else 1, mode='nearest') for k in range(3)], -1); Q = np.stack([gf(Q[..., k], (1.2, 1.2), mode=('nearest', 'wrap')) for k in range(3)], -1)
    uu, ss = np.meshgrid(U, S, indexing='xy'); mid = Q.mean(1, keepdims=True); ax = Q[-1].mean(0) - Q[0].mean(0); ax /= np.linalg.norm(ax); rad = Q - mid; rad -= (rad @ ax)[..., None] * ax; R = np.linalg.norm(rad, axis=-1, keepdims=True); rad /= R; R = gf(R[..., 0], (9, 5), mode=('nearest', 'wrap')); print(m['name'], 'rings', len(S), 'length', S[-1].round(3), 'radius', R[[0, 30, -1]].mean(1).round(4))
    h = folds(uu, ss, 0 if m['name'][0] == 'L' else 3); hem = st(ss, .004, .030); h = h * hem + .0012 * np.exp(-((ss - .006) / .005) ** 2) + .0025 * hem
    X = mid * 1.; X = X + rad * (R + h)[..., None]; # a fold leans over a little, away from the hand
    X = X + ax * (np.clip(h, 0, .01) * .55)[..., None]
    dX = np.roll(X, -1, 1) - np.roll(X, 1, 1); dS = np.gradient(X, axis=0); N = np.cross(dX, dS); N /= np.linalg.norm(N, axis=-1, keepdims=True); flip = (N * rad).sum(-1).mean() < 0; N = -N if flip else N
    lo = gf(h, (7, 6), mode=('nearest', 'wrap')); cav = np.clip((h - lo) / .0022, -1, 1); shade = np.clip(1 + .20 * cav, .6, 1.12); ao = np.clip(.86 + .42 * np.clip(cav, -1, .35), .30, 1)
    w = lambda a: np.concatenate([a, a[:, :1]], 1).reshape(-1, *a.shape[2:]); nr, nc = len(S), NT + 1; i, j = np.meshgrid(np.arange(nr - 1), np.arange(NT), indexing='ij'); a = (i * nc + j).ravel(); F = np.concatenate([np.stack([a, a + 1, a + nc + 1], 1), np.stack([a, a + nc + 1, a + nc], 1)]); F = F[:, ::-1] if flip else F
    uvs = np.stack(np.meshgrid(np.arange(nc) / NT, S / TILE, indexing='xy'), -1).reshape(-1, 2); C = np.concatenate([np.repeat(w(shade)[:, None], 3, 1) * .86, w(ao)[:, None]], 1)
    prims.append(dict(name=m['name'], mat='sleeve', index=F, attrs=dict(POSITION=w(X).astype(np.float32), NORMAL=w(N).astype(np.float32), TEXCOORD_0=uvs.astype(np.float32), COLOR_0=(C.clip(0, 1) * 255).round().astype(np.uint8))))
os.makedirs(f'{A}/yard', exist_ok=True); glbio.write(f'{A}/yard/arms.glb', prims); print('triangles', [len(p['index']) for p in prims], os.path.getsize(f'{A}/yard/arms.glb'))
# ---------- cloth, one tile = 34 cm along, one turn round
T = 2048; y, x = np.mgrid[0:T, 0:T]; mm = T / 340.; e = lambda v, t, k=.035: st(v, t - k, t + k)[..., None]
f = lambda sd, k=.05: sf(fbm(T, 1.95, sd, 3, (1, 1.5)), 5) + k * fbm(T, 1.3, sd + 50, 24); C = np.broadcast_to(V(.150, .130, .085), (T, T, 3)).copy()
for sd, col, th in ((1, V(.205, .178, .120), .45), (2, V(.078, .086, .050), .25), (3, V(.108, .114, .068), .80), (4, V(.050, .036, .025), 1.20), (5, V(.265, .232, .165), 1.65)): C += (col - C) * e(f(sd), th)
tw = .5 + .5 * np.sin((x + y) * 2 * np.pi / 4); r = np.random.default_rng(3); yarn = gf(r.standard_normal((T, T)), (.5, 5), mode='wrap'); yarn = yarn / yarn.std() + (lambda q: q / q.std())(gf(r.standard_normal((T, T)), (5, .5), mode='wrap')); P_ = T / 64; g = np.maximum(np.exp(-(((x % P_) - 2) / 1.3) ** 2), np.exp(-(((y % P_) - 2) / 1.3) ** 2))  # ripstop
cre = sf(np.clip(1 - np.abs(sf(fbm(T, 1.9, 60, 5, (.7, 1.8)), 14)) * 1.5, -.5, 1), 5) * .5; cre2 = sf(np.clip(1 - np.abs(sf(fbm(T, 1.8, 61, 14), 7)) * 1.6, -.5, 1), 3) * .4  # small creases, in millimetres below
seam = lambda c: ((x / T - c + .5) % 1 - .5) * 300; s1 = seam(.18); sm_ = np.exp(-(s1 / 1.1) ** 2); fell = st(s1, -.2, .5) * st(9 - s1, 0, .6); stit = sum(np.exp(-((s1 - o) / .45) ** 2) for o in (1.8, 7.4)) * (np.sin(y / mm * 2 * np.pi / 3.1) > -.45)
H = g * .07 + tw * .030 + yarn * .012 + cre * .34 + cre2 * .07 + fell * .45 - sm_ * .5 - stit * .28; hx = (np.roll(H, -1, 1) - np.roll(H, 1, 1)) / 2 * T / 300; hy = (np.roll(H, -1, 0) - np.roll(H, 1, 0)) / 2 * mm; N = np.stack([-hx, -hy, np.ones_like(H)], -1); N /= np.linalg.norm(N, axis=-1, keepdims=True)
C *= (1 + .10 * (tw - .5) + .055 * yarn + .10 * g)[..., None] * (1 + .10 * fbm(T, 1.5, 9))[..., None] * (1 + .20 * np.clip(cre, -.5, 1) - .06)[..., None] * (1 - .42 * sm_ - .34 * stit)[..., None]
worn = st(cre + .35 * yarn * .5 + fell * .5 + .45 * fbm(T, 1.3, 12), .95, 1.9)[..., None]; C += (V(.24, .22, .17) - C) * worn * .22
dirt = st(fbm(T, 1.55, 13, 2) + .25 * fbm(T, .8, 14, 30), .55, 2.2)[..., None]; C += (V(.115, .088, .058) * (1 + .1 * yarn)[..., None] - C) * dirt * .62; spot = st(fbm(T, 1.25, 15, 8), 2.35, 2.75)[..., None]; C += (V(.040, .032, .026) - C) * spot * .55
C = np.clip(C, .003, 1); s = np.where(C < .0031308, C * 12.92, 1.055 * C ** (1 / 2.4) - .055); Image.fromarray((np.clip(s, 0, 1) * 255).round().astype(np.uint8)).save(f'{A}/yard/sleeve_c.jpg', quality=88); Image.fromarray(((N * .5 + .5) * 255).round().astype(np.uint8)).save(f'{A}/yard/sleeve_n.jpg', quality=76, subsampling=0)
print({k: os.path.getsize(f'{A}/yard/{k}') for k in ('sleeve_c.jpg', 'sleeve_n.jpg')})
