"""Primitive mesh builder. Z-up metres. Every primitive carries uv0 (box projection), lightmap charts, colour, material."""
import numpy as np
V = lambda *a: np.array(a, np.float64)
def rot(z=0, x=0, y=0):
    cz, sz, cx, sx, cy, sy = np.cos(z), np.sin(z), np.cos(x), np.sin(x), np.cos(y), np.sin(y)
    return V([cz, -sz, 0], [sz, cz, 0], [0, 0, 1]) @ V([cy, 0, sy], [0, 1, 0], [-sy, 0, cy]) @ V([1, 0, 0], [0, cx, -sx], [0, sx, cx])
AX = {0: (1, 2), 1: (0, 2), 2: (0, 1)}
class Builder:
    def __init__(s, uvscale, seed=1): s.prims = []; s.col = []; s.uvs = uvscale; s.r = np.random.default_rng(seed)
    def poly(s, v, faces, mat, color=(1, 1, 1), pos=(0, 0, 0), R=None, normals=None, uvoff=None, lm=1.0, col=True, sub=None, uvs=None, glue=None):
        """faces: lists of vertex ids (CCW). normals: per-vertex for smooth shading. sub: per-face chart id."""
        v = np.asarray(v, float); R = np.eye(3) if R is None else R
        uvoff = s.r.uniform(0, 4, 2) if uvoff is None else np.asarray(uvoff); k = uvs or s.uvs.get(mat, .5)
        P, N, U, C2, CH, I = [], [], [], [], [], []
        for fi, f in enumerate(faces):
            p = v[list(f)]; n = np.cross(p[1] - p[0], p[2] - p[0]); 
            if len(f) > 3: n = np.cross(p[2] - p[0], p[3] - p[1])
            l = np.linalg.norm(n)
            if l < 1e-10: continue
            n /= l; ax = int(np.argmax(np.abs(n) + V(0, 0, 1e-4))); a, b = AX[ax]; sg = 1 if n[ax] > 0 else 0
            b0 = len(P); swp = mat == 'wood' and np.ptp(p[:, b]) > 1.6 * np.ptp(p[:, a])  # grain follows the long side of a board
            for q, i in zip(p, f):
                P.append(q); N.append(n if normals is None else normals[i]); u = q[a] * (1 if (sg == 1) != (ax == 1) else -1); w = q[b]
                U.append((w * k + uvoff[0], u * k + uvoff[1]) if swp else (u * k + uvoff[0], w * k + uvoff[1])); C2.append((u, w)); CH.append((0 if sub is None else sub[fi]) * 6 + ax * 2 + sg)
            I += [(b0, b0 + j, b0 + j + 1) for j in range(1, len(f) - 1)]
        P = np.array(P) @ R.T + V(*pos); N = np.array(N) @ R.T
        c = np.tile(np.asarray(color, float), (len(P), 1))
        s.prims.append(dict(P=P, N=N, U=np.array(U), C2=np.array(C2), CH=np.array(CH), I=np.array(I), mat=mat, C=c, lm=lm))
        if col: s.col.append((P[np.array(I)].reshape(-1, 3), mat))
        return P
    def collider(s, v, faces, mat='floor', pos=(0, 0, 0), R=None):
        v = np.asarray(v, float) @ (np.eye(3) if R is None else R).T + V(*pos)
        t = [v[[f[0], f[j], f[j + 1]]] for f in faces for j in range(1, len(f) - 1)]; s.col.append((np.concatenate(t), mat))
    def box(s, size, pos, mat, color=(1, 1, 1), rz=0, R=None, bevel=0, skip='', lm=1.0, col=True, uvoff=None, uvs=None):
        """pos = centre of the bottom face."""
        x, y, z = np.asarray(size) / 2; R = rot(rz) if R is None else R; o = V(*pos) + R @ V(0, 0, z)
        if bevel:
            b = min(bevel, x * .9, y * .9, z * .9); pts = []; idx = {}
            for sx in (-1, 1):
                for sy in (-1, 1):
                    for sz in (-1, 1):
                        for a in range(3):
                            p = [sx * (x - b), sy * (y - b), sz * (z - b)]; p[a] = (sx, sy, sz)[a] * (x, y, z)[a]; idx[sx, sy, sz, a] = len(pts); pts.append(p)
            F = []; q = lambda *k: idx[k]
            def add(ids):
                p = np.array([pts[i] for i in ids]); n = np.cross(p[1] - p[0], p[2] - p[0]); F.append(ids if n @ p.mean(0) > 0 else ids[::-1])
            for a in range(3):
                b1, c1 = [i for i in range(3) if i != a]
                for sg in (-1, 1):
                    if 'xyz'[a] + '-+'[(sg + 1) // 2] in skip: continue
                    def k(u, w, ax=a):
                        t = [0, 0, 0]; t[a] = sg; t[b1] = u; t[c1] = w; return idx[t[0], t[1], t[2], ax]
                    add([k(-1, -1), k(1, -1), k(1, 1), k(-1, 1)])
            for a in range(3):  # edges along axis a
                b1, c1 = [i for i in range(3) if i != a]
                for u in (-1, 1):
                    for w in (-1, 1):
                        def k(e, ax): t = [0, 0, 0]; t[a] = e; t[b1] = u; t[c1] = w; return idx[t[0], t[1], t[2], ax]
                        add([k(-1, b1), k(1, b1), k(1, c1), k(-1, c1)])
            for sx in (-1, 1):
                for sy in (-1, 1):
                    for sz in (-1, 1): add([q(sx, sy, sz, 0), q(sx, sy, sz, 1), q(sx, sy, sz, 2)])
            return s.poly(pts, F, mat, color, o, R, lm=lm, col=col, uvoff=uvoff, uvs=uvs)
        p = [(-x, -y, -z), (x, -y, -z), (x, y, -z), (-x, y, -z), (-x, -y, z), (x, -y, z), (x, y, z), (-x, y, z)]
        F = {'z-': (3, 2, 1, 0), 'z+': (4, 5, 6, 7), 'y-': (0, 1, 5, 4), 'x+': (1, 2, 6, 5), 'y+': (2, 3, 7, 6), 'x-': (3, 0, 4, 7)}
        return s.poly(p, [f for k, f in F.items() if k not in skip], mat, color, o, R, lm=lm, col=col, uvoff=uvoff, uvs=uvs)
    def cyl(s, r, h, pos, mat, color=(1, 1, 1), R=None, n=20, r2=None, caps=(True, True), lm=1.0, col=True, inner=None, prof=None, uvs=None):
        """Cylinder / lathe about local z starting at pos. prof = [(r,z)...]. inner = wall inner radius (pipe)."""
        prof = prof or [(r, 0), (r if r2 is None else r2, h)]; R = np.eye(3) if R is None else R
        a = np.arange(n + 1) / n * 2 * np.pi; pts, nr, F, sub = [], [], [], []
        def side(pf, flip):
            for (r0, z0), (r1, z1) in zip(pf[:-1], pf[1:]):
                b = len(pts); sl = np.hypot(r1 - r0, z1 - z0) + 1e-9; nz = (r0 - r1) / sl; nx = (z1 - z0) / sl; g = -1 if flip else 1
                for rr, zz in ((r0, z0), (r1, z1)):
                    for t in a: pts.append((rr * np.cos(t), rr * np.sin(t), zz)); nr.append((g * nx * np.cos(t), g * nx * np.sin(t), g * nz))
                for i in range(n):
                    f = (b + i, b + i + 1, b + n + 2 + i, b + n + 1 + i); F.append(f[::-1] if flip else f); sub.append(1 if flip else 0)
        side(prof, False)
        if inner: side([(inner, prof[0][1]), (inner, prof[-1][1])], True)
        for top, on in ((0, caps[0]), (1, caps[1])):
            if not on: continue
            rr, zz = prof[-1] if top else prof[0]; nn = (0, 0, 1 if top else -1); b = len(pts)
            for t in a: pts.append((rr * np.cos(t), rr * np.sin(t), zz)); nr.append(nn)
            if inner:
                for t in a: pts.append((inner * np.cos(t), inner * np.sin(t), zz)); nr.append(nn)
                for i in range(n): f = (b + i, b + i + 1, b + n + 2 + i, b + n + 1 + i); F.append(f if top else f[::-1]); sub.append(2)
            else: f = tuple(range(b, b + n)); F.append(f if top else f[::-1]); sub.append(2)
        return s.poly(pts, F, mat, color, pos, R, normals=np.array(nr), lm=lm, col=col, sub=sub, uvs=uvs)
    def beam(s, a, b, w, mat, color=(1, 1, 1), h=None, lm=.4, col=False):
        a, b = V(*a), V(*b); d = b - a; L = np.linalg.norm(d); z = d / L; up = V(0, 0, 1) if abs(z[2]) < .95 else V(1, 0, 0)
        x = np.cross(up, z); x /= np.linalg.norm(x); y = np.cross(z, x); return s.box((w, h or w, L), a, mat, color, R=np.stack([x, y, z], 1), lm=lm, col=col)
    def tube(s, a, b, r, mat, color=(1, 1, 1), n=10, lm=.4, col=False, inner=None):
        a, b = V(*a), V(*b); d = b - a; L = np.linalg.norm(d); z = d / L; up = V(0, 0, 1) if abs(z[2]) < .95 else V(1, 0, 0)
        x = np.cross(up, z); x /= np.linalg.norm(x); y = np.cross(z, x); return s.cyl(r, L, a, mat, color, R=np.stack([x, y, z], 1), n=n, lm=lm, col=col, inner=inner)
    def wall(s, a, b, h, t, mat, openings=(), z0=0, color=(1, 1, 1), lm=1.0, mat_in=None, color_in=None, skip_top=False):
        """Wall from a to b (xy), thickness t centred; openings = (s0,s1,z0,z1). Right-hand side of a->b is 'front' (mat)."""
        a, b = V(*a), V(*b); L = np.linalg.norm(b - a); d = (b - a) / L; R = np.stack([V(d[0], d[1], 0), V(-d[1], d[0], 0), V(0, 0, 1)], 1); o = V(a[0], a[1], z0)
        S = sorted({0, L, *[x for q in openings for x in q[:2]]}); Z = sorted({0, h, *[x for q in openings for x in q[2:]]})
        solid = lambda i, j: 0 <= i < len(S) - 1 and 0 <= j < len(Z) - 1 and not any(q[0] < (S[i] + S[i + 1]) / 2 < q[1] and q[2] < (Z[j] + Z[j + 1]) / 2 < q[3] for q in openings)
        fr, bk, ed = ([], []), ([], []), ([], [], []); g = t / 2
        def quad(L_, p, sub=None): k = len(L_[0]); L_[0].extend(p); L_[1].append((k, k + 1, k + 2, k + 3)); sub is None or L_[2].append(sub)
        nsub = 0
        for i in range(len(S) - 1):
            for j in range(len(Z) - 1):
                if not solid(i, j): continue
                s0, s1, a0, a1 = S[i], S[i + 1], Z[j], Z[j + 1]
                quad(fr, [(s0, -g, a0), (s1, -g, a0), (s1, -g, a1), (s0, -g, a1)]); quad(bk, [(s1, g, a0), (s0, g, a0), (s0, g, a1), (s1, g, a1)])
                if not solid(i - 1, j): quad(ed, [(s0, g, a0), (s0, -g, a0), (s0, -g, a1), (s0, g, a1)], nsub); nsub += 1
                if not solid(i + 1, j): quad(ed, [(s1, -g, a0), (s1, g, a0), (s1, g, a1), (s1, -g, a1)], nsub); nsub += 1
                if not solid(i, j + 1) and not (skip_top and j == len(Z) - 2): quad(ed, [(s0, -g, a1), (s1, -g, a1), (s1, g, a1), (s0, g, a1)], nsub); nsub += 1
                if not solid(i, j - 1) and (j > 0 or z0 > .1): quad(ed, [(s0, g, a0), (s1, g, a0), (s1, -g, a0), (s0, -g, a0)], nsub); nsub += 1
        off = (0, z0 * s.uvs.get(mat, .5))
        s.poly(*fr, mat, color, o, R, lm=lm, uvoff=off); s.poly(*bk, mat_in or mat, color_in or color, o, R, lm=lm, uvoff=off); s.poly(ed[0], ed[1], mat_in or mat, color_in or color, o, R, lm=lm, sub=ed[2], uvoff=off)
    def pack(s, size, density, pad=2):
        """Shelf-pack all charts; writes prim['L'] uv in 0..1. Returns used fraction."""
        ch = []
        for pi, p in enumerate(s.prims):
            p['L'] = np.zeros((len(p['P']), 2))
            for c in np.unique(p['CH']):
                m = p['CH'] == c; q = p['C2'][m]; lo = q.min(0); e = (q.max(0) - lo) * density * p['lm']; ch.append((pi, m, lo, np.maximum(np.ceil(e).astype(int), 1) + 1, p['lm']))
        for k in range(40):
            f = .94 ** k; it = []
            for pi, m, lo, e, l in ch: w = np.maximum((e * f).astype(int), 2) + pad * 2; it.append((max(w), min(w), w, pi, m, lo, l))
            it.sort(key=lambda t: (-t[1], -t[0])); X = Y = H = 0; out = []; sky = np.zeros(size, int)
            ok = True; order = sorted(it, key=lambda t: -t[1])
            # skyline over 4px columns
            W4 = size // 4; sk = np.zeros(W4, int)
            from numpy.lib.stride_tricks import sliding_window_view as sw
            for t in order:
                w, h = t[0], t[1]; c = -(-w // 4)
                if c > W4: ok = False; break
                mx = sw(sk, c).max(1); i = int(mx.argmin()); y = int(mx[i])
                if y + h > size: ok = False; break
                sk[i:i + c] = y + h; out.append((t, i * 4, y, t[2][0] < t[2][1]))
            if ok: break
        assert ok, 'lightmap atlas full'
        for (_, _, w, pi, m, lo, l), x, y, flip in out:
            q = s.prims[pi]['C2'][m]; ext = np.maximum(q.max(0) - lo, 1e-6); inner = w - pad * 2 - 1; uv = (q - lo) / ext * inner + pad + .5
            if flip: uv = uv[:, ::-1]
            s.prims[pi]['L'][m] = (uv + (x, y)) / size
        return f, sk.mean() / size
