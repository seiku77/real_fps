"""Shared weapon-modelling kit: shape helpers, materials, texture bake, mesh export. Used by weapons.py, ww2.py, jp.py, modern.py and more.py. y = forward, z = up, metres, bore axis at z=0."""
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
import bpy, bmesh, numpy as np, glbio
from mathutils import Vector, Matrix
from PIL import Image
from scipy.ndimage import gaussian_filter as Gf, distance_transform_edt
OUT = sys.argv[1]; RES = int(sys.argv[sys.argv.index('--res') + 1]) if '--res' in sys.argv else 2048; os.makedirs(f'{OUT}/tex', exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'
#          albedo              rough metal wear stipple
M = dict(alu=((.030, .031, .033), .50, .0, .55, 0), poly=((.028, .028, .029), .62, .0, .25, 1), steel=((.060, .060, .063), .38, .9, .45, 0), black=((.017, .017, .018), .52, .0, .10, 0), bright=((.52, .51, .49), .28, 1, 0, 0),
         brass=((.62, .42, .16), .26, 1, 0, 0), copper=((.55, .27, .15), .3, 1, 0, 0), tan=((.21, .165, .115), .58, .0, .4, 1), white=((.8, .8, .78), .5, 0, 0, 0), rubber=((.022, .022, .022), .85, 0, 0, 1), olive=((.075, .085, .045), .55, .0, .8, 0), slide=((.028, .029, .031), .36, .3, 1.2, 0), mark=((.30, .30, .29), .6, 0, 0, 0), red=((.42, .02, .015), .5, 0, 0, 0),
         blued=((.054, .058, .068), .31, .92, .75, 0), park=((.070, .073, .066), .56, .80, .55, 0), wood=((.150, .066, .026), .44, 0, .35, 0), bakelite=((.052, .020, .012), .34, 0, 0, 0), leather=((.105, .052, .024), .62, 0, .5, 1), cheq=((.042, .016, .010), .86, 0, 0, 0), dull=((.105, .102, .092), .95, 0, .12, 0), gelb=((.235, .160, .058), .66, .15, .7, 0), jblued=((.050, .054, .064), .47, .85, .75, 0))  # cheq: moulded points all face the same way, so any gloss makes them flash together. dull: anodised case heads, flat and turned to the sun: as metal they burn out white
PAINT = {'jblued': 1, 'gelb': 1, 'alu': 1, 'poly': 1, 'slide': 1, 'mark': -1, 'wood': .5, 'bakelite': .5, 'cheq': .5}  # 1 = takes a finish, .5 = wood and bakelite (tinted), -1 = lettering, coloured in the shader because its faces are too small to bake
MI = {k: i for i, k in enumerate(M)}; parts = {}
def mk(bm, mat, part, bev=0, seg=2, cuts=(), ang=30, sub=0):
    me = bpy.data.meshes.new('m'); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free(); ob = bpy.data.objects.new('o', me); sc.collection.objects.link(ob)
    for c in cuts: m = ob.modifiers.new('b', 'BOOLEAN'); m.object = c; m.operation = 'DIFFERENCE'; m.solver = 'EXACT'
    if bev: m = ob.modifiers.new('v', 'BEVEL'); m.width = bev; m.segments = seg; m.limit_method = 'ANGLE'; m.angle_limit = np.radians(28); m.use_clamp_overlap = True
    dg = bpy.context.evaluated_depsgraph_get(); ev = bpy.data.meshes.new_from_object(ob.evaluated_get(dg)); bpy.data.objects.remove(ob)
    for c in cuts: bpy.data.objects.remove(c)
    bm = bmesh.new(); bm.from_mesh(ev); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=2e-5); bmesh.ops.dissolve_degenerate(bm, dist=2e-5, edges=bm.edges); bmesh.ops.triangulate(bm, faces=bm.faces); bm.to_mesh(ev); bm.free()
    if not len(ev.polygons): import inspect; print('EMPTY', part, mat, 'line', [f.lineno for f in inspect.stack()[1:4]], flush=True); return ev
    a = ev.attributes.new('mid', 'INT', 'FACE'); a.data.foreach_set('value', np.full(len(ev.polygons), MI[mat], np.int32)); ev.polygons.foreach_set('use_smooth', np.ones(len(ev.polygons), bool)); ev.set_sharp_from_angle(angle=np.radians(ang)); parts.setdefault(part, []).append(ev); return ev
def prof(p, w, x=0, taper=1):
    """extrude (y,z) polygon to width w about x"""
    bm = bmesh.new(); a = [bm.verts.new((x - w / 2, y, z)) for y, z in p]; b = [bm.verts.new((x + w / 2, y, z)) for y, z in p]; n = len(p); bm.faces.new(a); bm.faces.new(b[::-1])
    for i in range(n): bm.faces.new((a[i], b[i], b[(i + 1) % n], a[(i + 1) % n]))
    return bm
