// Soldier rig: every bone has identity rest rotation, so poses are built directly from world directions.
import * as THREE from 'three';
import { patchDyn, ambUniform } from './gfx.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion();
const m1 = new THREE.Matrix4(), m2 = new THREE.Matrix4(), a1 = V(), a2 = V(), a3 = V(), a4 = V(), a5 = V(), q1 = Q(), q2 = Q(), q3 = Q(), UP = V(0, 1, 0);
const basis = (m, d, p) => { a4.copy(p).addScaledVector(d, -p.dot(d)); if (a4.lengthSq() < 1e-8) a4.set(d.y, d.z, d.x).addScaledVector(d, -(d.y * d.x + d.z * d.y + d.x * d.z)); a4.normalize(); a5.crossVectors(d, a4); return m.makeBasis(d, a4, a5); };
/** rotation taking (dir0,pole0) to (dir,pole) */
const align = (out, d0, p0, d, p) => { basis(m1, d0, p0).transpose(); basis(m2, d, p).multiply(m1); return out.setFromRotationMatrix(m2); };
export const GUN = { // grasp frames on the carbine / pistol, gun space (-z forward)
  R: frame([-1, 0, 0], [0, .95, -.32], [0, -.100, .068], 1), L: frame([-.35, .90, .10], [-.60, -.10, -.80], [0, -.004, -.245], -1),
};
export function frame(n, u, p, s) { const N = V(...n).normalize(), U = V(...u); U.addScaledVector(N, -U.dot(N)).normalize(); const Z = V().crossVectors(N, U); return { p: V(...p), q: Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(N, U, Z)) }; }

export class SoldierFactory {
  constructor(glb, meta, tex, gunGeo, gunMat) { this.glb = glb; this.meta = meta; this.tex = tex; this.gunGeo = gunGeo; this.gunMat = gunMat; const e = m => { const R = m.R; return { o: V(...m.o), q: Q().setFromRotationMatrix(new THREE.Matrix4().set(R[0][0], R[0][1], R[0][2], 0, R[1][0], R[1][1], R[1][2], 0, R[2][0], R[2][1], R[2][2], 0, 0, 0, 0, 1)).invert() }; }; this.hand = { R: e(meta.handR), L: e(meta.handL) }; }
  make(tint) { return new Soldier(this, tint); }
}
const DEF = { cloth: (t) => ({ map: t.clothC, normalMap: t.clothN, roughness: .92 }), gear: (t) => ({ map: t.fab.map, normalMap: t.fab.normalMap, roughness: .92 }), hard: () => ({ roughness: .55 }), boot: (t) => ({ map: t.bootC, normalMap: t.bootN, roughness: .82 }), glove: (t) => ({ map: t.glove.map, normalMap: t.glove.normalMap, roughnessMap: t.glove.roughnessMap, roughness: 1 }), sleeve: (t) => ({ map: t.slC, normalMap: t.slN, roughness: .93 }), lens: () => ({ roughness: .06, metalness: .4 }) };
export function soldierMat(n, tex, amb, tint, skin) { const m = new THREE.MeshStandardMaterial(DEF[n](tex)); if (n === 'cloth' && tint) m.color.copy(tint); if (n === 'gear') m.color.setRGB(1.5, 1.5, 1.5); if (n === 'glove') m.color.setRGB(2.5, 2.35, 2.05); if (!skin) m.normalScale.setScalar(n === 'glove' ? .8 : n === 'sleeve' ? .9 : .6); return patchDyn(m, { amb, ao: true, view: !skin }); }

