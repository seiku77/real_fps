// Drone sorties: three orders in a row, drawn at random from the jobs small drones do in today's wars, each under conditions of its own.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { G } from './gfx.js';
import { V, rnd, fmt, by, mix } from './mode.js';
import { Fpv, Osd, Vehicle, Trooper, HOME, path } from './drone.js';
const { clamp } = THREE.MathUtils, t1 = V(), t2 = V(), t3 = V(), UP = V(0, 1, 0), eul = new THREE.Euler(0, 0, 0, 'YXZ'), M = new THREE.Matrix4(), q1 = new THREE.Quaternion(), HOT = [2.6, 0, 2.6], CLEAR = [.00043, .011], ORDERS = 3;

// ---------------------------------------------------------------- things built here: a dugout, a dump of ammunition, a scout plane
/** collects simple shapes, one geometry for each material. Texture coordinates come from the place in space, so every plank is to scale */
class Kit {
  l = {};
  add(mat, g, [x, y, z], { s = [1, 1, 1], r = [0, 0, 0], c = [.6, .6, .6], shade = null, size = 1.1, bend = null } = {}) {
    g = (g.index ? g.toNonIndexed() : g).applyMatrix4(M.compose(t1.set(x, y, z), q1.setFromEuler(new THREE.Euler(...r)), t2.set(...s))); const P = g.attributes.position, n = P.count, uv = new Float32Array(n * 2), col = new Float32Array(n * 4); if (bend) { for (let i = 0; i < n; i++) { bend(t1.fromBufferAttribute(P, i)); P.setXYZ(i, t1.x, t1.y, t1.z); } g.computeVertexNormals(); }
    for (let i = 0; i < n; i += 3) { t1.fromBufferAttribute(P, i); t2.fromBufferAttribute(P, i + 1).sub(t1); t3.fromBufferAttribute(P, i + 2).sub(t1); t2.cross(t3); const a = Math.abs(t2.x), b = Math.abs(t2.y), d = Math.abs(t2.z); for (let k = i; k < i + 3; k++) { const X = P.getX(k), Y = P.getY(k), Z = P.getZ(k); uv.set(b > a && b > d ? [X / size, Z / size] : a > d ? [Z / size, Y / size] : [X / size, Y / size], k * 2); col.set([...c, shade ? shade(X, Y, Z) : clamp(.45 + Y * .5, .45, 1)], k * 4); } }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.BufferAttribute(col, 4)); (this.l[mat] ??= []).push(g); return this;
  }
  done() { return Object.entries(this.l).map(([m, l]) => [mergeGeometries(l), m]); }
}
const box = () => new THREE.BoxGeometry(1, 1, 1), rod = (r, l, n = 10) => new THREE.CylinderGeometry(r, r * .94, l, n), bag = () => { const g = new THREE.SphereGeometry(1, 12, 8), P = g.attributes.position; for (let i = 0; i < P.count; i++) { const f = a => Math.sign(a) * Math.abs(a) ** .72; P.setXYZ(i, f(P.getX(i)) * .31, f(P.getY(i)) * .085, f(P.getZ(i)) * .17); } g.computeVertexNormals(); return g; };
const SAND = [.56, .47, .33], EARTH = [.46, .37, .28], LOG = [.52, .42, .31], OLIVE = [.34, .38, .22], bump = (x, z) => Math.sin(x * 2.3 + z * 1.1) * .10 + Math.sin(z * 3.7 - x * 1.9) * .07 + Math.sin(x * 6.1 + z * 5.3) * .03;
const BUILD = {
  /** logs under earth, a doorway with sandbags to the front (-z) */
  dugout(aerial) {
    const K = new Kit(); K.add('ground', new THREE.SphereGeometry(1, 40, 22), [0, -.5, .7], { s: [3.5, 2.5, 3.1], c: EARTH, size: 2.6, shade: (x, y) => clamp(.55 + y * .3, .5, 1), bend: p => { const k = bump(p.x, p.z); if (p.y > 0) p.y += k; else p.x += k; if (p.z < -1.25) p.z = -1.25 + Math.min(0, p.z + 1.25) * .06; if (p.z < -.6 && Math.abs(p.x) < .8 && p.y < 1.36) p.z = Math.max(p.z, .2); } });
    K.add('conc', box(), [0, .62, .1], { s: [1.9, 1.5, .1], c: [.03, .03, .03], shade: () => .05 }); for (const k of [-1, 1]) { K.add('wood', rod(.09, 1.75), [k * .86, .72, -1.38], { c: LOG }); K.add('conc', box(), [k * .95, .62, -.6], { s: [.1, 1.5, 1.4], c: [.10, .09, .08], shade: () => .16 }); for (let y = 0; y < 8; y++) for (let i = 0; i < 3; i++) K.add('fabric', bag(), [k * (1.28 + i * .56 - (y % 2) * .22), .07 + y * .155, -1.46 - (y < 5 ? .10 : 0) + rnd(-.03, .03)], { r: [0, rnd(-.12, .12), rnd(-.05, .05)], c: SAND.map(v => v * rnd(.82, 1.08)), size: .5 }); for (let j = 0; j < 4; j++) for (let y = 0; y < 4 - (j >> 1); y++) K.add('fabric', bag(), [k * (1.08 + j * .10), .07 + y * .155, -1.86 - j * .5], { r: [0, Math.PI / 2 + rnd(-.2, .2), 0], c: SAND.map(v => v * rnd(.8, 1.05)), size: .5 }); }
    for (let i = 0; i < 5; i++) K.add('wood', rod(.10, 2.9), [rnd(-.1, .1), 1.48 + (i % 2) * .05, -1.52 + i * .19], { r: [0, rnd(-.03, .03), Math.PI / 2], c: LOG.map(v => v * rnd(.8, 1.1)), shade: () => .85 }); for (let i = 0; i < 9; i++) K.add('fabric', bag(), [-1.6 + i * .4, 1.66 + (i % 3) * .015, -1.40], { r: [0, rnd(-.1, .1), 0], c: SAND.map(v => v * rnd(.8, 1.05)), size: .5 });
    if (aerial) { const t = [.22, .23, .22]; K.add('paint', rod(.035, 5.6, 8), [1.5, 3.6, .9], { c: t }); for (const [y, l] of [[6.1, 1.5], [5.4, 1.1]]) { K.add('paint', rod(.016, l, 6), [1.5, y, .9], { r: [Math.PI / 2, 0, 0], c: t }); for (let i = 0; i < 6; i++) K.add('paint', rod(.010, .5 - i * .04, 5), [1.5, y, .9 - l / 2 + i * l / 5.2], { r: [0, 0, Math.PI / 2], c: t }); } K.add('paint', box(), [-1.7, 2.0, .6], { s: [.7, .5, .5], c: OLIVE }); K.add('paint', new THREE.CylinderGeometry(.42, .42, .06, 24), [-1.7, 2.55, .5], { r: [1.1, .3, 0], c: [.7, .7, .68] }); } return K.done();
  },
  /** boxes of shells and drums, half of them under a sheet */
  dump() {
    const K = new Kit(); for (let i = 0; i < 26; i++) { const row = i % 13, y = i / 13 | 0, a = row % 5, b = row / 5 | 0; K.add('wood', box(), [-1.7 + a * .92 + rnd(-.04, .04), .22 + y * .43, -1.0 + b * .66 + rnd(-.03, .03)], { s: [.86, .40, .56], r: [0, rnd(-.05, .05), 0], c: OLIVE.map(v => v * .85 * rnd(.8, 1.15)), size: .9 }); K.add('wood', box(), [-1.7 + a * .92, .22 + y * .43, -1.0 + b * .66], { s: [.07, .43, .60], c: LOG, size: .9 }); } for (let i = 0; i < 7; i++) K.add('paint', rod(.29, .88, 18), [2.75 + (i % 2) * .62, .44, -1.1 + (i >> 1) * .64], { c: OLIVE.map(v => v * rnd(.38, .55)) }); for (let i = 0; i < 9; i++) K.add('paint', rod(.075, .62, 12), [-2.3 + i * .19, .10, -1.75], { r: [Math.PI / 2, 0, 0], c: [.40, .40, .30] });
    K.add('fabric', new THREE.PlaneGeometry(4.6, 3.6, 30, 24), [-.5, 1.15, .1], { r: [-Math.PI / 2, 0, 0], c: OLIVE, size: 1.4, shade: () => .95, bend: p => { const ex = Math.max(0, Math.abs(p.x + .3) - 2.0), ez = Math.max(0, p.z < 0 ? -p.z - .05 : p.z - .95); p.y = Math.max(.04, 1.12 + bump(p.x * 1.4, p.z * 1.4) * .5 - (ex * 2.6 + ez * 2.0)); } }); return K.done();
  },
  /** the lid of a box, for a drone to wait on */
  crate() { const K = new Kit(); for (let i = 0; i < 4; i++) K.add('wood', box(), [0, .50, -.27 + i * .18], { s: [.78, .03, .17], c: LOG }); K.add('wood', box(), [0, .24, 0], { s: [.70, .48, .64], c: LOG.map(v => v * .8) }); for (const k of [-1, 1]) K.add('wood', box(), [k * .3, .25, 0], { s: [.07, .47, .69], c: LOG }); return K.done(); },
  /** a scout with fixed wings, nose to -z */
  plane() {
    const K = new Kit(), c = [.62, .64, .65], lit = () => 1, o = { c, shade: lit }; K.add('paint', new THREE.CapsuleGeometry(.15, 1.25, 8, 18), [0, 0, 0], { ...o, r: [Math.PI / 2, 0, 0] }); K.add('paint', rod(.045, 1.1, 10), [0, .05, 1.15], { ...o, r: [Math.PI / 2, 0, 0] }); K.add('paint', new THREE.SphereGeometry(.11, 16, 12), [0, -.15, -.35], { ...o, c: [.05, .05, .06] });
    for (const k of [-1, 1]) { K.add('paint', box(), [k * .86, .16, -.05], { ...o, s: [1.7, .035, .34], r: [0, 0, k * .05] }); K.add('paint', box(), [k * .30, .24, 1.55], { ...o, s: [.72, .022, .22], r: [0, 0, k * .62] }); } return K.done();
  },
};
const shelf = {}, model = (g, kind, mat) => { const G_ = new THREE.Group(); for (const [geo, m] of shelf[kind] ??= BUILD[kind.split('+')[0]](kind.includes('+'))) { const o = new THREE.Mesh(geo, mat(m)); o.castShadow = o.receiveShadow = true; G_.add(o); } return G_; };

