"""Three weapons that are worked like no other: Panzerfaust, Type 89 grenade discharger, Type 11 light machine gun. Axes as in weapons.py. usage: extra.py <assets> [--res 3072] [--geo] [--view <dir>]"""
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from gunlib import *

# ================= Panzerfaust: 1045 mm over all, 50 mm tube, 150 mm hollow charge
P = 'fa_body'
tube(-.5000, .7600, .0250, P, 'gelb', n=48)
for y in (-.5005, .2450): mk(lathe([(.0246, 0), (.0272, .0006), (.0272, .0140), (.0246, .0146)], (0, y, 0), n=48, close=True), 'park', P)
mk(cyl((0, -.5008, 0), Y, .0205, .0016, 40), 'black', P)
mk(prof([(.0760, .0230), (.1240, .0230), (.1200, .0460), (.0800, .0460)], .0300), 'park', P, .0016, 2, [cut(box(0, .1000, .0420, .0230, .0070, .0300))])  # the block the leaf stands in
mk(prof([(-.0480, .0230), (.0520, .0230), (.0480, .0280), (-.0440, .0280)], .0130), 'park', P, .0010, 2)
for s in SG: mk(cyl((s * .0160, .1000, .0320), X, .0038, .0030, 16), 'steel', P, .0004)
txt('Achtung! Feuerstrahl!', .0135, (-.0253, -.2200, .0020), 'L', 'red', P); txt('Achtung! Feuerstrahl!', .0135, (.0253, -.2200, .0020), 'R', 'red', P)
txt('Panzerfaust', .0080, (-.0253, .1600, 0), 'L', 'black', P); txt('HASAG  wa  44', .0050, (0, -.3600, .0254), 'T', 'black', P)
# one leaf for each model; the eye looks through a hole and lays it on the rim of the charge, so each hole stands at .075 + .30 tan(elevation)
for name, holes in (('fa_sight30', (('30', .1255),)), ('fa_sight60', (('30', .0970), ('60', .1190))), ('fa_sight100', (('30', .0873), ('60', .1000), ('100', .1167)))):
    mk(prof([(.0988, .0260), (.1012, .0260), (.1012, .1440), (.0988, .1440)], .0210), 'park', name, .0004, 2, [cut(box(0, .1000, z, .0090, .0100, .0076)) for _, z in holes])
    for t, z in holes: txt(t, .0052, (-.0074, .0986, z), 'B', 'white', name)
# the thirty has no lever: a red button on top of the striker housing
C = 'fa_button'; mk(prof([(-.0300, .0280), (.0300, .0280), (.0260, .0330), (-.0260, .0330)], .0120), 'park', C, .0009, 2); mk(cyl((0, .0040, .0352), Z_, .0062, .0056, 24), 'red', C, .0010, 2)
C = 'fa_lever'; mk(prof([(-.0300, .0280), (.0260, .0280), (.0340, .0310), (.0340, .0345), (.0200, .0335), (-.0300, .0325)], .0090), 'steel', C, .0009, 2); mk(cyl((0, -.0300, .0310), X, .0030, .0170, 14), 'steel', C); mk(lathe([(.0040, 0), (.0060, .0005), (.0060, .0025), (.0040, .0030)], (.0090, .0380, .0300), X, 18, True), 'bright', C)
def warhead(part, y0):
    """hollow charge behind a thin sheet nose; the widest band ends 140 mm ahead of the tube"""
    mk(lathe([(.0262, 0), (.0268, .0180), (.0300, .0250), (.0720, .0750), (.0750, .0820), (.0750, .1400), (.0722, .1480), (.0300, .2720), (.0180, .2900), (.0060, .2960), (.0015, .2975)], (0, y0, 0), n=56), 'gelb', part, 0, 2, (), 34)
    for y, r in ((.0810, .0752), (.1370, .0752)): mk(lathe([(r - .0006, 0), (r + .0008, .0004), (r + .0008, .0034), (r - .0006, .0038)], (0, y0 + y, 0), n=56, close=True), 'park', part)
