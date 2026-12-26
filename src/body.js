// VR, in the yard: the player's own body. Legs that walk under him, a chest rig that holds as many magazines and grenades as are left,
// the other weapon in its holster or on the back, and elbows that bend where his real ones must be.
import * as THREE from 'three';
import { FREE_ARM, armOf } from './weapons.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion(), { clamp, lerp } = THREE.MathUtils, wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), damp = (k, dt) => 1 - Math.exp(-k * dt);
const v1 = V(), v2 = V(), v3 = V(), v4 = V(), q1 = Q(), q2 = Q(), eu = new THREE.Euler(), FWD = V(0, 0, 1), UP = V(0, 1, 0), NO = Q();
const FORE = .262, BEND = 1.05, STAND = 1.665; // wrist to elbow; how far a forearm may turn away from the pose of its hand; eye height of the model
const MAGS = [[.066, .222, .10], [0, .230, 0], [-.066, .222, -.10]], NADES = [[-.158, 1.300, .172], [-.225, 1.080, .130], [.107, 1.050, .190]], HIP = V(-.241, .925, .020); // model space, +x: his left

/** The forearm turns about the wrist while the hand keeps its hold, and ends at the elbow where the arm of the body takes over */
function bendable(set, s, k) {
  const { wr, e } = armOf(s, k), U = set.userData.bend = { uBq: { value: new THREE.Vector4(0, 0, 0, 1) }, uBw: { value: wr }, uBe: { value: e }, uBl: { value: 9 } };
  for (const m of set.children) for (const mat of [m.material, m.userData.alt?.[1]]) {
    if (!mat || mat.userData.bend) continue; mat.userData.bend = U; const f = mat.onBeforeCompile, key = mat.customProgramCacheKey();
    mat.onBeforeCompile = (sh, r) => {
      f(sh, r); Object.assign(sh.uniforms, U); const put = (a, b) => { if (!sh.vertexShader.includes(a)) throw new Error('arm patch target missing: ' + a); sh.vertexShader = sh.vertexShader.replace(a, b); };
      sh.vertexShader = 'uniform vec4 uBq; uniform vec3 uBw, uBe; varying float vAlong; vec3 bq(vec4 q, vec3 v){ return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v); }\n' + sh.vertexShader;
      put('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n vAlong=dot(position-uBw,uBe); vec4 bQ=normalize(mix(vec4(0.,0.,0.,1.),uBq,smoothstep(-.018,.050,vAlong))); objectNormal=bq(bQ,objectNormal);\n#ifdef USE_TANGENT\n objectTangent=bq(bQ,objectTangent);\n#endif');
      put('#include <begin_vertex>', '#include <begin_vertex>\n transformed=bq(bQ,transformed-uBw)+uBw;');
      sh.fragmentShader = 'uniform float uBl; varying float vAlong;\n' + sh.fragmentShader.replace('void main() {', 'void main() {\n if(vAlong>uBl) discard;');
    };
    mat.customProgramCacheKey = () => key + '|arm'; mat.needsUpdate = true;
  }
  return U;
}