def sect(p, y0, y1):
    """extrude (x,z) polygon along y"""
    bm = bmesh.new(); a = [bm.verts.new((x, y0, z)) for x, z in p]; b = [bm.verts.new((x, y1, z)) for x, z in p]; n = len(p); bm.faces.new(a); bm.faces.new(b[::-1])
    for i in range(n): bm.faces.new((a[i], b[i], b[(i + 1) % n], a[(i + 1) % n]))
    return bm
def box(x, y, z, w, l, h, rx=0, rz=0):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1, matrix=Matrix.Translation((x, y, z)) @ Matrix.Rotation(rz, 4, 'Z') @ Matrix.Rotation(rx, 4, 'X') @ Matrix.Diagonal((w, l, h, 1))); return bm
def cyl(p, d, r, l, n=24, r2=None):
    """cylinder centred at p along d"""
    bm = bmesh.new(); q = Vector(d).to_track_quat('Z', 'Y').to_matrix().to_4x4(); bmesh.ops.create_cone(bm, cap_ends=True, segments=n, radius1=r, radius2=r if r2 is None else r2, depth=l, matrix=Matrix.Translation(p) @ q); return bm
def lathe(pr, p=(0, 0, 0), d=(0, 1, 0), n=32, close=False):
    bm = bmesh.new(); q = Matrix.Translation(p) @ Vector(d).to_track_quat('Z', 'Y').to_matrix().to_4x4(); R = [[bm.verts.new(q @ Vector((r * np.cos(t), r * np.sin(t), z))) for t in np.arange(n) / n * 2 * np.pi] for r, z in pr]; m = len(R)
    for i in range(m if close else m - 1):
        for j in range(n): bm.faces.new((R[i][j], R[i][(j + 1) % n], R[(i + 1) % m][(j + 1) % n], R[(i + 1) % m][j]))
    if not close: bm.faces.new(R[0][::-1]); bm.faces.new(R[-1])
    return bm
def cut(bm): me = bpy.data.meshes.new('c'); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free(); o = bpy.data.objects.new('c', me); sc.collection.objects.link(o); o.hide_render = True; return o
def slot(x, y, z, l, h, d, axis='x'):
    """rounded slot cutter, length along y"""
    t = np.linspace(-np.pi / 2, np.pi / 2, 7); r = h / 2; p = [(y + l / 2 - r + r * np.cos(a), z + r * np.sin(a)) for a in t] + [(y - l / 2 + r - r * np.cos(a), z + r * np.sin(a)) for a in t[::-1]]
    if axis == 'x': return cut(prof(p, d, x))
    bm = prof([(a, b - z) for a, b in p], d, 0); bm.transform(Matrix.Translation((x, 0, z)) @ Matrix.Rotation(np.pi / 2, 4, 'Y')); return cut(bm)
def sweep(pts, w, t):
    """flat bar along (y,z) polyline"""
    p = np.array(pts); d = np.gradient(p, axis=0); d /= np.linalg.norm(d, axis=1, keepdims=True); n = np.stack([-d[:, 1], d[:, 0]], 1) * t / 2; return prof([*map(tuple, p + n), *map(tuple, (p - n)[::-1])], w)
X, Y, Z_ = (1, 0, 0), (0, 1, 0), (0, 0, 1)

def txt(t, size, p, side='L', mat='mark', part=None, h=.00012):
    """engraved and paint-filled lettering. side: L/R receiver sides, T top, B rear"""
    cu = bpy.data.curves.new('t', 'FONT'); cu.body = t; cu.size = size; cu.extrude = h; cu.resolution_u = 2; cu.align_x = 'CENTER'; cu.align_y = 'CENTER'; o = bpy.data.objects.new('t', cu); sc.collection.objects.link(o); me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); bpy.data.objects.remove(o)
    bx = dict(L=((0, -1, 0), (0, 0, 1), (-1, 0, 0)), R=((0, 1, 0), (0, 0, 1), (1, 0, 0)), T=((1, 0, 0), (0, 1, 0), (0, 0, 1)), B=((1, 0, 0), (0, 0, 1), (0, -1, 0)))[side]; bm = bmesh.new(); bm.from_mesh(me); bm.transform(Matrix.Translation(p) @ Matrix([[bx[j][i] for j in range(3)] for i in range(3)]).to_4x4()); mk(bm, mat, part)
