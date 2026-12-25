"""Carbine, pistol, grenade. y = forward, z = up, metres, bore axis at z=0. usage: weapons.py <assets> [--res 2048]"""
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
import bpy, bmesh, numpy as np, glbio
from mathutils import Vector, Matrix
from PIL import Image
from scipy.ndimage import gaussian_filter as Gf
OUT = sys.argv[1]; RES = int(sys.argv[sys.argv.index('--res') + 1]) if '--res' in sys.argv else 2048
bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'
#          albedo              rough metal wear stipple
M = dict(alu=((.030, .031, .033), .50, .0, .55, 0), poly=((.028, .028, .029), .62, .0, .25, 1), steel=((.060, .060, .063), .38, .9, .45, 0), black=((.017, .017, .018), .52, .0, .10, 0), bright=((.52, .51, .49), .28, 1, 0, 0),
         brass=((.62, .42, .16), .26, 1, 0, 0), copper=((.55, .27, .15), .3, 1, 0, 0), tan=((.21, .165, .115), .58, .0, .4, 1), white=((.8, .8, .78), .5, 0, 0, 0), rubber=((.022, .022, .022), .85, 0, 0, 1), olive=((.075, .085, .045), .55, .0, .8, 0), slide=((.028, .029, .031), .36, .3, 1.2, 0))
MI = {k: i for i, k in enumerate(M)}; parts = {}
def mk(bm, mat, part, bev=0, seg=2, cuts=(), ang=30, sub=0):
    me = bpy.data.meshes.new('m'); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free(); ob = bpy.data.objects.new('o', me); sc.collection.objects.link(ob)
    for c in cuts: m = ob.modifiers.new('b', 'BOOLEAN'); m.object = c; m.operation = 'DIFFERENCE'; m.solver = 'EXACT'
    if bev: m = ob.modifiers.new('v', 'BEVEL'); m.width = bev; m.segments = seg; m.limit_method = 'ANGLE'; m.angle_limit = np.radians(28); m.use_clamp_overlap = True
    dg = bpy.context.evaluated_depsgraph_get(); ev = bpy.data.meshes.new_from_object(ob.evaluated_get(dg)); bpy.data.objects.remove(ob)
    for c in cuts: bpy.data.objects.remove(c)
    bm = bmesh.new(); bm.from_mesh(ev); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=2e-5); bmesh.ops.dissolve_degenerate(bm, dist=2e-5, edges=bm.edges); bmesh.ops.triangulate(bm, faces=bm.faces); bm.to_mesh(ev); bm.free()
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

