"""Uniform of the men in the yard: takes the plain cloth of soldier.glb, rounds it, lets it bend softly at the joints and lays folds, camouflage, seams and dirt on it.
usage: cloth.py [assets] ; writes yard/soldier.glb, yard/cloth_c.jpg, yard/cloth_n.jpg"""
import sys, os, json, struct
sys.path.insert(0, os.path.dirname(__file__))
import numpy as np, bpy, glbio
from scipy.ndimage import map_coordinates as mc, gaussian_filter as gf, distance_transform_edt as edt
from PIL import Image
A = sys.argv[1] if len(sys.argv) > 1 else 'assets'; TN = 2048; V = lambda *a: np.array(a, float); st = lambda v, a, b: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))
# ---------- read
raw = open(f'{A}/soldier.glb', 'rb').read(); n = struct.unpack('<I', raw[12:16])[0]; J = json.loads(raw[20:20 + n]); B = raw[28 + n:]; DT = {5126: 'f4', 5125: 'u4', 5123: 'u2', 5121: 'u1'}; K = dict(SCALAR=1, VEC2=2, VEC3=3, VEC4=4, MAT4=16)
def acc(i):
    a = J['accessors'][i]; v = J['bufferViews'][a['bufferView']]; k = K[a['type']]; dt = np.dtype(DT[a['componentType']]); s = v.get('byteStride', k * dt.itemsize); o = v.get('byteOffset', 0) + a.get('byteOffset', 0)
    return np.ndarray((a['count'], k), dt, B, o, (s, dt.itemsize)).copy()
prims = []
for m in J['meshes']: q = m['primitives'][0]; prims.append(dict(name=m['name'], mat=J['materials'][q['material']]['name'], index=acc(q['indices']).reshape(-1, 3).astype(int), attrs={k: acc(i) for k, i in q['attributes'].items()}))
JN = J['skins'][0]['joints']; nodes = J['nodes']; up = {c: i for i, d in enumerate(nodes) for c in d.get('children', [])}; bones = []
for i in JN: p = JN.index(up[i]) if i in up else -1; l = V(*nodes[i]['translation']); bones.append(dict(name=nodes[i]['name'], parent=p, local=l.tolist(), head=(l + (bones[p]['head'] if p >= 0 else 0)).tolist()))
nm = [b['name'] for b in bones]; hb = lambda k: V(*bones[nm.index(k)]['head'])
# ---------- weld, join to quads, subdivide
c = next(p for p in prims if p['name'] == 'cloth'); a = c['attrs']; key, inv = np.unique(np.round(a['POSITION'], 4), axis=0, return_inverse=True); inv = inv.ravel(); W = np.zeros((len(key), len(nm))); W0 = np.zeros((len(a['POSITION']), len(nm))); np.put_along_axis(W0, a['JOINTS_0'].astype(int), a['WEIGHTS_0'] / 255., 1); W[inv] = W0
F = inv[c['index']]; ok = (F[:, 0] != F[:, 1]) & (F[:, 1] != F[:, 2]) & (F[:, 2] != F[:, 0]); F = F[ok]; UV = a['TEXCOORD_0'][c['index'][ok]].reshape(-1, 2)
me = bpy.data.meshes.new('c'); me.from_pydata(key.tolist(), [], F.tolist()); l = me.uv_layers.new(name='u'); l.data.foreach_set('uv', UV.ravel()); ob = bpy.data.objects.new('c', me); bpy.context.scene.collection.objects.link(ob)
import bmesh
bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.join_triangles(bm, faces=bm.faces, cmp_uvs=True, angle_face_threshold=1.2, angle_shape_threshold=1.6); print('faces', len(F), '->', len(bm.faces)); bm.to_mesh(me); bm.free()
adj = [set() for _ in key]; [adj[x].add(y) or adj[y].add(x) for x, y in (e.vertices for e in me.edges)]; hem = np.zeros(len(key), bool); cnt = {}; [cnt.__setitem__(e, cnt.get(e, 0) + 1) for p in me.polygons for e in p.edge_keys]; [hem.__setitem__(list(e), True) for e, k in cnt.items() if k == 1]
# a corner that stands far off the middle of its neighbours is an error of the base body
P = key.astype(float); N_ = [np.array(sorted(s)) for s in adj]
for _ in range(3):
    M = np.array([P[s].mean(0) if len(s) else P[i] for i, s in enumerate(N_)]); d = np.linalg.norm(P - M, axis=1); r = np.array([np.linalg.norm(P[s] - P[i], axis=1).mean() if len(s) else 1 for i, s in enumerate(N_)]); bad = (d > r * .55) & ~hem; P[bad] = P[bad] * .25 + M[bad] * .75; print('pulled in', bad.sum())
