"""Turns the shoe photo of the MakeHuman model into a dull, dusty leather boot: baked highlights removed, own colours, height -> normal, roughness in the normal map's blue is not used.
Usage: python tools/boot.py <original boot_c.jpg> assets/tex"""
import sys, numpy as np
from PIL import Image, ImageFilter
src, out = sys.argv[1:3]; im = Image.open(src).convert('RGB'); n = im.size[0]; k = n / 1024; blur = lambda a, r: np.asarray(Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(r * k)), np.float32) / 255
c = np.asarray(im, np.float32) / 255; L = c.mean(-1); M = (L > .045).astype(np.float32); lo = blur(L * M, 26) / np.maximum(blur(M, 26), .05); d = np.clip(L / np.maximum(lo, .04), .25, 1.9)
y, x = np.mgrid[0:n, 0:n] / n; sole = (y < .285) & ~((x > .28) & (x < .72) & (y > .24)); lining = (y > .235) & (y < .52) & (x > .27) & (x < .72) & (c.max(-1) - c.min(-1) < .13) & (L > .42); sock = (x > .75) & (y > .83)
rng = np.random.default_rng(4); nz = sum(np.asarray(Image.fromarray((rng.random((s, s)) * 255).astype(np.uint8)).resize((n, n), Image.BICUBIC), np.float32) / 255 * w for s, w in ((8, .4), (32, .3), (128, .2), (512, .1)))
col = np.array([.070, .046, .029]) * (d ** .85)[..., None]; col[sole] = np.array([.020, .019, .018]) * d[sole][:, None]; col[lining] = [.052, .043, .031]; col[sock] = [.045, .040, .030]
dust = np.clip((nz - .44) * 3.2, 0, 1) * .42 + np.clip(1.05 - d, 0, 1) * .25; dust = np.where(sole, dust * .06, dust); dust = np.where(lining | sock, 0, dust); col = col * (1 - dust[..., None]) + np.array([.185, .135, .085]) * dust[..., None] * (.8 + .4 * nz[..., None])
Image.fromarray((np.clip(col, 0, 1) ** (1 / 2.2) * 255 + .5).astype(np.uint8)).save(f'{out}/boot_c.jpg', quality=90)
h = blur(np.clip(d * .5, 0, 1), 1.2) * M; gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * 5 / k; gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * 5 / k; N = np.stack([-gx, gy, np.ones_like(h)], -1); N /= np.linalg.norm(N, axis=-1, keepdims=True); Image.fromarray(((N * .5 + .5) * 255).astype(np.uint8)).save(f'{out}/boot_n.jpg', quality=90)