def arc(cx, cz, rx, rz, a0, a1, n): return [(cx + rx * np.cos(a), cz + rz * np.sin(a)) for a in np.radians(np.linspace(a0, a1, n))]
def knurl(p, r, l, n, part, mat='black', d=(1, 0, 0), w=.0011):
    """raised grip ribs around a knob centred at p, axis along x, y or z"""
    ax = [i for i in range(3) if d[i]][0]; u, v = [i for i in range(3) if i != ax]
    for i in range(n):
        a = i / n * 2 * np.pi; bm = bmesh.new(); q = [0, 0, 0]; q[u] = r * np.cos(a); q[v] = r * np.sin(a); dm = [w, w, w]; dm[ax] = l; R = {0: Matrix.Rotation(a, 4, 'X'), 1: Matrix.Rotation(-a, 4, 'Y'), 2: Matrix.Rotation(a, 4, 'Z')}[ax]; bmesh.ops.create_cube(bm, size=1, matrix=Matrix.Translation([p[j] + q[j] for j in range(3)]) @ R @ Matrix.Diagonal((*dm, 1))); mk(bm, mat, part)
def screw(p, d, r=.0030, h=.0016, part=None, mat='steel'):
    """hex-socket cap screw"""
    q = Vector(d); mk(cyl(p, d, r, h, 20), mat, part, .0004, 2, [cut(cyl(Vector(p) + q * h * .5, d, r * .55, h * 1.1, 6))])
def clamp_base(y, l, part, w=.0235, mat='alu'):
    """rail clamp that grips a 1913 rail"""
    mk(sect([(-w / 2, .0255), (-w / 2 + .0015, .0240), (-.0100, .0268), (-.0112, .0300), (-.0112, .0346), (.0112, .0346), (.0112, .0300), (.0100, .0268), (w / 2 - .0015, .0240), (w / 2, .0255), (w / 2, .0375), (w / 2 - .0020, .0395), (-w / 2 + .0020, .0395), (-w / 2, .0375)], y - l / 2, y + l / 2), mat, part, .0007, 2)
def loft(st_, axis='y', n=40, m=0, pw=2.4):
    """smooth body through superellipse sections. stations: (along, hi, lo, half width[, power]); axis y: hi/lo are z, axis z: hi/lo are y"""
    from scipy.interpolate import PchipInterpolator as Pc
    a = np.array([(*s, pw)[:5] for s in st_], float); a = a[np.argsort(a[:, 0])]; f = Pc(a[:, 0], a[:, 1:]); m = m or max(12, int((a[-1, 0] - a[0, 0]) / .012)); u = np.unique(np.round(np.concatenate([a[:, 0], np.linspace(a[0, 0], a[-1, 0], m)]), 4)); k = [u[0]]; [k.append(v) for v in u if v - k[-1] > .0025 and a[-1, 0] - v > .0025]; u = np.array([*k, a[-1, 0]]); R = []; bm = bmesh.new(); th = np.arange(n) / n * 2 * np.pi
    for y, (hi, lo, hw, p) in zip(u, f(u)): cx = np.sign(np.cos(th)) * np.abs(np.cos(th)) ** (2 / p) * hw; cz = (hi + lo) / 2 + np.sign(np.sin(th)) * np.abs(np.sin(th)) ** (2 / p) * (hi - lo) / 2; R.append([bm.verts.new((x, y, z) if axis == 'y' else (x, z, y)) for x, z in zip(cx, cz)])
    for i in range(len(R) - 1):
        for j in range(n): bm.faces.new((R[i][j], R[i][(j + 1) % n], R[i + 1][(j + 1) % n], R[i + 1][j]))
    bm.faces.new(R[0][::-1]); bm.faces.new(R[-1]); return bm

# ---- parts common to the historical weapons
sp = lambda a: [(-x, z) for x, z in a[::-1]]  # mirror a half section
def strap(path, h, x, part, t=.0030):
    """leather sling hanging beside the stock: (y, z) centre line"""
    p = np.array(path, float); d = np.gradient(p, axis=0); d /= np.linalg.norm(d, axis=1, keepdims=True); n = np.stack([-d[:, 1], d[:, 0]], 1) * h / 2; mk(prof([*map(tuple, p + n), *map(tuple, (p - n)[::-1])], t, x), 'leather', part, .0008, 2, (), 50)