arm = W[:, [i for i, k in enumerate(nm) if k[:4] in ('uarm', 'farm', 'clav')]].sum(1)
for _ in range(2): M = np.array([P[s].mean(0) if len(s) else P[i] for i, s in enumerate(N_)]); k = (st(arm, .15, .6) * .45 * ~hem)[:, None]; P = P * (1 - k) + M * k
me.vertices.foreach_set('co', P.ravel())
def subdiv(lv):
    m = ob.modifiers.new('s', 'SUBSURF'); m.levels = lv; ev = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh(); Q = np.zeros(len(ev.vertices) * 3); ev.vertices.foreach_get('co', Q); f = np.array([p.vertices[:] for p in ev.polygons]); u = np.zeros(len(ev.loops) * 2); ev.uv_layers[0].data.foreach_get('uv', u); ob.modifiers.remove(m); return Q.reshape(-1, 3), f, u.reshape(-1, 4, 2)
Q, F4, U4 = subdiv(1); assert F4.shape[1] == 4
# weights: from the nearest places of the old surface, then spread so that joints bend in a curve
from scipy.spatial import cKDTree
def weights(Q, F4, it):
    # follow the topology: subdivision keeps the old corners first, then edge middles, then face middles
    e = np.concatenate([F4[:, [i, (i + 1) % 4]] for i in range(4)]); e = np.unique(np.sort(e, 1), axis=0); w = np.zeros((len(Q), len(nm))); have = np.zeros(len(Q), bool); w[:len(key)] = W; have[:len(key)] = True
    def spread(w): s = np.zeros_like(w); c = np.zeros(len(w)); [(np.add.at(s, e[:, i], w[e[:, 1 - i]] * have[e[:, 1 - i], None]), np.add.at(c, e[:, i], have[e[:, 1 - i]].astype(float))) for i in (0, 1)]; return s, c
    while not have.all(): s, k = spread(w); new = ~have & (k > 0); assert new.any(); w[new] = s[new] / k[new, None]; have |= new
    for _ in range(it): s, k = spread(w); w = w * .4 + s / np.maximum(k, 1)[:, None] * .6
    return w / w.sum(1, keepdims=True)
WQ = weights(Q, F4, 9)
def vn(P, T): f = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]); n = np.zeros_like(P); [np.add.at(n, T[:, i], f) for i in range(3)]; return n / (np.linalg.norm(n, axis=1, keepdims=True) + 1e-12)
T3 = np.concatenate([F4[:, [0, 1, 2]], F4[:, [0, 2, 3]]]); UT = np.concatenate([U4[:, [0, 1, 2]], U4[:, [0, 2, 3]]]); NQ = vn(Q, T3)
# ---------- folds as a height in rest space (metres)
rs = np.random.default_rng(5); NZ = []
for i in range(4): x = rs.standard_normal((64, 64, 64)); x = gf(x, 1.15, mode='wrap'); NZ.append(x / x.std())
nz = lambda p, i=0: mc(NZ[i % 4], (np.asarray(p) + i * 7.31).T, order=1 if len(p) > 4e5 else 3, mode='grid-wrap')
LIMB = [('uarm', 'farm', 'hand'), ('thigh', 'shin', 'foot')]
def folds(p, w, f=1.):
    """f: how fine. 1 = the large ones that change the outline"""
    h = np.zeros(len(p)); tot = np.zeros(len(p)); warp = np.stack([nz(p * 34 * f ** .5, i) for i in range(3)], 1) * .010 / f ** .6
    for A_, B_, C_ in LIMB:
        for s in 'LR':
            a0, b0, c0 = hb(A_ + s), hb(B_ + s), hb(C_ + s)
            for q0, q1, bone in ((a0, b0, A_ + s), (b0, c0, B_ + s)):
                k = w[:, nm.index(bone)]; m = k > .02
                if not m.any(): continue
                d = q1 - q0; L = np.linalg.norm(d); d /= L; x = np.cross(d, V(0, 0, 1)); x /= np.linalg.norm(x); y = np.cross(d, x); r = p[m] + warp[m] - q0; t = r @ d; X, Y = r @ x, r @ y; jn = (np.linalg.norm(p[m] - b0, axis=1)); near = np.exp(-(jn / .105) ** 2); end = np.exp(-((p[m] - c0) @ d / .11) ** 2) if bone[:4] in ('farm', 'shin') else 0 * t; root = np.exp(-(np.linalg.norm(p[m] - a0, axis=1) / .13) ** 2)
                ring = 1 - np.abs(nz(np.stack([X * 13, Y * 13, t * 40], 1) * f, 1)) * 1.25  # folds across the limb where it bends and where it is bunched
                ring2 = 1 - np.abs(nz(np.stack([X * 17 + t * 9, Y * 17, t * 62], 1) * f, 2)) * 1.25; slope = 1 - np.abs(nz(np.stack([X * 26 + t * 11, Y * 26 - t * 11, t * 9], 1) * f, 3)) * 1.2  # long ones that hang between
                v = np.clip(ring, -1, 1) * (.0052 * np.clip(near + end * .9 + root * .6, 0, 1.2) + .0010) + np.clip(ring2, -1, 1) * .0022 * np.clip(near + end + .25, 0, 1) + np.clip(slope, -1, 1) * .0030 * (1 - near * .7); h[m] += v * k[m]; tot[m] += k[m]
    q = p + warp; body = np.clip(1 - np.abs(nz(q * (24, 11, 24) * f, 2)) * 1.2, -1, 1) * .0030 + np.clip(1 - np.abs(nz(q * (13, 40, 13) * f, 3)) * 1.2, -1, 1) * .0024 * np.exp(-((p[:, 1] - hb('hips')[1] - .03) / .10) ** 2)
    return h + body * np.clip(1 - tot, 0, 1)
