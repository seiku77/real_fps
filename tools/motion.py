"""How the men in the yard move: a few clean strides cut out of motion capture, as small tables for src/motion.js.
usage: motion.py <folder with the .bvh files and Frame_Cuts.csv> <assets>
Sources: 100STYLE (Mason, Starke, Komura; CC BY 4.0, zenodo.org/records/8127870): Swat_*, Neutral_*, Zombie_*; CMU Graphics Lab Motion Capture Database (free for all uses, mocap.cs.cmu.edu): 35_17, 127_06.
Every clip is a loop of K strides of 32 samples; a stride starts where the left foot is furthest ahead. A sample, in metres and in the frame in which +z is where the rifle points (or the man looks) and the origin travels under the hips:
hips x y z | rotation of hips spine chest neck head | left foot x y z, rotation, knee direction, on the ground | right foot the same"""
import sys, csv, json, numpy as np
SRC, OUT = sys.argv[1:3]; NS = 32; LEG = .871; ANK = .0768
def rot(ax, a):
    c, s = np.cos(a), np.sin(a); o, z = np.ones_like(a), np.zeros_like(a)
    m = {'X': [o, z, z, z, c, -s, z, s, c], 'Y': [c, z, s, z, o, z, -s, z, c], 'Z': [c, -s, z, s, c, z, z, z, o]}[ax]; return np.stack(m, -1).reshape(a.shape + (3, 3))
def load(f, a=0, b=None):
    head, body = open(f).read().split('MOTION'); names, par, off, ch, st, end, cur = [], [], [], [], [], False, -1
    for l in head.splitlines():
        w = l.split()
        if not w: continue
        if w[0] in ('ROOT', 'JOINT'): par.append(st[-1] if st else -1); names.append(w[1]); cur = len(names) - 1; end = False
        elif w[0] == 'End': end = True
        elif w[0] == '{': st.append(cur)
        elif w[0] == '}': st.pop(); end = False
        elif w[0] == 'OFFSET' and not end: off.append([float(x) for x in w[1:]])
        elif w[0] == 'CHANNELS': ch.append(w[2:])
    L = body.strip().splitlines(); dt = float(L[1].split()[-1]); D = np.array([[float(v) for v in x.split()] for x in L[2:][a:b]]); off = np.array(off); n = len(names); G = np.zeros((len(D), n, 3, 3)); P = np.zeros((len(D), n, 3)); k = 0
    for j in range(n):
        R = np.broadcast_to(np.eye(3), (len(D), 3, 3)); t = np.zeros((len(D), 3)) + off[j]
        for c in ch[j]:
            v = D[:, k]; k += 1
            if c.endswith('position'): t[:, 'XYZ'.index(c[0])] = v
            else: R = R @ rot(c[0], np.radians(v))
        p = par[j]
        if p < 0: G[:, j] = R; P[:, j] = t
        else: G[:, j] = G[:, p] @ R; P[:, j] = P[:, p] + np.einsum('fij,fj->fi', G[:, p], t)
    return names, off, G, P, dt
def quat(R):
    q = np.empty(R.shape[:-2] + (4,)); K = np.empty(R.shape[:-2] + (4, 4)); m = lambda i, j: R[..., i, j]
    K[..., 0, :] = np.stack([m(0, 0) - m(1, 1) - m(2, 2), m(1, 0) + m(0, 1), m(2, 0) + m(0, 2), m(2, 1) - m(1, 2)], -1); K[..., 1, :] = np.stack([m(1, 0) + m(0, 1), m(1, 1) - m(0, 0) - m(2, 2), m(2, 1) + m(1, 2), m(0, 2) - m(2, 0)], -1)
    K[..., 2, :] = np.stack([m(2, 0) + m(0, 2), m(2, 1) + m(1, 2), m(2, 2) - m(0, 0) - m(1, 1), m(1, 0) - m(0, 1)], -1); K[..., 3, :] = np.stack([m(2, 1) - m(1, 2), m(0, 2) - m(2, 0), m(1, 0) - m(0, 1), m(0, 0) + m(1, 1) + m(2, 2)], -1)
    q = np.linalg.eigh(K / 3)[1][..., -1]; return q * np.where(q[..., 3:] < 0, -1, 1)