def sag(y0, z0, y1, z1, s, n=25): t = np.linspace(0, 1, n); return [(y0 + (y1 - y0) * a, z0 + (z1 - z0) * a - s * 4 * a * (1 - a)) for a in t]
def rnd_(part, x, y, z, kind):
    """one cartridge, base at y, pointing forward"""
    if kind == 'rifle': mk(lathe([(.0056, 0), (.0060, .0004), (.0060, .0013), (.0052, .0020), (.0059, .0036), (.0056, .0490), (.0043, .0540), (.0043, .0625)], (x, y, z), n=16), 'brass', part); mk(lathe([(.0039, 0), (.0038, .0040), (.0026, .0140), (.0012, .0200), (.0004, .0215)], (x, y + .0620, z), n=14), 'copper', part)
    else: r, l, b = dict(p45=(.0060, .0228, .0095), p9=(.0049, .0190, .0105))[kind]; mk(lathe([(r * .96, 0), (r, .0004), (r, .0012), (r * .88, .0019), (r, .0030), (r, l)], (x, y, z), n=16), 'brass', part); mk(lathe([(r * .94, 0), (r * .86, b * .4), (r * .5, b * .85), (r * .15, b)], (x, y + l - .0003, z), n=14), 'copper', part)
def slotscrew(p, d, r=.0042, part=None, mat='blued'): q = Vector(d); h = .0014; c = cut(box(0, 0, 0, r * 2.4, .0009, .0012)); c.matrix_world = Matrix.Translation(Vector(p) + q * h * .9) @ q.to_track_quat('Z', 'Y').to_matrix().to_4x4() @ Matrix.Rotation(.6, 4, 'Z'); bpy.context.view_layer.update(); mk(cyl(p, d, r, h * 2, 24), mat, part, .0004, 2, [c])
def guard(pts, part, mat, w=.0125, t=.0030): 
    from scipy.interpolate import splprep, splev
    p = np.array(pts).T; tck, _ = splprep(p, s=0, k=3); q = np.array(splev(np.linspace(0, 1, 36), tck)).T; mk(sweep(q, w, t), mat, part, .0009, 2, (), 40)
def trig(part, y, z, mat, l=.024, w=.0080): guard([(y - .001, z), (y - .0025, z - l * .35), (y - .0008, z - l * .70), (y + .0045, z - l)], part, mat, w, .0042)
def ring(p, r0, r1, l, part, mat, n=40, d=Y): h = min(.0006, (r1 - r0) * .3); mk(lathe([(r0, 0), (r1 - h, 0), (r1, h), (r1, l - h), (r1 - h, l), (r0, l)], p, d, n, True), mat, part, 0, 2, (), 40)

# ---- parts common to the later weapons
pi = np.pi; SG = (-1, 1)
def tube(y, l, r, part, mat='blued', x=0, z=0, bore=None, n=36, e=.0008):
    """round bar along y with broken edges, optionally with a visible bore at the front"""
    p = [(r - e, 0), (r, e), (r, l - e), (r - e, l)]; p += [(bore, l), (bore * .96, l - .03)] if bore else []; mk(lathe(p, (x, y, z), n=n), mat, part, 0, 2, (), 40)
def grip(part, st, mat): mk(loft(st, 'z', n=40), mat, part, .0014, 3, (), 45)
def ridge(part, st, mat, z0, z1, n, lead=0, span=.62, t=.0011, h=.0007):
    """raised lines that lie on the surface of a lofted grip. lead: how much they climb from front to back"""
    S_ = np.array([(a, b, c, d, (e or [2.5])[0]) for a, b, c, d, *e in st])[::-1]
    def sx(y, z): b, c, w, p = (np.interp(z, S_[:, 0], S_[:, i]) for i in (1, 2, 3, 4)); u = min(.999, abs((y - (b + c) / 2) / ((b - c) / 2))); return w * (1 - u ** p) ** (1 / p)
    for z in np.linspace(z0, z1, n):
        b, c = (np.interp(z, S_[:, 0], S_[:, i]) for i in (1, 2)); q = [((b + c) / 2 + u * span * (b - c) / 2, z - u * lead) for u in np.linspace(1, -1, 9)]
        for s in SG:
            bm = bmesh.new(); r = [[bm.verts.new((s * (sx(y, zz) + o), y, zz + k * t)) for o, k in ((-.001, 1), (h, .5), (h, -.5), (-.001, -1))] for y, zz in q]
            for a, b_ in zip(r, r[1:]): [bm.faces.new([a[i], a[(i + 1) % 4], b_[(i + 1) % 4], b_[i]]) for i in range(4)]
            bm.faces.new(r[0]); bm.faces.new(r[-1][::-1]); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); mk(bm, mat, part, 0, 2, (), 30)
def spl(p, k=5, sharp=()):
    """closed smooth outline through the points; the listed points stay corners"""
    p = [np.array(q, float) for q in p]; n = len(p); o = []
    for i in range(n):
        a, b, c, d = p[i - 1], p[i], p[(i + 1) % n], p[(i + 2) % n]; m0 = (c - b) * .5 if i in sharp else (c - a) * .5; m1 = (c - b) * .5 if (i + 1) % n in sharp else (d - b) * .5; L = np.hypot(*(c - b)); m0, m1 = (m * min(1, L / (np.hypot(*m) + 1e-9)) for m in (m0, m1))
        for t in np.arange(k) / k: o.append(tuple((2 * t ** 3 - 3 * t ** 2 + 1) * b + (t ** 3 - 2 * t ** 2 + t) * m0 + (-2 * t ** 3 + 3 * t ** 2) * c + (t ** 3 - t ** 2) * m1))
    return o
