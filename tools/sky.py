"""sky.jpg (upper part of an 8k CC0 panorama) + env.bin (half-float 256x128 RGB, sun removed). usage: sky.py <jpg> <hdr> <out>"""
import sys, numpy as np
from PIL import Image
j, h, out = sys.argv[1:4]
Image.MAX_IMAGE_PIXELS = None
im = Image.open(j).convert('RGB'); w, H = im.size; im.crop((0, 0, w, int(H * .5625))).save(f'{out}/sky.jpg', quality=84)
def rgbe(p):
    b = open(p, 'rb').read(); i = b.index(b'\n\n') + 2; e = b.index(b'\n', i); d = b[i:e].split(); H, W = int(d[1]), int(d[3]); b = np.frombuffer(b, np.uint8, offset=e + 1)
    o = np.zeros((H, W, 4), np.uint8); k = 0
    for y in range(H):
        assert b[k] == 2 and b[k + 1] == 2; k += 4
        for c in range(4):
            x = 0
            while x < W:
                n = int(b[k]); k += 1
                if n > 128: o[y, x:x + n - 128, c] = b[k]; k += 1; x += n - 128
                else: o[y, x:x + n, c] = b[k:k + n]; k += n; x += n
    return o[..., :3].astype(np.float32) * np.exp2(o[..., 3:].astype(np.float32) - 136)
a = rgbe(h); l = a.mean(-1); y, x = np.unravel_index(l.argmax(), l.shape); Hh, W = l.shape
print('sun uv', x / W, y / Hh, 'peak', l.max(), 'median', np.median(l))
th = (np.arange(Hh) + .5) / Hh * np.pi; dw = (np.pi / Hh) * (2 * np.pi / W) * np.sin(th)[:, None]
m = l > 12; print('sun irradiance', ((a * m[..., None]) * dw[..., None]).sum((0, 1)), 'sky E', (np.minimum(a, 12)[:Hh // 2] * (dw * np.cos(th)[:, None])[:Hh // 2][..., None]).sum((0, 1)))
a = np.minimum(a, 12); np.save(out + '/../.env_full.npy', a)
s = a.reshape(128, Hh // 128, 256, W // 256, 3).mean((1, 3)); s.astype('<f2').tofile(f'{out}/env.bin')
