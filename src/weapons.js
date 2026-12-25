// Ballistics + first-person weapon handling (flat screen and VR share the same weapon state).
import * as THREE from 'three';
import { G, patchDyn, ambUniform } from './gfx.js';
import { frame, GUN, soldierMat } from './rig.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion(), rnd = (a, b) => a + Math.random() * (b - a), clamp = THREE.MathUtils.clamp, lerp = THREE.MathUtils.lerp, sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const eu = new THREE.Euler(), t1 = V(), t2 = V(), t3 = V(), t4 = V(), q1 = Q(), q2 = Q(), m4 = new THREE.Matrix4();

// ---------------------------------------------------------------- bullets
export class Ballistics {
  constructor(level, fx, audio) { this.level = level; this.fx = fx; this.audio = audio; this.list = fx.bullets = []; this.targets = []; }
  fire(p, dir, speed, dmg, mine, tr, owner) { this.list.push({ p: p.clone(), v: dir.clone().multiplyScalar(speed), dmg, mine, tr, dist: 0, owner, e: 1, pass: false }); }
  update(dt, game) {
    const L = this.list, head = game.player.head; for (let i = L.length - 1; i >= 0; i--) {
      const b = L[i]; let sp = b.v.length(); b.v.multiplyScalar(1 - .00085 * sp * dt); b.v.y -= 9.81 * dt; let left = sp * dt, dead = false; const d = t1.copy(b.v).normalize().clone();
      for (let guard = 0; guard < 4 && left > 1e-4 && !dead; guard++) {
        let h = this.level.ray(b.p, d, left), best = h ? h.distance : left, hit = null; if (b.mine) for (const s of game.enemies) { if (s.dead) continue; const r = s.hitTest(b.p, d, best); if (r) { best = r.t; hit = { s, part: r.part }; } } if (b.mine) for (const s of this.targets) { const r = s.hitTest(b.p, d, best); if (r) { best = r.t; hit = { s, part: r.part, plate: true }; } }
        if (!b.mine && !game.player.dead) { const r = segCapsule(b.p, d, best, t2.copy(game.player.pos).setY(game.player.pos.y + .25), t3.copy(head).setY(head.y - .02), .235); if (r !== null) { best = r; hit = { player: true }; } if (!b.pass) { const k = clamp(t4.subVectors(head, b.p).dot(d), 0, best), n = t4.copy(b.p).addScaledVector(d, k), D = n.distanceTo(head); if (k > 0 && k < best && D < 2.4 && !hit) { b.pass = true; this.audio.play(D < 1.1 ? 'crackby0' : 'whiz*', { pos: n, gain: .9 * (1 - D / 3), ref: 1.6, vary: .15 }); game.player.suppress(1 - D / 2.6); } } }
        b.p.addScaledVector(d, best); b.dist += best; left -= best;
        if (hit?.player) { game.player.damage(b.dmg * b.e, b.v, b.owner); dead = true; } else if (hit?.plate) { hit.s.hit(b.p, d, game, b); this.fx.sparks(b.p, d.clone().negate(), 10); dead = true; } else if (hit) { game.hitEnemy(hit.s, hit.part, b, d); this.fx.blood(b.p, d); dead = true; }
        else if (h) { if (b.mine || b.dist < 70) this.fx.impact(h, d); else this.fx.decal(h.point, h.normal, h.surf, .1); const pen = h.surf === 'wood' ? 1.7 : h.raw === 'rust' ? .10 : 0; dead = true; if (pen && b.e > .3) { t2.copy(h.point).addScaledVector(d, pen); const x = this.level.ray(t2, t3.copy(d).negate(), pen - .004); const th = x ? pen - x.distance : pen; if (x && th < pen - .01 && !this.level.blocked(t2, x.point.clone().addScaledVector(d, .01))) { dead = false; b.e *= h.surf === 'wood' ? .62 : .5; b.v.multiplyScalar(.7); d.x += rnd(-.025, .025); d.y += rnd(-.025, .025); d.z += rnd(-.025, .025); d.normalize(); b.v.copy(d).multiplyScalar(sp * .7); b.p.copy(x.point).addScaledVector(d, .012); left = Math.max(0, left - th); this.fx.puff(x.point, d, 4, [.6, .47, .33], .08, .7, 2, .4); this.fx.chip(x.point, d, 5, [.34, .22, .11], .016); } } }
      } if (dead || b.dist > 320 || b.p.y < -1) L.splice(i, 1);
    }
  }
}
/** distance along ray to a capsule, or null */
export function segCapsule(o, d, max, a, b, r) { const ba = c1.subVectors(b, a), oa = c2.subVectors(o, a), bb = ba.dot(ba), bd = ba.dot(d), bo = ba.dot(oa), rd = d.dot(oa), oo = oa.dot(oa); let A = bb - bd * bd, B = bb * rd - bo * bd, C = bb * oo - bo * bo - r * r * bb, h = B * B - A * C; if (h >= 0) { const t = (-B - Math.sqrt(h)) / (A || 1e-9), y = bo + t * bd; if (y > 0 && y < bb) return t > 0 && t < max ? t : null; const oc = y <= 0 ? oa : c3.subVectors(o, b); B = d.dot(oc); C = oc.dot(oc) - r * r; h = B * B - C; if (h > 0) { const q = -B - Math.sqrt(h); return q > 0 && q < max ? q : null; } } return null; }
const c1 = V(), c2 = V(), c3 = V();