def smooth(x, w):
    w = max(3, int(w) | 1); k = np.hanning(w + 2)[1:-1]; k /= k.sum(); p = np.pad(x, [(w // 2, w // 2)] + [(0, 0)] * (x.ndim - 1), 'edge'); return np.apply_along_axis(lambda v: np.convolve(v, k, 'valid'), 0, p)
def box(x, w): w = max(3, int(w) | 1); p = np.pad(x, [(w // 2, w // 2)] + [(0, 0)] * (x.ndim - 1), 'edge'); return np.apply_along_axis(lambda v: np.convolve(v, np.ones(w) / w, 'valid'), 0, p)
cuts = {r['STYLE_NAME']: r for r in csv.DictReader(open(SRC + '/Frame_Cuts.csv'))}
STY = dict(hip=['LeftHip', 'RightHip'], knee=['LeftKnee', 'RightKnee'], ank=['LeftAnkle', 'RightAnkle'], toe=['LeftToe', 'RightToe'], body=['Hips', 'Chest2', 'Chest4', 'Neck', 'Head'])
CMU = dict(hip=['LeftUpLeg', 'RightUpLeg'], knee=['LeftLeg', 'RightLeg'], ank=['LeftFoot', 'RightFoot'], toe=['LeftToeBase', 'RightToeBase'], body=['Hips', 'Spine', 'Spine1', 'Neck1', 'Head'])
def clip(name, want=None, K=4, speed=None, aim=False, idle=False, longest=1.6):
    cmu = name[0].isdigit(); T = CMU if cmu else STY
    if cmu: N, off, G, P, dt = load(f'{SRC}/{name}.bvh', 1)
    else: s, m = name.split('_'); N, off, G, P, dt = load(f'{SRC}/{name}.bvh', int(cuts[s][m + '_START']), int(cuts[s][m + '_STOP']))
    J = lambda k: [N.index(x) for x in T[k]]; ln = lambda i: np.linalg.norm(off[i]); P = P * (LEG / (ln(J('knee')[0]) + ln(J('ank')[0]))); hp = P[:, J('hip')].mean(1); A, TO, KN, HJ = (P[:, J(k)] for k in ('ank', 'toe', 'knee', 'hip')); RB = G[:, J('body')]; RF = G[:, J('ank')]
    if cmu: d = hp[-1] - hp[0]; yaw = np.full(len(hp), np.arctan2(d[0], d[2]))
    elif aim: yaw = np.unwrap(np.arctan2(RB[:, 4, 0, 2], RB[:, 4, 2, 2]))  # the eyes stay on the target, the body turns under them
    else: yaw = np.unwrap(np.arctan2(RB[:, 0, 0, 2] + RB[:, 2, 0, 2], RB[:, 0, 2, 2] + RB[:, 2, 2, 2]))
    vA = np.linalg.norm(np.gradient(smooth(TO, .05 / dt), dt, axis=0), axis=-1); low = np.percentile(A[..., 1], 12, axis=0); con = (vA < (.9 if cmu else .55)) & (TO[..., 1] < np.percentile(TO[..., 1], 10, axis=0) + .045)
    def table(t, org, psi, pre=None):
        """samples at the (broken) frame numbers t"""
        i = np.clip(np.floor(t).astype(int), 0, len(hp) - 2); f = np.clip(t - i, 0, 1); g = lambda x: x[i] * (1 - f.reshape((-1,) + (1,) * (x.ndim - 1))) + x[i + 1] * f.reshape((-1,) + (1,) * (x.ndim - 1)); c, s = np.cos(-g(psi)), np.sin(-g(psi)); o = g(org)
        turn = lambda v: np.stack([v[..., 0] * c + v[..., 2] * s, v[..., 1], -v[..., 0] * s + v[..., 2] * c], -1); Y = rot('Y', -g(psi)); w = lambda x: g(x) - np.stack([o[:, 0], np.zeros(len(t)), o[:, 1]], -1); H = turn(w(hp)); H[:, 1] += ANK - low.mean(); R = [H] + [quat(Y @ RB[np.round(t).astype(int).clip(0, len(hp) - 1), k]) for k in range(5)]
        for k in range(2): a = turn(w(A[:, k])); a[:, 1] += ANK - low[k]; ax = g(A[:, k]) - g(HJ[:, k]); kn = g(KN[:, k]) - g(HJ[:, k]); u = ax / np.linalg.norm(ax, axis=1, keepdims=True); p = turn(kn - u * (kn * u).sum(1, keepdims=True)); q = Y @ RF[np.round(t).astype(int).clip(0, len(hp) - 1), k]; p = p + q[..., 2] * .04; p /= np.linalg.norm(p, axis=1, keepdims=True); R += [a, quat(q), p, g(con[:, k].astype(float))[:, None]]
        return np.concatenate(R, 1)
    if idle:
        n = len(hp); L = n - int(1.2 / dt); step = 4; org = np.broadcast_to(np.median(hp[:, [0, 2]], 0), (n, 2)); psi = np.full(n, np.median(yaw)); a = table(np.arange(0, L, step, float), org, psi); e = table(np.arange(L, n - 1, step, float), org, psi); k = min(len(e), len(a)); w = np.linspace(0, 1, k)[:, None]; w = w * w * (3 - 2 * w)
        a[:k] = mix(e[:k], a[:k], w); print(name, 'idle', len(a), 'samples, hips', a[:, 1].mean().round(3)); return dict(n=len(a), k=0, rate=round(1 / dt / step, 3)), a
    if cmu: n = np.arange(len(hp)); org = np.stack([np.polyval(np.polyfit(n, hp[:, c], 1), n) for c in (0, 2)], 1); psi = yaw; cyc = .7 / dt
    else: v = smooth(hp[:, [0, 2]], .4 / dt); cyc = 1.1 / dt; org = box(hp[:, [0, 2]], cyc); psi = box(yaw, cyc)
    V = np.gradient(org, dt, axis=0); sp = np.hypot(V[:, 0], V[:, 1]); u = V / np.maximum(sp, 1e-3)[:, None]; ext = ((A[:, 0] - A[:, 1])[:, [0, 2]] * u).sum(1); ext = smooth(ext, .12 / dt)
    top = [i for i in range(1, len(ext) - 1) if ext[i] >= ext[i - 1] and ext[i] > ext[i + 1] and ext[i] > .10 and sp[i] > .3]; pk = []
    for i in top:
        if pk and i - pk[-1] < .45 / dt:
            if ext[i] > ext[pk[-1]]: pk[-1] = i
        else: pk.append(i)
    if not cmu: # the filter of one stride, once more with the length the strides really have
        cyc = np.median(np.diff(pk)); org = box(hp[:, [0, 2]], cyc); psi = box(yaw, cyc); V = np.gradient(org, dt, axis=0); sp = np.hypot(V[:, 0], V[:, 1])
    best = None
    for i in range(0 if cmu else 1, len(pk) - K):
        s = np.array(pk[i:i + K + 1]); d = np.diff(s) * dt
        if d.max() > longest or d.min() < .45: continue
        q = slice(s[0], s[-1]); rel = np.arctan2(V[q, 0], V[q, 1]) - psi[q]; m = np.arctan2(np.sin(rel).mean(), np.cos(rel).mean()); e = abs(np.arctan2(np.sin(m - (want or 0)), np.cos(m - (want or 0)))); wob = np.sqrt((1 - np.cos(rel - m)).mean()); c = 4 * d.std() / d.mean() + 4 * e + 3 * wob + 2 * sp[q].std() / sp[q].mean() + 1.5 * abs(psi[s[-1]] - psi[s[0]]) / K + (0 if speed is None else 3 * abs(sp[q].mean() / speed - 1))
        if best is None or c < best[0]: best = c, s, m, d.mean(), sp[q].mean()
    c, s, m, dur, v = best; ts = np.concatenate([np.linspace(s[j], s[j + 1], NS, endpoint=False) for j in range(K)]); a = table(ts, org, psi); h = NS // 2; w = np.linspace(0, 1, h + 1)[1:, None]; w = w * w * (3 - 2 * w)
    # the end runs into what came before the start
    d0 = s[1] - s[0]; before = table(s[0] - d0 * np.arange(h - 1, -1, -1.) / NS - d0 / NS, org, psi) if s[0] > d0 / 2 + 2 else None
    if before is not None: a[-h:] = mix(a[-h:], before, w)
    else: b = table(s[-1] + d0 * np.arange(h) / NS, org, psi); assert s[-1] + d0 / 2 < len(hp) + 6, 'nothing to close the loop with'; a[:h] = mix(b, a[:h], w)
    mv = v * dur; j = np.abs(np.diff(np.concatenate([a, a[:1]]), axis=0)); print(name, 'cost', round(c, 2), 'direction', round(float(np.degrees(m))), 'speed', round(v, 2), 'stride', round(dur, 2), 's; ground share', a[:, [33, 44]].mean(0).round(2), 'largest step of a foot', j[:, [23, 25, 34, 36]].max().round(3), 'hips', a[:, 1].mean().round(3)); return dict(n=len(a), k=K, dur=round(dur, 4), move=[round(mv * np.sin(m), 4), round(mv * np.cos(m), 4)]), a
QS = [3, 7, 11, 15, 19, 26, 37]
def mix(a, b, w):
    o = a * (1 - w) + b * w
    for q in QS: s = np.sign((a[:, q:q + 4] * b[:, q:q + 4]).sum(1, keepdims=True)); v = a[:, q:q + 4] * (1 - w) + b[:, q:q + 4] * s * w; o[:, q:q + 4] = v / np.linalg.norm(v, axis=1, keepdims=True)
    return o
R = np.radians; CL = dict(idle=('Swat_ID', dict(aim=True, idle=True)), rest=('Neutral_ID', dict(idle=True)),
    fw=('Swat_FW', dict(want=0, aim=True, speed=1.05)), ff=('Swat_FR', dict(want=0, aim=True, speed=1.55)), bw=('Swat_BW', dict(want=R(180), aim=True, speed=.75)), bf=('Swat_BR', dict(want=R(180), aim=True, speed=1.2)),
    lw=('Swat_SW', dict(want=R(90), aim=True, speed=.8, K=2)), rw=('Swat_SW', dict(want=R(-90), aim=True, speed=.8, K=2)), lf=('Swat_SR', dict(want=R(90), aim=True, speed=1.3, K=2, longest=1.1)), rf=('Swat_SR', dict(want=R(-90), aim=True, speed=1.2, K=1, longest=1.1)),
    walk=('Neutral_FW', dict(want=0, speed=1.2)), jog=('35_17', dict(want=0, K=1)), run=('127_06', dict(want=0, K=1)), zw=('Zombie_FW', dict(want=0, speed=.7)), zf=('Zombie_FR', dict(want=0, speed=1.4)))
if __name__ == '__main__':
    J, B, o = {}, [], 0
    for k, (n, kw) in CL.items(): print(end=k + ': '); m, a = clip(n, **kw); m['at'] = o; o += len(a); J[k] = m; B.append(a)
    B = np.concatenate(B); assert B.shape[1] == 45 and np.abs(B).max() < 2; (B * 16384).round().astype('<i2').tofile(f'{OUT}/motion.bin'); json.dump(J, open(f'{OUT}/motion.json', 'w'), separators=(',', ':')); print(B.shape, B.nbytes // 4, 'bytes')