/** something that stands still and can be hit like a vehicle */
class Site {
  v = 0; s = 0; t = 0; fire = 0; path = [];
  constructor(m, kind, p, yaw, name, o = {}) {
    const g = this.g = m.g, F = g.field; this.m = m; this.type = kind.split('+')[0]; this.name = name; this.hp = 100; this.pos = V(p.x, F.h(p.x, p.z), p.z); this.yaw = yaw; this.T = this.type === 'dugout' ? { name, size: [2.6, 1.9, 2.1], tall: o.tall || 2.6, pts: 300, arm: [100, 30, 30, 45], tip: '正面の入口を狙ってください' } : { name, size: [3.2, 1.5, 1.6], tall: 2.2, pts: 300, arm: [100, 100, 100, 100] }; Object.assign(this, o);
    this.mat = g.hangar.mats(F.amb, 1); this.root = model(g, kind, this.mat); this.ms = [...new Set(this.root.children.map(o => o.material))]; const n = F.normal(this.pos.x, this.pos.z, V(), 3); this.root.position.copy(this.pos); this.root.quaternion.setFromUnitVectors(UP, n).multiply(q1.setFromAxisAngle(UP, yaw)); g.gfx.scene.add(this.root); this.root.updateMatrixWorld(true); this.inv = this.root.matrixWorld.clone().invert(); this.mark = m.mark(name, this.pos, this.T.tall); this.mark.m.scale.multiplyScalar(1.45); if (this.hidden) { this.mark.text = '？'; this.mark.color = '#d9e3ff'; }
  }
  update(dt) {
    this.t += dt; this.mark.off = this.dead || this.quiet || !this.m.flying; if (this.dead) { if (this.pops > 0 && (this.pop = (this.pop ?? .3) - dt) < 0) { this.pops--; this.pop = rnd(.15, .7); const p = this.pos.clone().add(V(rnd(-2.6, 2.6), rnd(.4, 1.6), rnd(-1.8, 1.8))), g = this.g; g.fx.burst(p); for (let i = 0; i < 5; i++) g.fx.line(p, V(rnd(-1, 1), rnd(.5, 1.8), rnd(-1, 1)).normalize().multiplyScalar(rnd(14, 40)), .5, .014, [9, 3.6, .8], rnd(.6, 1.7), 9.8, false); g.audio.play('boom', { pos: p, ref: 20, gain: .8, rate: rnd(.95, 1.3) }); } this.burn(dt); return; }
    if (this.hidden && this.m.flying && this.m.pos.distanceTo(this.pos) < 85 && this.look(dt, this.m.pos)) { this.hidden = false; if (this.goal) { this.mark.text = this.name; this.mark.color = this.m.hot ? '#ff3000' : '#ffb14a'; this.m.g.hud.feed(`${this.name}を発見`); this.m.note = '目標を発見'; } else { this.quiet = true; this.m.g.hud.feed('無人の壕：異常なし'); this.m.note = '無人だった'; } this.m.noteT = 2.5; this.g.audio.play('beep', { gain: .3, rate: this.goal ? 1.7 : .8, vary: 0 }); } if (!this.hidden) this.mark.text = this.hp < 100 ? this.name + '↓' : this.name;
  }
  damage(n) { if (this.dead) return false; this.hp -= n; if (this.hp > 8) return false; this.dead = true; this.t = 0; this.mark.off = true; for (const m of this.ms) m.color.setRGB(.17, .15, .13); const g = this.g, p = this.pos.clone().setY(this.pos.y + 1); g.fx.explode(p); this.pops = this.type === 'dump' ? 13 : 2; if (this.type === 'dugout') { this.root.scale.y = .62; this.root.updateMatrixWorld(true); } for (let i = 0; i < 20; i++) g.fx.part({ p: p.clone().add(V(rnd(-1.6, 1.6), rnd(0, 1), rnd(-1.6, 1.6))), v: V(rnd(-4, 4), rnd(3, 10), rnd(-4, 4)), s: rnd(.8, 1.7), life: rnd(1, 2.6), c: [.30, .24, .18], a: .6, grow: 2.4, drag: 1.8 }); g.audio.play('boom', { pos: p, ref: 26, gain: 1.3, rate: .85, delay: .08 }); return true; }
  remove() { this.root.removeFromParent(); this.ms.forEach(m => m.dispose()); }
}
Site.prototype.hit = Vehicle.prototype.hit; Site.prototype.burn = Vehicle.prototype.burn; Site.prototype.look = Vehicle.prototype.look;