// ---------------------------------------------------------------- weapon definitions
const DEFS = {
  rifle: { name: 'M4 カービン', parts: ['rifle', 'mag', 'bolt', 'charge', 'trigger'], cap: 30, reserve: 180, rpm: 780, speed: 880, dmg: 36, snd: 'rifle*', auto: true, bore: V(0, 0, -.515), eject: V(.024, .003, -.045), hip: V(.098, -.128, -.30), hipR: [.012, .035, -.02], ads: V(0, -.0725, -.150), fov: 50, vmFov: [54, 40], kick: [.011, .0045], push: .030, rot: .034, reload: 2.35, spread: .016, R: GUN.R, L: GUN.L, mag: frame([1, 0, 0], [0, 1, .10], [0, -.165, -.088], -1), magAt: V(0, -.075, -.075), zero: .0725 / 60 },
  pistol: { name: 'P9 ピストル', parts: ['pistol', 'slide', 'ptrigger', 'pmag'], cap: 17, reserve: 68, rpm: 420, speed: 370, dmg: 29, snd: 'pistol*', auto: false, bore: V(0, 0, -.095), eject: V(.014, .008, -.005), hip: V(.075, -.115, -.42), hipR: [.01, .03, -.02], ads: V(0, -.0182, -.40), fov: 60, vmFov: [54, 46], kick: [.017, .006], push: .016, rot: .085, reload: 1.75, spread: .020, R: frame([-1, 0, 0], [0, .94, -.34], [.002, -.076, .074], 1), L: frame([.90, .25, .30], [-.10, .95, -.25], [-.006, -.088, .050], -1), mag: frame([.6, .75, 0], [0, .3, -.9], [0, -.150, .088], -1), magAt: V(0, -.07, .07), zero: .0182 / 30 },
};
export class Weapon {
  constructor(k, geo, gunMat, amb) { this.k = k; this.d = DEFS[k]; this.g = new THREE.Group(); this.m = {}; const mat = gunMat(amb, true); for (const p of this.d.parts) { const m = this.m[p] = new THREE.Mesh(geo[p], mat); m.frustumCulled = false; this.g.add(m); } this.mag = this.m[k === 'rifle' ? 'mag' : 'pmag']; this.trig = this.m[k === 'rifle' ? 'trigger' : 'ptrigger']; this.reset(); this.cyc = 1; }
  reset() { this.ammo = this.d.cap; this.reserve = this.d.reserve; this.auto = this.d.auto; this.locked = false; this.magIn = true; this.chamber = true; this.cool = 0; }
  get rounds() { return this.ammo; }
  /** animate bolt / slide / trigger */
  anim(dt, trig) { this.cyc = Math.min(1, this.cyc + dt / .072); const b = this.cyc < 1 ? Math.sin(this.cyc * Math.PI) : 0, back = this.locked ? 1 : b; if (this.k === 'rifle') this.m.bolt.position.z = back * .062; else this.m.slide.position.z = back * .036; this.trig.rotation.x = -trig * .28; this.trig.position.z = trig * .004; this.cool -= dt; }
}
export class Arms {
  constructor(gfx, level, fx, audio, ball, geo, hands, tex, gunMat) {
    this.gfx = gfx; this.level = level; this.fx = fx; this.audio = audio; this.ball = ball; this.amb = ambUniform(); this.root = new THREE.Group(); gfx.scene.add(this.root); this.w = { rifle: new Weapon('rifle', geo, gunMat, this.amb), pistol: new Weapon('pistol', geo, gunMat, this.amb) }; this.cur = this.w.rifle;
    this.hand = {}; for (const s of 'RL') { const g = this.hand[s] = new THREE.Group(); hands.scene.traverse(o => { if (o.isMesh && o.name[0] === s) { const m = new THREE.Mesh(o.geometry, soldierMat(o.material.name, tex, this.amb, null, false)); m.frustumCulled = false; g.add(m); } }); }
    for (const w of Object.values(this.w)) { this.root.add(w.g); w.g.visible = false; } this.root.add(this.hand.R, this.hand.L); this.lens(); this.held = new THREE.Mesh(geo.mag, gunMat(this.amb, true)); this.held.visible = false; this.held.frustumCulled = false; this.root.add(this.held); this.geo = geo;
    this.cur.g.visible = true; this.ads = 0; this.pos = V(); this.vel = V(); this.rot = V(); this.rv = V(); this.lag = V(); this.bobT = 0; this.rel = -1; this.sw = -1; this.next = null; this.trig = 0; this.held0 = false; this.lower = 0; this.inspect = 0; this.nade = -1; this.nades = 3; this.shots = 0; this.gunM = new THREE.Matrix4(); this.L = { p: V(), q: Q() }; this.R = { p: V(), q: Q() }; this.freeL = null;
  }
  lens() { // collimated red dot: the dot is fixed to the bore direction, not to the glass
    const m = this.lensM = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { uVMProj: G.uVMProj, uIsVM: G.uIsVM, eye: { value: V() }, k: { value: 1 }, zero: { value: DEFS.rifle.zero } }, vertexShader: 'uniform mat4 uVMProj; uniform float uIsVM; varying vec3 p; void main(){ p=position; vec4 v=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*v; if(uIsVM>.5){ gl_Position=uVMProj*v; gl_Position.z=gl_Position.z*.04-gl_Position.w*.96; } }', fragmentShader: 'uniform vec3 eye; uniform float k,zero; varying vec3 p; void main(){ vec3 d=cameraPosition.x>1e9?vec3(0.):normalize(p-eye); vec2 a=d.xy/-d.z; a.y+=zero; float r=length(a), R=length(p.xy-vec2(0.,.0725))/.0144; if(R>1.) discard; float w=fwidth(r); float dot_=1.-smoothstep(.0013,.0013+w*1.3,r); float gl=exp(-r*r*90000.)*.30; vec3 c=vec3(9.,.28,.12)*(dot_+gl)*k; float e=smoothstep(.72,1.,R); gl_FragColor=vec4(c+vec3(.010,.018,.026)*(1.-R*.5)*k, .05+e*.55);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' });
    const g = new THREE.CircleGeometry(.0146, 32); g.translate(0, .0725, -.066); const q = new THREE.Mesh(g, m); q.renderOrder = 30; q.frustumCulled = false; this.w.rifle.g.add(q); this.lensMesh = q;
  }
  reset() { for (const w of Object.values(this.w)) { w.reset(); w.g.visible = false; w.mag.visible = true; w.mag.position.set(0, 0, 0); w.mag.rotation.set(0, 0, 0); } this.cur = this.w.rifle; this.cur.g.visible = true; this.rel = this.sw = this.nade = -1; this.nades = 3; this.ads = 0; this.held.visible = false; this.shots = 0; }
  select(k) { if (this.sw >= 0 || this.w[k] === this.cur) return; this.next = this.w[k]; this.sw = 0; this.rel = -1; this.restoreMag(); this.audio.play('cloth*', { gain: .7 }); }
  restoreMag() { this.cur.mag.visible = this.cur.magIn; this.cur.mag.position.set(0, 0, 0); this.cur.mag.rotation.set(0, 0, 0); this.held.visible = false; }
  startReload() { const w = this.cur; if (this.rel >= 0 || this.sw >= 0 || this.nade >= 0 || w.ammo > w.d.cap || (w.ammo >= w.d.cap && w.chamber && w.ammo > w.d.cap) || w.reserve <= 0 || w.ammo === w.d.cap + 1) return; this.rel = 0; this.ev = 0; this.audio.play('cloth*', { gain: .5 }); }
  fillMag() { const w = this.cur, cham = w.ammo > 0 ? 1 : 0, want = w.d.cap + cham - w.ammo, n = Math.min(want, w.reserve); w.ammo += n; w.reserve -= n; w.magIn = true; }
  canFire() { return this.rel < 0 && this.sw < 0 && this.nade < 0 && this.lower < .4 && this.cur.cool <= 0; }
  /** one trigger evaluation. returns true if a round went off */
  tryFire(pressed, held, origin, dir, spread, vr) {
    const w = this.cur; if (!(w.auto ? held : pressed)) return false; if (!vr && !this.canFire()) return false; if (w.cool > 0) return false; if (w.ammo <= 0 || w.locked) { if (pressed) { this.audio.play('dry'); w.cool = .15; } return false; }
    w.cool = 60 / w.d.rpm; w.ammo--; w.cyc = 0; if (w.ammo === 0) { w.locked = true; } this.shots++; const a = Math.random() * 6.28, r = spread * Math.sqrt(Math.random()); const d = t1.copy(dir), up = Math.abs(d.y) > .95 ? t2.set(1, 0, 0) : t2.set(0, 1, 0), x = t3.crossVectors(d, up).normalize(), y = t4.crossVectors(x, d); d.addScaledVector(x, Math.cos(a) * r).addScaledVector(y, Math.sin(a) * r).normalize();
    this.ball.fire(origin, d, w.d.speed, w.d.dmg, true, this.shots % 4 === 0); this.audio.play(w.d.snd, { gain: .95, wet: .8, vary: .03 }); const mz = this.point(w.d.bore, V()); const gd = V(0, 0, -1).transformDirection(this.gunM); this.fx.muzzle(mz, gd, w.k === 'rifle' ? 1 : .7, true);
    const ej = this.point(w.d.eject, V()), rt = V(1, .45, .15).transformDirection(this.gunM).multiplyScalar(rnd(2.0, 3.2)); rt.x += rnd(-.3, .3); rt.y += rnd(.3, .9); this.fx.casing(ej, rt, q1.setFromRotationMatrix(m4.extractRotation(this.gunM)), w.k !== 'rifle'); return true;
  }
  point(l, out) { return out.copy(l).applyMatrix4(this.gunM); }
  kick(k = 1) { const d = this.cur.d; this.vel.z += d.push * 26 * k; this.vel.y += d.push * 3 * k; this.rv.x += d.rot * 26 * k * rnd(.8, 1.2); this.rv.y += rnd(-1, 1) * d.rot * 7 * k; this.rv.z += rnd(-1, 1) * d.rot * 14 * k; }
  spring(dt) { const n = Math.ceil(dt / .008), h = dt / n; for (let i = 0; i < n; i++) { this.vel.addScaledVector(this.pos, -420 * h).multiplyScalar(Math.exp(-24 * h)); this.pos.addScaledVector(this.vel, h); this.rv.addScaledVector(this.rot, -340 * h).multiplyScalar(Math.exp(-21 * h)); this.rot.addScaledVector(this.rv, h); } }
  place(s, fr, gunP, gunQ, off) { const h = this.hand[s]; h.quaternion.copy(gunQ).multiply(fr.q); h.position.copy(off || fr.p).applyQuaternion(gunQ).add(gunP); }
  /** flat-screen view model */
  update(dt, cam, st) {
    const w = this.cur, d = w.d; this.spring(dt); this.level.sampleAmb(t1.setFromMatrixPosition(cam.matrixWorld), this.amb.value); const wantAds = st.ads && this.rel < 0 && this.sw < 0 && this.nade < 0 && this.lower < .3; this.ads = clamp(this.ads + dt * (wantAds ? 1 / .20 : -1 / .16), 0, 1); const a = sm(0, 1, this.ads);
    this.lower += ((st.sprint || st.blocked ? 1 : 0) - this.lower) * (1 - Math.exp(-dt * 11)); const lo = this.lower * (1 - a); this.bobT += dt * st.speed * 1.72; const mv = clamp(st.speed / 3, 0, 1.4), bs = (1 - a * .86) * mv; const bx = Math.sin(this.bobT * 2.1) * .0085 * bs, by = -Math.abs(Math.cos(this.bobT * 2.1)) * .0095 * bs; const t = st.time; const br = 1 - a * .55; const ix = Math.sin(t * .9) * .0016 * br, iy = Math.sin(t * 1.55 + 1) * .0022 * br;
    this.lag.x += (clamp(st.dx * .9, -.06, .06) - this.lag.x) * (1 - Math.exp(-dt * 13)); this.lag.y += (clamp(st.dy * .9, -.05, .05) - this.lag.y) * (1 - Math.exp(-dt * 13)); const lg = 1 - a * .78;
    const p = t2.copy(d.hip).lerp(d.ads, a).clone(); p.x += bx + ix + this.lag.x * .35 * lg; p.y += by + iy + this.lag.y * .35 * lg - st.fall * .02; p.addScaledVector(this.pos, 1 - a * .35); let rx = lerp(d.hipR[0], 0, a) + this.rot.x * (1 - a * .62) + this.lag.y * .7 * lg + by * .6, ry = lerp(d.hipR[1], 0, a) + this.rot.y * (1 - a * .6) + this.lag.x * .9 * lg, rz = lerp(d.hipR[2], 0, a) + this.rot.z * (1 - a * .7) + bx * 1.8 - st.lean * .06 * (1 - a) + this.lag.x * .6 * lg;
    p.x += lo * .03; p.y -= lo * .055; p.z += lo * .05; rx -= lo * .38; ry += lo * .62; rz += lo * .22; if (st.sprint) { p.x += Math.sin(this.bobT * 2.1) * .016 * lo; p.y += Math.cos(this.bobT * 4.2) * .010 * lo; }
    // switching
    if (this.sw >= 0) { this.sw += dt / .62; const k = this.sw < .5 ? sm(0, .5, this.sw) : 1 - sm(.5, 1, this.sw); p.y -= k * .26; rx -= k * .7; if (this.sw >= .5 && this.next) { this.cur.g.visible = false; this.cur = this.next; this.cur.g.visible = true; this.next = null; } if (this.sw >= 1) this.sw = -1; }
    // reload choreography
    let Lp = null, Lf = d.L, magOff = null; if (this.rel >= 0) {
      const emp = w.locked, T = d.reload + (emp ? .45 : 0), at = (x, k, f) => { if (this.ev < k && this.rel >= x) { this.ev = k; f(); } }; this.rel += dt; const s = this.rel, D = d.reload, k = sm(0, .28, s) * (1 - sm(T - .32, T, s)); p.x -= .035 * k; p.y += .040 * k; p.z += .02 * k; rz += (w.k === 'rifle' ? .42 : .30) * k; rx += .26 * k; ry += .10 * k; const jolt = x => Math.exp(-(((s - x) / .045) ** 2)); p.y += .010 * jolt(D * .74); rx += .03 * jolt(D * .74) - .03 * jolt(D * .30);
      at(D * .27, 1, () => { this.audio.play('magout', { gain: .8 }); w.magIn = false; }); at(D * .67, 2, () => this.audio.play('magin', { gain: .95 })); at(D * .74, 3, () => this.fillMag()); if (emp) at(D * .98, 4, () => { w.locked = false; w.cyc = .5; this.audio.play(w.k === 'rifle' ? 'boltrel' : 'slide', { gain: .95 }); });
      const go = sm(0, D * .22, s), out = sm(D * .27, D * .42, s), inn = sm(D * .50, D * .72, s), bk = sm(emp ? D * 1.02 : D * .80, T - .06, s); const dn = t3.set(-.05, -.34, .16).multiplyScalar(out * (1 - inn)).clone(); magOff = dn; const g = V().copy(d.L.p).lerp(d.mag.p, go * (1 - bk)).add(t4.copy(dn).multiplyScalar(1 - bk)); if (emp) g.lerp(t4.set(-.035, -.02, -.02), sm(D * .84, D * .95, s) * (1 - bk)); Lp = g; q2.copy(d.L.q).slerp(d.mag.q, go * (1 - bk)); Lf = { p: g, q: q2 }; if (s >= T) { this.rel = -1; this.restoreMag(); magOff = null; }
    }
    if (this.nade >= 0) { this.nade += dt; const k = this.nade; p.y -= .10 * sm(0, .2, k) * (1 - sm(.75, 1, k)); rx -= .2 * sm(0, .2, k) * (1 - sm(.75, 1, k)); Lp = V(-.16 + .10 * sm(.4, .55, k), -.12 + .34 * sm(.05, .3, k) - .30 * sm(.45, .62, k), .10 - .42 * sm(.38, .52, k)); if (k > 1) this.nade = -1; }
    this.root.position.setFromMatrixPosition(cam.matrixWorld); this.root.quaternion.setFromRotationMatrix(m4.extractRotation(cam.matrixWorld)); const gq = q1.setFromEuler(eu.set(rx, ry, rz, 'YXZ')).clone(); w.g.position.copy(p); w.g.quaternion.copy(gq); if (magOff) { w.mag.position.copy(magOff); w.mag.visible = true; } this.place('R', d.R, p, gq); if (this.nade >= 0) { this.hand.L.position.copy(Lp); this.hand.L.quaternion.setFromEuler(eu.set(.8, .3, -.9)); } else this.place('L', Lf, p, gq, Lp); this.hand.L.visible = this.hand.R.visible = true;
    const fv = lerp(d.vmFov[0], d.vmFov[1], a), asp = cam.aspect; m4.makePerspective(-Math.tan(fv * Math.PI / 360) * .01 * asp, Math.tan(fv * Math.PI / 360) * .01 * asp, Math.tan(fv * Math.PI / 360) * .01, -Math.tan(fv * Math.PI / 360) * .01, .01, 12); G.uVMProj.value.copy(m4); w.anim(dt, st.trig); this.finish(cam, a);
    // world-space gun matrix used by effects: rescale xy so the muzzle lines up with the narrower view-model projection
    const c = Math.tan(cam.fov * Math.PI / 360) / Math.tan(fv * Math.PI / 360); this.gunM.copy(cam.matrixWorld).multiply(m4.makeScale(c, c, 1)).multiply(t5.compose(p, gq, ONE));
  }
  finish(cam, a) { this.root.updateMatrixWorld(true); const e = this.lensM.uniforms.eye.value.setFromMatrixPosition(cam.matrixWorld); this.w.rifle.g.worldToLocal(e); this.lensM.uniforms.k.value = 1; }
}
const ONE = V(1, 1, 1), t5 = new THREE.Matrix4();