warhead('fa_head', .2600); txt('Scharf', .0140, (0, .3700, .0754), 'T', 'black', 'fa_head')
C = 'fa_shot'; warhead(C, -.0600); tube(-.2800, .2250, .0140, C, 'wood', n=24); mk(lathe([(.0150, 0), (.0165, .0006), (.0165, .0260), (.0150, .0266)], (0, -.2800, 0), n=28, close=True), 'park', C)
for i in range(4):  # spring steel fins that sprang open behind it
    a = i * pi / 2 + pi / 4; d = np.array((np.cos(a), np.sin(a))); t = np.array((-d[1], d[0])) * .0005
    mk(sect([tuple(d * .0150 - t), tuple(d * .0620 - t), tuple(d * .0620 + t), tuple(d * .0150 + t)], -.2760, -.2200), 'bright', C)

# ================= Type 89 grenade discharger: 610 mm, 254 mm barrel, 50 mm, stands at 45 degrees. y = 0 at the breech
P = 'jt_body'
mk(lathe([(.0300, 0), (.0312, .0020), (.0312, .2440), (.0336, .2460), (.0336, .2540), (.0253, .2540), (.0253, .0200)], (0, 0, 0), n=56), 'jblued', P, 0, 2, (), 35)
mk(lathe([(.0180, 0), (.0345, .0060), (.0345, .0300), (.0318, .0340)], (0, -.0300, 0), n=48), 'jblued', P, 0, 2, (), 40); knurl((0, -.0150, 0), .0345, .0180, 40, P, 'jblued', Y, .0014)
mk(lathe([(.0150, 0), (.0185, .0030), (.0185, .2520), (.0215, .2580), (.0215, .2700)], (0, -.3000, 0), n=40), 'jblued', P, 0, 2, (), 40)  # the leg: firing pin and range screw inside
mk(prof([(-.2200, .0170), (-.0600, .0170), (-.0600, .0215), (-.2200, .0215)], .0110), 'bright', P, .0005, 2)
for i in range(11): mk(box(0, -.2150 + i * .0150, .0216, .0090 if i % 5 == 0 else .0060, .0009, .0004), 'black', P)
for i, t in enumerate(('20', '70', '120')): txt(t, .0062, (.0090, -.2150 + i * .0750, .0180), 'T', 'white', P)
mk(prof([(-.3180, -.0180), (-.2980, -.0180), (-.2980, .0180), (-.3180, .0180)], .0400), 'jblued', P, .0050, 3)
zs = np.linspace(-.0520, .0520, 15); mk(sweep([(-.3420 + 9.0 * z * z, z) for z in zs], .0700, .0070), 'jblued', P, .0018, 3, (), 45)  # curved foot that sits on a log or the ground
mk(cyl((0, -.3280, 0), Y, .0120, .0220, 24), 'jblued', P, .0010, 2)
[txt(c, .0110, (-.0315, .1500 - i * .0125, 0), 'L', 'mark', P) for i, c in enumerate('八九式')]; txt('昭 17.3', .0060, (0, .0900, .0316), 'T', 'mark', P)
mk(box(0, .1300, .0315, .0022, .2100, .0005), 'mark', P)  # the line along the top that the firer lays on the target
K = 'jt_knob'; mk(cyl((.0410, -.0150, 0), X, .0230, .0130, 36), 'steel', K, .0012, 2); knurl((.0410, -.0150, 0), .0230, .0120, 32, K, 'steel', X, .0016); mk(cyl((.0485, -.0150, 0), X, .0060, .0030, 18), 'bright', K); mk(box(.0478, -.0150, .0130, .0012, .0030, .0110), 'white', K)
C = 'jt_trig'; mk(prof([(-.0700, -.0170), (-.0560, -.0170), (-.0660, -.0480), (-.0760, -.0470)], .0090), 'steel', C, .0016, 2); ring((0, -.0730, -.0560), .0060, .0085, .0030, C, 'steel', 24, X); mk(sweep([(-.0760, -.0610), (-.1100, -.0700), (-.1500, -.0660), (-.1800, -.0520)], .0140, .0030), 'leather', C, .0008, 2, (), 50)
def shell89(part, y0): mk(lathe([(.0150, 0), (.0196, .0016), (.0196, .0420), (.0238, .0460), (.0246, .0500), (.0246, .1320), (.0200, .1460), (.0130, .1540)], (0, y0, 0), n=44), 'olive', part, 0, 2, (), 36); mk(lathe([(.0244, 0), (.0250, .0006), (.0250, .0100), (.0244, .0106)], (0, y0 + .0520, 0), n=44, close=True), 'copper', part); mk(lathe([(.0128, .1530), (.0122, .1620), (.0080, .1740), (.0040, .1760)], (0, y0, 0), n=32), 'brass', part, 0, 2, (), 40); mk(cyl((0, y0 - .0001, 0), Y, .0070, .0010, 20), 'brass', part)
shell89('jt_shell', .0260); shell89('jt_shot', -.0880)

