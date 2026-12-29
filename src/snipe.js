// Long-range shooting from the hide above the valley: holdover, wind, range finding, a staged mission against real opponents and a steel range out to 800 m.
import * as THREE from 'three';
import { G, patchDyn, ambUniform } from './gfx.js';
import { Enemy, DIFF } from './enemy.js';
import { solve } from './weapons.js';
import { Target, plateGeometry } from './range.js';
import { MAIN, SCOPE } from './field.js';
import { Mode } from './mode.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), rnd = (a, b) => a + Math.random() * (b - a), { clamp } = THREE.MathUtils, t1 = V(), t2 = V(), t3 = V(), UP = V(0, 1, 0), wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), pick = a => a[Math.random() * a.length | 0], f1 = (v, n = 1) => Math.abs(v).toFixed(n);
const POST = V(0, 36, -.62);
const WIND = { easy: [.3, 1.2], normal: [1.2, 3.6], hard: [3, 7] }, SHOT = { easy: { err: 1.5, wait: 1.5, dmg: 26 }, normal: { err: 1, wait: 1, dmg: 40 }, hard: { err: .65, wait: .7, dmg: 58 } };
// at / route: metres to the right of and away from the hide. up: height of the floor above the ground. back: where a marksman steps out of sight. face: compass-like direction, 0 = towards the hide
const STAGES = [
  { name: '農場', dist: 215, say: '左手の農場、およそ215m。歩哨を全員排除', add: 0, who: [{ route: [[-88, 203], [-64, 191], [-46, 199]] }, { at: [-80, 213], face: .4 }, { route: [[-108, 206], [-112, 222], [-108, 230]] }, { at: [-55, 210], face: -.5 }] },
  { name: '検問所', dist: 300, say: '右奥の検問所、およそ300m。兵士5名', add: 140, who: [{ at: [104, 291], face: .2 }, { route: [[96, 292], [84, 300], [78, 308]] }, { at: [109, 296], face: -.6 }, { route: [[117, 297], [120, 306], [131, 300]] }, { at: [97, 301], face: .8 }] },
  { name: '村', dist: 400, say: '正面の村、370mから440m。鐘楼に敵の狙撃手', add: 170, who: [{ route: [[-34, 378], [-12, 390], [4, 385]] }, { at: [-30, 397], face: .2 }, { route: [[24, 402], [28, 416], [44, 418]] }, { route: [[-66, 400], [-74, 398], [-60, 396]] }, { at: [8, 384], face: -.3 }, { sn: true, up: 10.82, at: [3.5, 439.3], back: [2.15, 440.7] }] },
  { name: '丘の陣地', dist: 730, say: '最奥の丘、およそ730m。指揮官を倒せば任務完了。岩陰の狙撃手に注意', add: 210, who: [{ boss: true, route: [[-72, 728], [-62, 727], [-55, 730], [-64, 730.5]] }, { at: [-30, 717], face: 0 }, { route: [[-24, 708], [-40, 706], [-48, 722]] }, { at: [-76, 730], face: .3 }, { route: [[-50, 731], [-44, 727], [-40, 733]] }, { sn: true, at: [16.4, 701.0], back: [22.8, 701.2] }] },
];
// hides for the duel: a place to shoot from and, a few steps away, one that cannot be seen (checked against the terrain)
const NEST = [[[-108.7, 228.9, -105.8, 234], [101.5, 227.8, 103.5, 225.4], [73.4, 275.4, 75, 269], [-105.9, 285, -111.8, 282], [15, 284.5, 16.9, 288.5], [-62.3, 280.2, -63.2, 287]], [[82.2, 330.1, 77, 332.5], [25.9, 343.4, 30.8, 346.2], [128.5, 329.6, 129.2, 322.6], [90.9, 364.6, 87.9, 367], [-55.4, 405.4, -53.2, 403.6], [58.2, 389.3, 61.6, 388.6]], [[43, 438.7, 39.6, 437.7], [-32.4, 466.3, -28.2, 461.7], [-95.6, 417.4, -93.8, 423.5], [150.1, 448.3, 153.9, 448.5], [38.5, 489.5, 42, 486.2], [-107.9, 462.5, -103.2, 462.9]], [[-59.9, 507.7, -58.1, 506.6], [45.1, 536.7, 49.7, 535.1], [-141.1, 526.6, -144.2, 525.1], [-1.1, 562, 1.3, 557.6], [163.6, 493.5, 169.2, 491.7]], [[138.7, 594.4, 143, 598], [170.3, 611.4, 164.3, 613.7], [-188.6, 568.1, -187.7, 570.9], [49.9, 667.3, 54.1, 672], [-54.9, 665.3, -54.8, 670.3], [204.9, 666.1, 210.7, 665.9]]];
/** five places, farther each time; at the last one two men wait together */
const duels = () => { const mix = a => [...a].sort(() => Math.random() - .5), who = ([x, y, u, v]) => ({ sn: true, soon: true, at: [x, y], back: [u, v] }), S = NEST.map(l => mix(l)[0]).map((n, i) => [n, i]); return S.map(([n, i]) => { const l = i === 4 ? [n, mix(NEST[3])[0]] : [n], where = ([x, y]) => { const a = Math.atan2(x, y) * 57.3; return `${Math.abs(a) < 4 ? '正面' : `${a > 0 ? '右' : '左'}へ約${Math.round(Math.abs(a) / 5) * 5}度`}、${Math.round(Math.hypot(x, y) / 50) * 50}m付近`; }; return { name: `${i + 1}人目`, dist: Math.round(Math.hypot(n[0], n[1]) / 50) * 50, say: l.map(where).join('。もう1人は'), add: i ? 60 : 0, who: l.map(who) }; }); };
const TINT = { boss: [.62, .58, .50], sn: [.80, .86, .66] };

