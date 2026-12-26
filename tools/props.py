"""Scanned objects and weeds (Poly Haven, CC0) for the yard: thinned out, all on one sheet of 4x4 pictures.
usage: props.py <folder with the glTF models> [out] ; writes props.glb, props_c/_n/_o.jpg, weeds_c.png, blades.jpg"""
import sys, os, json
sys.path.insert(0, os.path.dirname(__file__))
import numpy as np, bpy, glbio
from PIL import Image
from scipy.ndimage import gaussian_filter as gf, distance_transform_edt as edt, label
M = sys.argv[1]; OUT = sys.argv[2] if len(sys.argv) > 2 else 'assets/yard'; T = 512; PAD = 6
DT = {5126: 'f4', 5125: 'u4', 5123: 'u2', 5121: 'u1'}; K = dict(SCALAR=1, VEC2=2, VEC3=3, VEC4=4)
def quat(q): x, y, z, w = q; return np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])
def load(d):
    J = json.load(open(f'{M}/{d}/{d}.gltf')); B = open(f'{M}/{d}/' + J['buffers'][0]['uri'], 'rb').read(); out = []
    def acc(i): a = J['accessors'][i]; v = J['bufferViews'][a['bufferView']]; k = K[a['type']]; dt = np.dtype(DT[a['componentType']]); return np.ndarray((a['count'], k), dt, B, v.get('byteOffset', 0) + a.get('byteOffset', 0), (v.get('byteStride', k * dt.itemsize), dt.itemsize)).copy()
    for n in J['nodes']:
        if 'mesh' not in n: continue
        R = quat(n.get('rotation', [0, 0, 0, 1])) * np.array(n.get('scale', [1, 1, 1])); t = np.array(n.get('translation', [0, 0, 0]))
        for p in J['meshes'][n['mesh']]['primitives']: a = p['attributes']; img = J['images'][J['textures'][J['materials'][p['material']]['pbrMetallicRoughness']['baseColorTexture']['index']]['source']]['uri']; out.append(dict(name=n['name'], P=acc(a['POSITION']) @ R.T, t=t, U=acc(a['TEXCOORD_0']).astype(float), I=acc(p['indices']).reshape(-1, 3).astype(int), img=img))
    return out
def thin(P, U, I, want):
    """fewer triangles, same outline and picture"""
    key, inv = np.unique(np.round(P, 5), axis=0, return_inverse=True); inv = inv.ravel(); F = inv[I]; ok = (F[:, 0] != F[:, 1]) & (F[:, 1] != F[:, 2]) & (F[:, 2] != F[:, 0]); F = F[ok]; L = U[I[ok]].reshape(-1, 2)
    me = bpy.data.meshes.new('m'); me.from_pydata(key.tolist(), [], F.tolist())
    if len(me.polygons) != len(F): raise SystemExit('faces lost')
    me.uv_layers.new(name='u').data.foreach_set('uv', L.ravel()); ob = bpy.data.objects.new('m', me); bpy.context.scene.collection.objects.link(ob)
    if want < len(F): m = ob.modifiers.new('d', 'DECIMATE'); m.ratio = want / len(F); m.use_collapse_triangulate = True
    ev = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh(); ev.calc_loop_triangles(); Q = np.array([v.co for v in ev.vertices]); f = np.array([t.vertices[:] for t in ev.loop_triangles]); lp = np.array([t.loops[:] for t in ev.loop_triangles]); u = np.zeros(len(ev.loops) * 2); ev.uv_layers[0].data.foreach_get('uv', u); u = u.reshape(-1, 2)[lp]; bpy.data.objects.remove(ob)
    fn = np.cross(Q[f[:, 1]] - Q[f[:, 0]], Q[f[:, 2]] - Q[f[:, 0]]); ln = fn / (np.linalg.norm(fn, axis=1, keepdims=True) + 1e-12); by = [[] for _ in Q]; [by[v].append(i) for i, t in enumerate(f) for v in t]; N = np.zeros((len(f), 3, 3))
    for i, t in enumerate(f):
        for k, v in enumerate(t): l = np.array(by[v]); s = fn[l][ln[l] @ ln[i] > .62].sum(0); N[i, k] = s / (np.linalg.norm(s) + 1e-12)
    rec = np.round(np.concatenate([Q[f].reshape(-1, 3), N.reshape(-1, 3), u.reshape(-1, 2)], 1), 5); r, ix = np.unique(rec, axis=0, return_inverse=True); return r[:, :3], r[:, 3:6], r[:, 6:8], ix.reshape(-1, 3)