# ================= Type 11 light machine gun: 1100 mm, 443 mm barrel, a hopper for rifle clips on the left, sights off to the right
P = 'el_body'; XS = .0240; ZS = .0520
mk(prof([(-.0900, -.0460), (.2300, -.0460), (.2500, -.0300), (.2500, .0200), (-.0600, .0200), (-.0900, .0080)], .0380), 'blued', P, .0030, 3, [cut(box(.0200, .1250, .0000, .0220, .0750, .0200)), cut(box(-.0200, .0300, -.0190, .0120, .1200, .0060))])
mk(prof([(-.0500, .0190), (.0700, .0190), (.0700, .0300), (-.0500, .0300)], .0300), 'blued', P, .0040, 3)
# the hopper: an open box beside the receiver
mk(box(-.0620, .1250, -.0125, .0720, .0900, .0050), 'blued', P, .0012, 2)
for y in (.0815, .1685): mk(box(-.0620, y, .0220, .0720, .0034, .0720), 'blued', P, .0010, 2, [cut(box(x, y, .0240, .0100, .0100, .0520)) for x in (-.0780, -.0520)])
mk(box(-.0972, .1250, .0220, .0034, .0900, .0720), 'blued', P, .0010, 2, [cut(box(-.0972, y, .0240, .0100, .0140, .0540)) for y in (.1060, .1450)])
mk(cyl((-.0620, .0770, .0620), X, .0045, .0740, 18), 'steel', P)  # hinge of the follower
for x in (-.0975, -.0265): mk(prof([(.0730, .0500), (.0850, .0500), (.0830, .0670), (.0750, .0670)], .0040, x), 'blued', P, .0008, 2)
[rivets(P, [(y, z)], .0190, 'blued', .0030) for y, z in ((-.0600, -.0300), (.0500, -.0360), (.2100, -.0300))]
txt('十一年式', .0095, (.0193, .0250, -.0250), 'R', 'mark', P)
# barrel: deep cooling fins, gas tube below, plain muzzle
fin = [(.0175, 0), (.0175, .0120)]
for i in range(26): y = .0140 + i * .0090; fin += [(.0108, y), (.0108, y + .0052), (.0196 - i * .00012, y + .0056), (.0196 - i * .00012, y + .0086)]
mk(lathe([*fin, (.0100, .2500), (.0092, .4400), (.0090, .4430)], (0, .2500, 0), n=36), 'blued', P, 0, 2, (), 32); tube(.2500, .2900, .0095, P, 'blued', 0, -.0270); mk(box(0, .5300, -.0140, .0180, .0300, .0440), 'blued', P, .0040, 3)
mk(lathe([(.0110, 0), (.0118, .0006), (.0118, .0200), (.0100, .0208)], (0, .6820, 0), n=32), 'blued', P)
# sights, well off to the right of the hopper
mk(prof([(-.0560, .0280), (-.0240, .0280), (-.0240, .0330), (-.0560, .0330)], .0340, .0130), 'blued', P, .0012, 2); mk(prof([(-.0440, .0300), (-.0400, .0300), (-.0400, ZS + .0060), (-.0440, ZS + .0060)], .0110, XS), 'blued', P, .0005, 2, [cut(box(XS, -.0420, ZS + .0040, .0026, .0100, .0080))])
mk(prof([(.6700, .0080), (.6900, .0080), (.6840, .0240), (.6760, .0240)], .0150, .0060), 'blued', P, .0012, 2); mk(sect([(.0050, .0180), (XS + .0040, .0300), (XS + .0040, .0360), (.0050, .0250)], .6760, .6840), 'blued', P, .0008, 2); mk(prof([(.6785, .0340), (.6815, .0340), (.6808, ZS), (.6792, ZS)], .0022, XS), 'blued', P, .0003)
[mk(box(XS + s * .0065, .6800, .0440, .0022, .0060, .0220), 'blued', P, .0006, 2) for s in SG]
# wrist, the grip and the stock that swings out to the right
mk(prof([(-.1350, -.0480), (-.0900, -.0480), (-.0900, .0100), (-.1180, .0060), (-.1350, -.0080)], .0320), 'blued', P, .0040, 3)
grip(P, [(-.0440, -.0480, -.0860, .0140, 2.8), (-.0640, -.0520, -.0940, .0156, 2.6), (-.0860, -.0600, -.1020, .0158, 2.6), (-.1100, -.0700, -.1120, .0150, 2.6)], 'wood')
bm = loft([(-.1300, .0040, -.0440, .0180, 3), (-.1700, .0000, -.0520, .0188, 2.7), (-.2300, -.0040, -.0760, .0196, 2.6), (-.3000, -.0080, -.1040, .0208, 2.6), (-.3900, -.0140, -.1280, .0204, 2.6)], n=44)
for v in bm.verts: v.co.x += max(0, -.1300 - v.co.y) * .17
mk(bm, 'wood', P, .0014, 3, (), 40); mk(box(.0452, -.3940, -.0710, .0420, .0080, .1160, 0, -.17), 'blued', P, .0024, 3)
guard([(.0300, -.0460), (.0270, -.0600), (.0160, -.0720), (-.0040, -.0760), (-.0220, -.0720), (-.0340, -.0600), (-.0420, -.0520)], P, 'blued', .0120, .0030); trig('el_trig', -.0060, -.0450, 'steel', .026)
mk(box(.0100, .1250, .0000, .0180, .0900, .0180), 'bright', 'el_bolt', .0016, 2); mk(cyl((.0196, .1500, .0000), X, .0040, .0016, 16), 'blued', 'el_bolt')
C = 'el_handle'; mk(box(-.0215, .0600, -.0190, .0100, .0180, .0052), 'blued', C, .0008, 2); mk(cyl((-.0330, .0600, -.0190), X, .0036, .0220, 18), 'blued', C); mk(lathe([(.0036, 0), (.0062, .0020), (.0070, .0080), (.0056, .0140), (.0010, .0156)], (-.0400, .0600, -.0190), (-1, 0, 0), 24), 'blued', C, 0, 2, (), 40)
C = 'el_arm'; mk(box(-.0620, .1280, .0640, .0660, .0760, .0034), 'blued', C, .0012, 2, [cut(box(x, .1300, .0640, .0140, .0440, .0100)) for x in (-.0780, -.0460)]); [mk(prof([(.0740, .0600), (.0960, .0620), (.0960, .0680), (.0740, .0660)], .0050, x), 'blued', C, .0008, 2) for x in (-.0900, -.0340)]; mk(cyl((-.0620, .1660, .0668), X, .0036, .0500, 16), 'steel', C)
def round65(part, x, y, z): mk(lathe([(.0050, 0), (.0054, .0004), (.0054, .0012), (.0047, .0018), (.0054, .0032), (.0050, .0400), (.0037, .0445), (.0037, .0505)], (x, y, z), n=12), 'brass', part); mk(lathe([(.0033, 0), (.0032, .0060), (.0022, .0170), (.0006, .0250)], (x, y + .0500, z), n=10), 'copper', part)
def strip5(part, z): mk(box(-.0620, .0875, z, .0600, .0050, .0036), 'bright', part, .0006, 2)
for n in range(6):
    part, z = f'el_row{n + 1}', -.0045 + n * .0112; strip5(part, z)
    for i in range(5): round65(part, -.0844 + i * .0112, .0872, z)