# ================= RIFLE
P = 'rifle'
mk(prof([(-.098, -.021), (.112, -.021), (.112, .020), (.104, .026), (-.090, .026), (-.098, .019)], .040), 'alu', P, .0045, 3, [cut(box(.017, .055, .003, .016, .066, .021))])
mk(box(.0205, .055, -.0165, .003, .068, .016, 0), 'alu', P, .001); mk(cyl((.0205, .055, -.009), Y, .0016, .07, 8), 'steel', P)
mk(prof([(.012, -.012), (.022, -.012), (.022, .014), (.004, .010)], .012, .022), 'alu', P, .002)
mk(cyl((.024, -.024, .003), (.5, .8, 0), .0075, .03, 20), 'alu', P, .001); mk(cyl((.0315, -.012, .003), (.5, .8, 0), .0062, .006, 16), 'steel', P, .0008)
mk(sect([(-.0105, .024), (.0105, .024), (.0105, .029), (-.0105, .029)], -.095, .365), 'alu', P, .0006, 1)
for i in range(46): y = -.092 + i * .01; mk(sect([(-.0106, .0285), (.0106, .0285), (.0086, .0345), (-.0086, .0345)], y, y + .0054), 'alu', P, .0005, 1)
lower = [(-.098, -.019), (.106, -.019), (.108, -.060), (.112, -.078), (.040, -.084), (.036, -.052), (.030, -.049), (-.026, -.049), (-.040, -.056), (-.075, -.049), (-.098, -.035)]
mk(prof(lower, .0345), 'alu', P, .0045, 3); mk(prof([(.040, -.030), (.109, -.030), (.114, -.081), (.037, -.087)], .0385), 'alu', P, .005, 3, [cut(box(0, .0755, -.09, .0265, .064, .05))])
for x in (-.0195, .0195): [mk(box(x, .052 + i * .0095, -.056, .0016, .0026, .036, .07), 'alu', P, .0006, 1) for i in range(6)]
mk(sweep([(.040, -.076), (.030, -.0825), (.006, -.085), (-.016, -.083), (-.028, -.074), (-.032, -.060)], .013, .0036), 'alu', P, .0009)
mk(cyl((0, -.088, -.012), X, .0045, .045, 16), 'steel', P, .0006); mk(cyl((0, .100, -.012), X, .0045, .045, 16), 'steel', P, .0006); mk(cyl((0, .001, -.036), X, .003, .037, 12), 'steel', P); mk(cyl((0, -.020, -.032), X, .003, .037, 12), 'steel', P)
mk(cyl((-.0185, -.045, -.034), X, .0065, .004, 16), 'steel', P, .0005); mk(box(-.021, -.038, -.0325, .0035, .022, .0065, .35), 'steel', P, .001); mk(cyl((.0185, .030, -.040), X, .006, .005, 16), 'steel', P, .0006); mk(prof([(.016, -.030), (.028, -.024), (.033, -.040), (.022, -.044)], .0045, -.0195), 'steel', P, .001)
grip = [(-.030, -.046), (-.072, -.046), (-.080, -.060), (-.079, -.074), (-.093, -.110), (-.106, -.146), (-.103, -.153), (-.068, -.158), (-.063, -.152), (-.052, -.110), (-.043, -.082), (-.034, -.066)]
mk(prof(grip, .029), 'rubber', P, .0095, 4)
for i in range(7): t = i / 6; mk(box(0, -.0475 - t * .016, -.092 - t * .05, .0235, .0022, .0032, -.35), 'rubber', P, .0009, 1)
for sgn in (-1, 1): mk(prof([(-.056, -.074), (-.074, -.078), (-.094, -.138), (-.074, -.144)], .0016, sgn * .0145), 'rubber', P, .0007, 1)
mk(lathe([(.0145, 0), (.0145, .135), (.0135, .137)], (0, -.235, -.002)), 'alu', P); mk(lathe([(.0185, 0), (.0195, .001), (.0195, .008), (.0185, .009)], (0, -.110, -.002), n=12), 'steel', P); mk(prof([(-.103, -.024), (-.098, -.024), (-.098, .022), (-.103, .022)], .036), 'steel', P, .002)
stock = [(-.118, .0175), (-.255, .0195), (-.300, .022), (-.306, .018), (-.306, -.100), (-.300, -.108), (-.284, -.108), (-.262, -.074), (-.205, -.033), (-.135, -.022), (-.120, -.020)]
mk(prof(stock, .036), 'poly', P, .007, 3, [slot(0, -.262, -.036, .038, .016, .08), slot(0, -.21, -.012, .03, .008, .08)]); mk(prof([(-.306, .021), (-.316, .017), (-.318, -.04), (-.315, -.100), (-.306, -.107)], .037), 'rubber', P, .004, 3); mk(box(0, -.158, -.030, .012, .05, .010, .10), 'poly', P, .002)
for i in range(8): mk(box(0, -.3175, .006 - i * .0135, .030, .003, .005), 'rubber', P, .001, 1)
hg = lambda r: [(r * .46, r), (r * .92, r * .5), (r * .92, -r * .5), (r * .46, -r), (-r * .46, -r), (-r * .92, -r * .5), (-r * .92, r * .5), (-r * .46, r)]
cuts = [cut(cyl((0, .24, -.001), Y, .0175, .4, 24))]
for i in range(5): y = .150 + i * .045; cuts += [slot(0, y, -.002, .033, .0078, .09), slot(0, y, 0, .033, .0078, .10, 'z')] if True else []
for i in range(6): cuts += [slot(0, .134 + i * .043, .0165, .016, .005, .09)]
bm = sect([(x, z - .001) for x, z in hg(.0265)], .113, .372); mk(bm, 'alu', P, .0018, 2, cuts[:1] + [c for j, c in enumerate(cuts[1:])])
mk(sect([(-.0106, .0245), (.0106, .0245), (.0106, .0285), (-.0106, .0285)], .113, .372), 'alu', P, .0006, 1)
mk(lathe([(.0095, 0), (.0095, .20), (.0078, .205), (.0078, .30)], (0, .16, 0)), 'steel', P); mk(lathe([(.0125, 0), (.0125, .02)], (0, .345, 0)), 'steel', P, .001); mk(cyl((0, .24, .0135), Y, .0028, .22, 10), 'steel', P)
mk(lathe([(.0088, 0), (.0112, .001), (.0112, .012), (.0100, .014), (.0112, .016), (.0112, .054), (.0100, .056), (.0052, .056), (.0052, .002)], (0, .452, 0), n=32, close=True), 'steel', P, 0, 2, [*[slot(0, .452 + .023 + i * .0105, 0, .0078, .0060, .05) for i in range(3)], cut(box(0, .480, .012, .0045, .03, .012))])
mk(box(0, -.100, .0205, .020, .016, .007), 'alu', 'charge', .0015); mk(box(0, -.108, .0205, .046, .010, .008), 'alu', 'charge', .002, 3); mk(box(-.021, -.103, .0215, .012, .020, .006), 'alu', 'charge', .0012)
mk(cyl((.004, .055, .003), Y, .0125, .12, 24), 'bright', 'bolt', .0008); mk(box(.0125, .046, .003, .006, .02, .010), 'steel', 'bolt', .001)
mk(sweep([(.004, -.048), (.006, -.058), (.004, -.067), (.008, -.0745)], .0075, .0042), 'steel', 'trigger', .0012)
# magazine
ym = lambda t: .0755 + .030 * t * t; zm = lambda t: -.050 - t * .148; T_ = np.linspace(0, 1, 9); fr = [(ym(t) + .0295, zm(t) + .010 * t) for t in T_]; bk = [(ym(t) - .0295, zm(t) - .006 * t) for t in T_]
mk(prof(fr + bk[::-1], .0225), 'poly', 'mag', .0030, 3)
for t in np.linspace(.42, .92, 7): mk(prof([(ym(t) + .0302, zm(t) + .010 * t + .0028), (ym(t) - .0302, zm(t) - .006 * t + .0028), (ym(t) - .0302, zm(t) - .006 * t - .0028), (ym(t) + .0302, zm(t) + .010 * t - .0028)], .0246), 'poly', 'mag', .0010, 1)
mk(prof([(ym(1) + .033, zm(1) + .013), (ym(1) - .033, zm(1) - .003), (ym(1) - .031, zm(1) - .014), (ym(1) + .035, zm(1) + .002)], .028), 'poly', 'mag', .003, 3)
for i, x in enumerate((-.0045, .0045)): z = -.0445 - i * .006; mk(lathe([(.0045, 0), (.0048, .002), (.0048, .034), (.0031, .038), (.0031, .044)], (x, .049, z), n=14), 'brass', 'mag'); mk(lathe([(.0029, 0), (.0027, .006), (.0012, .013), (.0003, .0145)], (x, .093, z), n=12), 'copper', 'mag')
# optic (tube red dot) + mount
zo = .0725; mk(lathe([(.0150, 0), (.0172, .001), (.0185, .003), (.0185, .012), (.0165, .015), (.0165, .052), (.0185, .055), (.0185, .067), (.0172, .069), (.0150, .070), (.0142, .067), (.0142, .003)], (0, .005, zo), n=72, close=True), 'black', P, 0, 2, (), 40); mk(lathe([(.0186, 0), (.0190, .0004), (.0190, .0016), (.0186, .0020)], (0, .0085, zo), n=72, close=True), 'black', P); [mk(cyl((.0186 * np.cos(a), .0610 + .005, zo + .0186 * np.sin(a)), (np.cos(a), 0, np.sin(a)), .0013, .0010, 6), 'steel', P) for a in (2.2, 3.4)]
mk(prof([(.012, .0350), (.070, .0350), (.066, .046), (.058, .058), (.024, .058), (.016, .046)], .022), 'black', P, .002); mk(box(0, .041, .0385, .034, .046, .007), 'black', P, .002); mk(cyl((.0195, .030, .0385), X, .0055, .006, 6), 'steel', P, .0006); mk(cyl((.0195, .052, .0385), X, .0055, .006, 6), 'steel', P, .0006)
mk(cyl((.0215, .038, zo), X, .0085, .012, 24), 'black', P, .001); mk(cyl((0, .038, zo + .0195), Z_, .0085, .010, 24), 'black', P, .001)
for i in range(12): a = i / 12 * 2 * np.pi; mk(box(.0275, .038 + .0085 * np.cos(a), zo + .0085 * np.sin(a), .006, .0014, .0014, a), 'black', P)
# light on right rail
mk(lathe([(.0092, 0), (.0100, .002), (.0100, .055), (.0128, .064), (.0128, .082), (.0112, .083), (.0112, .078), (.0, .078)][:-1], (.036, .275, .004), n=28), 'black', P); mk(box(.0275, .305, .004, .008, .036, .014), 'black', P, .0015); mk(cyl((.036, .3535, .004), Y, .0110, .001, 24), 'bright', P)
# folded backup sights + hand stop
for y, sg in ((-.074, 1), (.338, -1)):  # clamp base, hinge, folded leaf with aperture / post, windage drum, cross bolt
    mk(prof([(y - .017, .0290), (y + .017, .0290), (y + .017, .0375), (y + .012, .0400), (y - .012, .0400), (y - .017, .0375)], .0235), 'alu', P, .0014, 2, [cut(box(0, y - sg * .004, .0415, .0135, .030, .0085))])
    mk(cyl((0, y + sg * .0115, .0400), X, .0030, .0225, 16), 'steel', P, .0004); mk(cyl((-.0128, y - .002, .0335), X, .0036, .0035, 6), 'steel', P, .0005); mk(cyl((.0130, y - .002, .0335), X, .0030, .0030, 14), 'steel', P, .0004); mk(box(-.0147, y - .002, .0335, .0006, .0048, .0010), 'black', P)
    mk(prof([(y + sg * .0125, .0385), (y + sg * .0125, .0418), (y - sg * .008, .0425), (y - sg * .008, .0392)], .0115), 'steel', P, .0008, 2, [cut(box(0, y - sg * .001, .0425, .0060, .010, .003))])
    mk(lathe([(.0022, 0), (.0062, 0), (.0066, .0008), (.0066, .0026), (.0060, .0034), (.0022, .0034)], (0, y - sg * .0118, .0390), Z_, 28, True), 'steel', P, 0)
    mk(lathe([(.0050, 0), (.0056, .0006), (.0056, .0040), (.0050, .0046)], (.0118, y + sg * .0115, .0400), X, 22), 'steel', P)
    for i in range(11): a = i / 11 * 2 * np.pi; mk(box(.0142, y + sg * .0115 + .0056 * np.cos(a), .0400 + .0056 * np.sin(a), .0036, .0009, .0009, a), 'steel', P)