class Mark extends Enemy {
  constructor(g, o, sn) {
    const L = g.level, r = o.route || [o.at], P = r.map(([x, y]) => V(x, 0, -y)), base = o.up ? L.h(2, -446) + o.up : null, gy = p => { p.y = base ?? L.h(p.x, p.z); return p; }; P.forEach(gy); super(g, P[0], DIFF[g.set.diff]); this.o = o; this.sn = sn; this.gy = gy; this.route = P; this.leg = 0; this.wait = rnd(.5, 4); this.mode = 'calm'; this.react = -1; this.spotted = false; this.trouble = -99; this.off = V();
    this.yaw = this.home = Math.atan2(-P[0].x, -P[0].z) + (o.face || 0); if (o.boss || o.sn) this.s.meshes.forEach(m => { if (m.material.map && m.material.name !== 'skin') m.material.color.multiply(new THREE.Color(...TINT[o.boss ? 'boss' : 'sn'])); }); if (o.sn) { this.pk = P[0].clone(); this.cv = gy(V(o.back[0], 0, -o.back[1])); this.pos.copy(this.cv); this.mode = 'hide'; this.tm = o.soon ? rnd(4, 9) : rnd(14, 26); this.shots = 0; }
  }
  hear(p, err) { this.alarm(rnd(.3, 1.1)); }
  /** something is wrong: run for cover after a moment */
  alarm(t) { if (this.dead) return; this.trouble = this.g.time; if (this.mode === 'calm' && this.react < 0) this.react = t; }
  look() { return this.g.player.head; }
  /** a spot the hide cannot see that can be reached in a straight line */
  shelter() { const L = this.g.level, e = this.look(), a = t3.copy(this.pos).setY(this.pos.y + .9).clone(); let best = null, bd = 1e9, low = null, ld = 1e9; for (let i = 0; i < 60; i++) { const r = rnd(1, 30), w = Math.random() * 6.28, p = this.gy(V(this.pos.x + Math.sin(w) * r, 0, this.pos.z + Math.cos(w) * r)); if (r > bd || !L.blocked(t1.copy(p).setY(p.y + .6), e) || !L.blocked(t1.copy(p).setY(p.y + 1.1), e) || L.blocked(a, t2.copy(p).setY(p.y + .9))) continue; if (L.blocked(t1.copy(p).setY(p.y + 1.5), e)) { best = p; bd = r; } else if (r < ld) { low = p; ld = r; } } return best || low; }
  /** a spot beside the cover from which the hide can be seen */
  window_() { const L = this.g.level, e = this.look(), a = t3.copy(this.cv).setY(this.cv.y + .9).clone(); for (let i = 0; i < 26; i++) { const r = i ? rnd(.8, 5) : 0, w = Math.random() * 6.28, p = this.gy(V(this.cv.x + Math.sin(w) * r, 0, this.cv.z + Math.cos(w) * r)); if (!L.blocked(t1.copy(p).setY(p.y + 1.55), e) && !L.blocked(a, t2.copy(p).setY(p.y + .9))) return p; } return null; }
  update(dt) {
    if (this.dead) { super.update(dt); return; } const g = this.g, P = g.player, s = this.s; if ((this.lt -= dt) < 0) { this.lt = .4; g.level.sampleAmb(t1.copy(this.pos).setY(this.pos.y + 1.1), s.amb.value); }
    this.tm -= dt; this.cool -= dt; this.supp = Math.max(0, this.supp - dt * .4); if (this.react >= 0 && (this.react -= dt) < 0) { this.react = -1; if (this.mode === 'calm') { this.mode = 'hide'; this.cv = this.shelter(); this.tm = rnd(7, 15); if (Math.random() < .4) this.say(); } }
    let go = null, run = false, cr = 0, aim = 0, face = null; const quiet = g.time - this.trouble, dist = this.pos.distanceTo(P.pos);
    if (this.mode === 'calm') { aim = 0; if (this.route.length > 1) { const q = this.route[this.leg]; if (Math.hypot(q.x - this.pos.x, q.z - this.pos.z) < .4) { if ((this.wait -= dt) < 0) { this.leg = (this.leg + 1) % this.route.length; this.wait = this.o.boss ? rnd(4, 9) : rnd(2, 7); } } else go = q; } else if (Math.hypot(this.route[0].x - this.pos.x, this.route[0].z - this.pos.z) > .5) go = this.route[0]; if (!go) { if (this.tm < 0) { this.tm = rnd(2.5, 7); this.lookY = (this.route.length > 1 ? this.yaw : this.home) + rnd(-.9, .9); } face = this.lookY ?? this.home; } }
    else if (this.mode === 'hide') { const c = this.cv; if (c && Math.hypot(c.x - this.pos.x, c.z - this.pos.z) > .35) { go = c; run = !this.o.sn; } else { cr = 1; face = Math.atan2(P.pos.x - this.pos.x, P.pos.z - this.pos.z); if (this.tm < 0) { if (this.o.sn) { if (this.sn.hot || g.stats.time > this.sn.t0 + 45) { this.mode = 'peek'; this.tm = rnd(5, 8); this.aimT = 0; this.left = 1 + (Math.random() < .45); } else this.tm = 4; } else if (quiet > 24) { this.mode = 'calm'; } else { this.pk = dist < 480 && (c ? this.window_() : this.pos.clone()); if (this.pk) { this.mode = 'peek'; this.tm = rnd(4, 7); this.aimT = 0; this.left = 2 + (Math.random() * 3 | 0); } else this.tm = rnd(5, 9); } } } if (!c && run) cr = 1; }
    else { if (Math.hypot(this.pk.x - this.pos.x, this.pk.z - this.pos.z) > .3) { go = this.pk; if (this.tm < -4) this.mode = 'hide'; } else { cr = this.o.sn ? .55 : .35; aim = 1; this.aimT += dt; face = Math.atan2(P.head.x - this.pos.x, P.head.z - this.pos.z); const need = this.o.sn ? 3.1 * this.sn.S.wait : 1.3; if (this.aimT > need && this.cool < 0 && s.aim > .9 && !P.dead) { this.snap(dist); this.cool = this.o.sn ? rnd(2.6, 3.6) * this.sn.S.wait : rnd(.5, 1.3); if (--this.left <= 0) { this.mode = 'hide'; this.tm = this.o.sn ? rnd(6, 13) * this.sn.S.wait : rnd(6, 14); } } } if (this.supp > .8 && this.mode === 'peek') { this.mode = 'hide'; this.tm = rnd(6, 12); } }
    // moving over the ground
    let sp = 0; if (go) { t1.set(go.x - this.pos.x, 0, go.z - this.pos.z); const l = t1.length(); t1.divideScalar(l || 1); sp = run ? 4.6 : this.mode === 'calm' ? 1.15 : 1.9; this.v.lerp(t2.copy(t1).multiplyScalar(sp), 1 - Math.exp(-dt * 6)); face = Math.atan2(this.v.x, this.v.z); } else this.v.multiplyScalar(Math.exp(-dt * 9)); const real = this.v.length(); this.pos.addScaledVector(this.v, dt); this.gy(this.pos); this.vel.copy(this.v);
    const dy = wrap((face ?? this.yaw) - this.yaw), st = clamp(dy * 6, -4, 4) * dt; this.yaw = wrap(this.yaw + (Math.abs(st) > Math.abs(dy) ? dy : st)); s.turn = Math.abs(dy) > .12 ? clamp(dy * 3, -2, 2) : 0; const tp = aim ? Math.atan2(P.head.y - this.pos.y - 1.4, Math.hypot(P.head.x - this.pos.x, P.head.z - this.pos.z)) : 0; this.pitch += (tp - this.pitch) * (1 - Math.exp(-dt * 6));
    s.aim += (aim - s.aim) * (1 - Math.exp(-dt * 5)); s.run += ((run && real > 2.5 ? 1 : 0) - s.run) * (1 - Math.exp(-dt * 7)); s.crouch += (cr - s.crouch) * (1 - Math.exp(-dt * 5)); s.speed = real > .05 ? real : 0; s.pitch = this.pitch; s.dir.lerp(t1.set(0, 0, 1), .2); this.root.position.copy(this.pos); this.root.rotation.y = this.yaw; if ((g.frame + (this.id ??= Math.random() * 2 | 0)) % 2) s.update(dt * 2);
    this.glint = this.o.sn && this.mode === 'peek' && s.aim > .6 && !go;
  }
  /** one round at the hide: bullet drop is known to them, the rest is the error */
  snap(dist) {
    this.root.updateMatrixWorld(true); const g = this.g, P = g.player, S = this.sn.S, muz = this.s.muzzle(V()); if (g.level.blocked(this.eye(t3), muz)) return; const T = P.crouched ? t1.copy(P.head).setY(P.head.y - .1) : P.chest(t1); const dx = T.x - muz.x, dz = T.z - muz.z, D = Math.hypot(dx, dz), q = solve(870, .0006, D, T.y - muz.y), w = g.wind, side = w ? (w.x * -dz + w.z * dx) / D : 0;
    let e; if (this.o.sn) { this.shots = (this.shots || 0) + 1; e = (.95 * Math.pow(.62, this.shots - 1) + .22) * S.err / D; } else e = .0068 * S.err; const a = Math.atan2(dx, dz) + rnd(-1, 1) * e, up = q.el + rnd(-.7, .7) * e, d = V(Math.sin(a) * Math.cos(up), Math.sin(up), Math.cos(a) * Math.cos(up)); d.addScaledVector(t2.set(-dz / D, 0, dx / D), -side * (q.t - D / 870) / D).normalize();
    g.ball.fire(muz, d, 870, this.o.sn ? S.dmg : S.dmg * .34, false, true, this, .0006); this.s.kick = 1; g.fx.muzzle(muz, d, 1.6); g.audio.play('far*', { pos: muz, gain: 1.3, ref: 46, wet: .7 });
  }
  die(...a) { super.die(...a); this.s.floor = this.gy(V().copy(this.pos)).y; this.glint = false; }
}

