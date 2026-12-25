"""Minimal GLB writer (numpy in, .glb out). prims: list of dicts(name, mat, attrs{NAME:array}, index)."""
import json, struct
import numpy as np
CT = {np.dtype('float32'): 5126, np.dtype('uint32'): 5125, np.dtype('uint16'): 5123, np.dtype('uint8'): 5121}
TY = {1: 'SCALAR', 2: 'VEC2', 3: 'VEC3', 4: 'VEC4', 16: 'MAT4'}
def write(path, prims, bones=None, extras=None):
    buf = bytearray(); views, acc, mats, meshes, nodes = [], [], [], [], []
    def push(a, target=None, normalized=False, mm=False):
        a = np.ascontiguousarray(a)
        while len(buf) % 4: buf.append(0)
        v = dict(buffer=0, byteOffset=len(buf), byteLength=a.nbytes)
        if target: v['target'] = target
        buf.extend(a.tobytes()); views.append(v)
        k = 1 if a.ndim == 1 else a.shape[1]
        d = dict(bufferView=len(views) - 1, componentType=CT[a.dtype], count=len(a), type=TY[k])
        if normalized: d['normalized'] = True
        if mm: d['min'] = a.min(0).tolist(); d['max'] = a.max(0).tolist()
        acc.append(d); return len(acc) - 1
    roots = []; skin = None
    if bones:
        for b in bones: nodes.append(dict(name=b['name'], translation=[float(x) for x in b['local']]))
        for i, b in enumerate(bones):
            if b['parent'] >= 0: nodes[b['parent']].setdefault('children', []).append(i)
            else: roots.append(i)
        ibm = np.tile(np.eye(4, dtype=np.float32), (len(bones), 1, 1))
        for i, b in enumerate(bones): ibm[i, 3, :3] = -np.asarray(b['head'], np.float32)
        skin = push(ibm.reshape(-1, 16))
    for p in prims:
        at = {}
        for k, a in p['attrs'].items():
            if a.dtype == np.float64: a = a.astype(np.float32)
            at[k] = push(a, 34962, a.dtype != np.float32 and k != 'JOINTS_0', k == 'POSITION')
        ix = p['index'].astype(np.uint16 if len(p['attrs']['POSITION']) < 65535 else np.uint32).ravel()
        if p['mat'] not in mats: mats.append(p['mat'])
        meshes.append(dict(name=p['name'], primitives=[dict(attributes=at, indices=push(ix, 34963), material=mats.index(p['mat']))]))
        nd = dict(name=p['name'], mesh=len(meshes) - 1)
        if 'pos' in p: nd['translation'] = [float(x) for x in p['pos']]
        if bones and 'JOINTS_0' in p['attrs']: nd['skin'] = 0
        nodes.append(nd); roots.append(len(nodes) - 1)
    j = dict(asset=dict(version='2.0'), scene=0, scenes=[dict(nodes=roots)], nodes=nodes, meshes=meshes, accessors=acc, bufferViews=views,
             materials=[dict(name=m, pbrMetallicRoughness={}) for m in mats], buffers=[dict(byteLength=len(buf))])
    if bones: j['skins'] = [dict(joints=list(range(len(bones))), inverseBindMatrices=skin)]
    if extras: j['extras'] = extras
    js = json.dumps(j, separators=(',', ':')).encode(); js += b' ' * (-len(js) % 4); buf += b'\0' * (-len(buf) % 4)
    with open(path, 'wb') as f:
        f.write(struct.pack('<4sII', b'glTF', 2, 28 + len(js) + len(buf))); f.write(struct.pack('<I4s', len(js), b'JSON') + js); f.write(struct.pack('<I4s', len(buf), b'BIN\0') + buf)