hq = folds(Q, WQ); Q2 = Q + NQ * (hq * 1.5 + .004)[:, None]; N2 = vn(Q2, T3)
# ---------- textures: every point of the picture knows its place on the rounded body
S3, G4, X4 = subdiv(2); T9 = np.concatenate([G4[:, [0, 1, 2]], G4[:, [0, 2, 3]]]); U9 = np.concatenate([X4[:, [0, 1, 2]], X4[:, [0, 2, 3]]]) % 1.0001
from scipy.spatial import cKDTree
tr = cKDTree(Q); dd, ii = tr.query(S3, 4); k = 1 / (dd + 1e-4); W3 = (WQ[ii] * k[..., None]).sum(1) / k.sum(1)[:, None]
pos = np.zeros((TN, TN, 3), np.float32); wm = np.zeros((TN, TN, len(nm)), np.float32); on = np.zeros((TN, TN), bool); gr = np.zeros((TN, TN), np.float32)
for t, u in zip(T9, U9 * TN - .5):
    lo, hi = np.floor(u.min(0)).astype(int) - 1, np.ceil(u.max(0)).astype(int) + 2; lo = np.maximum(lo, 0); hi = np.minimum(hi, TN)
    if (hi <= lo).any(): continue
    y, x = np.mgrid[lo[1]:hi[1], lo[0]:hi[0]]; e1, e2 = u[1] - u[0], u[2] - u[0]; D = e1[0] * e2[1] - e1[1] * e2[0]
    if abs(D) < 1e-9: continue
    b = ((x - u[0, 0]) * e2[1] - (y - u[0, 1]) * e2[0]) / D; g = ((y - u[0, 1]) * e1[0] - (x - u[0, 0]) * e1[1]) / D; m = (b > -.02) & (g > -.02) & (b + g < 1.02)
    if not m.any(): continue
    q = S3[t]; b, g = b[m][:, None], g[m][:, None]; Y, X = y[m], x[m]; pos[Y, X] = q[0] * (1 - b - g) + q[1] * b + q[2] * g; wm[Y, X] = W3[t[0]] * (1 - b - g) + W3[t[1]] * b + W3[t[2]] * g; on[Y, X] = True
    dp1, dp2 = q[1] - q[0], q[2] - q[0]; inv2 = np.linalg.inv(np.array([[dp1 @ dp1, dp1 @ dp2], [dp1 @ dp2, dp2 @ dp2]]) + np.eye(2) * 1e-14); gu = np.outer(inv2 @ e1 * 0, 0) if False else (np.stack([dp1, dp2], 1) @ inv2) @ np.stack([e1, e2]); gr[Y, X] = max(np.linalg.norm(gu[:, 0]), np.linalg.norm(gu[:, 1]))  # texels per metre