/** comes up the slope in rushes from one piece of cover to the next, firing now and then */
class Charger extends Mark {
  constructor(g, lane, sn) { super(g, { at: lane[0] }, sn); this.pts = lane.slice(1).map(([x, y]) => this.gy(V(x, 0, -y))); this.top = rnd(3.9, 4.9); this.rest = 0; this.mode = 'peek'; this.fear = 0; this.s.aim = 0; this.reach = false; }
  hear() {} alarm() {}
  update(dt) {
    if (this.dead) { Enemy.prototype.update.call(this, dt); return; } const g = this.g, P = g.player, s = this.s; if ((this.lt -= dt) < 0) { this.lt = .3; g.level.sampleAmb(t1.copy(this.pos).setY(this.pos.y + 1.1), s.amb.value); } this.supp = Math.max(0, this.supp - dt * .5); this.cool -= dt; const q = this.pts[0], dist = this.pos.distanceTo(P.pos); if (!q) { this.reach = true; return; }
    let run = false, cr = 0, aim = 0, face; if (this.supp > .55 && this.fear <= 0 && this.rest <= 0) { this.fear = rnd(1, 2.4); } if (this.fear > 0) { this.fear -= dt; cr = 1; face = Math.atan2(P.pos.x - this.pos.x, P.pos.z - this.pos.z); }
    else if (this.rest > 0) { this.rest -= dt; face = Math.atan2(P.pos.x - this.pos.x, P.pos.z - this.pos.z); cr = .8; aim = 1; if (this.fireK && this.cool < 0 && s.aim > .85 && !P.dead) { this.cool = rnd(.4, .9); this.fireK--; this.snap(dist); } }
    else { run = true; t1.set(q.x - this.pos.x, 0, q.z - this.pos.z); const l = t1.length(); if (l < .8) { this.pts.shift(); this.rest = rnd(1.2, 3.8) * { easy: 1.5, normal: 1, hard: .7 }[g.set.diff]; this.fireK = dist < 330 && Math.random() < .5 ? 1 + (Math.random() * 3 | 0) : 0; } t1.divideScalar(l || 1); this.v.lerp(t2.copy(t1).multiplyScalar(this.top), 1 - Math.exp(-dt * 4)); face = Math.atan2(this.v.x, this.v.z); }
    if (!run) this.v.multiplyScalar(Math.exp(-dt * 8)); const real = this.v.length(); this.pos.addScaledVector(this.v, dt); this.gy(this.pos); this.vel.copy(this.v); const dy = wrap(face - this.yaw); this.yaw = wrap(this.yaw + clamp(dy * 6, -5, 5) * dt); s.turn = 0; const k = r => 1 - Math.exp(-dt * r); s.aim += (aim - s.aim) * k(5); s.run += ((real > 2.5 ? 1 : 0) - s.run) * k(7); s.crouch += (cr - s.crouch) * k(6); s.speed = real > .05 ? real : 0; this.pitch += ((aim ? Math.atan2(P.head.y - this.pos.y - 1.4, dist) : 0) - this.pitch) * k(6); s.pitch = this.pitch; s.dir.set(0, 0, 1); this.root.position.copy(this.pos); this.root.rotation.y = this.yaw; if (dist < 140) s.update(dt); else if ((g.frame + (this.id ??= Math.random() * 2 | 0)) % 2) s.update(dt * 2);
  }
}
const RUSH = [6, 8, 10, 12, 15];