def rivets(part, pts, x, mat='blued', r=.0026): [mk(cyl((s * x, y, z), (s, 0, 0), r, .0016, 14, r * .7), mat, part) for y, z in pts for s in SG]
def bent(y0, z0, l, r, a0, w, d, part, mat, bev=.003, n=16, cuts=(), x=0):
    """curved box magazine: starts at (y0, z0) going down, bending forward with radius r. d: depth along the gun. returns centre line"""
    c, f, b = [], [], []
    for s in np.linspace(0, l, n): a = a0 + s / r; c.append((s, a))
    P = [np.array((y0, z0))]
    for i in range(1, n): a = (c[i][1] + c[i - 1][1]) / 2; P.append(P[-1] + np.array((np.sin(a), -np.cos(a))) * (l / (n - 1)))
    for (s, a), p in zip(c, P): t = np.array((np.cos(a), np.sin(a))) * d / 2; f.append(tuple(p + t)); b.append(tuple(p - t))
    mk(prof(f + b[::-1], w, x), mat, part, bev, 3, cuts, 40); return [(*p, a) for (s, a), p in zip(c, P)]
def ribs(line, d, w, offs, part, mat, t=.0030, h=.0010, i0=2, i1=-2, x=0):
    """raised ribs that follow a curved magazine"""
    for o in offs: q = [(y + np.cos(a) * (o + s * t / 2), z + np.sin(a) * (o + s * t / 2)) for s in (1, -1) for y, z, a in (line[i0:i1] if s > 0 else line[i0:i1][::-1])]; mk(prof(q, w + h * 2, x), mat, part, .0008, 2, (), 40)
def r556(part, x, y, z): mk(lathe([(.0045, 0), (.0048, .0004), (.0048, .0012), (.0042, .0018), (.0048, .0030), (.0045, .0360), (.0032, .0395), (.0032, .0445)], (x, y, z), n=14), 'brass', part); mk(lathe([(.0028, 0), (.0027, .0030), (.0016, .0100), (.0003, .0130)], (x, y + .0440, z), n=12), 'copper', part)
def shell(part, x, y, z, n=22): mk(lathe([(.0106, 0), (.0110, .0004), (.0110, .0016), (.0101, .0022), (.0101, .0150), (.0097, .0152)], (x, y, z), n=n), 'brass', part); mk(lathe([(.0090, .0140), (.0099, .0145), (.0099, .0560), (.0088, .0585), (.0040, .0572)], (x, y, z), n=n), 'red', part); mk(cyl((x, y - .0001, z), Y, .0030, .0008, 14), 'copper', part)
def ears(y, l, z0, z1, part, mat='blued', x0=.0060, x1=.0092): [mk(sect([(s * (x0 - .001), z0), (s * (x0 + .0022), z0), (s * (x1 + .0014), z1), (s * (x1 - .0010), z1 + .0004)], y, y + l), mat, part, .0006, 2) for s in SG]

