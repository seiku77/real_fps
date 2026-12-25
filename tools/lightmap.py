"""Denoise + encode the raw bake. usage: lightmap.py <assets>  (reads .lm_raw.npz next to assets)"""
import sys, numpy as np, time
from PIL import Image
OUT = sys.argv[1]; d = np.load(f'{OUT}/../.lm_raw.npz'); ind = d['ind'].astype(np.float32); sun = d['sun'].astype(np.float32); n = len(ind)
import bpy
def denoise(a):
    """OpenImageDenoise via a 1-sample orthographic Cycles render of an emissive plane (works headless)."""
    import tempfile, os
    bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene; h, w = a.shape[:2]
    im = bpy.data.images.new('i', w, h, float_buffer=True); im.colorspace_settings.name = 'Non-Color'; im.pixels.foreach_set(np.concatenate([a[::-1], np.ones((h, w, 1), np.float32)], -1).ravel()); im.update()
    me = bpy.data.meshes.new('p'); me.from_pydata([(0, 0, 0), (1, 0, 0), (1, 1, 0), (0, 1, 0)], [], [(0, 1, 2, 3)]); me.uv_layers.new().data.foreach_set('uv', [0, 0, 1, 0, 1, 1, 0, 1]); ob = bpy.data.objects.new('p', me); sc.collection.objects.link(ob)
    m = bpy.data.materials.new('m'); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear(); t = nt.nodes.new('ShaderNodeTexImage'); t.image = im; t.interpolation = 'Closest'; e = nt.nodes.new('ShaderNodeEmission'); o = nt.nodes.new('ShaderNodeOutputMaterial'); nt.links.new(t.outputs[0], e.inputs[0]); nt.links.new(e.outputs[0], o.inputs[0]); me.materials.append(m)
    c = bpy.data.cameras.new('c'); c.type = 'ORTHO'; c.ortho_scale = 1; cam = bpy.data.objects.new('c', c); cam.location = (.5, .5, 1); sc.collection.objects.link(cam); sc.camera = cam
    sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = 1; sc.cycles.pixel_filter_type = 'BOX'; sc.cycles.filter_width = .01; sc.cycles.use_denoising = True; sc.cycles.denoiser = 'OPENIMAGEDENOISE'; sc.cycles.denoising_input_passes = 'RGB'
    sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = w, h, 100; sc.render.image_settings.file_format = 'OPEN_EXR'; sc.render.image_settings.color_depth = '32'; sc.view_settings.view_transform = 'Raw'
    p = os.path.join(tempfile.mkdtemp(), 'd.exr'); sc.render.filepath = p; bpy.ops.render.render(write_still=True)
    r = bpy.data.images.load(p); r.colorspace_settings.name = 'Non-Color'; b = np.empty(w * h * 4, np.float32); r.pixels.foreach_get(b); return b.reshape(h, w, 4)[..., :3][::-1]
try:
    t = time.time(); q = denoise(ind); assert np.isfinite(q).all() and abs(q.mean() / ind.mean() - 1) < .1, (q.mean(), ind.mean()); ind = q; print('denoised', round(time.time() - t, 1), 's')
except Exception as e: print('denoise skipped:', e)
print('E mean', ind.mean((0, 1)), 'p99', np.percentile(ind[::8, ::8], 99.5))
SC = 4.0; dz = (np.random.default_rng(0).random((n, n, 1), np.float32) - .5) / 255
Image.fromarray((np.clip((ind / SC) ** (1 / 2.2) + dz, 0, 1) * 255 + .5).astype(np.uint8)).save(f'{OUT}/lm_ind.webp', quality=88, method=4)
Image.fromarray((np.clip(sun, 0, 1) ** .5 * 255 + .5).astype(np.uint8)).save(f'{OUT}/lm_sun.webp', quality=86, method=4)