SOLID = [('tyre', 'old_tyre', None, 900), ('drum', 'barrel_03', None, 1000), ('can', 'can_rusted', None, 220), ('carton', 'cardboard_box_01', None, 900), ('cement', 'cement_bag', None, 520), ('stick', 'dry_branches_medium_01', '_c', 320), ('stick2', 'dry_branches_medium_01', '_b', 320), ('stick3', 'dry_branches_medium_01', '_a', 420), ('truck', 'hand_truck', None, 2600), ('jerry', 'metal_jerrycan', None, 1300), ('bin', 'metal_trash_can', 'rust', 2300), ('bag', 'trashbag', None, 1000), ('meter', 'power_box_01', None, 1500), ('cabinet', 'utility_box_01', None, 1900)]
prims, slot, sheet = [], {}, {k: Image.new('RGB', (T * 4, T * 4), c) for k, c in (('c', (90, 90, 90)), ('n', (128, 128, 255)), ('o', (255, 200, 0)))}
for name, d, part, want in SOLID:
    L = [q for q in load(d) if part is None or q['name'].endswith(part) or part == 'rust' and part in q['name']]; img = L[0]['img']
    if d == 'metal_trash_can': L = [q for q in L]; print([q['name'] for q in L], {q['img'] for q in L})
    if img not in slot:
        s = slot[img] = len(slot); x, y = s % 4 * T, s // 4 * T
        for k, e in (('c', 'diff'), ('n', 'nor_gl'), ('o', 'arm')):
            i = Image.open(f'{M}/{d}/' + img.replace('diff', e)).convert('RGB').resize((T - 2 * PAD,) * 2, Image.LANCZOS); i = Image.blend(i, Image.new('RGB', i.size, (150, 134, 112)), .5) if d == 'cement_bag' and k == 'c' else i; a = np.pad(np.asarray(i), ((PAD, PAD), (PAD, PAD), (0, 0)), 'edge'); sheet[k].paste(Image.fromarray(a), (x, y))
    s = slot[img]; n = sum(len(q['I']) for q in L); Ps, Ns, Us, Is, o = [], [], [], [], 0
    for q in L:
        off = q['t'] if part is None or d == 'metal_trash_can' else 0 * q['t']; u0 = q['U']; fl = np.floor(u0[q['I']].min(1) + 1e-4); u = u0[q['I']] - fl[:, None]; P, N, U, I = thin(np.concatenate([q['P'][q['I']]]).reshape(-1, 3), np.clip(u, 0, 1).reshape(-1, 2), np.arange(len(q['I']) * 3).reshape(-1, 3), max(60, round(want * len(q['I']) / n))); Ps.append(P + off); Ns.append(N); Us.append(U); Is.append(I + o); o += len(P)
    P, N, U, I = map(np.concatenate, (Ps, Ns, Us, Is)); c = (P.min(0) + P.max(0)) / 2; P = P - (c[0], P[:, 1].min(), c[2]); U = (np.array([s % 4, s // 4]) + (U * (T - 2 * PAD) + PAD) / T) / 4
    prims.append(dict(name=name, mat='props', index=I, attrs=dict(POSITION=P.astype(np.float32), NORMAL=N.astype(np.float32), TEXCOORD_0=U.astype(np.float32)))); print(name, len(I), 'tris', np.ptp(P, 0).round(2))
for k, i in sheet.items(): i.save(f'{OUT}/props_{k}.jpg', quality=88 if k == 'c' else 90, subsampling=0 if k == 'n' else 2)
# weeds: leaves cut out of black
W = [('weed_plant_02', ('_a_', '_b_', '_c_', '_d_', '_e_'), 420), ('dandelion_01', ('_c_', '_d_', '_e_'), 480), ('nettle_plant', ('_medium_a', '_tall_a', '_tall_b'), 900)]; A = np.zeros((T * 2, T * 2, 4), np.uint8)
for s, (d, parts, want) in enumerate(W):
    L = load(d); i = np.asarray(Image.open(f'{M}/{d}/' + L[0]['img']).convert('RGB').resize((T, T), Image.LANCZOS)).astype(float); a = np.clip((i.max(-1) - 14) / 26, 0, 1); near = edt(a < .9, return_distances=False, return_indices=True); i = i[near[0], near[1]]; x, y = s % 2 * T, s // 2 * T; A[y:y + T, x:x + T] = np.concatenate([i, a[..., None] * 255], -1).round()
    for k, p in enumerate(parts):
        q = next(q for q in L if p in q['name']); P, N, U, I = thin(q['P'], np.clip(q['U'], 0, 1), q['I'], want); U = (np.array([s % 2, s // 2]) + np.clip(U, .004, .996)) / 2; prims.append(dict(name=f'weed{s}_{k}', mat='weeds', index=I, attrs=dict(POSITION=P.astype(np.float32), NORMAL=N.astype(np.float32), TEXCOORD_0=U.astype(np.float32)))); print(d, p, len(I), np.ptp(P, 0).round(2))
Image.fromarray(A).save(f'{OUT}/weeds_c.png')
# blades of grass, pulled straight: eight columns
i = np.asarray(Image.open(f'{M}/grass_medium_02/textures/grass_medium_02_diff_1k.jpg').convert('RGB')).astype(float); m = gf(i.max(-1), .8) > 26; lb, n = label(m); cand = []
for k in range(1, n + 1):
    y, x = np.nonzero(lb == k)
    if np.ptp(y) > 330 and len(y) > 2500: cand.append((k, y.min(), y.max(), len(y)))
print('blades', len(cand)); S = np.zeros((512, 8 * 64, 3))
for c in range(8):
    k, y0, y1, _ = cand[c % len(cand)]
    for r in range(512):
        y = int(y0 + 4 + (y1 - y0 - 8) * r / 511); x = np.nonzero(lb[y] == k)[0]
        if len(x) < 2: S[r, c * 64:c * 64 + 64] = S[r - 1, c * 64:c * 64 + 64]; continue
        q = np.linspace(x.min() + 1, max(x.max() - 1, x.min() + 1), 64); S[r, c * 64:c * 64 + 64] = np.stack([np.interp(q, np.arange(1024), i[y, :, j]) for j in range(3)], -1)
Image.fromarray(S.clip(0, 255).astype(np.uint8)).save(f'{OUT}/blades.jpg', quality=92, subsampling=0); glbio.write(f'{OUT}/props.glb', prims); print(os.path.getsize(f'{OUT}/props.glb') // 1024, 'KB')