# ================= join, unwrap, bake
objs, a_ = {}, {}; pt = np.array([PAINT.get(m, 0) for m in M], np.float32)
def assemble():
    """one object per part name, with the bake material on it"""
    global nt, em, tx
    for k, ms in parts.items():
        bm = bmesh.new(); [bm.from_mesh(m) for m in ms]; me = bpy.data.meshes.new(k); bm.to_mesh(me); bm.free(); o = bpy.data.objects.new(k, me); sc.collection.objects.link(o); [me.uv_layers.remove(me.uv_layers[0]) for _ in range(len(me.uv_layers))]; o.data.uv_layers.new(name='UV').data.foreach_set('uv', np.zeros(len(o.data.loops) * 2, np.float32)); objs[k] = o
    print({k: len(o.data.polygons) for k, o in objs.items()}, flush=True)
    a_.update({k: np.array([d.value for d in o.data.attributes['mid'].data]) for k, o in objs.items()}); mat = bpy.data.materials.new('m'); mat.use_nodes = True; nt = mat.node_tree; nt.nodes.clear(); N = nt.nodes.new; out = N('ShaderNodeOutputMaterial'); em = N('ShaderNodeEmission'); nt.links.new(em.outputs[0], out.inputs[0]); tx = N('ShaderNodeTexImage'); nt.nodes.active = tx
    at = N('ShaderNodeAttribute'); at.attribute_name = 'mid'; ge = N('ShaderNodeNewGeometry'); bv = N('ShaderNodeBevel'); bv.samples = 8 if RES < 4096 else 4; bv.inputs[0].default_value = .0012; dt = N('ShaderNodeVectorMath'); dt.operation = 'DOT_PRODUCT'; nt.links.new(ge.outputs['Normal'], dt.inputs[0]); nt.links.new(bv.outputs[0], dt.inputs[1]); ao = N('ShaderNodeAmbientOcclusion'); ao.inputs['Distance'].default_value = .03; ao.samples = 16 if RES < 4096 else 6
    dv = N('ShaderNodeMath'); dv.operation = 'DIVIDE'; dv.inputs[1].default_value = 32; nt.links.new(at.outputs['Fac'], dv.inputs[0]); cb = N('ShaderNodeCombineColor'); nt.links.new(dv.outputs[0], cb.inputs[0]); nt.links.new(dt.outputs['Value'], cb.inputs[1]); nt.links.new(ao.outputs['AO'], cb.inputs[2]); nt.links.new(cb.outputs[0], em.inputs[0])
    sc.cycles.samples = 12 if RES < 4096 else 5; sc.render.bake.margin = 0; sc.render.bake.use_clear = False  # a bake margin would paint over the islands of the other objects; gaps are filled afterwards
    for o in objs.values(): o.data.materials.clear(); o.data.materials.append(mat); o.data.polygons.foreach_set('material_index', np.zeros(len(o.data.polygons), np.int32))
