"""Light of the factory, computed again for the surfaces it has now and with everything that stands in it (tools/level.py baked the empty yard in its first colours).
usage: light.py <assets> <props.bin from props_dump.mjs | none> [--lm 4096] [--spp 128] [--old]   ; --old: first colours, to compare with the first bake. Writes lm_ind.webp, lm_sun.webp, probes.bin and the probe grid in level.json"""
import sys, os, json, struct, time, tempfile
import numpy as np, bpy, mathutils
from mathutils.bvhtree import BVHTree
from PIL import Image
OUT, PROPS = sys.argv[1:3]; opt = lambda k, d: type(d)(sys.argv[sys.argv.index(k) + 1]) if k in sys.argv else d; LM, SPP, OLD, DST = opt('--lm', 4096), opt('--spp', 128), '--old' in sys.argv, opt('--dst', OUT)
V = lambda *a: np.array(a, float); SUN = V(.6723, -.4870, .5577); SUN_E = V(3.57, 3.13, 2.23); lin = lambda s: np.where(s <= .04045, s / 12.92, ((s + .055) / 1.055) ** 2.4)
mean = lambda n: lin(np.asarray(Image.open(f'{OUT}/yard/{n}_c.jpg').convert('RGB').resize((256, 256), Image.BOX), float) / 255).mean((0, 1))
# ---------- what light meets on every material: the scan, as src/surface.js wears it. k: how much of the colour of the piece shows
if OLD: ALB = {k: (V(*v), V(0, 0, 0)) for k, v in dict(conc=(.38, .37, .35), brick=(.27, .145, .11), paint=(.62, .60, .58), rust=(.36, .28, .23), corr=(.6, .57, .54), wood=(.21, .155, .10), fabric=(.4, .38, .35), ground=(.16, .135, .11)).items()}
else:
    ru = mean('metal'); met = lambda s: (np.full(3, .64 * (1 - s)), ru * s); ALB = dict(conc=((mean('conc2') + mean('conc')) / 2 * .93, V(0, 0, 0)), brick=(mean('brick') * .92, V(0, 0, 0)), wood=(mean('wood') * .90, V(0, 0, 0)), fabric=(mean('fabric') * .88, V(0, 0, 0)), paint=met(.12), corr=met(.28), rust=met(.55), ground=(V(1, 1, 1), V(0, 0, 0)))
print({k: (a.round(3).tolist(), b.round(3).tolist()) for k, (a, b) in ALB.items()})
raw = open(f'{OUT}/level.glb', 'rb').read(); n = struct.unpack('<I', raw[12:16])[0]; J = json.loads(raw[20:20 + n]); B = raw[28 + n:]; DT = {5126: 'f4', 5125: 'u4', 5123: 'u2', 5121: 'u1', 5120: 'i1'}; K = dict(SCALAR=1, VEC2=2, VEC3=3, VEC4=4)
def acc(i): a = J['accessors'][i]; v = J['bufferViews'][a['bufferView']]; k = K[a['type']]; dt = np.dtype(DT[a['componentType']]); q = np.ndarray((a['count'], k), dt, B, v.get('byteOffset', 0) + a.get('byteOffset', 0), (v.get('byteStride', k * dt.itemsize), dt.itemsize)).astype(float); return q / np.iinfo(dt).max if a.get('normalized') else q
zup = lambda p: np.stack([p[:, 0], -p[:, 2], p[:, 1]], 1)
P, I, L, C, M, o = [], [], [], [], [], 0
for m in J['meshes']:
    p = m['primitives'][0]; mt = J['materials'][p['material']]['name']; A = p['attributes']
    if mt == 'glass': continue
    q = zup(acc(A['POSITION'])); i = acc(p['indices']).reshape(-1, 3).astype(int); c = acc(A['COLOR_0'])[:, :3]; a, b = ALB[mt]; P.append(q); I.append(i + o); L.append(acc(A['TEXCOORD_1'])); C.append(c * a + b); M.append(np.full(len(i), mt == 'ground')); o += len(q)