/** an unarmed scout plane going round above the valley; it swerves when something comes close */
class Scout {
  v = 0; s = 0; path = []; hp = 100; type = 'plane'; goal = true; t = 0; fire = 0;
  constructor(m, x, z) {
    const g = this.g = m.g, F = g.field; this.m = m; this.name = '偵察機'; this.T = { name: this.name, size: [1.7, .5, 1.6], tall: 1, pts: 500, arm: [100, 100, 100, 100] }; this.c = V(x, 0, z); this.R = rnd(80, 120); let y = 0; for (let i = 0; i < 24; i++) y = Math.max(y, F.h(x + Math.sin(i * .262) * this.R, z + Math.cos(i * .262) * this.R)); this.c.y = y + rnd(38, 58); this.a = Math.random() * 6.28; this.dir = Math.random() < .5 ? -1 : 1; this.sp = by(g, 13, 16, 19); this.r = by(g, 2.1, 1.7, 1.35);
    this.mat = g.hangar.mats(F.amb, 1.15); this.root = model(g, 'plane', this.mat); this.root.scale.setScalar(1.35); this.ms = [...new Set(this.root.children.map(o => o.material))]; g.gfx.scene.add(this.root); this.pos = V(); this.vel = V(); this.off = V(); this.motor = g.audio.motor(false, [95, 190, 420, 900, 14]); this.mark = m.mark(this.name, this.pos, 1); this.mark.m.scale.multiplyScalar(1.45); this.fly(1e-3);
  }
  fly(dt) { const m = this.m, near = m.flying && m.pos.distanceTo(this.pos) < 45; this.off.lerp(near ? t1.set(Math.sin(this.t * 1.3) * 9, Math.sin(this.t * 1.9) * 7, Math.cos(this.t * 1.1) * 9).multiplyScalar(by(this.g, .3, .7, 1.1)) : t1.set(0, 0, 0), 1 - Math.exp(-dt * 1.2)); this.a += this.dir * this.sp / this.R * dt; const o = this.pos.clone(); this.pos.set(this.c.x + Math.sin(this.a) * this.R, this.c.y + Math.sin(this.a * 2) * 4, this.c.z + Math.cos(this.a) * this.R).add(this.off); if (dt > 2e-3) this.vel.subVectors(this.pos, o).divideScalar(dt); else this.vel.set(Math.cos(this.a), 0, -Math.sin(this.a)).multiplyScalar(this.dir * this.sp); const l = this.vel.length() || 1; this.root.position.copy(this.pos); this.root.rotation.order = 'YXZ'; this.root.rotation.set(Math.asin(clamp(this.vel.y / l, -1, 1)), Math.atan2(-this.vel.x, -this.vel.z), this.dir * .35); this.motor.set(this.pos, .55, .5); }
  update(dt) {
    this.t += dt; this.mark.off = this.dead || !this.m.flying; this.mark.at.copy(this.pos).y += 1.6; if (!this.dead) { this.fly(dt); return; } if (this.down) { this.burn(dt); return; } const g = this.g, p = this.pos; this.vel.y -= 9.8 * dt; this.vel.multiplyScalar(Math.exp(-dt * .25)); p.addScaledVector(this.vel, dt); this.root.position.copy(p); this.root.rotation.x -= dt * .9; this.root.rotation.z += dt * 5; g.fx.part({ p: p.clone(), v: V(rnd(-.4, .4), .6, rnd(-.4, .4)), s: rnd(.3, .6), life: rnd(1.4, 2.6), c: [.04, .04, .04], a: .5, grow: 2.4, drag: .6 }); const y = g.field.h(p.x, p.z); if (p.y < y + .3) { p.y = y; this.down = true; this.t = 90; this.root.position.y = y + .15; g.fx.explode(p.clone()); g.audio.play('boom', { pos: p, ref: 20 }); }
  }
  hit(a, b, r = 0) { const d = t1.subVectors(b, a), l = d.length(); if (l < 1e-6) return null; d.divideScalar(l); const k = clamp(t2.subVectors(this.pos, a).dot(d), 0, l); return t2.copy(a).addScaledVector(d, k).distanceTo(this.pos) < this.r + r ? { t: k, face: 0 } : null; }
  damage(n) { if (this.dead) return false; this.hp -= n; if (this.hp > 8) return false; this.dead = true; this.motor.stop(); this.g.fx.explode(this.pos.clone()); return true; }
  remove() { this.motor.stop(); this.root.removeFromParent(); this.ms.forEach(m => m.dispose()); }
}
Scout.prototype.burn = Vehicle.prototype.burn;