export class Snipe {
  constructor(g) {
    this.g = g; this.zero = 200; this.range = 0; this.air = 1; this.hold = 0; this.breath = false; this.wind = V(); this.w0 = V(); this.sol = { k: '', el: 0, yaw: 0 }; this.marks = []; this.stage = 0; this.call = null; const c = document.createElement('canvas'); c.width = c.height = 64; let x = c.getContext('2d'), q = x.createRadialGradient(32, 32, 0, 32, 32, 32); q.addColorStop(0, '#fff'); q.addColorStop(.12, '#fff'); q.addColorStop(.3, 'rgba(255,255,255,.25)'); q.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = q; x.fillRect(0, 0, 64, 64); x.fillStyle = 'rgba(255,255,255,.8)'; x.fillRect(0, 31, 64, 2); x.fillRect(31, 0, 2, 64);
    this.gl = Array.from({ length: 2 }, () => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })); s.visible = false; s.layers.set(MAIN); const q = new THREE.Sprite(s.material); q.layers.set(SCOPE); s.add(q); g.gfx.scene.add(s); return s; });
    const d = document.createElement('canvas'); d.width = d.height = 64; x = d.getContext('2d'); x.strokeStyle = '#ffb14a'; x.lineWidth = 7; x.beginPath(); x.moveTo(14, 20); x.lineTo(32, 40); x.lineTo(50, 20); x.stroke(); this.tag = Array.from({ length: 8 }, () => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(d), depthTest: false, depthWrite: false, transparent: true, toneMapped: false, sizeAttenuation: false })); s.visible = false; s.renderOrder = 50; s.scale.setScalar(.026); s.layers.set(MAIN); g.gfx.scene.add(s); return s; }); this.flags();
  }
  get S() { return SHOT[this.g.set.diff]; } get easy() { return this.g.set.diff === 'easy'; } get hard() { return this.g.set.diff === 'hard'; }
  /** cloth on poles across the valley: the only wind gauge at the far end */
  flags() {
    const g = this.g, L = g.field, amb = ambUniform(); amb.value.forEach((v, i) => v.copy(L.amb0[i])); this.uW = { value: 0 }; const cloth = patchDyn(new THREE.MeshStandardMaterial({ color: 0xa8261c, roughness: .9, side: THREE.DoubleSide }), { amb, key: 'flag', uniforms: { uW: this.uW }, mod: s => { s.vertexShader = 'uniform float uW,uTime;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n { float dr=1.35*exp(-uW*.42), x=position.x, wv=sin(x*5.2-uTime*(3.+uW*1.6)+instanceMatrix[3].x)*x*(.05+min(uW,6.)*.018); transformed=vec3(x*cos(dr),position.y-x*sin(dr)+wv*.25,wv); }'); } }), pole = patchDyn(new THREE.MeshStandardMaterial({ color: 0x55534c, roughness: .6 }), { amb, key: 'pole' });
    const at = [[-70, 208, 6], [108, 293, 6.5], [-6, 405, 8], [-57, 733, 8], [8, 90, 3.4], [-28, 712, 5]]; this.fc = new THREE.InstancedMesh(new THREE.PlaneGeometry(1.7, 1.0, 14, 5).translate(.85, -.5, 0), cloth, at.length); const p = new THREE.InstancedMesh(new THREE.CylinderGeometry(.035, .05, 1, 8).translate(0, .5, 0), pole, at.length); this.fa = at.map(([x, y, h], i) => { const b = V(x, L.h(x, -y) - .1, -y); p.setMatrixAt(i, new THREE.Matrix4().makeTranslation(b).scale(V(1, h, 1))); return b.setY(b.y + h - .05); }); for (const m of [this.fc, p]) { m.frustumCulled = false; L.group.add(m); }
  }
  setWind(v, a) { this.w0.set(Math.sin(a) * v, 0, Math.cos(a) * v); }
  reset() {
    const g = this.g; this.clear(); this.zero = 200; this.range = 0; this.air = 1; this.points = 0; this.hot = false; this.gap = 2.5; this.stage = 0; this.t0 = 0; const [a, b] = WIND[g.set.diff]; this.setWind(rnd(a, b), (Math.random() < .5 ? 1 : -1) * rnd(1.0, 2.1)); this.wind.copy(this.w0); g.wind = this.wind;
  }
  /** ways up the slope that start out of sight and lead past the trees */
  climb() {
    const L = this.g.field, E = V(0, 37.66, -.68), at = (x, y, u) => V(x, L.h(x, -y) + u, -y), out = [], late = []; let s = 77; const R = () => (s = s * 16807 % 2147483647) / 2147483647; for (let k = 0; k < 900 && out.length < 16; k++) { let a = (R() - .5) * .8, d = 330 + R() * 90, fail = 0; const p = [[Math.sin(a) * d, Math.cos(a) * d]]; if (L.ray(at(...p[0], .4), UP, 8)) continue; while (d > 78 && fail < 12) { const nd = d - 20 - R() * 14, na = a * .97 + (R() - .5) * .10, q = [Math.sin(na) * nd, Math.cos(na) * nd], o = p[p.length - 1]; if (L.blocked(at(...o, .5), at(...q, .9)) && L.blocked(at(...o, 1.2), at(...q, 1.2))) { fail++; continue; } fail = 0; d = nd; a = na; p.push(q); } if (d > 78) continue; (L.blocked(E, at(...p[0], 1.5)) ? out : late).push(p); } while (out.length < 10 && late.length) out.push(late.pop()); return out;
  }
  /** the defence: five rushes, each larger */
  front(dt) {
    const g = this.g; this.time += dt; for (const e of [...this.marks]) if (e.reach && !e.dead) { this.left--; e.remove(); g.enemies = g.enemies.filter(o => o !== e); this.marks = this.marks.filter(o => o !== e); g.audio.play('beep', { gain: .7, rate: .5, vary: 0 }); g.hud.msg('突破されました', this.left > 0 ? `残り${this.left}人まで` : '', 2); if (this.left <= 0) { g.finish(false); return; } }
    const dead = g.enemies.filter(e => e.dead && e.deadT > 6); if (dead.length > 8) { dead[0].remove(); g.enemies = g.enemies.filter(o => o !== dead[0]); } const n = this.marks.filter(e => !e.dead).length, k = { easy: .75, normal: 1, hard: 1.25 }[g.set.diff];
    if (!n && !this.todo) { if (this.wave && !this.done) { this.done = true; this.wt = 7; if (this.wave < RUSH.length) { g.resupply(); g.hud.msg(`第${this.wave}波を撃退`, '弾薬を補給しました', 3.5); } else { g.hud.msg('防衛線を守り切った', '', 3); this.wt = 3; } } if ((this.wt -= dt) <= 0) { if (this.wave >= RUSH.length) { this.points += 1000 + this.left * 300; g.finish(true); return; } this.done = false; this.todo = Math.round(RUSH[this.wave++] * k); this.st = 0; g.hud.msg(`第${this.wave}波`, `敵兵 ${this.todo}名`, 2.6); g.audio.play('radio*', { gain: .4, vary: 0 }); } }
    if (this.todo && n < (g.vr.on || g.mobile ? 7 : 11) && (this.st -= dt) < 0) { this.st = rnd(.6, 3.2); this.todo--; const e = new Charger(g, this.lanes[Math.random() * this.lanes.length | 0], this); this.marks.push(e); g.enemies.push(e); }
  }
  clear() { this.marks = []; this.gl.forEach(s => { s.visible = false; }); this.tag.forEach(s => { s.visible = false; }); this.t?.forEach(t => { t.g.visible = t.up = false; }); this.g.wind = null; this.call = null; }
  /** plates on open ground at growing distances; bigger beyond 500 m */
  steel() {
    if (this.t) return; const g = this.g, L = g.field, eye = V(0, 37.6, -.9), geo = { plate: plateGeometry() }; this.t = []; let s = 5; const R = () => (s = s * 16807 % 2147483647) / 2147483647;
    for (const d of [200, 250, 300, 350, 400, 450, 500, 560, 620, 680, 740, 800]) for (let i = 0; i < 700; i++) { const a = (R() - .5) * .62, q = d + (R() - .5) * 16, x = Math.sin(a) * q, z = -Math.cos(a) * q, k = d > 520 ? 1.7 : d > 340 ? 1.3 : 1, y = L.h(x, z), m = L.mask(x, z); if (m[2] > 60 || this.t.some(t => Math.abs(Math.atan2(t.pos.x, -t.pos.z) - a) < .035)) continue; if ([[0, .25], [0, 1.4], [-.4, .9], [.4, .9]].some(([u, v]) => L.blocked(eye, V(x + u * k, y + v * k, z)) || !L.clear(eye, V(x + u * k, y + v * k, z)))) continue; const t = new Target(g, V(x, y, z), Math.atan2(-x, -z), geo, k); t.face.color.setHex(0xe8e4da); t.d = Math.round(Math.hypot(x, z, y - 37.6)); this.t.push(t); break; }
  }
  // ---------------------------------------------------------------- aiming
  /** angles between the line of sight and the bore for the distance that is dialled in */
  aim(w) {
    const g = this.g, e = this.easy, k = `${w.k}${w.d.speed}|${this.zero}|${e ? this.wind.x.toFixed(1) : ''}`; if (this.sol.k !== k) { const D = this.zero, q = solve(w.d.speed, w.d.drag, D), c = this.cross(); this.sol = { k, el: q.el, t: q.t, yaw: e ? c * (q.t - D / w.d.speed) / D : 0, lag: q.t - D / w.d.speed }; } return this.sol;
  }
  /** wind across the line of fire, positive to the right */
  cross() { const c = this.g.gfx.camera, d = c.getWorldDirection(t1), l = Math.hypot(d.x, d.z) || 1; return (this.wind.x * -d.z + this.wind.z * d.x) / l; }
  bore(dir, w) { const a = this.aim(w), r = t2.crossVectors(dir, UP).normalize(), u = t3.crossVectors(r, dir), o = dir.clone().addScaledVector(u, Math.tan(a.el - (w.d.elev || 0))); return o.addScaledVector(r, -Math.tan(a.yaw)).normalize(); }
  scoped(w) { return !!w.d.lens && w.d.lens.kind >= 2; }
  dial(m) { const z = clamp(Math.round(m), 50, 1000); if (z !== this.zero) { this.zero = z; this.g.audio.play('sel', { gain: .35, rate: 1.7, vary: 0 }); } }
  /** laser range finder along the sight; dials the distance in as well */
  measure(o, d, quiet) { const g = this.g, h = g.level.ray(o, d, 1500); let r = h ? h.distance : 0; for (const e of [...g.enemies.filter(e => !e.dead), ...(g.ball.targets || [])]) { const q = e.hitTest(o, d, r || 1500); if (q) r = q.t; } if (!r) { if (!quiet) g.hud.feed('測距できません'); return; } this.range = r; if (quiet) { this.zero = clamp(Math.round(r), 50, 1000); return; } g.audio.play('beep', { gain: .25, rate: 1.6, vary: 0 }); this.dial(r); }
  /** wind correction for the dialled distance, in mils; positive: hold to the right */
  holdMil(w) { const a = this.aim(w); return -this.cross() * a.lag / this.zero * 1000; }
  lines(w) { const c = this.cross(), h = this.easy ? 0 : this.holdMil(w), L = w.d.lens; return [L?.zoom ? `${w.zoom.toFixed(w.zoom < 10 ? 1 : 0)}倍` : '4倍', `照準距離 ${this.zero}m`, this.range ? `測距 ${Math.round(this.range)}m` : '測距 ---', `風 ${c > 0 ? '→' : '←'} ${f1(c)}m/s`, this.easy ? '補正 自動' : this.hard ? '' : Math.abs(h) < .1 ? '風補正 なし' : `風補正 ${h > 0 ? '右' : '左'}へ ${f1(h)}ミル`]; }
  /** where a shot went past the man it was meant for */
  track(b, p, d, len) { for (const e of this.g.enemies) { if (e.dead) continue; const c = t1.copy(e.pos).setY(e.pos.y + 1.15 - e.s.crouch * .4), k = c.sub(p).dot(d); if (k < 0 || k > len) continue; const o = t2.copy(p).addScaledVector(d, k).sub(t3.copy(e.pos).setY(e.pos.y + 1.15 - e.s.crouch * .4)), l = o.length(); if (l < 9 && (!b.miss || l < b.miss.l)) b.miss = { l, x: (o.x * -d.z + o.z * d.x) / Math.hypot(d.x, d.z), y: o.y }; } }
  landed(b, p) { const m = b.miss, g = this.g; if (this.hard || !m || b.told) return; b.told = true; const a = []; if (Math.abs(m.x) > .15) a.push(`${m.x > 0 ? '右' : '左'}へ${f1(m.x)}m`); if (Math.abs(m.y) > .2) a.push(`${m.y > 0 ? '上' : '下'}へ${f1(m.y)}m`); g.hud.feed('観測手：' + (a.length ? a.join('、') + 'それた' : 'わずかに外れた')); }
  fired(w) { const loud = 620 * w.d.loud; let n = 0; for (const e of this.marks) { const d = e.pos.distanceTo(POST); if (!e.dead && d < loud) { this.hot = true; if (e.mode === 'calm' && Math.random() < .55) e.alarm(d / 343 + rnd(.6, 2.4)); } } }
  near(p) { this.hot = true; for (const e of this.marks) { const d = e.pos.distanceTo(p); if (!e.dead && d < 34) { e.alarm(rnd(.25, .7) + d * .02); if (d < 5) e.supp = Math.min(1, e.supp + .6); } } }
  down(e) { const d = Math.round(e.pos.distanceTo(POST)); this.points += d + (e.o.boss ? 1000 : e.o.sn ? 400 : 0); for (const o of this.marks) if (!o.dead && o.pos.distanceTo(e.pos) < 45) o.alarm(rnd(.8, 2.6)); }
  plate(t, b) { const g = this.g, h = (b.p.y - t.pos.y) / t.k > 1.32, pt = Math.round(t.d * t.d / 400 * (h ? 1.5 : 1)); this.points += pt; this.hits++; g.stats.hits++; if (h) g.stats.heads++; t.back = 2.6; g.hud.hit(true, h); g.vr.hit?.(true); g.hud.feed(`+${pt}　${t.d}m${h ? ' 頭部' : ''}`); }
  next() {
    const g = this.g; if (this.stage >= this.ST.length) { this.points += 1500 + Math.round(this.time * 5); g.finish(true); return; } const S = this.ST[this.stage++]; g.enemies.filter(e => e.dead).forEach(e => e.remove()); g.enemies = g.enemies.filter(e => !e.dead); this.time += S.add; if (this.stage > 1) g.resupply(); this.hot = g.m.duel; this.t0 = g.stats.time; this.marks = S.who.map(o => new Mark(g, o, this)); g.enemies.push(...this.marks); this.gap = -1; g.hud.msg(S.name, S.say, 6); g.audio.play('radio*', { gain: .45, vary: 0 });
  }
  // ---------------------------------------------------------------- every frame
  update(dt) {
    const g = this.g, P = g.player, T = g.time; const gust = 1 + .28 * Math.sin(T * .21) + .14 * Math.sin(T * .57 + 2); this.wind.copy(this.w0).multiplyScalar(gust).applyAxisAngle(UP, .22 * Math.sin(T * .11)); const sp = this.wind.length(); this.uW.value = sp; const m = t5, a = Math.atan2(-this.wind.z, this.wind.x); this.fa.forEach((p, i) => this.fc.setMatrixAt(i, m.makeRotationY(a + Math.sin(T * .8 + i) * .12).setPosition(p))); this.fc.instanceMatrix.needsUpdate = true;
    // holding the breath steadies the rifle for a few seconds
    const h = this.breath && this.air > 0 && !this.puff && !P.dead; this.hold += ((h ? 1 : 0) - this.hold) * (1 - Math.exp(-dt * 6)); this.air = clamp(this.air + (h ? -dt / 6 : dt / 4), 0, 1); if (this.air <= 0) this.puff = true; else if (this.air > .45) this.puff = false; P.sway = (.44 + (1 - this.air) * .55) * (1 - this.hold * .9); const w = g.arms.cur;
    if (this.easy && !g.vr.on && g.arms.ads > .5 && this.scoped(w) && g.frame % 6 === 0) { const c = g.gfx.camera; this.measure(t1.setFromMatrixPosition(c.matrixWorld).clone(), c.getWorldDirection(V()), true); }
    if (!P.dead) g.m.step(dt);
  }
  /** small arrows over the opponents */
  tags(P, on) {
    const g = this.g; let n = 0; if (on) for (const e of this.marks) if (!e.dead && n < 8 && (!e.o.sn || e.mode === 'peek')) { const s = this.tag[n++], off = g.gfx.scope.on && !g.vr.on; s.visible = !off; s.position.copy(e.pos); s.position.y += 2.6 + e.pos.distanceTo(P.head) * .012; } for (; n < 8; n++) this.tag[n].visible = false;
  }
}
const t5 = new THREE.Matrix4();

