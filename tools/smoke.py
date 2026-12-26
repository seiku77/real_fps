"""Smoke for the yard: a hot ball of dust is really simulated (incompressible flow on a grid) and every moment is drawn with light coming
from the right, the left, above and below, so that the game can light it from any side.  usage: smoke.py [out]
smoke_a.jpg = light from right, left, above ; smoke_b.jpg = opacity, light from below, glow.  8x8 moments: two clouds, 32 each."""
import sys, os
os.environ.setdefault('OMP_NUM_THREADS', '1')
import numpy as np
from multiprocessing import Pool
from scipy.fft import rfftn, irfftn
from scipy.ndimage import map_coordinates as mc, zoom, gaussian_filter as gf
from PIL import Image
OUT = sys.argv[1] if len(sys.argv) > 1 else 'assets/yard'
N, S, F, HI = 104, 256, 32, 208
f32 = np.float32
def fbm(n, beta, seed, lo=1.5):
    r = np.random.default_rng(seed).standard_normal((n, n, n)).astype(f32); k = np.fft.fftfreq(n) * n; kz = np.fft.rfftfreq(n) * n; K = np.sqrt(k[:, None, None] ** 2 + k[None, :, None] ** 2 + kz[None, None] ** 2); K[0, 0, 0] = 1
    q = irfftn(rfftn(r) * np.where(K < lo, 0, K ** -beta), (n, n, n)); return ((q - q.mean()) / q.std()).astype(f32)
def sim(seed):
    """axes: 0 = right, 1 = up, 2 = toward the eye"""
    ax = np.arange(N, dtype=f32); G = np.stack(np.meshgrid(ax, ax, ax, indexing='ij')); c = np.array([.5, .47, .5]) * N; R = np.stack([G[i] - c[i] for i in range(3)]); r = np.sqrt((R ** 2).sum(0)) / N
    lump = fbm(N, 1.9, seed) * .024 + fbm(N, 1.5, seed + 9, 5) * .012; body = np.clip((.185 + lump - r) / .02, 0, 1); d = body.copy(); T = body * np.clip(1.15 - r * 2.2, 0, 1)
    k = np.fft.fftfreq(N).astype(f32) * 2 * np.pi; kz = np.fft.rfftfreq(N).astype(f32) * 2 * np.pi; K = [k[:, None, None], k[None, :, None], kz[None, None]]; K2 = K[0] ** 2 + K[1] ** 2 + K[2] ** 2; K2[0, 0, 0] = 1
    curl = np.stack([fbm(N, 1.75, seed + 20 + i, 3) for i in range(3)]); U = R / (r * N + 2) * body * 1.5 * (1 + .5 * fbm(N, 1.6, seed + 3)); U += np.stack([np.roll(curl[2], -1, 1) - np.roll(curl[2], 1, 1) - np.roll(curl[1], -1, 2) + np.roll(curl[1], 1, 2), np.roll(curl[0], -1, 2) - np.roll(curl[0], 1, 2) - np.roll(curl[2], -1, 0) + np.roll(curl[2], 1, 0), np.roll(curl[1], -1, 0) - np.roll(curl[1], 1, 0) - np.roll(curl[0], -1, 1) + np.roll(curl[0], 1, 1)]) * .9 * gf(body, 2)
    Q = G.copy(); steps = 96; want = [round(steps * (i / (F - 1)) ** 1.25) for i in range(F)]; got = []
    adv = lambda a, P, m='nearest': mc(a, P, order=1, mode=m, prefilter=False).astype(f32)
    for s in range(steps + 1):
        for _ in range(want.count(s)): got.append((d.copy(), T.copy(), Q.copy()))
        burst = 1.9 * np.exp(-s / 7.) * gf(body if s == 0 else np.clip(d, 0, 1), 1.5)  # the gas is still pushing outward at first
        # swirl that the coarse grid loses is put back
        g = lambda a, i: (np.roll(a, -1, i) - np.roll(a, 1, i)) * .5
        w = np.stack([g(U[2], 1) - g(U[1], 2), g(U[0], 2) - g(U[2], 0), g(U[1], 0) - g(U[0], 1)]); m = np.sqrt((w ** 2).sum(0)); n = np.stack([g(m, i) for i in range(3)]); n /= np.sqrt((n ** 2).sum(0)) + 1e-4
        U += .30 * np.stack([n[1] * w[2] - n[2] * w[1], n[2] * w[0] - n[0] * w[2], n[0] * w[1] - n[1] * w[0]]) * np.clip(d * 3, 0, 1); U[1] += T * .020
        h = [rfftn(U[i]) for i in range(3)]; dv = 1j * (K[0] * h[0] + K[1] * h[1] + K[2] * h[2]) - rfftn(burst * .055 * 3); p = dv / K2
        U = np.stack([irfftn(h[i] + 1j * K[i] * p, (N, N, N)) for i in range(3)]).astype(f32); U *= .985
        P = G - U; P2 = G - .5 * (U + np.stack([adv(U[i], P) for i in range(3)]))  # second order path
        def mac(a):  # MacCormack: keeps small features sharp
            b = adv(a, P2); e = adv(b, 2 * G - P2); return np.clip(b + .5 * (a - e), np.minimum(b, a.min()), a.max())
        d = np.clip(mac(d), 0, 1.2) * .9975; T = np.clip(mac(T), 0, 1) * .955; U = np.stack([adv(U[i], P2) for i in range(3)]); Q = np.stack([adv(Q[i], P2) for i in range(3)])
    return got