// ---------------------------------------------------------------- the orders
const COND = {
  wind: { name: '強風', text: '強い風に流される' }, weak: { name: '電波が弱い', text: '低く飛ぶと電波が切れやすい' }, cell: { name: '電池が少ない', text: '電池は半分しかない' }, fog: { name: '霧', text: '霧で遠くが見えない' }, heat: { name: '熱映像', text: '熱い物が白く映るカメラを使う' }, wire: { name: '光ファイバー機', text: '妨害は受けないが、線の長さに限りがある' },
};
/** drones: spare machines on easy, normal, hard. limit: seconds. no: conditions that would spoil it */
const JOBS = {
  supply: { name: '補給線を断つ', text: '前線へ向かう輸送車を、着く前にすべて破壊する', what: '輸送車', drones: [8, 6, 5], limit: [230, 200, 180], no: ['weak'],
    make(m) { const g = m.g, r = m.route(), sp = by(g, 2.4, 2.9, 3.5); ['apc', 'lorry', 'lorry', 'lorry'].forEach((k, i) => { const c = m.car(k, r, 24 + (3 - i) * 19, sp, k === 'lorry'); m.men(c, 1); }); } },
  flee: { name: '逃走車両', text: '全速力で逃げる指揮車に追いつき、止める', what: '指揮車', drones: [4, 3, 2], limit: [110, 100, 90], no: ['weak', 'wire'],
    make(m) { m.car('lorry', m.road(0), 40, by(m.g, 8, 10, 12), true, '指揮車'); } },
  tank: { name: '戦車の弱点', text: '止まっている戦車を破壊する。装甲の薄い後ろを狙う', what: '戦車', drones: [4, 3, 2], limit: [150, 130, 110], no: [],
    make(m) { const [a, b] = m.places(2, 230, 470); m.men(m.park('tank', a, true), 3); m.men(m.park('apc', b, false), 2); } },
  jam: { name: '妨害電波の発信源', text: '近づくと映像が乱れる。電波が切れる前に妨害車へ突入する', what: '妨害車', drones: [5, 4, 3], limit: [150, 130, 110], no: ['wire', 'weak'],
    make(m) { const [a, b] = m.places(2, 260, 480); m.men(m.park('jam', a, true), 2); m.men(m.park('apc', b, false), 2); } },
  dugout: { name: '待避壕への突入', text: '土をかぶった壕は上からでは壊れない。正面の入口へ飛び込む', what: '待避壕', drones: [6, 5, 4], limit: [180, 160, 140], no: [],
    make(m) { for (const p of m.places(2, 190, 430)) m.men(m.site('dugout', p, '待避壕', true), 2); } },
  bomb: { name: '投下任務', text: '真上で止まり、照準の輪を合わせて爆弾を落とす', what: '目標', drones: [3, 2, 2], limit: [260, 230, 200], no: ['wire', 'weak', 'cell'], bomber: true, bombs: [8, 7, 6],
    make(m) { const [a, b, c] = m.places(3, 150, 330); m.park('lorry', a, true); m.site('dump', b, '弾薬', true); m.men(m.park('tank', c, true), 2); } },
  hunt: { name: '偵察機の迎撃', text: '上空を回る敵の偵察機に体当たりする', what: '偵察機', drones: [5, 4, 3], limit: [150, 130, 110], no: ['wire', 'fog', 'weak'], top: 38,
    make(m) { const s = new Scout(m, rnd(-90, 110), rnd(-330, -230)); m.cars.push(s); const [a] = m.places(1, 230, 420); m.men(m.park('apc', a, false), 2); } },
  depot: { name: '弾薬集積所', text: '見張りのいる弾薬集積所を爆破する', what: '集積所', drones: [4, 3, 3], limit: [150, 130, 110], no: [],
    make(m) { const [a, b, c] = m.places(3, 240, 480); m.men(m.site('dump', a, '集積所', true), 3); m.men(m.site('dump', b, '集積所', true), 2); m.men(m.park('apc', c, false), 1); } },
  seek: { name: '操縦拠点の捜索', text: '敵の操縦手が潜む壕は3か所のどれか。アンテナのある壕を探して入口へ突入する', what: '操縦拠点', drones: [5, 4, 3], limit: [220, 190, 165], no: ['wire'],
    make(m) { const l = m.places(3, 200, 440), k = Math.random() * 3 | 0; l.forEach((p, i) => { const s = m.site(i === k ? 'dugout+aerial' : 'dugout', p, i === k ? '操縦拠点' : '無人の壕', i === k, { hidden: true, tall: i === k ? 7 : 2.6 }); if (i === k) m.men(s, 3); }); } },
  wait: { name: '道端の待ち伏せ', text: '道端に降ろした機体で待つ。輸送車が来たら飛び立って突入する', what: '輸送車', drones: [4, 3, 2], limit: [140, 130, 120], no: ['weak', 'wind', 'fog'], wire: true, perch: true,
    make(m) { const g = m.g, r = m.road(0), s = rnd(.40, .56) * r.at(-1).l, sp = by(g, 5.5, 6.5, 8), a = m.car('apc', r, s - sp * 11 - 30, sp, false), b = m.car('lorry', r, s - sp * 11 - 52, sp, true); m.men(b, 1); const p = a.at(s, V()), q = a.at(s + 3, V()), d = q.sub(p).setY(0).normalize(), at = a.at(s - 45, V()); p.y = g.field.h(p.x, p.z); at.y = g.field.h(at.x, at.z) + 1.6; let best = null; for (const k of [-1, 1]) for (const o of [8, 10, 12, 15, 18]) { const x = p.x + d.z * k * o, z = p.z - d.x * k * o, y = g.field.h(x, z), n = g.field.normal(x, z).y, rough = m.level_(x, z), c = (y - p.y) + n * 6 - m.wood(x, z, 3.5) * 9 - (rough > 8 ? 20 : rough * 2) - (g.field.blocked(V(x, y + .8, z), at) ? 14 : 0); if (!best || c > best.c) best = { c, x, y, z }; } m.nest = V(best.x, best.y + .66, best.z); m.watch = a.at(s - 34, V()); m.watch.y = g.field.h(m.watch.x, m.watch.z) + 1.4; m.box = V(best.x, best.y, best.z); } },
};
export const JOB_KEYS = Object.keys(JOBS);
let before = [];