P, I, L, C, M = (np.concatenate(v) for v in (P, I, L, C, M)); print('level', len(I), 'uv', L.min(), L.max(), 'colour', C.mean(0).round(3))
bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene; sc.render.engine = 'CYCLES'; cy = sc.cycles; cy.max_bounces = cy.diffuse_bounces = 8; cy.use_denoising = False; cy.sample_clamp_indirect = 8; sc.render.bake.margin = 4
pf = bpy.context.preferences.addons['cycles'].preferences
try: pf.compute_device_type = 'CUDA'; pf.get_devices(); gpu = [d for d in pf.devices if d.type == 'CUDA']; assert gpu; [setattr(d, 'use', d.type == 'CUDA') for d in pf.devices]; cy.device = 'GPU'; print('on', gpu[0].name)
except Exception as e: cy.device = 'CPU'; print('on the processor', e)
def image(name, w, h, px=None): im = bpy.data.images.new(name, w, h, alpha=False, float_buffer=True); im.colorspace_settings.name = 'Non-Color'; px is None or im.pixels.foreach_set(np.concatenate([px, np.ones((h, w, 1))], -1).astype(np.float32).ravel()); return im
# the ground: earth, asphalt and slab where the mask puts them
mk = np.asarray(Image.open(f'{OUT}/ground_mask.png').convert('RGB').resize((1024, 1024), Image.BILINEAR), float) / 255; g = lambda n: mean('g_' + n); st = lambda v, a, b: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))[..., None]
gc = np.broadcast_to(ALB['ground'][0], (1024, 1024, 3)) if OLD else None
if gc is None: gc = np.broadcast_to((g('litter') + g('dirt') + g('gravel')) / 3, (1024, 1024, 3)); gc = gc + (g('asphalt') * .74 - gc) * st(mk[..., 0], .3, .7); gc = gc + (g('slab') * .96 - gc) * st(mk[..., 1], .4, .6); gc = gc * (1 - .5 * st(mk[..., 2], .02, .45)); print('ground', gc.mean((0, 1)).round(3))
gim = image('G', 1024, 1024, gc[::-1])
def mesh(name, P, I, uv, cols, img, ground=None):
    me = bpy.data.meshes.new(name); me.vertices.add(len(P)); me.vertices.foreach_set('co', P.ravel()); me.loops.add(I.size); me.loops.foreach_set('vertex_index', I.ravel()); me.polygons.add(len(I)); me.polygons.foreach_set('loop_start', np.arange(0, I.size, 3)); me.update(calc_edges=True)
    if uv is not None: me.uv_layers.new(name='LM').data.foreach_set('uv', uv[I.ravel()].ravel())
    a = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT'); a.data.foreach_set('color', np.concatenate([cols, np.ones((len(cols), 1))], 1).ravel()); ob = bpy.data.objects.new(name, me); sc.collection.objects.link(ob)
    def mat(gr):
        m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear(); b = nt.nodes.new('ShaderNodeBsdfDiffuse'); out = nt.nodes.new('ShaderNodeOutputMaterial'); nt.links.new(b.outputs[0], out.inputs[0])
        if gr: x = nt.nodes.new('ShaderNodeTexCoord'); mp = nt.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (1 / 72, 1 / 72, 0); mp.inputs['Location'].default_value = (.5, .5, 0); t0 = nt.nodes.new('ShaderNodeTexImage'); t0.image = gim; nt.links.new(x.outputs['Object'], mp.inputs[0]); nt.links.new(mp.outputs[0], t0.inputs[0]); nt.links.new(t0.outputs[0], b.inputs[0])
        else: at = nt.nodes.new('ShaderNodeAttribute'); at.attribute_name = 'Col'; nt.links.new(at.outputs['Color'], b.inputs[0])
        if img: t = nt.nodes.new('ShaderNodeTexImage'); t.image = img; nt.nodes.active = t
        me.materials.append(m)
    mat(False)
    if ground is not None: mat(True); me.polygons.foreach_set('material_index', ground.astype(np.int32))
    return ob