/** shooting from the hide: the four modes of the valley share the rifle, the wind and the glasses kept in Snipe */
class Hide extends Mode {
  static far = true; static valley = true;
  get far() { return true; } get scope() { return true; } get aid() { return false; } get gas() { return false; } get tally() { return false; }
  get s() { return this.g.snipe; }
  begin() { const g = this.g, P = g.player; P.pos.copy(POST); P.yaw = 0; P.head.copy(POST).setY(POST.y + 1.66); g.arm(); if (g.vr.on) g.vr.turned(); this.s.reset(); }
  frame(dt) { this.t += dt; this.s.update(dt); }
  plate(t, b) { this.s.plate(t, b); }
  watch() { return [this.status()[0], '']; }
  /** the points for the men or plates, and for hits to the head */
  result(win, acc) { const g = this.g; return { title: win ? '任務完了' : g.player.dead ? '戦死' : '時間切れ', score: this.s.points + g.stats.heads * 100, rows: this.rows(acc) }; }
}
const clock = t => { const m = Math.max(0, Math.ceil(t)); return `${m / 60 | 0}:${String(m % 60).padStart(2, '0')}`; };

/** four places farther and farther away, one after another */
export class Mission extends Hide {
  get duel() { return false; }
  begin() { super.begin(); this.s.ST = STAGES; this.s.time = { easy: 420, normal: 300, hard: 240 }[this.g.set.diff]; this.radioIn('狙撃任務', '谷の敵を、4つの地点の順に排除してください', 3); }
  radioIn(a, b, t) { this.g.hud.msg(a, b, t); this.g.audio.play('radio*', { gain: .5, vary: 0 }); }
  step(dt) {
    const g = this.g, S = this.s, P = g.player, T = g.time, duel = this.duel;
    if (S.gap < 0) S.time -= dt; if (S.time <= 0) { S.time = 0; g.finish(false); return; }
    const alive = S.marks.filter(e => !e.dead); if (S.gap < 0 && S.stage && (!alive.length || S.marks.some(e => e.o.boss && e.dead))) { const last = S.stage >= S.ST.length; S.gap = 4; g.hud.msg(duel ? last ? '最後の狙撃手を排除' : `${S.stage}人目を排除` : last ? '指揮官を排除' : `${S.ST[S.stage - 1].name}を制圧`, last ? '任務完了' : duel ? '次の相手が動き出します' : '次の地点へ', 3.4); } if (S.gap > 0 && (S.gap -= dt) <= 0) { S.gap = 0; S.next(); }
    let n = 0; for (const e of S.marks) if (!e.dead && e.glint && n < 2) { const s = S.gl[n++]; s.visible = true; e.eye(s.position).addScaledVector(t1.subVectors(P.head, s.position).normalize(), .7); const f = .55 + .45 * Math.sin(T * 9 + e.pos.x); s.material.color.setRGB(26 * f, 25 * f, 21 * f); const k = e.pos.distanceTo(P.head) * .0046 * (.8 + .3 * f); s.scale.setScalar(k); s.children[0].scale.setScalar(.42 / k); } for (; n < 2; n++) S.gl[n].visible = false;
    S.tags(P, !S.hard && (!duel || S.easy));
  }
  status() { const S = this.s, at = S.ST[Math.max(0, S.stage - 1)]; return [`${at.name}　${clock(S.time)}`, S.stage ? `残敵 ${S.marks.filter(e => !e.dead).length}　約${at.dist}m` : '']; }
  rows(acc) { const S = this.s, s = this.g.stats; return [['到達', `${S.ST[Math.max(0, S.stage - 1)].name}（${S.stage} / ${S.ST.length}）`], ['撃破', s.kills], ['命中率', acc + '%'], ['頭部命中', s.heads], ['残り時間', clock(S.time)]]; }
}

