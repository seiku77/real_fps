"""Jacket sleeve: cloth simulation of a long tube pushed up along a forearm, so the folds are real ones.
usage: sleeve.py <out.npz> [bend goal phase]   local frame: z from wrist to elbow, metres"""
import sys, numpy as np, bpy, time
from mathutils import Vector
OUT = sys.argv[1]; NT, NZ = 60, 84; L0, L1, Z0 = .54, .335, .030; BEND, GOAL, PH = (float(x) for x in (sys.argv[2:5] or ('2', '.025', '0'))); r = np.random.default_rng(4)
bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene; sc.gravity = (0, -5, 0)
R = lambda t: .0435 + .0135 * np.clip(t / .55, 0, 1) ** .9 + .003 * np.clip((t - .55) / .45, 0, 1)
t = np.linspace(0, 1, NZ); a = np.arange(NT) / NT * 2 * np.pi; T, A = np.meshgrid(t, a, indexing='ij')
def tube(L, k=0): q = R(T) + k * (.0024 * np.sin(A * 2 + T * 26 + PH) + .0020 * np.sin(A * 3 - T * 37 + 1 + PH) + r.normal(size=T.shape) * .0003); return np.stack([np.cos(A) * q, np.sin(A) * q, Z0 + T * L], -1).reshape(-1, 3)
F = [(j * NT + i, j * NT + (i + 1) % NT, (j + 1) * NT + (i + 1) % NT, (j + 1) * NT + i) for j in range(NZ - 1) for i in range(NT)]
me = bpy.data.meshes.new('s'); P0 = tube(L0, 1); me.from_pydata(P0.tolist(), [], F); ob = bpy.data.objects.new('s', me); sc.collection.objects.link(ob); bpy.context.view_layer.objects.active = ob
g = ob.vertex_groups.new(name='pin'); g.add([*range(NT * NZ)], GOAL, 'REPLACE'); g.add([*range(NT * 2), *range(NT * (NZ - 2), NT * NZ)], 1, 'REPLACE')
ob.shape_key_add(name='Basis'); k = ob.shape_key_add(name='push'); P1 = tube(L1, 0); P1 = np.where(T.reshape(-1, 1) > .5, P1 + np.array([.004, -.006, 0]), P1); [setattr(k.data[i], 'co', p) for i, p in enumerate(P1.tolist())]
FR = 46; k.value = 0; k.keyframe_insert('value', frame=1); k.value = 1; k.keyframe_insert('value', frame=34)
# forearm inside
b = []; n = 24
for z in np.linspace(-.02, .42, 20): rr = .0290 + .0165 * np.clip(z / .20, 0, 1) ** .8; b += [(np.cos(x) * rr * 1.05, np.sin(x) * rr * .95, z) for x in np.arange(n) / n * 2 * np.pi]
bm = bpy.data.meshes.new('arm'); bm.from_pydata(b, [], [(j * n + i, j * n + (i + 1) % n, (j + 1) * n + (i + 1) % n, (j + 1) * n + i) for j in range(19) for i in range(n)]); arm = bpy.data.objects.new('arm', bm); sc.collection.objects.link(arm); arm.modifiers.new('c', 'COLLISION'); arm.collision.thickness_outer = .002; arm.collision.cloth_friction = 3
m = ob.modifiers.new('cloth', 'CLOTH'); c = m.settings; c.quality = 6; c.mass = .28; c.tension_stiffness = c.compression_stiffness = 22; c.shear_stiffness = 9; c.bending_stiffness = BEND; c.tension_damping = c.compression_damping = 6; c.shear_damping = 5; c.bending_damping = .5; c.air_damping = 2; c.vertex_group_mass = 'pin'; c.pin_stiffness = 1
m.collision_settings.distance_min = .002; m.collision_settings.use_self_collision = False; m.collision_settings.self_distance_min = .0018; m.collision_settings.collision_quality = 2; m.point_cache.frame_end = FR
t0 = time.time()
for f in range(1, FR + 1): sc.frame_set(f)
dg = bpy.context.evaluated_depsgraph_get(); ev = ob.evaluated_get(dg).to_mesh(); P = np.empty(len(ev.vertices) * 3, np.float32); ev.vertices.foreach_get('co', P); P = P.reshape(NZ, NT, 3)
print('sim', round(time.time() - t0, 1), 's  z', P[..., 2].min(), P[..., 2].max(), 'r', np.hypot(P[..., 0], P[..., 1]).min(), np.hypot(P[..., 0], P[..., 1]).max(), 'edge max', np.linalg.norm(np.roll(P, 1, 1) - P, axis=-1).max())
# Catmull-Rom x2 around and along, then a light smooth
def up(P, ax):
    g = lambda k: np.roll(P, -k, 1) if ax else P[np.clip(np.arange(len(P)) + k, 0, len(P) - 1)]
    M = (-g(-1) + 9 * g(0) + 9 * g(1) - g(2)) / 16; o = np.stack([P, M], ax + 1); o = o.reshape((P.shape[0], -1, 3) if ax else (-1, P.shape[1], 3)); return o if ax else o[:-1]
P = up(P, 0); NZ, NT = P.shape[:2]; T = np.repeat(np.linspace(0, 1, NZ)[:, None], NT, 1)
for _ in range(1): Q = (np.roll(P, 1, 1) + np.roll(P, -1, 1)) * .25 + P * .5; Q[1:-1] = Q[1:-1] * .5 + (Q[2:] + Q[:-2]) * .25; P = P * .35 + Q * .65
# concavity from the smoothed surface: dark in the folds
S = P.copy()
for _ in range(40): S = S * .4 + (np.roll(S, 1, 1) + np.roll(S, -1, 1)) * .15 + np.concatenate([S[:1], S[:-1]]) * .15 + np.concatenate([S[1:], S[-1:]]) * .15
cav = np.hypot(P[..., 0], P[..., 1]) - np.hypot(S[..., 0], S[..., 1])
np.savez(OUT, P=P, cav=cav.astype(np.float32), T=T, L=L0)