export class Body {
  constructor(vr) {
    this.vr = vr; const g = this.g = vr.g, F = g.factory, A = g.arms, fine = F.fine; F.fine = true; const s = this.s = F.make(new THREE.Color(1, 1, 1)); F.fine = fine; s.gun.removeFromParent(); s.root.rotation.order = 'YXZ'; this.yaw = 0; this.top = STAND; this.sink = V(); this.off = { L: V(), R: V() }; this.el = { L: V(), R: V() }; this.wr = { L: V(), R: V() }; this.base = { L: s.bones.uarmL.position.clone(), R: s.bones.uarmR.position.clone() };
    // what the eye would be inside of, and the hands that are drawn finer elsewhere: only their shadow remains
    const names = F.meta.bones.map(b => b[0]), R = s.rest; for (const m of s.meshes) {
      const o = m.geometry, P = o.attributes.position, S = o.attributes.skinIndex, W = o.attributes.skinWeight, n = P.count, hide = new Uint8Array(n); for (let i = 0; i < n; i++) {
        let b = 0, w = 0; for (let k = 0; k < 4; k++) if (W.getComponent(i, k) > w) { w = W.getComponent(i, k); b = S.getComponent(i, k); } const part = names[b], f = part.slice(0, 4), d = part.at(-1); v1.fromBufferAttribute(P, i);
        if (part === 'head' || f === 'hand' || v1.y > 1.545) hide[i] = 1; else if (f === 'farm') { v2.subVectors(R['hand' + d], R[part]); hide[i] = v2.dot(v3.subVectors(v1, R[part])) / v2.length() > .085 ? 1 : 0; } else if (m.part === 'hard' && (v1.x > .15 && v1.x < .17 && v1.y > 1.27 || v1.y > 1.24 && v1.z > .185 || v1.x < -.22 && v1.y > .87)) hide[i] = 1; // the aerial in front of his eye, and what is real here: magazines, side arm
      }
      const I = o.index.array, a = [], b = []; for (let i = 0; i < I.length; i += 3) (hide[I[i]] || hide[I[i + 1]] || hide[I[i + 2]] ? b : a).push(I[i], I[i + 1], I[i + 2]); const c = new THREE.BufferGeometry(); for (const k in o.attributes) c.setAttribute(k, o.attributes[k]); c.setIndex(a.concat(b)); c.setDrawRange(0, a.length); m.geometry = c; m.visible = a.length > 0;
      m.onBeforeShadow = () => c.setDrawRange(0, Infinity); m.onAfterShadow = () => c.setDrawRange(0, a.length);
    }
    this.arm = {}; for (const [k, set] of Object.entries(A.sets)) for (const d in set) bendable(set[d], d, k); this.kit = new THREE.Group(); s.bones.spine.add(this.kit); this.kit.position.copy(R.spine).negate(); this.mags = MAGS.map(() => this.add(new THREE.Mesh())); this.bombs = NADES.map(([x, y, z], i) => { const m = this.add(new THREE.Mesh(A.geo.grenade, A.gunMat(s.amb))); m.position.set(x, y, z); m.rotation.set(.1, i, .12 * Math.sign(x)); return m; });
    { const cap = new THREE.Mesh(new THREE.CircleGeometry(.098, 20).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x050605 })); cap.position.set(0, 1.478, .012).sub(R.chest); cap.frustumCulled = false; s.bones.chest.add(cap); } // nobody looks down his own collar
    { const c = s.meshes.find(m => m.part === 'cloth').material, t = A.sets.rifle.L.children.map(m => [m.material, m.userData.alt?.[1]]).flat().find(m => m?.map && m.map === g.fineSleeve), q = t.map.clone(); q.wrapS = q.wrapT = THREE.RepeatWrapping; q.repeat.setScalar(5.5); q.needsUpdate = true; c.map = q; } // the same cloth as the sleeves
    s.root.visible = false; g.gfx.scene.add(s.root);
  }
  add(m) { m.castShadow = m.receiveShadow = true; m.frustumCulled = false; this.kit.add(m); return m; }
  get on() { return this.s.root.visible; }
  /** straight arms again, as the flat screen and the other places know them */
  hide() { this.s.root.visible = false; for (const set of Object.values(this.g.arms.sets)) for (const d in set) { const U = set[d].userData.bend; U.uBq.value.set(0, 0, 0, 1); U.uBl.value = 9; } const o = this.g.arms.other; if (this.slung) { this.slung.g.visible = this.slung === this.g.arms.cur; this.slung = null; } }

  // ---------------------------------------------------------------- the pouches
  /** as many magazines as could still be filled, seen from above in the order they are taken */
  pack(A) {
    const w = A.cur, d = w.d, src = d.load === 'mag' && !d.gone && !d.dump ? w.mag : null, n = !src ? 0 : Math.min(3, Math.ceil(w.reserve / d.cap)), key = src && src.geometry; if (key !== this.key) { this.key = key; if (src) { const g = src.geometry; g.boundingBox || g.computeBoundingBox(); const c = g.boundingBox.getCenter(V()), h = g.boundingBox.max.y - g.boundingBox.min.y; this.mags.forEach((m, i) => { m.geometry = g; m.material = this.matOf(g); const [x, z, a] = MAGS[i]; m.quaternion.setFromEuler(eu.set(0, a, Math.PI, 'YXZ')); m.position.set(x, 1.335 - h * .5, z).sub(c.clone().applyQuaternion(m.quaternion)); }); } }
    this.mags.forEach((m, i) => { m.visible = i < n; }); this.bombs.forEach((m, i) => { m.visible = i < A.nades; });
  }
  matOf(g) { return (this.gm ??= {})[g.userData.set] ??= this.g.arms.gunMat(this.s.amb, false, g.userData.set); }
  /** the weapon that is not in use: a side arm at the right hip, a long one across the back */
  sling(A) {
    const o = A.other; if (this.slung && this.slung !== o && this.slung !== A.cur) this.slung.g.visible = false; this.slung = null; if (!o || o === A.cur) return; this.slung = o; const b = this.s.bones[o.d.long ? 'chest' : 'hips'], R = this.s.rest[o.d.long ? 'chest' : 'hips']; o.g.visible = true;
    if (o.d.long) { q1.setFromEuler(eu.set(-1.25, -Math.PI / 2, 0, 'YXZ')); v1.set(.02, 1.27, -.215); } else { q1.setFromEuler(eu.set(-Math.PI / 2 + .10, Math.PI, 0, 'YXZ')); v1.copy(HIP); }
    b.updateWorldMatrix(true, false); b.getWorldQuaternion(q2); o.g.quaternion.copy(q2).multiply(q1); v2.copy(o.d.R.p).multiplyScalar(o.d.long ? 0 : 1).applyQuaternion(q1); o.g.position.copy(v1).sub(R).sub(v2).multiplyScalar(this.k).applyQuaternion(q2).add(v3.setFromMatrixPosition(b.matrixWorld));
  }
  /** a hand at the pouches */
  pouch(p) { return this.on && this.mags.some(m => m.visible && p.distanceTo(v1.set(0, .02, 0).add(m.getWorldPosition(v2))) < .5 && p.distanceTo(this.s.bones.chest.localToWorld(v1.set(0, 1.24, .22).sub(this.s.rest.chest))) < .20); }
  /** where the right hand would find the weapon that is put away */
  reach(p) { const o = this.slung; if (!o || !this.on) return false; if (o.d.long) { const h = this.vr.head; v1.copy(p).sub(h.p).applyQuaternion(q1.setFromAxisAngle(UP, -this.yaw)); return v1.y > -.22 && v1.z < -.02 && v1.x < .05 && v1.length() < .45; } return p.distanceTo(v1.copy(o.d.R.p).applyQuaternion(o.g.quaternion).add(o.g.position)) < .15; }

  // ---------------------------------------------------------------- every frame, after the hands have been placed
  update(dt) {
    const vr = this.vr, g = this.g, P = g.player, s = this.s, A = g.arms, H = vr.head, L = vr.h.left, Rr = vr.h.right; s.root.visible = true; dt = Math.min(dt, .05); const sh = g.look.tier > 0; if (sh !== this.sh) { this.sh = sh; for (const m of s.meshes) m.castShadow = sh; } // a late headset loses the shadow first
    // --- how tall he is, how low he is now, which way he faces
    const eye = H.p.y - P.pos.y; if (eye > this.top) this.top += (Math.min(eye, 1.95) - this.top) * damp(3, dt); else if (!vr.crouch && eye > this.top - .06) this.top += (eye - this.top) * damp(.4, dt); const k = this.k = clamp(this.top / STAND, .86, 1.16); s.root.scale.setScalar(k);
    const e = eu.setFromQuaternion(H.q, 'YXZ'), nod = e.x; let to = e.y + Math.PI; const far = L.ok && Rr.ok ? v1.addVectors(L.grip.p, Rr.grip.p).multiplyScalar(.5).sub(H.p).setY(0).length() : 0; if (far > .18) to += clamp(wrap(Math.atan2(v1.x, v1.z) - to), -.7, .7) * .45; if (vr.two) to -= .15; // a right-handed shooter stands with his left side forward
    if (!this.seen) { this.seen = true; this.yaw = to; if (s.mo) s.mo.fresh = true; } const dy = wrap(to - this.yaw), was = this.yaw; this.yaw = wrap(this.yaw + dy * damp(P.speed > .4 ? 7 : Math.abs(dy) > .3 ? 4.5 : 1.2, dt)); s.turn = clamp(wrap(this.yaw - was) / Math.max(dt, .004), -2, 2);
    // --- neck: below and behind the eyes. The hips stay over the feet when he bends forward
    const neck = v4.set(0, -.055, .105).applyQuaternion(H.q).add(H.p); const lean = clamp(-nod, 0, 1.2); q1.setFromAxisAngle(UP, this.yaw); neck.add(v1.set(0, -.095 - .06 * lean, -.055 - .10 * lean).multiplyScalar(k).applyQuaternion(q1));
    const low = clamp((this.top - eye) / .62, 0, 1); s.crouch = low > .16 ? (low - .16) / .84 : 0; s.root.position.copy(v1.set(0, 0, -.035 - .10 * lean - .10 * low).applyQuaternion(q1).add(neck)).setY(P.pos.y); s.root.rotation.set(0, this.yaw, 0);
    s.speed = P.speed > .08 ? P.speed : 0; s.run = P.sprint ? 1 : 0; s.aim = 0; s.pitch = 0; if (s.speed) { const c = Math.cos(this.yaw), n = Math.sin(this.yaw), x = P.vel.x / P.speed, z = P.vel.z / P.speed; s.dir.lerp(v1.set(x * c - z * n, 0, x * n + z * c), damp(12, dt)); } s.breath += dt; s.mo.pose(s, dt);
    // --- the back is bent and the hips are moved until the neck is where the head is
    const W = s.W, B = s.bones, tw = wrap((vr.two ? -.20 : 0) - s.mo.cyaw); for (const [b, a] of [['spine', .5], ['chest', 1]]) { W[b].premultiply(q2.setFromEuler(eu.set(lean * .16 + low * .22, tw * a, 0))); s.setLocal(b); } const want = v1.copy(neck).sub(s.root.position).applyQuaternion(q1.invert()).divideScalar(k), have = s.jp('neck', V()); want.sub(have); const hip = B.hips.position; want.y = clamp(want.y, -.62, .10); want.x = clamp(want.x, -.25, .25); want.z = clamp(want.z, -.3, .3); hip.add(want); s.hipP.copy(hip);
    for (const f of 'LR') { const F = s.mo.f[f], sg = f === 'L' ? 1 : -1; s.limb('thigh' + f, 'shin' + f, s.L.thigh, s.L.shin, v2.set(F.mx, F.my, F.mz), v3.set(sg * (.18 + low * .5), 0, 1), 'foot' + f, FWD); s.setLocal('foot' + f); }
    W.neck.copy(W.chest); s.setLocal('neck'); q1.setFromAxisAngle(UP, -this.yaw); W.head.copy(q1).multiply(H.q).multiply(q2.setFromAxisAngle(UP, Math.PI)); s.setLocal('head');
    // --- arms
    for (const d of 'LR') this.reachOut(d, A, dt); g.level.sampleAmb(v1.copy(P.pos).setY(P.pos.y + 1.1), s.amb.value); this.pack(A); s.root.updateMatrixWorld(true); this.sling(A);
  }
  /** shoulder and wrist are known: finds the elbow, turns the forearm of the hand model there, and lays the upper arm between */
  reachOut(d, A, dt) {
    const s = this.s, B = s.bones, W = s.W, sg = d === 'L' ? 1 : -1, h = A.hand[d], U = h.userData.bend, k = this.k, ok = h.visible, iy = q1.setFromAxisAngle(UP, -this.yaw).clone(), l = FORE / k; W['clav' + d].copy(W.chest); s.setLocal('clav' + d); B['uarm' + d].position.copy(this.base[d]);
    const toM = (p, o) => o.copy(p).sub(s.root.position).applyQuaternion(iy).divideScalar(k), S = s.jp('uarm' + d, V()), w = ok ? toM(v1.copy(U.uBw.value).applyQuaternion(h.quaternion).add(h.position), V()) : V(sg * .24, .92, .10); this.wr[d].copy(w);
    // circle of possible elbows: the lowest point, a little outward
    const D = V().subVectors(w, S), n = clamp(D.length(), .08, 9), a = clamp((s.L.uarm ** 2 + n * n - l * l) / (2 * s.L.uarm * n), -1, 1), dir = D.divideScalar(n), pole = V(sg * .55, -1, -.35); pole.addScaledVector(dir, -pole.dot(dir)).normalize(); const E = V().copy(S).addScaledVector(dir, s.L.uarm * a).addScaledVector(pole, s.L.uarm * Math.sqrt(1 - a * a));
    if (ok) { // as seen from the hand, limited to what a wrist can do
      const f = v2.subVectors(E, w).normalize().applyQuaternion(q2.copy(iy).invert()).applyQuaternion(q2.copy(h.quaternion).invert()), q = this.q ??= { L: Q(), R: Q() }, t = Q().setFromUnitVectors(U.uBe.value, f), g = 2 * Math.acos(clamp(Math.abs(t.w), 0, 1)); if (g > BEND) t.slerpQuaternions(NO, t.clone(), BEND / g); if (this.last?.[d] !== h) q[d].copy(t); (this.last ??= {})[d] = h; q[d].slerp(t, damp(18, dt)); U.uBq.value.copy(q[d]); U.uBl.value = FORE + .012; E.copy(v2.copy(U.uBe.value).applyQuaternion(q[d]).applyQuaternion(h.quaternion).applyQuaternion(iy)).multiplyScalar(l).add(w);
    }
    // the shoulder gives a little when the arm is too short or too long for that
    const u = V().subVectors(E, S), m = u.length() || 1e-4, give = v3.copy(u).multiplyScalar((m - s.L.uarm) / m).clampLength(0, .16); B['uarm' + d].position.add(v2.copy(give).applyQuaternion(q2.copy(W['clav' + d]).invert())); S.add(give); const tip = v2.subVectors(w, E).setLength(s.L.farm).add(E).clone(), ax = v1.subVectors(tip, S).normalize(), side = V().subVectors(E, S); side.addScaledVector(ax, -side.dot(ax)); if (side.lengthSq() < 1e-5) side.copy(pole); s.limb('uarm' + d, 'farm' + d, s.L.uarm, s.L.farm, tip, side, 'hand' + d, v3.set(0, 0, -1)); B['farm' + d].position.copy(E).sub(S).applyQuaternion(q2.copy(W['uarm' + d]).invert()); /* what is still missing the sleeve gives */ W['hand' + d].copy(W['farm' + d]); s.setLocal('hand' + d); this.el[d].copy(E);
  }
  /** a point fixed to the straight forearm of a hand model, after bending */
  bend(h, p, q) { const U = h.userData.bend; if (!U || U.uBl.value > 1) return; q1.copy(U.uBq.value); p.sub(U.uBw.value).applyQuaternion(q1).add(U.uBw.value); q?.premultiply(q1); }
}