/** one marksman against another, five times */
export class Duel extends Mission {
  get duel() { return true; }
  begin() { Hide.prototype.begin.call(this); const S = this.s; S.ST = duels(); S.time = { easy: 300, normal: 220, hard: 170 }[this.g.set.diff]; S.hot = true; this.radioIn('狙撃手対決', 'レンズの反射を探し、撃たれる前に撃ってください', 4); }
}

/** the slope below the hide, held against five rushes */
export class Hold extends Hide {
  get scope() { return false; }
  begin() { super.begin(); const S = this.s, g = this.g; S.time = 0; S.wave = 0; S.todo = 0; S.left = 5; S.wt = 5; S.lanes ??= S.climb(); S.zero = 150; g.hud.msg('防衛線', '敵を陣地に近づけないでください。5人に突破されると終わりです', 5); g.audio.play('radio*', { gain: .5, vary: 0 }); }
  step(dt) { this.s.front(dt); this.s.tags(this.g.player, true); }
  status() { const S = this.s; return [S.wave ? `第${S.wave}波 / ${RUSH.length}` : '接敵準備', S.wave ? `残敵 ${S.todo + S.marks.filter(e => !e.dead).length}　突破 ${5 - S.left} / 5` : '']; }
  result(win, acc) { const r = super.result(win, acc); if (!win && !this.g.player.dead) r.title = '防衛線を突破された'; return r; }
  rows(acc) { const S = this.s, s = this.g.stats; return [['到達', `第${S.wave}波 / ${RUSH.length}`], ['突破された数', 5 - S.left], ['撃破', s.kills], ['命中率', acc + '%'], ['頭部命中', s.heads]]; }
}