// ---------------------------------------------------------------- grenades
export class Grenades {
  constructor(gfx, level, fx, audio, geo, gunMat) { Object.assign(this, { gfx, level, fx, audio, geo }); this.amb = ambUniform(); this.mat = gunMat(this.amb); this.list = []; }
  throw(p, v) { const m = new THREE.Mesh(this.geo, this.mat); m.castShadow = true; m.position.copy(p); this.gfx.scene.add(m); this.list.push({ m, p: p.clone(), v: v.clone(), t: 0, w: V(rnd(-9, 9), rnd(-9, 9), rnd(-9, 9)) }); }
  update(dt, game) { for (let i = this.list.length - 1; i >= 0; i--) { const g = this.list[i]; g.t += dt; let h = dt; for (let k = 0; k < 2; k++, h = dt / 2) { g.v.y -= 9.8 * dt / 2; const l = g.v.length() * dt / 2; if (l < 1e-5) continue; const hit = this.level.ray(g.p, t1.copy(g.v).normalize(), l + .035); if (hit) { const im = -g.v.dot(hit.normal); g.v.addScaledVector(hit.normal, im * 1.36).multiplyScalar(.66); g.p.copy(hit.point).addScaledVector(hit.normal, .037); g.w.multiplyScalar(.6); if (im > .8) this.audio.play(hit.surf === 'dirt' ? 'dirt*' : 'shell*', { pos: g.p, gain: Math.min(1, im * .2), rate: .55 }); } else g.p.addScaledVector(g.v, dt / 2); } const s = g.w.length(); g.m.quaternion.premultiply(q1.setFromAxisAngle(t1.copy(g.w).normalize(), s * dt)); g.m.position.copy(g.p); this.level.sampleAmb(g.p, this.amb.value); if (g.t > 3.4) { this.fx.explode(g.p); game.explosion(g.p); g.m.removeFromParent(); this.list.splice(i, 1); } } }
  clear() { this.list.forEach(g => g.m.removeFromParent()); this.list = []; }
}