# upper receiver: ridge line, rivets, sling swivel, forward-assist boss on the off side, takedown tabs
mk(prof([(-.094, -.0125), (.108, -.0125), (.108, -.0095), (-.094, -.0095)], .0418), 'alu', P, .0009, 2); mk(prof([(-.092, .0205), (.106, .0205), (.106, .0235), (-.092, .0235)], .0300), 'alu', P, .0010, 2)
for y in (-.060, .020, .090): mk(cyl((-.0202, y, .0125), X, .0021, .0012, 14), 'steel', P, .0003); mk(cyl((-.0209, y, .0125), X, .0010, .0008, 6), 'black', P)
mk(lathe([(.0040, 0), (.0072, 0), (.0078, .0008), (.0078, .0028), (.0068, .0036), (.0040, .0036)], (-.0200, -.108, -.006), (-1, 0, 0), 24, True), 'steel', P, 0)
mk(prof([(.190, -.0265), (.255, -.0265), (.250, -.034), (.236, -.040), (.222, -.056), (.212, -.058), (.205, -.052), (.200, -.036)], .020), 'poly', P, .005, 3)

# ================= PISTOL  (bore axis z=0, trigger near y=0)
P = 'pistol'
sl = [(-.095, -.0135), (.088, -.0135), (.090, .006), (.084, .0135), (-.092, .0135), (-.097, .008)]
mk(prof(sl, .0260), 'slide', 'slide', .0030, 3, [cut(box(.007, .008, .010, .022, .040, .018)), *[cut(box(s * .0142, -.086 + i * .0052, 0, .0032, .0022, .026, .16)) for i in range(7) for s in (-1, 1)], *[cut(box(s * .0142, .058 + i * .0052, 0, .0032, .0022, .026, .16)) for i in range(4) for s in (-1, 1)], cut(cyl((0, .08, 0), Y, .0072, .05, 20))])
mk(prof([(-.090, .0135), (-.076, .0135), (-.078, .0195), (-.088, .0195)], .018), 'black', 'slide', .0008, 1, [cut(box(0, -.083, .0185, .0036, .03, .005))]); mk(prof([(.076, .0135), (.084, .0135), (.082, .0195), (.077, .0195)], .0034), 'black', 'slide', .0004, 1)
for x in (-.0055, .0055): mk(cyl((x, -.0891, .0165), Y, .0011, .0012, 10), 'white', 'slide')
mk(cyl((0, .0758, .0168), Y, .0012, .002, 10), 'white', 'slide')
mk(lathe([(.0066, 0), (.0066, .105), (.0045, .105), (.0045, .08)], (0, -.014, 0), n=24), 'bright', P); mk(box(0, .006, .004, .017, .038, .013), 'bright', P, .001)
fr = [(-.094, -.0135), (.086, -.0135), (.087, -.026), (.030, -.0285), (.028, -.031), (-.030, -.031), (-.040, -.036), (-.0475, -.060), (-.062, -.118), (-.107, -.112), (-.099, -.075), (-.090, -.045), (-.097, -.031), (-.108, -.023), (-.106, -.018)]
mk(prof(fr, .0275), 'poly', P, .0062, 4); mk(sweep([(.034, -.027), (.034, -.045), (.028, -.056), (.010, -.060), (-.018, -.059), (-.034, -.052), (-.040, -.044)], .012, .0042), 'poly', P, .0012)
for sgn in (-1, 1): mk(prof([(-.050, -.050), (-.086, -.048), (-.100, -.100), (-.064, -.108)], .0016, sgn * .0140), 'rubber', P, .0007, 1)
for i in range(4): mk(box(0, .040 + i * .010, -.0275, .021, .0054, .004), 'poly', P, .0005, 1)
mk(box(-.0145, -.012, -.018, .003, .024, .005), 'steel', P, .0008); mk(box(-.0145, -.046, -.018, .003, .016, .005), 'steel', P, .0008); mk(cyl((0, .012, -.019), X, .0022, .0285, 10), 'steel', P)
mk(sweep([(.000, -.030), (.004, -.040), (.002, -.049), (.006, -.054)], .0062, .0045), 'black', 'ptrigger', .0012)
mk(prof([(-.046, -.036), (-.082, -.036), (-.104, -.114), (-.066, -.122)], .0190), 'black', 'pmag', .002); mk(prof([(-.060, -.117), (-.108, -.110), (-.111, -.119), (-.060, -.127)], .0285), 'poly', 'pmag', .003, 3); mk(lathe([(.0046, 0), (.0048, .016), (.0048, .017)], (0, -.071, -.031), n=14), 'brass', 'pmag'); mk(lathe([(.0045, 0), (.0040, .005), (.0022, .009), (.0005, .0105)], (0, -.054, -.031), n=14), 'copper', 'pmag')