strip5('el_clip', -.0045); [round65('el_clip', -.0844 + i * .0112, .0872, -.0045) for i in range(5)]; strip5('el_strip', -.0045)
def stand(part, op):
    mk(box(0, .6200, -.0150, .0240, .0240, .0140), 'blued', part, .0024, 2)
    for s in SG:
        a = Vector((s * .0130, .6200, -.0220)); d = (Vector((s * .40, .06, -.90)) if op else Vector((s * .03, -1, -.05))).normalized(); l = .2900
        mk(cyl(a + d * l * .48, d, .0056, l * .96, 18), 'blued', part, .0006); mk(cyl(a + d * l * .70, d, .0042, l * .56, 16), 'blued', part); mk(cyl(a + d * l, d, .0100, .0070, 20), 'blued', part, .0016, 2)
stand('el_fold', False); stand('el_open', True)

G = [('fa_body', 'fa_sight30', 'fa_sight60', 'fa_sight100', 'fa_lever', 'fa_head'), ('jt_body', 'jt_knob', 'jt_trig'), ('el_body', 'el_bolt', 'el_handle', 'el_trig', 'el_arm', 'el_fold', 'el_row1', 'el_row2', 'el_row3', 'el_row4', 'el_row5', 'el_row6')]
if '--view' in sys.argv:  # quick pictures from the side, above and behind
    D = sys.argv[sys.argv.index('--view') + 1]; only = sys.argv[sys.argv.index('--only') + 1].split(',') if '--only' in sys.argv else None; mats = []
    for k, m in M.items(): q = bpy.data.materials.new(k); q.use_nodes = True; b = q.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = (*(np.array(m[0]) * 2.2).clip(0, 1), 1); b.inputs['Roughness'].default_value = .5; mats.append(q)
    obs = {}
    for k, ms in parts.items():
        for e in ms: mid = e.attributes['mid'].data[0].value; e.materials.clear(); e.materials.append(mats[mid]); o = bpy.data.objects.new(k, e); sc.collection.objects.link(o); obs.setdefault(k, []).append(o)
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.75, .8, .9, 1); w.node_tree.nodes['Background'].inputs[1].default_value = .9; L = bpy.data.lights.new('l', 'SUN'); L.energy = 4; lo = bpy.data.objects.new('l', L); lo.rotation_euler = (.7, -.5, .3); sc.collection.objects.link(lo); c = bpy.data.cameras.new('c'); cam = bpy.data.objects.new('c', c); sc.collection.objects.link(cam); sc.camera = cam; sc.cycles.samples = 12; sc.render.film_transparent = False; sc.view_settings.view_transform = 'Standard'
    HIDE = ('_open', '_shot', '_clip', '_strip', 'sight30', 'sight100', 'button')
    for g in G:
        pre = g[0][:3]
        if only and pre[:2] not in only: continue
        P_ = [np.array(o.bound_box) for k, l in obs.items() if k[:3] == pre and not k.endswith(HIDE) for o in l]; P_ = np.concatenate(P_); a, b = P_.min(0), P_.max(0); mid = Vector((a + b) / 2)
        for k, l in obs.items():
            for o in l: o.hide_render = k[:3] != pre or k.endswith(HIDE)
        for n, d, up, or_ in (('l', (-1, 0, 0), 1, 1), ('r', (1, 0, 0), 1, 1), ('q', (-.75, -.75, .55), 1, 0), ('t', (0, -.001, 1), 1, 1)):
            d = Vector(d).normalized(); c.type = 'ORTHO'; c.ortho_scale = (b[1] - a[1]) * (1.05 if or_ else .95); cam.location = mid + d * 3; cam.rotation_euler = d.to_track_quat('Z', 'Y').to_euler(); sc.render.resolution_x = 1400 if n != 't' else 500; sc.render.resolution_y = 520 if n != 't' else 1400; sc.render.filepath = f'{D}/{pre}{n}.png'; bpy.ops.render.render(write_still=True)
elif '--geo' not in sys.argv:
    assemble(); atlas(list(objs), RES, 'ex', lambda k: next((g for g in G if k in g), (k,)))
    prims = [dict(name=k, mat='ex', **arrays(o)) for k, o in objs.items()]; [p.update(attrs=glbio.compact(p['attrs'])) for p in prims]; glbio.write(f'{OUT}/ex.glb', prims); print({p['name']: len(p['index']) for p in prims}, os.path.getsize(f'{OUT}/ex.glb'))