export class Soldier {
  constructor(F, tint) {
    this.F = F; this.root = new THREE.Group(); this.amb = ambUniform(); this.bones = {}; const names = F.meta.bones, list = []; const head = {}; names.forEach(([n, h]) => head[n] = V(...h)); this.rest = head;
    const parent = { spine: 'hips', chest: 'spine', neck: 'chest', head: 'neck' }; for (const s of 'LR') Object.assign(parent, { ['clav' + s]: 'chest', ['uarm' + s]: 'clav' + s, ['farm' + s]: 'uarm' + s, ['hand' + s]: 'farm' + s, ['thigh' + s]: 'hips', ['shin' + s]: 'thigh' + s, ['foot' + s]: 'shin' + s }); this.parent = parent;
    for (const [n] of names) { const b = new THREE.Bone(); b.name = n; b.position.copy(head[n]); if (parent[n]) { b.position.sub(head[parent[n]]); this.bones[parent[n]].add(b); } else this.root.add(b); this.bones[n] = b; list.push(b); }
    this.root.updateMatrixWorld(true); this.skel = new THREE.Skeleton(list); this.meshes = [];
    F.glb.scene.traverse(o => { if (!o.isSkinnedMesh) return; const m = new THREE.SkinnedMesh(o.geometry, soldierMat(o.material.name, F.tex, this.amb, tint, true)); m.bind(this.skel, new THREE.Matrix4()); m.frustumCulled = false; m.castShadow = m.receiveShadow = true; this.root.add(m); this.meshes.push(m); });
    this.gun = new THREE.Mesh(F.gunGeo, F.gunMat(this.amb)); this.gun.castShadow = true; this.gun.frustumCulled = false; this.root.add(this.gun);
    const L = (a, b) => head[a].distanceTo(head[b]); this.L = { uarm: L('uarmL', 'farmL'), farm: L('farmL', 'handL'), thigh: L('thighL', 'shinL'), shin: L('shinL', 'footL') }; this.W = {}; for (const [n] of names) this.W[n] = Q();
    this.phase = Math.random(); this.speed = 0; this.crouch = 0; this.aim = 0; this.run = 0; this.pitch = 0; this.dir = V(0, 0, 1); this.kick = 0; this.flinch = V(); this.breath = Math.random() * 6; this.reload = 0; this.turn = 0; this.gp = V(); this.gq = Q(); this.dead = false; this.hipP = V();
  }
  setLocal(n) { const b = this.bones[n], p = this.parent[n]; b.quaternion.copy(p ? q3.copy(this.W[p]).invert().multiply(this.W[n]) : this.W[n]); }
  /** model-space joint position from already-solved parents */
  jp(n, out) { const p = this.parent[n]; if (!p) return out.copy(this.bones[n].position); const o = this.jp(p, V()); return out.copy(this.bones[n].position).applyQuaternion(this.W[p]).add(o); }
  limb(a, b, l1, l2, target, pole, end, a0) {
    const A = this.jp(a, V()), d = V().subVectors(target, A); let D = d.length(); const mx = (l1 + l2) * .998; if (D > mx) { D = mx; } d.normalize(); const c = THREE.MathUtils.clamp((l1 * l1 + D * D - l2 * l2) / (2 * l1 * D), -1, 1), s = Math.sqrt(1 - c * c); const p = V().copy(pole).addScaledVector(d, -pole.dot(d)).normalize(); const mid = V().copy(A).addScaledVector(d, l1 * c).addScaledVector(p, l1 * s), e = V().copy(A).addScaledVector(d, D);
    const r = this.rest, d0 = a1.subVectors(r[b], r[a]).normalize(), dir = a2.subVectors(mid, A).normalize(); align(this.W[a], d0, a0, dir, p); const d1 = a1.subVectors(r[end], r[b]).normalize(), dr = a2.subVectors(e, mid).normalize(); align(this.W[b], d1, a0, dr, p); this.setLocal(a); this.setLocal(b);
  }
  update(dt) {
    if (this.dead) return this.updateRagdoll(dt);
    const R = this.rest, W = this.W, sp = this.speed, run = this.run, cr = this.crouch, t = this.breath += dt; this.kick *= Math.exp(-dt * 16); this.flinch.multiplyScalar(Math.exp(-dt * 7));
    // --- gait
    const mv = THREE.MathUtils.clamp(sp / 1.1, 0, 1), S = (sp < .1 ? .5 : .62 + sp * .33) * (1 - cr * .28); this.phase = (this.phase + dt * (sp / S + (sp < .3 ? Math.min(1.6, Math.abs(this.turn) * .9) : 0))) % 1; const st = THREE.MathUtils.lerp(.62, .42, THREE.MathUtils.clamp((sp - 1.6) / 2.6, 0, 1)), stepT = Math.max(mv, Math.min(1, Math.abs(this.turn) * .6));
    const bob = Math.sin(this.phase * Math.PI * 4 + .6) * (.012 + .016 * run) * mv, hipY = R.hips.y - .035 - cr * .40 - run * .045 + bob, lean = .10 + run * .20 + cr * .16, blade = -.42 * (1 - run * .75);
    const sway = Math.sin(this.phase * Math.PI * 2) * .022 * mv; this.hipP.set(sway + this.flinch.x * .10, hipY, -.02 - cr * .10 + this.flinch.z * .08); this.bones.hips.position.copy(this.hipP);
    const hipYaw = blade * .55 + Math.sin(this.phase * Math.PI * 2) * .10 * mv; W.hips.setFromEuler(eu.set(lean * .35, hipYaw, sway * 1.2, 'YXZ')); this.setLocal('hips');
    for (const s of ['L', 'R']) {
      const sg = s === 'L' ? 1 : -1, f = (this.phase + (s === 'L' ? 0 : .5)) % 1; let u, lift = 0, pit = 0; if (f < st) { u = .5 - f / st; pit = f < .1 * st ? .25 * (1 - f / (.1 * st)) : f > st * .7 ? -.55 * ((f - st * .7) / (st * .3)) : 0; } else { const k = (f - st) / (1 - st), e = k * k * (3 - 2 * k); u = -.5 + e; lift = Math.sin(k * Math.PI) * (.07 + .20 * run + .02 * sp); pit = -.55 * (1 - k) * (1 - k) - run * .7 * Math.sin(k * Math.PI) + .25 * k; }
      const tr = V(sg * (.11 + cr * .03) + this.dir.x * u * S * st * mv, 0, this.dir.z * u * S * st * mv); tr.z += (1 - mv) * (s === 'L' ? .17 + cr * .14 : -.13 - cr * .20); tr.x += (1 - mv) * sg * .035; const ank = R['foot' + s].y; tr.y = ank + lift * stepT + Math.max(0, -pit) * .10 * mv; const kneel = cr * (1 - mv) * (s === 'R' ? 1 : 0); tr.y += kneel * .07; pit = pit * mv - kneel * .9;
      const fy = (1 - mv) * (s === 'L' ? .10 : -.55); this.limb('thigh' + s, 'shin' + s, this.L.thigh, this.L.shin, tr, V(sg * .16 + Math.sin(fy) * .6, 0, 1), 'foot' + s, FWD); W['foot' + s].setFromEuler(eu.set(-pit, fy * .8, 0, 'YXZ')); this.setLocal('foot' + s);
    }
    // --- torso and head
    const br = Math.sin(t * 1.7) * .012, fl = this.flinch; W.spine.setFromEuler(eu.set(lean * .8 + br - this.pitch * .30 + fl.z * .25, blade * .75, fl.x * .22, 'YXZ')); this.setLocal('spine'); W.chest.setFromEuler(eu.set(lean + br - this.pitch * .55 + fl.z * .4 - this.kick * .03, blade * (1 - .35 * this.aim) - Math.sin(this.phase * Math.PI * 2) * .08 * mv, fl.x * .35, 'YXZ')); this.setLocal('chest');
    const am = this.aim; W.neck.setFromEuler(eu.set(.10 + am * .13 - this.pitch * .7, blade * .35 * (1 - am * .3), am * -.05, 'YXZ')); this.setLocal('neck'); W.head.setFromEuler(eu.set(.02 + am * .07 - this.pitch + fl.z * .3, (1 - am) * Math.sin(t * .37) * .28, am * -.17 + fl.x * .3, 'YXZ')); this.setLocal('head');
    // --- rifle: blend of low-ready, run (port arms) and shouldered
    const sh = this.jp('uarmR', V()), ch = this.jp('neck', V()); const kk = this.kick; gpA.set(ch.x - .072, ch.y + .035 + this.pitch * .03, ch.z + .30 - kk * .035); gqA.setFromEuler(eu.set(this.pitch + kk * .035, Math.PI, 0, 'YXZ'));
    gpB.set(sh.x + .075, sh.y - .155, sh.z + .30); gqB.setFromEuler(eu.set(-.62, Math.PI + .30, .12, 'YXZ')); gpC.set(sh.x + .13, sh.y - .215 + bob * 1.4, sh.z + .235); gqC.setFromEuler(eu.set(.42 + Math.sin(this.phase * 12.56) * .04, Math.PI + 1.0 + Math.sin(this.phase * 6.28) * .10, .25, 'YXZ'));
    gpB.lerp(gpC, run); gqB.slerp(gqC, run); this.gp.copy(gpB).lerp(gpA, am); this.gq.copy(gqB).slerp(gqA, am); const rl = this.reload; if (rl > 0) { const k = Math.sin(Math.min(1, rl) * Math.PI) ** .6; this.gq.multiply(q1.setFromEuler(eu.set(.30 * k, .12 * k, .45 * k, 'YXZ'))); this.gp.y -= .05 * k; }
    this.gun.position.copy(this.gp); this.gun.quaternion.copy(this.gq);
    for (const s of ['L', 'R']) { const sg = s === 'L' ? 1 : -1; W['clav' + s].copy(W.chest).multiply(q1.setFromEuler(eu.set(0, sg * -.12 - (s === 'R' ? .10 * am : 0), s === 'R' ? -.12 * am : 0))); this.setLocal('clav' + s); const g = GUN[s], h = this.F.hand[s]; const gp = tq.copy(g.p); if (s === 'L' && rl > 0) { const k = Math.sin(Math.min(1, rl) * Math.PI) ** .5; gp.lerp(a3.set(.02, -.26 - .14 * Math.sin(rl * 9), -.05), k); } gp.applyQuaternion(this.gq).add(this.gp); const hq = W['hand' + s]; hq.copy(this.gq).multiply(g.q).multiply(h.q); const wr = V().copy(R['hand' + s]).sub(h.o).applyQuaternion(hq).add(gp); this.limb('uarm' + s, 'farm' + s, this.L.uarm, this.L.farm, wr, V(sg * (s === 'R' ? .75 - am * .15 : .45), -1, -.25), 'hand' + s, BACK); this.setLocal('hand' + s); }
  }
  muzzle(out) { return out.set(0, 0, -.52).applyQuaternion(this.gun.quaternion).add(this.gun.position).applyMatrix4(this.root.matrixWorld); }
  // ---------- ragdoll (verlet)
  startRagdoll(level, vel, hitP, impulse) {
    this.dead = true; this.level = level; this.sleep = 0; this.rt = 0; this.root.updateMatrixWorld(true); const g = n => this.bones[n].getWorldPosition(V()); const P = this.P = { hL: g('thighL'), hR: g('thighR'), sL: g('uarmL'), sR: g('uarmR'), hd: g('head').add(V(0, .10, .02)), eL: g('farmL'), eR: g('farmR'), wL: g('handL'), wR: g('handR'), kL: g('shinL'), kR: g('shinR'), fL: g('footL'), fR: g('footR') }; this.O = {}; const dt = 1 / 60;
    for (const k in P) { const v = V().copy(vel).multiplyScalar(dt); const d = P[k].distanceTo(hitP); v.addScaledVector(impulse, dt * Math.exp(-d * d * 7)); v.x += (Math.random() - .5) * .006; v.z += (Math.random() - .5) * .006; this.O[k] = P[k].clone().sub(v); }
    const C = this.C = [], c = (a, b, k = 1, mn = 0) => C.push([a, b, P[a].distanceTo(P[b]), k, mn]); const L = this.L; for (const [a, b] of [['hL', 'hR'], ['sL', 'sR'], ['hL', 'sL'], ['hR', 'sR'], ['hL', 'sR'], ['hR', 'sL'], ['hd', 'sL'], ['hd', 'sR']]) c(a, b); c('hd', 'hL', .15); c('hd', 'hR', .15); for (const s of 'LR') { C.push(['s' + s, 'e' + s, L.uarm, 1, 0], ['e' + s, 'w' + s, L.farm, 1, 0], ['h' + s, 'k' + s, L.thigh, 1, 0], ['k' + s, 'f' + s, L.shin, 1, 0], ['h' + s, 'f' + s, .42, 1, 1], ['s' + s, 'w' + s, .20, 1, 1]); } C.push(['kL', 'kR', .16, 1, 1], ['fL', 'fR', .13, 1, 1], ['wL', 'wR', .10, 1, 1], ['eL', 'hL', .22, 1, 1], ['eR', 'hR', .22, 1, 1]);
    this.rad = { hL: .12, hR: .12, sL: .11, sR: .11, hd: .13, eL: .06, eR: .06, wL: .05, wR: .05, kL: .075, kR: .075, fL: .075, fR: .075 }; this.inv = this.root.matrixWorld.clone().invert(); this.rq = Q().setFromRotationMatrix(this.inv);
    this.pole = { L: { k: V(0, 0, 1).transformDirection(this.root.matrixWorld), e: V(0, 0, -1).transformDirection(this.root.matrixWorld) } }; this.gv = V().copy(vel).multiplyScalar(.6).add(V((Math.random() - .5) * 1.2, 1.1, (Math.random() - .5) * 1.2)); this.gw = V((Math.random() - .5) * 5, (Math.random() - .5) * 5, (Math.random() - .5) * 5); this.gfl = false; this.acc = 0;
  }
  updateRagdoll(dt) {
    if (this.sleep > 1.2) return false; this.acc = Math.min(this.acc + dt, .05); let mv = 0; const lv = this.level;
    while (this.acc >= 1 / 60) {
      this.acc -= 1 / 60; const h = 1 / 60; this.rt += h; mv = 0;
      for (const k in this.P) { const p = this.P[k], o = this.O[k]; a1.subVectors(p, o).multiplyScalar(.988); if (a1.length() > .16) a1.setLength(.16); mv = Math.max(mv, a1.length()); o.copy(p); p.add(a1); p.y -= 9.8 * h * h; }
      for (let it = 0; it < 7; it++) { for (const [a, b, l, k, mn] of this.C) { const A = this.P[a], B = this.P[b]; a1.subVectors(B, A); const d = a1.length() || 1e-4; if (mn && d > l) continue; a1.multiplyScalar((d - l) / d * .5 * k); A.add(a1); B.sub(a1); } }
      for (const k in this.P) { const p = this.P[k], r = this.rad[k], o = this.O[k], fl = lv.floorY(p.x, p.z) + r; if (p.y < fl) { p.y = fl; o.x += (p.x - o.x) * .55; o.z += (p.z - o.z) * .55; o.y = p.y; } cp.point = cpP; if (p.y > fl + .02 || this.rt < 2) { const c = lv.bvh.closestPointToPoint(p, cp, 0, r); if (c && c.distance < r) { a1.subVectors(p, c.point); const d = a1.length(); if (d > 1e-5) { p.addScaledVector(a1.divideScalar(d), r - d); o.lerp(p, .45); } } } }
      if (this.gfl === false && this.gun.parent) { const g = this.gun; this.gw3 ??= g.getWorldPosition(V()); this.gv.y -= 9.8 * h; this.gw3.addScaledVector(this.gv, h); g.quaternion.premultiply(q1.setFromAxisAngle(a1.copy(this.gw).normalize(), this.gw.length() * h)); const fy = lv.floorY(this.gw3.x, this.gw3.z) + .04; if (this.gw3.y < fy) { this.gw3.y = fy; this.gfl = true; g.quaternion.setFromEuler(eu.set(0, Math.random() * 6, 1.45, 'YXZ')); } g.position.copy(this.gw3).applyMatrix4(this.inv); }
    }
    if (mv && mv < .0025) this.sleep += dt; else if (mv) this.sleep = 0; if (this.rt > 7) this.sleep = 9;
    // particles -> bones, in model space
    const l = n => V().copy(this.P[n]).applyMatrix4(this.inv), W = this.W, R = this.rest, hL = l('hL'), hR = l('hR'), sL = l('sL'), sR = l('sR'), hc = V().addVectors(hL, hR).multiplyScalar(.5), sc = V().addVectors(sL, sR).multiplyScalar(.5), up = V().subVectors(sc, hc).normalize(); const X = V(1, 0, 0), up0 = V().addVectors(R.uarmL, R.uarmR).multiplyScalar(.5).sub(V().addVectors(R.thighL, R.thighR).multiplyScalar(.5)).normalize(); align(W.hips, up0, X, up, V().subVectors(hL, hR)); align(W.chest, up0, X, up, V().subVectors(sL, sR)); W.spine.copy(W.hips).slerp(W.chest, .5);
    this.bones.hips.position.copy(hc).sub(V().addVectors(R.thighL, R.thighR).multiplyScalar(.5).sub(R.hips).applyQuaternion(W.hips)); for (const n of ['hips', 'spine', 'chest']) this.setLocal(n); const hd = l('hd'), nk = this.jp('neck', V()), cf = V(0, 0, 1).applyQuaternion(W.chest); align(W.neck, a1.set(0, 1, .12).normalize().clone(), X, V().subVectors(hd, nk).normalize(), V(1, 0, 0).applyQuaternion(W.chest)); this.setLocal('neck'); W.head.copy(W.neck); this.setLocal('head');
    const hf = V(0, 0, 1).applyQuaternion(W.hips); for (const s of ['L', 'R']) { W['clav' + s].copy(W.chest); this.setLocal('clav' + s); const k = l('k' + s), f = l('f' + s), h = s === 'L' ? hL : hR; const bend = V().copy(k).sub(V().addVectors(h, f).multiplyScalar(.5)); if (bend.lengthSq() < .0025) bend.copy(hf); else bend.normalize().addScaledVector(hf, .35); this.limb('thigh' + s, 'shin' + s, this.L.thigh, this.L.shin, f, bend, 'foot' + s, FWD); W['foot' + s].copy(W['shin' + s]); this.setLocal('foot' + s); const e = l('e' + s), w = l('w' + s), a = s === 'L' ? sL : sR; const be = V().copy(e).sub(V().addVectors(a, w).multiplyScalar(.5)); if (be.lengthSq() < .001) be.copy(cf).negate(); this.limb('uarm' + s, 'farm' + s, this.L.uarm, this.L.farm, w, be, 'hand' + s, BACK); W['hand' + s].copy(W['farm' + s]); this.setLocal('hand' + s); }
    return true;
  }
  /** hit volumes in world space: [name, a, b, radius] */
  volumes() { const g = (n, y = 0, z = 0) => this.bones[n].localToWorld(V(0, y, z)); return [['head', g('head', .02, .02), g('head', .15, .03), .115], ['torso', g('hips', .0), g('chest', .02), .165], ['torso', g('chest', .02), g('neck', .02), .175], ...['L', 'R'].flatMap(s => [['limb', g('thigh' + s), g('shin' + s), .088], ['limb', g('shin' + s), g('foot' + s), .068], ['limb', g('uarm' + s), g('farm' + s), .058], ['limb', g('farm' + s), g('hand' + s), .05]])]; }
  dispose() { this.root.removeFromParent(); this.meshes.forEach(m => m.material.dispose()); this.gun.material.dispose(); this.skel.dispose(); }
}
const eu = new THREE.Euler(), FWD = V(0, 0, 1), BACK = V(0, 0, -1), gpA = V(), gpB = V(), gpC = V(), gqA = Q(), gqB = Q(), gqC = Q(), tq = V(), cpP = V(), cp = { point: cpP, distance: 0, faceIndex: 0 };