# ================= grenade, casing, cartridge chunk
P = 'grenade'
mk(lathe([(.008, -.044), (.022, -.041), (.0305, -.026), (.033, 0), (.0305, .022), (.021, .037), (.011, .041)], (0, 0, 0), Z_, 28), 'olive', P); mk(cyl((0, 0, .049), Z_, .0095, .018, 18), 'steel', P, .001); mk(prof([(-.012, .060), (.012, .060), (.022, .050), (.036, .020), (.036, -.026), (.033, -.026), (.033, .018), (.018, .047), (-.012, .056)], .011), 'steel', P, .0008); mk(lathe([(.0115, -.001), (.0125, 0), (.0115, .001), (.0105, 0)], (.018, 0, .050), X, 20, True), 'steel', P)
mk(lathe([(.0048, 0), (.0048, .0012), (.0041, .002), (.0048, .003), (.0048, .034), (.0032, .038), (.0032, .044), (.0027, .044), (.0027, .036)], (0, -.022, 0), n=14), 'brass', 'casing'); mk(lathe([(.0049, 0), (.0049, .0012), (.0042, .002), (.0049, .003), (.0049, .019), (.0043, .019), (.0043, .004)], (0, -.0095, 0), n=14), 'brass', 'pcasing')

# ================= join, unwrap, bake
objs = {}
for k, ms in parts.items():
    bm = bmesh.new(); [bm.from_mesh(m) for m in ms]; me = bpy.data.meshes.new(k); bm.to_mesh(me); bm.free(); o = bpy.data.objects.new(k, me); sc.collection.objects.link(o); objs[k] = o