def fbm(n, beta, seed): r_ = np.random.default_rng(seed); fy, fx = np.meshgrid(np.fft.fftfreq(n) * n, np.fft.rfftfreq(n) * n, indexing='ij'); k = np.hypot(fx, fy); k[0, 0] = 1; q = np.fft.irfft2(np.fft.rfft2(r_.standard_normal((n, n))) * k ** -beta, (n, n)); return ((q - q.mean()) / q.std()).astype(np.float32)
st = lambda v, lo, hi: (lambda t: t * t * (3 - 2 * t))(np.clip((v - lo) / (hi - lo), 0, 1)); half = lambda v: v.reshape(v.shape[0] // 2, 2, v.shape[1] // 2, 2, 3).mean((1, 3))
def grain(names, RES, near, hole, q):
    """second bake: stretched 3-D noise in weapon space (R colour bands, G pores, B figure)"""
    N = nt.nodes.new; ps = N('ShaderNodeNewGeometry'); cc = N('ShaderNodeCombineColor')
    for i, (sc3, det, dis) in enumerate((((95, 5.5, 60), 4, .9), ((900, 16, 900), 1, 0), ((40, 14, 40), 3, 1.5))):
        mp = N('ShaderNodeMapping'); mp.inputs['Scale'].default_value = sc3; mp.inputs['Rotation'].default_value = (.05, .0, .03); no = N('ShaderNodeTexNoise'); no.inputs['Scale'].default_value = 1; no.inputs['Detail'].default_value = det; no.inputs['Distortion'].default_value = dis; nt.links.new(ps.outputs['Position'], mp.inputs['Vector']); nt.links.new(mp.outputs[0], no.inputs['Vector']); nt.links.new(no.outputs[0], cc.inputs[i])
    old = em.inputs[0].links[0].from_socket; nt.links.new(cc.outputs[0], em.inputs[0]); img = bpy.data.images.new('grain', RES, RES, float_buffer=True); img.colorspace_settings.name = 'Non-Color'; tx.image = img; s0 = sc.cycles.samples; sc.cycles.samples = 2
    for k in names:
        if not (a_[k] == MI['wood']).any(): continue
        for kk, oo in objs.items(): oo.hide_render = kk != k
        bpy.ops.object.select_all(action='DESELECT'); o = objs[k]; o.select_set(True); bpy.context.view_layer.objects.active = o; bpy.ops.object.bake(type='EMIT', use_clear=False)
    g = np.empty(RES * RES * 4, np.float32); img.pixels.foreach_get(g); g = g.reshape(RES, RES, 4)[::-1]; bpy.data.images.remove(img); nt.links.new(old, em.inputs[0]); sc.cycles.samples = s0; return g[q[0], q[1], :3]
def tiny(k, RES, lim=6):
    """islands of a few texels can miss the bake and would then show whatever lies next to them: point them at the middle of the largest face of the same material"""
    from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import connected_components
    me = objs[k].data; n = len(me.loops); m = len(me.polygons); uv = np.empty(n * 2, np.float32); me.uv_layers[0].data.foreach_get('uv', uv); uv = uv.reshape(-1, 2); vi = np.empty(n, np.int32); me.loops.foreach_get('vertex_index', vi); f = np.repeat(np.arange(m), 3); assert n == m * 3
    _, node = np.unique(np.column_stack([vi, np.round(uv * RES * 8).astype(np.int64)]), axis=0, return_inverse=True); node = node.ravel(); N = node.max() + 1; _, lab = connected_components(coo_matrix((np.ones(n), (f, node + m)), shape=(m + N, m + N)), directed=False); lab = lab[:m]
    t = uv.reshape(m, 3, 2) * RES; e1, e2 = t[:, 1] - t[:, 0], t[:, 2] - t[:, 0]; ar = np.abs(e1[:, 0] * e2[:, 1] - e1[:, 1] * e2[:, 0]) / 2; tot = np.bincount(lab, ar); bad = (tot[lab] < lim) & (a_[k] != MI['mark']); out = uv.reshape(m, 3, 2).copy()
    for i in np.unique(a_[k][bad]):
        c = np.where((a_[k] == i) & ~bad)[0]
        if len(c): out[bad & (a_[k] == i)] = out[c[np.argmax(ar[c])]].mean(0)
    me.uv_layers[0].data.foreach_set('uv', out.ravel()); print(k, 'tiny faces', int(bad.sum()), 'of', m, flush=True)
def atlas(names, RES, nm, near):
    """unwrap + bake + shade one texture set. near(k): the parts baked together with k, always seen next to it"""
    import time; t0 = time.time()
    bpy.ops.object.select_all(action='DESELECT')
    for k in names:
        objs[k].select_set(True); bpy.context.view_layer.objects.active = objs[k]; me = objs[k].data; sel = a_[k] != MI['mark']; me.polygons.foreach_set('select', sel); ed = np.zeros(len(me.edges), bool); lt = np.empty(len(me.loops), np.int32); me.loops.foreach_get('edge_index', lt); lp = np.empty(len(me.loops), np.int32); me.loops.foreach_get('vertex_index', lp); q = np.repeat(sel, [p.loop_total for p in me.polygons]); ed[lt[q]] = True; ve = np.zeros(len(me.vertices), bool); ve[lp[q]] = True; me.edges.foreach_set('select', ed); me.vertices.foreach_set('select', ve)
    bpy.context.tool_settings.mesh_select_mode = (False, False, True); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.uv.smart_project(angle_limit=np.radians(55), island_margin=.0010, area_weight=0, correct_aspect=True, scale_to_bounds=False); bpy.ops.object.mode_set(mode='OBJECT'); [tiny(k, RES) for k in names]
    img = bpy.data.images.new(nm, RES, RES, float_buffer=True); img.colorspace_settings.name = 'Non-Color'; img.generated_color = (1, 1, 1, 1); tx.image = img  # red 1 = nothing baked here
    for i, k in enumerate(names):  # each part with the neighbours it is always seen with, so detached parts do not darken one another
        grp = near(k)
        t1 = time.time()
        for kk, oo in objs.items(): oo.hide_render = kk not in grp
        bpy.ops.object.select_all(action='DESELECT'); o = objs[k]; o.select_set(True); bpy.context.view_layer.objects.active = o; bpy.ops.object.bake(type='EMIT', use_clear=False); print(k, round(time.time() - t1, 1), 's', flush=True)
    a = np.empty(RES * RES * 4, np.float32); img.pixels.foreach_get(a); a = a.reshape(RES, RES, 4)[::-1]; bpy.data.images.remove(img); hole = a[..., 0] > .95; print(nm, 'covered', round(1 - hole.mean(), 3), round(time.time() - t0), 's', flush=True); q = distance_transform_edt(hole, return_distances=False, return_indices=True); a = a[q[0], q[1]]
    mid = np.clip(np.round(a[..., 0] * 32), 0, len(M) - 1).astype(int); edge = np.clip(1 - a[..., 1], 0, 1); aoo = np.clip(a[..., 2], 0, 1); tb = lambda i: np.array([m[i] for m in M.values()], np.float32)[mid]
    f1, f2, f3 = fbm(RES, 1.3, 1), fbm(RES, .8, 2), fbm(RES, 1.7, 3); col, rough, met, wear, stip = tb(0), tb(1), tb(2), tb(3), tb(4)
    w = st(edge * 5 + f1 * .34 + f3 * .26 + f2 * .14, .84, 1.45) * np.clip(wear, 0, 1); scr = st(f2 + f1 * .5, 2.5, 3.2) * wear * .5; w = np.clip(np.maximum(w * .75, scr), 0, 1)[..., None]
    dust = st(f3 + (1 - aoo) * 2.2, .4, 2.6) * .26 * (met < .5); hand = st(fbm(RES, 1.5, 7), .2, 1.8); c = col * (1 + .08 * f1[..., None] + .05 * f2[..., None]); bare = np.where((stip > .5)[..., None], col * 2.2 + .01, np.array((.28, .275, .265), np.float32)); c = c * (1 - w) + bare * w; c = c * (1 - dust[..., None]) + np.array((.15, .13, .105)) * dust[..., None]
    rough = np.clip(rough + .07 * f1 * .8 + .05 * f2 + dust * .5 - .05 * w[..., 0] - .13 * hand * (wear > .1), .14, 1); met = np.clip(met * (1 - dust) + w[..., 0] * (stip < .5) * .85, 0, 1)
    if (mid == MI['wood']).any():  # walnut: long pores and slow colour bands along the stock, both baked from 3-D noise so they run through the block
        g = grain(names, RES, near, hole, q); W = mid == MI['wood']; band = np.clip((g[..., 0] - .5) * 2.3 + .5, 0, 1); pore = st(g[..., 1], .56, .74); fig = np.clip((g[..., 2] - .5) * 2 + .5, 0, 1); wc = np.array((.066, .026, .0105), np.float32) * (1 - band[..., None]) + np.array((.205, .096, .040), np.float32) * band[..., None]; wc = wc * (.80 + .40 * fig[..., None]) * (1 - .55 * pore[..., None]) * (.55 + .45 * aoo[..., None])
        ew = st(edge * 5 + f1 * .3, .7, 1.5)[..., None] * .5; wc = wc * (1 - ew) + wc * 1.9 * ew; wc = wc * (1 - .5 * dust[..., None]) + np.array((.10, .075, .05)) * .5 * dust[..., None]; c = np.where(W[..., None], wc, c); rough = np.where(W, np.clip(.42 + .20 * pore + .05 * f1 - .10 * hand + dust * .3, .2, 1), rough); met = np.where(W, 0, met)
    else: pore = 0; W = False
    r = np.random.default_rng(5); h = Gf(r.standard_normal((RES, RES)).astype(np.float32), RES / 3200); h /= h.std(); H = h * np.where(stip > .5, .13, .035) - scr * .4 * (1 - W) - pore * W * .16; dx = np.roll(H, -1, 1) - np.roll(H, 1, 1); dy = np.roll(H, -1, 0) - np.roll(H, 1, 0); n = np.stack([-dx * .6, dy * .6, np.ones_like(H)], -1); n /= np.linalg.norm(n, axis=-1, keepdims=True)
    s = lambda x: np.where(x <= .0031308, x * 12.92, 1.055 * np.clip(x, 1e-6, None) ** (1 / 2.4) - .055); sv = lambda v, p, q=84: Image.fromarray((np.clip(v, 0, 1) * 255 + .5).astype(np.uint8)).save(f'{OUT}/tex/{nm}_{p}.jpg', quality=q, subsampling=0); sv(s(c), 'c'); sv(half(np.stack([aoo ** .8, rough, met], -1)), 'o'); sv(half(n * .5 + .5), 'n', 82)

# ================= export
def arrays(o):
    w = o.modifiers.new('w', 'WEIGHTED_NORMAL'); w.keep_sharp = True; w.weight = 60; me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); o.modifiers.remove(w)
    me.calc_loop_triangles(); nt_ = len(me.loop_triangles); L = np.empty(nt_ * 3, np.int32); me.loop_triangles.foreach_get('loops', L); pi = np.empty(nt_, np.int32); me.loop_triangles.foreach_get('polygon_index', pi); mi = np.empty(len(me.polygons), np.int32); me.attributes['mid'].data.foreach_get('value', mi); lv = np.empty(len(me.loops), np.int32); me.loops.foreach_get('vertex_index', lv); co = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3); nn = np.empty(len(me.loops) * 3, np.float32); me.corner_normals.foreach_get('vector', nn); nn = nn.reshape(-1, 3); uv = np.empty(len(me.loops) * 2, np.float32); me.uv_layers[0].data.foreach_get('uv', uv); uv = uv.reshape(-1, 2)
    v = np.concatenate([co[lv[L]], nn[L], uv[L], pt[np.repeat(mi[pi], 3)][:, None]], 1); u, inv = np.unique(np.round(v, 5), axis=0, return_inverse=True); t = lambda a_: np.stack([a_[:, 0], a_[:, 2], -a_[:, 1]], 1).astype(np.float32); return dict(index=inv.reshape(-1, 3), attrs=dict(POSITION=t(u[:, :3]), NORMAL=t(u[:, 3:6]), TEXCOORD_0=np.stack([u[:, 6], 1 - u[:, 7]], 1).astype(np.float32), _PAINT=u[:, 8].astype(np.float32)))