export class Sortie extends Fpv {
  static wait = '出撃命令を受けています'; get aid() { return false; }
  begin() {
    const g = this.g; this.cars = []; this.bombs = []; this.log = []; this.turn = this.spent = 0; this.alarm = 0; this.used = this.no = 0; this.view = 'wait'; this.vt = 1; this.yaw = this.pitch = this.bank = this.yr = 0; this.gust = 0; g.player.pos.set(0, 36, -.62); g.player.yaw = 0; if (g.vr.on) g.vr.turned();
    this.motor = g.audio.motor(true); this.osd = new Osd(); this.setup(true); this.aim = this.ring(); this.deck = this.draw(); before = this.deck; this.deal();
  }
  /** three orders, none of them twice, and others than the last time */
  draw() { const l = mix(JOB_KEYS); return [...l.filter(k => !before.includes(k)), ...before].slice(0, ORDERS); }
  weather(J) { if (Math.random() < .22) return null; return mix(Object.keys(COND).filter(k => !J.no.includes(k)))[0]; }
  // ---------- what the orders are made of
  road(i) { return path([...this.g.field.meta.roads[i]]); }
  route() { const R = this.g.field.meta.roads, a = R[0].filter(p => p[0] > 104 && p[0] < 402); return Math.random() < .5 ? path([...a, ...R[2]]) : path([...R[0].filter(p => p[0] < 330 && p[0] > -330)]); }
  goal(c, on) { c.goal = on; if (!on) c.mark.color = '#c8cbc2'; return c; }
  car(kind, route, s, sp, on, name) { const c = new Vehicle(this, kind, route, s, sp); if (name) c.name = name; this.cars.push(c); return this.goal(c, on); }
  park(kind, p, on) { const w = [V(p.x, 0, p.z)]; w.yaw = p.yaw; return this.car(kind, w, 0, 0, on); }
  site(kind, p, name, on, o) { const c = new Site(this, kind, p, p.yaw, name, { ...o, goal: on }); this.cars.push(c); return c; }
  men(c, n) { for (let i = 0; i < n; i++) { const off = [(i % 2 ? -1 : 1) * rnd(3.6, 6), rnd(-6, 6)], p = V(off[0], 0, off[1]).applyMatrix4(c.root.matrixWorld); this.put(new Trooper(this, p, c.speed ? c : null, off)); } }
  /** how many trees stand within r */
  wood(x, z, r) { const T = this.g.field.trees; let n = 0; for (let i = 0; i < T.length; i += 7) if (T[i + 5] < 5 && Math.abs(T[i] - x) < r && Math.abs(T[i + 2] - z) < r) n++; return n; }
  /** open spots beside the roads, between two distances from the pilot */
  places(n, near, far) {
    const F = this.g.field, R = F.meta.roads.flat().filter(p => { const d = Math.hypot(...p); return d > near && d < far && Math.abs(p[0]) < 300; }), l = []; let best = null; for (let i = 0; i < 90 && l.length < n; i++) { const [a, b] = R[Math.random() * R.length | 0], k = Math.random() * 6.28, o = rnd(9, 26), [x, z] = [a + Math.sin(k) * o, b + Math.cos(k) * o], gap = Math.min(999, ...l.map(p => Math.hypot(p.x - x, p.z - z))); if (gap < 45 || this.wood(x, z, i < 60 ? 6 : 3.5)) continue; const c = this.level_(x, z); if (c > (i < 60 ? .9 : 1.6)) { if (!best || c < best.c) best = { x, z, c }; continue; } l.push({ x, z }); }
    while (l.length < n) { const [x, z, yaw] = this.free(rnd(-60, 120), -rnd(near, far)); l.push({ x, z, yaw }); } for (const p of l) p.yaw = Math.random() * 6.28; return l;
  }
  /** how uneven the ground is, 9 if something stands there */
  level_(x, z) { const F = this.g.field, y = F.h(x, z); let m = 0; for (let k = 0; k < 8; k++) { const b = k * .785, p = V(x + Math.cos(b) * 5, 0, z + Math.sin(b) * 5); p.y = F.h(p.x, p.z); m = Math.max(m, Math.abs(p.y - y)); if (F.bvh.raycastFirst(new THREE.Ray(V(p.x, p.y + 12, p.z), V(0, -1, 0)), THREE.DoubleSide, 0, 11.6)) return 9; } return m; }
  // ---------- one order after another
  wipe() { const g = this.g; this.cars.forEach(c => c.remove()); this.cars = []; g.enemies.forEach(e => e.remove()); g.enemies = []; this.marks.forEach(m => m.remove()); this.marks = []; this.bombs.forEach(b => b.o.removeFromParent()); this.bombs = []; g.ball.clear(); g.fx.clear(); this.crate?.removeFromParent(); this.crate = null; this.own?.free(); this.own = null; this.nest = null; this.inc = []; }
  deal() {
    this.wipe(); const g = this.g, k = this.deck[this.turn], J = this.J = JOBS[k]; this.key = k; this.done = this.over = false; this.no = 0; this.total = by(g, ...J.drones); this.left = by(g, ...J.limit); this.flat = !!J.bomber; this.top = J.bomber ? 15 : J.top || 31; this.cruise = J.bomber ? 8 : 17; this.seat = J.bomber ? V(0, -.16, -.10) : V(0, .029, -.128); this.cell = J.bomber ? 1.9 : 1; this.weak = 0; this.wire = 0; this.flown = 0; this.note = ''; this.noteT = 0; this.perch = !!J.perch; this.hold = J.perch ? 90 : 9; this.home = HOME;
    J.make(this); this.goals = this.cars.filter(c => c.goal); this.cond = this.weather(J); const C = this.cond; if (this.perch) { this.home = this.nest; this.crate = model(g, 'crate', g.hangar.mats(g.field.amb, 1)); this.crate.position.copy(this.box).y -= .03; g.gfx.scene.add(this.crate); }
    this.own = g.hangar.craft(J.bomber ? 'hexa' : 'quad', g.field.amb); g.gfx.scene.add(this.own); if (C === 'weak') this.weak = .14; if (C === 'cell') this.cell *= .62; if (C === 'wire' || J.wire) this.wire = J.wire ? 600 : Math.round((Math.max(...this.goals.map(c => c.pos.distanceTo(HOME))) * 1.35 + 260) / 50) * 50; this.gale = C === 'wind' ? V(rnd(-1, 1), 0, rnd(-1, 1)).normalize().multiplyScalar(by(g, 4, 6, 8) * (J.bomber ? .45 : 1)) : null; G.uHaze.value.set(...(C === 'fog' ? [by(g, .0075, .0100, .0130), .002] : CLEAR)); G.uMist.value = +(C === 'fog'); this.warm(C === 'heat');
    this.intro = true; this.view = 'recon'; this.vt = 8; this.flying = false; this.fail = false; this.focus(); this.radio(); if (!g.vr.on) { const e = document.querySelector('.tb-fire'); if (e) e.textContent = J.bomber ? '投下' : '起爆'; }
  }
  /** everything warm glows for the heat camera */
  warm(on) { this.hot = on; if (!on) return; for (const m of this.marks) { m.ink = '#ff3000'; m.color = '#ff3000'; } const set = (m, k) => { m.emissive.setRGB(...HOT.map(v => v * k)); m.emissiveIntensity = 1; }; for (const c of this.cars) for (const m of c.ms) set(m, c instanceof Site ? .10 : c.T.gun || c.speed ? 1 : .6); for (const e of this.g.enemies) e.root.traverse(o => o.isMesh && o.material.emissive && set(o.material, .8)); }
  /** the second drone looks at the first target that is left */
  focus() { const c = this.goals.find(c => !c.dead) || this.goals[0]; this.eye = c; this.hitAt = c.pos.clone(); this.from = c.pos.clone().sub(HOME).setY(0).normalize(); if (c.hidden) this.hitAt.copy(this.cars[0].pos); this.ra = this.gap(); }
  won() { return this.goals.every(c => c.dead); }
  next() {
    super.next(); const J = this.J, c = this.goals.filter(c => !c.dead).sort((a, b) => a.pos.distanceTo(this.home) - b.pos.distanceTo(this.home))[0]; this.flown = 0; this.lq = 1; this.load = J.bomber ? by(this.g, ...J.bombs) : 0; this.wet = 0; this.pos.copy(this.home); const T = this.perch ? this.watch : c?.hidden ? this.cars[0].pos : c?.pos; if (T) { this.yaw = Math.atan2(-(T.x - this.pos.x), -(T.z - this.pos.z)); this.pitch = J.bomber ? -.35 : clamp(Math.atan2(T.y - this.pos.y, Math.hypot(T.x - this.pos.x, T.z - this.pos.z)) * .6, -.3, .25); } if (this.perch) { this.vt = this.hold; this.pitch = .02; this.up = false; }
  }
  fly(dt, u) { if (this.view === 'recon' && this.intro && (u.go || u.boom) && this.vt < 7.2) { this.vt = 0; u = { ...u, go: 0, boom: 0 }; } super.fly(dt, u); }
  steer(dt, u) {
    if (this.perch && !this.up) { this.up = true; this.vel.y = 5; this.pos.y += .25; } if (this.gale) { const t = this.t; this.vel.addScaledVector(this.gale, dt * 1.5 * (.75 + .45 * Math.sin(t * .7) + .25 * Math.sin(t * 2.3))); this.gust = Math.max(this.gust, .05 + .04 * Math.sin(t * 3.1)); } this.wet -= dt; const a = this.pos.x, b = this.pos.y, c = this.pos.z; super.steer(dt, u); this.flown += Math.hypot(this.pos.x - a, this.pos.y - b, this.pos.z - c);
  }
  /** the red button: the charge, or one bomb of a machine that comes back */
  act() {
    if (!this.J.bomber) { this.boom({}); return; } if (this.wet > 0 || this.load <= 0 || this.fail) return; this.wet = .45; this.load--; const g = this.g, o = new THREE.Mesh(shelf.bomb ??= new THREE.CapsuleGeometry(.05, .16, 4, 10), new THREE.MeshStandardMaterial({ color: 0x23261c, roughness: .7 })); o.position.copy(this.pos).y -= .3; g.gfx.scene.add(o); this.bombs.push({ o, p: o.position, v: this.vel.clone() }); g.stats.shots++; g.audio.play('pin', { gain: .7 });
  }
  fall(dt) {
    const g = this.g; for (const b of [...this.bombs]) { b.v.y -= 9.8 * dt; const a = b.p.clone(), e = a.clone().addScaledVector(b.v, dt), d = e.clone().sub(a), l = d.length(); d.divideScalar(l || 1); let hit = null; for (const c of this.cars) { const h = c.pos.distanceToSquared(a) < 400 && c.hit(a, e, .08); if (h && (!hit || h.t < hit.t)) hit = { t: h.t, car: c, face: h.face }; } const h = g.field.ray(a, d, l); if (h && (!hit || h.distance < hit.t)) hit = { t: h.distance }; b.o.quaternion.setFromUnitVectors(UP, d); if (!hit) { b.p.copy(e); continue; }
      b.p.copy(a).addScaledVector(d, hit.t); b.o.removeFromParent(); b.o.material.dispose(); this.bombs.splice(this.bombs.indexOf(b), 1); const p = b.p.clone(), k = g.stats.kills; g.fx.explode(p.clone()); g.explosion(p, 0); this.alarm = 14; const { down, any } = this.blast(p, hit.car, hit.face); if (any || g.stats.kills > k) { g.stats.hits++; g.hud.hit(down > 0); } if (down) { this.hitAt = p; this.from.copy(p).sub(HOME).setY(0).normalize(); } }
  }
  /** where a bomb would land if it were let go now */
  ring() { const m = this.add(new THREE.Mesh(new THREE.RingGeometry(.82, 1, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false, transparent: true, opacity: .9, toneMapped: false }))); m.add(new THREE.Mesh(new THREE.CircleGeometry(.12, 16).rotateX(-Math.PI / 2), m.material)); m.visible = false; m.renderOrder = 54; m.children[0].renderOrder = 54; return m; }
  sight() {
    const on = this.J.bomber && this.view === 'fly' && !this.fail; this.aim.visible = on; if (!on) return; const p = this.pos.clone(), v = this.vel.clone(), F = this.g.field; p.y -= .3; for (let i = 0; i < 160; i++) { v.y -= 9.8 * .05; p.addScaledVector(v, .05); if (p.y < F.h(p.x, p.z)) break; } let on_ = false, y = F.h(p.x, p.z); for (const c of this.cars) if (!c.dead && Math.hypot(c.pos.x - p.x, c.pos.z - p.z) < 6) { const h = c.hit(V(p.x, c.pos.y + 9, p.z), V(p.x, c.pos.y - 1, p.z), .1); if (h) { on_ = true; y = c.pos.y + 9 - h.t; } } this.aim.position.set(p.x, y + .1, p.z); this.aim.scale.setScalar(Math.max(.9, this.pos.distanceTo(p) * .035)); this.aim.material.color.set(on_ ? '#ff5a3c' : '#ffffff'); this.drop = Math.max(0, this.pos.y - y);
  }
  link(dt) { if (!this.wire) { super.link(dt); return; } this.jammed = 0; this.lost = 0; this.lq += (1 - this.lq) * Math.min(1, dt * 4); if (this.flown > this.wire && !this.fail) { this.fail = true; this.spin = .6; this.why = 'ファイバーが切れました'; } this.drain(dt); }
  /** the order cannot be carried out any more */
  lose(why) { if (this.over || this.done) return; this.over = true; this.flying = false; this.fail = false; this.view = 'recon'; this.vt = 3.8; this.why = ''; this.last = why; const c = this.goals.find(c => !c.dead); if (c) { this.hitAt = c.pos.clone(); this.from = c.pos.clone().sub(HOME).setY(0).normalize(); this.ra = this.gap(); this.eye = c; } this.say('任務失敗', why, 3.2); this.radio(); }
  win() { this.done = true; this.flying = false; this.fail = false; this.view = 'recon'; this.vt = 4.6; this.eye = null; const c = this.goals.at(-1); this.hitAt ??= c.pos.clone(); this.ra = this.gap(); this.say('任務達成', this.J.name, 3); }
  book() { const g = this.g, spare = Math.max(0, this.total - this.no); this.log.push({ name: this.J.name, ok: this.done }); if (this.done) this.score = (this.score || 0) + 600 + spare * 150 + Math.round(Math.max(0, this.left)) * 3; this.spent += Math.min(this.no, this.total); this.turn++; if (this.turn >= this.deck.length) g.finish(this.log.filter(l => l.ok).length * 2 > this.deck.length); else this.deal(); }
  update(dt) {
    const g = this.g, live = !this.done && !this.over; this.alarm -= dt; this.noteT -= dt; for (const c of this.cars) c.update(dt); this.fall(dt); for (const c of this.cars) if (c.goal && c.hidden) c.mark.text = '？'; for (const c of this.cars.filter(c => c.through && !c.dead)) { if (c.goal) { if (live && !this.intro) this.lose(`${c.name}に逃げられました`); } else { c.remove(); c.mark.off = true; this.cars.splice(this.cars.indexOf(c), 1); } } this.vt -= dt;
    if (live && !this.intro && this.view !== 'recon' && (this.left -= dt) <= 0) this.lose('時間切れ'); if (!this.done && !this.over && this.view === 'fly' && this.won()) this.win();
    if (this.view === 'wait') { if (this.vt <= 0) { this.view = 'fly'; this.flying = true; g.audio.play('beep', { gain: .3, rate: 1.4, vary: 0 }); } }
    else if (this.view === 'fly') { this.link(dt); if (this.J.bomber && !this.load && !this.bombs.length && this.view === 'fly' && !this.fail) { this.flying = false; this.view = 'recon'; this.vt = 3; this.focus(); this.say('爆弾を使い切りました', this.no < this.total ? `残り ${this.total - this.no}機` : '', 2.4); } }
    else if (this.view === 'snow') { if (this.vt <= 0) { this.view = 'recon'; this.vt = this.done ? 4.6 : 3.4; this.eye = null; this.ra = this.gap(); this.say(this.last, this.done ? '任務達成' : `残り ${this.total - this.no}機`, 2.6); } }
    else if (this.vt <= 0) { if (this.intro) { this.intro = false; this.next(); } else if (this.done || this.over) { this.book(); return; } else if (this.no >= this.total) this.lose('機体を使い切りました'); else this.next(); }
    this.tidy(14);
  }
  film(dt) {
    if (this.view === 'recon' && this.eye) this.hitAt.lerp(this.eye.hidden ? this.cars[0].pos : this.eye.pos, 1 - Math.exp(-dt * 5)); super.film(dt); if (this.J.bomber) this.own.visible = false; this.sight(); if (this.hot) { if (this.gog) this.gog.mat.uniforms.k.value.x = 3; else this.g.gfx.mOut.uniforms.fpv.value.x = 3; }
  }
  // ---------- words
  goalText() { const n = this.goals.length, d = this.goals.filter(c => c.dead).length; return `${this.J.what}を${this.key === 'hunt' ? '撃墜' : '破壊'} ${d}/${n}`; }
  condText() { return [this.J.wire && COND.wire, COND[this.cond]].filter((c, i, a) => c && a.indexOf(c) === i); }
  /** the order itself, written over the pictures of the second drone */
  paper(put, W, H, x) {
    if (!this.intro) return false; x.fillStyle = 'rgba(6,8,7,.62)'; x.fillRect(0, 0, W, 212); x.fillRect(0, H - 118, W, 118); put(`出撃命令 ${this.turn + 1}/${this.deck.length}`, 60, 62, 'left', '#ffbf66', 24); put(this.J.name, 60, 118, 'left', '#fff', 46); const T = this.J.text, cut = T.length > 30 ? T.indexOf('。') + 1 || T.indexOf('、') + 1 : 0; put(cut ? T.slice(0, cut) : T, 60, 160, 'left', '#fff', 25); if (cut) put(T.slice(cut), 60, 194, 'left', '#fff', 25);
    const C = this.condText(); put(C.length ? `条件：${C.map(c => c.name).join('・')}` : '条件：なし', 60, H - 74, 'left', '#ffbf66', 25); put(C.at(-1)?.text || '天候、電波とも良好', 60, H - 36, 'left', '#fff', 23); put(`機体 ${this.total}　制限 ${fmt(this.left)}`, W - 60, H - 74, 'right', '#fff', 25); return true;
  }
  extra(put, W, H) {
    if (this.g.vr.on) put(`${this.goalText()}　${fmt(this.left)}`, W / 2, 54, 'center', this.left < 20 ? '#ff7a5c' : '#fff', 24); if (this.wire) put(`残線${Math.max(0, Math.round(this.wire - this.flown))}m`, 60, 560, 'left', this.wire - this.flown < 120 ? '#ff7a5c' : '#fff'); if (this.J.bomber) put(`爆弾 ${this.load}　落下 ${Math.round(this.drop || 0)}m`, W / 2, 560, 'center'); if (this.gale) { const a = Math.atan2(this.gale.x, -this.gale.z) + this.yaw, i = Math.round(((a / 6.2832) % 1 + 1) * 8) % 8; put(`風 ${'↑↗→↘↓↙←↖'[i]}`, 60, 524); } if (this.noteT > 0) put(this.note, W / 2, H / 2 + 120, 'center', '#ffbf66', 30);
  }
  hint() { const t = this.g.input.touch, J = this.J; if (!J) return ''; if (this.intro) return t ? '赤いボタンで開始' : 'クリックで開始'; if (this.view === 'recon') return this.done || this.over || t ? '' : 'クリックで次の機体'; if (this.perch && this.view === 'wait') return t ? '左を上に倒すと離陸' : 'W か Space で離陸'; if (this.air > 14 || this.view !== 'fly') return ''; if (J.bomber) return t ? '下を向いて輪を合わせ、投下ボタン' : 'マウスで下を向く　W A S D 移動　Space / Ctrl 上下　左クリック 投下'; return t ? '左で前後左右　右で向き　加速ボタンで突入' : 'W 前進　マウス 向き　Shift 加速　Space / Ctrl 上下　当たれば爆発'; }
  status() { if (!this.J || this.intro) return ['', '']; return [`命令 ${Math.min(this.turn + 1, this.deck.length)}/${this.deck.length}　${this.goalText()}`, `機体 ${Math.max(0, this.total - this.no + (this.view === 'wait' || this.view === 'fly' ? 1 : 0))}　残り ${fmt(this.left)}`]; }
  result() { const s = this.g.stats, n = this.log.filter(l => l.ok).length, N = this.deck.length; return { title: n === N ? '全任務を達成' : n * 2 > N ? '作戦成功' : '作戦失敗', score: (this.score || 0) + (n === N ? 1000 : 0), rows: [...this.log.map(l => [l.name, l.ok ? '達成' : '失敗']), ['使った機体', `${this.spent}機`], ['命中', `${s.hits} / ${s.shots}`], ['時間', fmt(s.time)]] }; }
  end() { this.wipe(); this.motor?.stop(); this.setup(false); G.uHaze.value.set(...CLEAR); G.uMist.value = 0; }
}
