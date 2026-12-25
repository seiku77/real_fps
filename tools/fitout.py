"""Unpacks CC0 Poly Haven maps from the npm package fitout-assets. usage: fitout.py <package/models> <out dir>  -> <name>_{diff,nor,arm}.png"""
import sys, re, base64, json, struct, io, os
from PIL import Image
D, OUT = sys.argv[1:3]; os.makedirs(OUT, exist_ok=True)
for n in ('wall.brick-red', 'wall.concrete', 'wall.plaster-white', 'floor.concrete', 'fabric.leather', 'fabric.linen'):
    b = base64.b64decode(max(re.findall(r'[A-Za-z0-9+/=]{200,}', open(f'{D}/{n}.js').read()), key=len)); l = struct.unpack('<I', b[12:16])[0]; j = json.loads(b[20:20 + l]); bn = b[28 + l:]
    for im, k in zip(j['images'], ('diff', 'nor', 'arm')):
        v = j['bufferViews'][im['bufferView']]; o = v.get('byteOffset', 0); Image.open(io.BytesIO(bn[o:o + v['byteLength']])).convert('RGB').resize((512, 512), Image.LANCZOS).save(f'{OUT}/{n}_{k}.png')