bpy.ops.object.select_all(action='DESELECT')
for o in objs.values(): o.data.uv_layers.new(name='UV'); o.select_set(True); bpy.context.view_layer.objects.active = o
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=np.radians(55), island_margin=.0012, area_weight=0, correct_aspect=True, scale_to_bounds=False); bpy.ops.object.mode_set(mode='OBJECT')
print({k: len(o.data.polygons) for k, o in objs.items()}, flush=True)
img = bpy.data.images.new('B', RES, RES, float_buffer=True); img.colorspace_settings.name = 'Non-Color'; mat = bpy.data.materials.new('m'); mat.use_nodes = True; nt = mat.node_tree; nt.nodes.clear(); N = nt.nodes.new; out = N('ShaderNodeOutputMaterial'); em = N('ShaderNodeEmission'); nt.links.new(em.outputs[0], out.inputs[0]); tx = N('ShaderNodeTexImage'); tx.image = img; nt.nodes.active = tx
at = N('ShaderNodeAttribute'); at.attribute_name = 'mid'; ge = N('ShaderNodeNewGeometry'); bv = N('ShaderNodeBevel'); bv.samples = 8; bv.inputs[0].default_value = .0016; dt = N('ShaderNodeVectorMath'); dt.operation = 'DOT_PRODUCT'; nt.links.new(ge.outputs['Normal'], dt.inputs[0]); nt.links.new(bv.outputs[0], dt.inputs[1]); ao = N('ShaderNodeAmbientOcclusion'); ao.inputs['Distance'].default_value = .03; ao.samples = 16
dv = N('ShaderNodeMath'); dv.operation = 'DIVIDE'; dv.inputs[1].default_value = 16; nt.links.new(at.outputs['Fac'], dv.inputs[0]); ge2 = N('ShaderNodeSeparateXYZ'); nt.links.new(ge.outputs['Position'], ge2.inputs[0])
cb = N('ShaderNodeCombineColor'); nt.links.new(dv.outputs[0], cb.inputs[0]); nt.links.new(dt.outputs['Value'], cb.inputs[1]); nt.links.new(ao.outputs['AO'], cb.inputs[2]); nt.links.new(cb.outputs[0], em.inputs[0])
sc.cycles.samples = 12; sc.render.bake.margin = 6; sc.render.bake.use_clear = False; img.generated_color = (0, 1, 1, 1)
for i, o in enumerate(objs.values()):  # each part alone, so detached parts do not occlude one another wrongly
    o.data.materials.clear(); o.data.materials.append(mat); o.data.polygons.foreach_set('material_index', np.zeros(len(o.data.polygons), np.int32))