im = image('LM', LM, LM); uv = L.copy(); uv[:, 1] = 1 - uv[:, 1]; lvl = mesh('level', P, I, uv, C, im, M)  # glTF counts rows from the top
if PROPS != 'none': q = zup(np.fromfile(PROPS, '<f4').reshape(-1, 3).astype(float)); mesh('props', q, np.arange(len(q)).reshape(-1, 3), None, np.full((len(q), 3), .16), None); print('props', len(q) // 3)
# ---------- probes: six tiny squares at every point, two by two texels each
ST, Z = (2., (.9, 2.4, 5.)) if OLD else (1., (.6, 1.6, 3.2, 5.6)); X0 = -34.; NX = NY = int(68 / ST) + 1; NZ = len(Z); AXS = [V(1, 0, 0), V(-1, 0, 0), V(0, 0, 1), V(0, 0, -1), V(0, -1, 0), V(0, 1, 0)]; r = np.random.default_rng(3); N = NX * NY * NZ * 6; W = int(np.ceil(np.sqrt(N))); PS = W * 2; quads, uvs = [], []; k = moved = 0; tree = BVHTree.FromPolygons(P.tolist(), I.tolist()); vec = mathutils.Vector
def inside(c):
    if tree.find_nearest(vec(c), .22 if ST < 2 else .35)[0] is not None: return True
    h = tree.ray_cast(vec(c), vec((.01, .02, 1))); return h[0] is not None and h[1].z > 0
F = [np.stack([np.cross(a, V(.3, .5, .81))]) for a in AXS]
for iz in range(NZ):
    for iy in range(NY):
        for ix in range(NX):
            c0 = c = V(X0 + ix * ST, X0 + iy * ST, Z[iz])
            for t in range(14):
                if not inside(c): break
                c = c0 + r.uniform(-1, 1, 3) * (.9, .9, .3) * ST / 2 * (t + 2) / 7; moved += 1
            for a in AXS: u = np.cross(a, V(.3, .5, .81)); u /= np.linalg.norm(u); w = np.cross(a, u); q = c + a * .012; e = .01; quads += [q - u * e - w * e, q + u * e - w * e, q + u * e + w * e, q - u * e + w * e]; x, y = k % W * 2, k // W * 2; uvs += [(x, y), (x + 2, y), (x + 2, y + 2), (x, y + 2)]; k += 1
ti = np.arange(N) * 4; PI = np.stack([ti, ti + 1, ti + 2, ti, ti + 2, ti + 3], 1).reshape(-1, 3); pim = image('PR', PS, PS); prb = mesh('probes', np.array(quads), PI, np.array(uvs) / PS, np.full((N * 4, 3), .3), pim); [setattr(prb, a, False) for a in ('visible_diffuse', 'visible_glossy', 'visible_shadow', 'visible_transmission')]; print('probes', (NX, NY, NZ), 'moved', moved)
env = np.fromfile(f'{OUT}/env.bin', '<f2').reshape(128, 256, 3).astype(np.float32); ei = image('ENV', 256, 128, np.roll(env, 128, 1)[::-1]); w = bpy.data.worlds.new('W'); sc.world = w; w.use_nodes = True; nt = w.node_tree; nt.nodes.clear(); et = nt.nodes.new('ShaderNodeTexEnvironment'); et.image = ei; bg = nt.nodes.new('ShaderNodeBackground'); wo = nt.nodes.new('ShaderNodeOutputWorld'); nt.links.new(et.outputs[0], bg.inputs[0]); nt.links.new(bg.outputs[0], wo.inputs[0])
sd = bpy.data.lights.new('Sun', 'SUN'); so = bpy.data.objects.new('Sun', sd); sc.collection.objects.link(so); so.rotation_mode = 'QUATERNION'; so.rotation_quaternion = vec(-SUN).to_track_quat('-Z', 'Y'); sd.angle = np.radians(.6)
def bake(ob, img, indirect, spp, sun, sky):
    sd.energy = float(sun[1]); sd.color = sun / sun[1]; bg.inputs[1].default_value = sky; cy.samples = spp
    for q in sc.objects: q.select_set(q is ob)
    bpy.context.view_layer.objects.active = ob; t = time.time(); bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'} if indirect else {'DIRECT'}, use_clear=True); a = np.empty(img.size[0] * img.size[1] * 4, np.float32); img.pixels.foreach_get(a); print('bake', ob.name, img.size[0], spp, round(time.time() - t, 1), 's', flush=True); return a.reshape(img.size[1], img.size[0], 4)[..., :3][::-1] * np.pi
ONE = V(1, 1, 1); s_ = bake(lvl, im, False, max(16, SPP // 4), ONE, 0.); ind = np.maximum(bake(lvl, im, True, SPP, SUN_E, 1.) - s_ * SUN_E, 0).astype(np.float32)
p1 = bake(prb, pim, False, 64, ONE, 0.); pr = np.maximum(bake(prb, pim, True, 256, SUN_E, 1.) - p1 * SUN_E, 0)[::-1]; pr = pr.reshape(W, 2, W, 2, 3).mean((1, 3)).reshape(-1, 3)[:N].reshape(NZ, NY, NX, 6, 3); print('probe mean', pr.mean((0, 1, 2)).round(3).tolist())
def denoise(a):
    """OpenImageDenoise through one sample of a glowing plane"""
    bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene; h, w = a.shape[:2]; im = image('i', w, h, a[::-1]); me = bpy.data.meshes.new('p'); me.from_pydata([(0, 0, 0), (1, 0, 0), (1, 1, 0), (0, 1, 0)], [], [(0, 1, 2, 3)]); me.uv_layers.new().data.foreach_set('uv', [0, 0, 1, 0, 1, 1, 0, 1]); ob = bpy.data.objects.new('p', me); sc.collection.objects.link(ob)
    m = bpy.data.materials.new('m'); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear(); t = nt.nodes.new('ShaderNodeTexImage'); t.image = im; t.interpolation = 'Closest'; e = nt.nodes.new('ShaderNodeEmission'); o = nt.nodes.new('ShaderNodeOutputMaterial'); nt.links.new(t.outputs[0], e.inputs[0]); nt.links.new(e.outputs[0], o.inputs[0]); me.materials.append(m); c = bpy.data.cameras.new('c'); c.type = 'ORTHO'; c.ortho_scale = 1; cam = bpy.data.objects.new('c', c); cam.location = (.5, .5, 1); sc.collection.objects.link(cam); sc.camera = cam
    sc.render.engine = 'CYCLES'; cy = sc.cycles; cy.device = 'CPU'; cy.samples = 1; cy.pixel_filter_type = 'BOX'; cy.filter_width = .01; cy.use_denoising = True; cy.denoiser = 'OPENIMAGEDENOISE'; cy.denoising_input_passes = 'RGB'; R = sc.render; R.resolution_x, R.resolution_y, R.resolution_percentage = w, h, 100; R.image_settings.file_format = 'OPEN_EXR'; R.image_settings.color_depth = '32'; sc.view_settings.view_transform = 'Raw'
    p = os.path.join(tempfile.mkdtemp(), 'd.exr'); R.filepath = p; bpy.ops.render.render(write_still=True); q = bpy.data.images.load(p); q.colorspace_settings.name = 'Non-Color'; b = np.empty(w * h * 4, np.float32); q.pixels.foreach_get(b); return b.reshape(h, w, 4)[..., :3][::-1]
t = time.time(); q = denoise(ind); assert np.isfinite(q).all() and abs(q.mean() / ind.mean() - 1) < .1; ind = np.maximum(q, 0); print('denoised', round(time.time() - t, 1), 's; mean', ind.mean((0, 1)).round(3).tolist(), 'p99', np.percentile(ind[::8, ::8], 99.5).round(2))
dz = (np.random.default_rng(0).random((LM, LM, 1), np.float32) - .5) / 255; os.makedirs(DST, exist_ok=True)
Image.fromarray((np.clip((ind / 4) ** (1 / 2.2) + dz, 0, 1) * 255 + .5).astype(np.uint8)).save(f'{DST}/lm_ind.webp', quality=88, method=4); Image.fromarray((np.clip(s_[..., 1], 0, 1) ** .5 * 255 + .5).astype(np.uint8)).save(f'{DST}/lm_sun.webp', quality=86, method=4); pr.astype('<f2').tofile(f'{DST}/probes.bin')
j = json.load(open(f'{OUT}/level.json')); j['probes'] = dict(n=[NX, NY, NZ], step=ST, x0=X0, z=list(Z)); json.dump(j, open(f'{DST}/level.json', 'w')); print({k: os.path.getsize(f'{DST}/{k}') for k in ('lm_ind.webp', 'lm_sun.webp', 'probes.bin')})