def draw(a):
    d, T, Q, age, seed = a; z = HI / N; ax = (np.arange(HI, dtype=f32) + .5) / z - .5; P = np.stack(np.meshgrid(ax, ax, ax, indexing='ij')); up = lambda v: mc(v, P, order=1, mode='nearest', prefilter=False).astype(f32)
    D = up(d); q = np.stack([up(Q[i]) for i in range(3)]); n1 = fbm(96, 1.55, seed + 50, 4); D0 = D; e = mc(n1, q * 1.0, order=1, mode='wrap', prefilter=False) * .45 + mc(n1, q * 2.3 + 11, order=1, mode='wrap', prefilter=False) * .4 + mc(n1, q * 4.9 + 5, order=1, mode='wrap', prefilter=False) * .3
    D = np.clip((D - (.13 + .15 * age) - (.15 + .22 * age) * np.clip(e, -1.8, 1.8)) * 2.0, 0, 1) * (1 - .45 * age)
    x = np.abs((np.arange(HI) + .5) / HI * 2 - 1); edge = np.clip((1 - x) / .12, 0, 1).astype(f32); D *= edge[:, None, None] * edge[None, :, None]
    k = 26. / HI * (1.8 - .7 * age); tau = D * k; li = lambda t: .62 * np.exp(-t * 1.0) + .38 * np.exp(-t * .22)
    cum = lambda i, rev: (np.flip(np.cumsum(np.flip(tau, i), i), i) if rev else np.cumsum(tau, i)) - tau * .5
    W = np.exp(-cum(2, True)) * (1 - np.exp(-tau)); A = W.sum(2); pic = lambda L: (W * L).sum(2)
    near = li(cum(2, True) * .8); L = [pic(li(cum(0, True)) * .85 + near * .15), pic(li(cum(0, False)) * .85 + near * .15), pic(li(cum(1, True)) * .85 + near * .15), pic(li(cum(1, False)))]
    H = pic(np.clip(up(T) * 1.25, 0, 1) ** 1.6)
    w = gf(A, 3) + 1e-3; fill = lambda v: np.where(A > .02, v / np.maximum(A, .02), 0) * np.clip(A * 8, 0, 1) + gf(v, 3) / w * (1 - np.clip(A * 8, 0, 1))
    o = np.stack([fill(v) for v in L] + [A, fill(H)]); o = np.stack([zoom(v, S / HI, order=1) for v in o]); return np.clip(np.flip(o.transpose(0, 2, 1), 1), 0, 1)
def run(seed): return sim(seed)
if __name__ == '__main__':
    with Pool(2) as p: fr = p.map(run, [4, 17])
    jobs = [(*fr[v][i], i / (F - 1), v) for v in range(2) for i in range(F)]
    with Pool(6) as p: P = p.map(draw, jobs, chunksize=2)
    M = np.zeros((6, 8 * S, 8 * S), f32)
    for i, o in enumerate(P): y, x = divmod(i, 8); M[:, y * S:(y + 1) * S, x * S:(x + 1) * S] = o
    for n, q in (('a', (0, 1, 2)), ('b', (4, 3, 5))): Image.fromarray((np.stack([M[i] for i in q], -1) * 255).round().astype(np.uint8)).save(f'{OUT}/smoke_{n}.jpg', quality=86, subsampling=0)
    print('mean of right, left, above, below, opacity, glow:', [round(float(v.mean()), 3) for v in M])