print('covered', on.mean().round(3), 'texels per metre', np.percentile(gr[on], [5, 50, 95]).round())
dist = edt(on); near = edt(~on, return_distances=False, return_indices=True); fill = lambda v: v[near[0], near[1]]
p = pos[on].astype(float); h = np.zeros((TN, TN)); h[on] = folds(p, wm[on], 2.1) * .62 + folds(p + .37, wm[on], 4.3) * .17; fine = np.zeros((TN, TN)); fine[on] = nz(p * 150, 1) * .00016 + np.clip(1 - np.abs(nz(p * (75, 60, 75), 2)) * 1.3, -1, 1) * .00055
mm = dist / np.maximum(gr, 1) * 1000 if False else np.where(on, dist / np.maximum(gr, 1), 0) * 1000; seam = np.exp(-((mm - 0) / 2.2) ** 2); stitch = np.exp(-((mm - 6) / .8) ** 2); H = h + fine - seam * .0012 - stitch * .0005; H = fill(H); Gd = fill(gr)
Hs = gf(H, .7); hx = (np.roll(Hs, -1, 1) - np.roll(Hs, 1, 1)) / 2 * Gd; hy = (np.roll(Hs, -1, 0) - np.roll(Hs, 1, 0)) / 2 * Gd; hx[~gf(on.astype(float), 1).astype(bool)] = 0
nrm = np.stack([-hx, -hy, np.ones_like(hx)], -1); nrm /= np.linalg.norm(nrm, axis=-1, keepdims=True)
# woodland pattern in space, so that it is never stretched
pat = lambda s, i, k: nz(p * V(s, s * .72, s) + np.stack([nz(p * s * 2.3, j) for j in range(3)], 1) * .30, i) + k * nz(p * s * 4.1, i + 1); sand, green, brown, dark = V(.150, .150, .098), V(.080, .086, .053), V(.088, .066, .042), V(.030, .032, .027)
e = lambda v, t: st(v, t - .045, t + .045)[:, None]; col = np.broadcast_to(sand, p.shape).copy(); col += (green - col) * e(pat(34, 0, .3), -.05); col += (brown - col) * e(pat(37, 1, .3), .60); col += (dark - col) * e(pat(44, 2, .3), 1.05)
hh = h[on]; lowp = gf(np.where(on, h, 0), 14)[on] / np.maximum(gf(on.astype(float), 14)[on], .2); cav = np.clip((hh - lowp) / .0016, -1, 1); col *= (1 + .34 * cav)[:, None]; col = col * (1 - .16 * np.clip(cav, 0, 1))[:, None] + V(.21, .195, .15) * (.16 * np.clip(cav, 0, 1))[:, None]  # hollows are dark, ridges are worn pale
y = p[:, 1]; knee = sum(np.exp(-(np.linalg.norm(p - hb('shin' + s) - (0, 0, .06), axis=1) / .10) ** 2) for s in 'LR'); elbow = sum(np.exp(-(np.linalg.norm(p - hb('farm' + s), axis=1) / .08) ** 2) for s in 'LR'); dirt = np.clip(st(-y, -.42, -.05) * .85 + knee * .7 + elbow * .45 + .12, 0, 1) * st(nz(p * 21, 3) + .6 * nz(p * 60, 0), -.9, 1.3); mud = V(.150, .118, .080); col += (mud * (1 + .2 * nz(p * 90, 1))[:, None] - col) * (dirt * .72)[:, None]
col *= (1 - .45 * seam[on] - .30 * stitch[on])[:, None] * (1 + .05 * nz(p * 260, 2))[:, None]; C = np.zeros((TN, TN, 3)); C[on] = np.clip(col, .004, 1); C = fill(C); s = np.where(C < .0031308, C * 12.92, 1.055 * C ** (1 / 2.4) - .055)
Image.fromarray((np.clip(s, 0, 1) * 255).round().astype(np.uint8)).save(f'{A}/yard/cloth_c.jpg', quality=88); Image.fromarray(((nrm * .5 + .5) * 255).round().astype(np.uint8)).save(f'{A}/yard/cloth_n.jpg', quality=90, subsampling=0)
# ---------- shade under the equipment: from the old surface, whose dark places sit where they did
old = cKDTree(a['POSITION']); d_, i_ = old.query(Q, 5); k = 1 / (d_ + .004); ao = (a['COLOR_0'][i_, 3] * k).sum(1) / k.sum(1); ao *= np.clip(1 + .22 * np.clip(hq / .005, -1, 1), 0, 1)
v = T3.ravel(); rec = np.concatenate([v[:, None], np.round(UT.reshape(-1, 2) % 1.0001, 5)], 1); u, ix = np.unique(rec, axis=0, return_inverse=True); vi = u[:, 0].astype(int); j = np.argsort(-WQ, 1)[:, :4]; w = np.take_along_axis(WQ, j, 1); w /= w.sum(1, keepdims=True); w = np.round(w * 255).astype(int); w[:, 0] += 255 - w.sum(1)
c['index'] = ix.reshape(-1, 3); c['attrs'] = dict(POSITION=Q2[vi].astype(np.float32), NORMAL=N2[vi].astype(np.float32), TEXCOORD_0=u[:, 1:].astype(np.float32), COLOR_0=np.concatenate([np.full((len(vi), 3), 255), ao[vi, None]], 1).clip(0, 255).round().astype(np.uint8), JOINTS_0=j[vi].astype(np.uint8), WEIGHTS_0=w[vi].astype(np.uint8))
print({q['name']: len(q['index']) for q in prims}); glbio.write(f'{A}/yard/soldier.glb', prims, bones)