/** steel out to 800 m for three minutes */
export class LongRange extends Hide {
  get chime() { return true; }
  begin() { super.begin(); const S = this.s, g = this.g; S.time = 180; S.wait = 3; S.hits = 0; S.steel(); g.ball.targets = S.t; S.t.forEach(t => { t.g.visible = true; t.up = true; t.a = 0; t.born = 0; t.anim(1); }); g.hud.msg('長距離射場', '200mから800mの鋼板。3分間', 4); }
  step(dt) {
    const g = this.g, S = this.s; if (S.wait > 0) { if ((S.wait -= dt) <= 0) g.audio.play('beep', { vary: 0, gain: .8 }); return; }
    S.time -= dt; if (S.time <= 0) { S.time = 0; g.finish(true); return; } for (const t of S.t) if (!t.up && (t.back -= dt) < 0) { t.up = true; t.v = 0; } for (const t of S.t) t.anim(dt);
  }
  status() { const S = this.s; return [S.wait > 0 ? '準備' : clock(S.time), `命中 ${S.hits}　得点 ${S.points}`]; }
  result(win, acc) { return { title: '訓練終了', score: this.s.points, rows: this.rows(acc) }; }
  rows(acc) { const S = this.s; return [['得点', S.points], ['命中', S.hits + '枚'], ['命中率', acc + '%'], ['頭部命中', this.g.stats.heads]]; }
}