KEEP = dict(rifle=('rifle', 'mag', 'bolt', 'charge', 'trigger'), pistol=('pistol', 'slide', 'ptrigger', 'pmag'))
for k, o in objs.items():
    grp = next((g for g in KEEP.values() if k in g), (k,))
    for kk, oo in objs.items(): oo.hide_render = kk not in ((k,) if k in ('mag', 'pmag') else grp)
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o; bpy.ops.object.bake(type='EMIT', use_clear=(k == next(iter(objs))))
a = np.empty(RES * RES * 4, np.float32); img.pixels.foreach_get(a); a = a.reshape(RES, RES, 4)[::-1]
mid = np.clip(np.round(a[..., 0] * 16), 0, len(M) - 1).astype(int); edge = np.clip(1 - a[..., 1], 0, 1); aoo = np.clip(a[..., 2], 0, 1); tb = lambda i: np.array([m[i] for m in M.values()], np.float32)[mid]
def fbm(n, beta, seed): r_ = np.random.default_rng(seed); fy, fx = np.meshgrid(np.fft.fftfreq(n) * n, np.fft.rfftfreq(n) * n, indexing='ij'); k = np.hypot(fx, fy); k[0, 0] = 1; q = np.fft.irfft2(np.fft.rfft2(r_.standard_normal((n, n))) * k ** -beta, (n, n)); return ((q - q.mean()) / q.std()).astype(np.float32)
f1, f2, f3 = fbm(RES, 1.3, 1), fbm(RES, .8, 2), fbm(RES, 1.7, 3); st = lambda v, lo, hi: (lambda t: t * t * (3 - 2 * t))(np.clip((v - lo) / (hi - lo), 0, 1))
col, rough, met, wear, stip = tb(0), tb(1), tb(2), tb(3), tb(4); w = st(edge * 5 + f1 * .30 + f3 * .22 + f2 * .12, .80, 1.35) * np.clip(wear, 0, 1); scr = st(f2 + f1 * .5, 2.5, 3.2) * wear * .5; w = np.clip(np.maximum(w * .8, scr), 0, 1)[..., None]
dust = st(f3 + (1 - aoo) * 2.2, .4, 2.6) * .30 * (met < .5); c = col * (1 + .10 * f1[..., None] + .05 * f2[..., None]); bare = np.where((stip > .5)[..., None], col * 2.4 + .01, np.array((.30, .295, .285), np.float32)); c = c * (1 - w) + bare * w; c = c * (1 - dust[..., None]) + np.array((.17, .145, .115)) * dust[..., None]
rough = np.clip(rough + .06 * f1 + .05 * f2 + dust * .5 - .05 * w[..., 0], .12, 1); met = np.clip(met * (1 - dust) + w[..., 0] * (stip < .5) * .85, 0, 1)
r = np.random.default_rng(5); h = Gf(r.standard_normal((RES, RES)).astype(np.float32), 1.3); h /= h.std(); H = h * np.where(stip > .5, .11, .03) - scr * .4; dx = np.roll(H, -1, 1) - np.roll(H, 1, 1); dy = np.roll(H, -1, 0) - np.roll(H, 1, 0); n = np.stack([-dx * .6, dy * .6, np.ones_like(H)], -1); n /= np.linalg.norm(n, axis=-1, keepdims=True)
s = lambda x: np.where(x <= .0031308, x * 12.92, 1.055 * np.clip(x, 1e-6, None) ** (1 / 2.4) - .055); sv = lambda v, p, q=84: Image.fromarray((np.clip(v, 0, 1) * 255 + .5).astype(np.uint8)).save(f'{OUT}/tex/{p}', quality=q, subsampling=0)
sv(s(c), 'gun_c.jpg'); sv(np.stack([aoo ** .8, rough, met], -1).reshape(RES // 2, 2, RES // 2, 2, 3).mean((1, 3)), 'gun_o.jpg'); Image.fromarray((np.clip(n[::max(1, RES // 2048), ::max(1, RES // 2048)] * .5 + .5, 0, 1) * 255 + .5).astype(np.uint8)).save(f'{OUT}/tex/gun_n.jpg', quality=80, subsampling=0)

# ================= export
def arrays(me):
    me.calc_loop_triangles(); nt_ = len(me.loop_triangles); L = np.empty(nt_ * 3, np.int32); me.loop_triangles.foreach_get('loops', L); lv = np.empty(len(me.loops), np.int32); me.loops.foreach_get('vertex_index', lv); co = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3); nn = np.empty(len(me.loops) * 3, np.float32); me.corner_normals.foreach_get('vector', nn); nn = nn.reshape(-1, 3); uv = np.empty(len(me.loops) * 2, np.float32); me.uv_layers[0].data.foreach_get('uv', uv); uv = uv.reshape(-1, 2)
    v = np.concatenate([co[lv[L]], nn[L], uv[L]], 1); u, inv = np.unique(np.round(v, 5), axis=0, return_inverse=True); t = lambda a_: np.stack([a_[:, 0], a_[:, 2], -a_[:, 1]], 1).astype(np.float32); return dict(index=inv.reshape(-1, 3), attrs=dict(POSITION=t(u[:, :3]), NORMAL=t(u[:, 3:6]), TEXCOORD_0=np.stack([u[:, 6], 1 - u[:, 7]], 1).astype(np.float32)))
prims = [dict(name=k, mat='gun', **arrays(o.data)) for k, o in objs.items()]
bpy.ops.object.select_all(action='DESELECT'); dup = []
for k in KEEP['rifle']: o = objs[k].copy(); o.data = o.data.copy(); sc.collection.objects.link(o); dup.append(o)
for o in dup: o.select_set(True)
bpy.context.view_layer.objects.active = dup[0]; bpy.ops.object.join(); o = dup[0]; m = o.modifiers.new('d', 'DECIMATE'); m.ratio = min(1, 5000 / len(o.data.polygons)); dg = bpy.context.evaluated_depsgraph_get(); lod = bpy.data.meshes.new_from_object(o.evaluated_get(dg)); prims.append(dict(name='rifle_lod', mat='gun', **arrays(lod)))
glbio.write(f'{OUT}/weapons.glb', prims); print({p['name']: len(p['index']) for p in prims}, os.path.getsize(f'{OUT}/weapons.glb'))
