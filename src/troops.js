// Special opponents: each one asks for a different answer. Built on the ordinary rifleman, with other weapons, armour and habits.
import * as THREE from 'three';
import { Enemy, RIFLE } from './enemy.js';
import { DEFS } from './weapons.js';
import { patchDyn } from './gfx.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), rnd = (a, b) => a + Math.random() * (b - a), t1 = V(), t2 = V(), UP = V(0, 1, 0);
const PARTS = { pistol: ['pistol', 'slide', 'ptrigger', 'pmag'], m870: ['g_body', 'g_bolt', 'g_trig', 'g_pump'], m249: ['b_body', 'b_bolt', 'b_trig', 'b_cover', 'b_handle', 'b_fold', 'b_pouch'], rpg7: ['q_body', 'q_ham', 'q_trig', 'q_rocket'] };
const cache = {};
/** a curved, slightly rounded plate: w wide, h high, d thick, bent by k around the vertical axis */
function plate(w, h, d, k, r = .03) {
  const key = [w, h, d, k, r].join(); if (cache[key]) return cache[key]; const g = new THREE.BoxGeometry(w, h, d, 14, 14, 1), p = g.attributes.position; for (let i = 0; i < p.count; i++) { let x = p.getX(i), y = p.getY(i); const X = w / 2 - r, Y = h / 2 - r, ax = Math.abs(x), ay = Math.abs(y); if (ax > X && ay > Y) { const dx = ax - X, dy = ay - Y, m = Math.max(dx, dy), l = Math.hypot(dx, dy) || 1, s = m / l; x = Math.sign(x) * (X + dx * s); y = Math.sign(y) * (Y + dy * s); } p.setXYZ(i, x, y, p.getZ(i) - k * x * x); } g.computeVertexNormals(); return cache[key] = g;
}
const metal = (e, c, r = .5, m = .3) => { const q = patchDyn(new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m }), { amb: e.s.amb }); (e.mats ??= []).push(q); return q; };
/** fix a part to a bone; at: position on the standing body */
function wear(e, bone, geo, mat, at, rx = 0, ry = 0) { const m = new THREE.Mesh(geo, mat), s = e.s; m.position.set(...at).sub(s.rest[bone]); m.rotation.set(rx, ry, 0, 'YXZ'); m.castShadow = m.receiveShadow = true; s.bones[bone].add(m); return m; }
function carry(e, k) {
  const s = e.s, geo = e.g.arms.geo, d = DEFS[k], [a, ...rest] = PARTS[k]; s.gun.material.dispose(); s.gun.geometry = geo[a]; s.gun.material = s.F.gunMat(s.amb, false, geo[a].userData.set); e.parts = {}; for (const p of rest) { const m = e.parts[p] = new THREE.Mesh(geo[p], s.gun.material); m.castShadow = true; m.frustumCulled = false; s.gun.add(m); } s.hold = { R: d.R, L: d.L }; s.mz = d.bore.clone();
}
class Special extends Enemy {
  static scale = 1;
  constructor(g, pos, diff) { super(g, pos, diff); this.hp = diff.hp * (this.constructor.tough || 1); this.full0 = this.hp; }
  band(c) { const m = metal(this, c, .9, 0); for (const s of ['L', 'R']) { const a = this.s.rest['uarm' + s], b = this.s.rest['farm' + s], q = new THREE.Mesh(cache.band ??= new THREE.CylinderGeometry(.064, .062, .055, 18, 1, true), m); q.position.copy(b).sub(a).multiplyScalar(.52); q.quaternion.setFromUnitVectors(UP, t1.copy(b).sub(a).normalize()); m.side = THREE.DoubleSide; q.castShadow = true; this.s.bones['uarm' + s].add(q); } }
  remove() { super.remove(); this.mats?.forEach(m => m.dispose()); }
}

/** runs at the player with a shotgun */
export class Rusher extends Special {
  static tough = 1.1;
  constructor(g, pos, diff) { super(g, pos, diff); this.name = '突撃兵'; this.kind = 'rush'; carry(this, 'm870'); this.tint([.74, .60, .52]); this.band(0xa01c12); this.w = { ...RIFLE, mag: 6, cool: .1, rest: [.85, 1.25], speed: 400, dmg: .62, pel: 7, cone: .045, snd: 'buck*', rel: 3, err: .8, max: 17, n: () => 1 }; this.mag = 6; this.near = 5; this.dash = 9; this.adv = 2.5; this.role = null; }
  update(dt) { if (!this.dead && this.known && this.state !== 'flee' && this.g.time - this.knownT < 6 && this.rel <= 0) this.state = 'rush'; super.update(dt); }
}
/** walks behind a bulletproof shield. Legs, flanks, blasts and heavy rifles get through */
export class Shield extends Special {
  constructor(g, pos, diff) {
    super(g, pos, diff); this.name = '盾兵'; this.kind = 'shield'; carry(this, 'pistol'); this.tint([.46, .50, .56]); this.w = { ...RIFLE, mag: 12, cool: .34, rest: [.8, 1.6], speed: 370, dmg: .85, snd: 'pistol*', far: 'pistol*', rel: 2.2, err: 1.1, max: 45, n: () => 1 + (Math.random() * 3 | 0) }; this.mag = 12; this.near = 4.5; this.adv = 1.35; this.stoop = .42; this.bold = true; this.s.brace = V(.10, 1.20, .40); this.up = true;
    const G = this.sh = new THREE.Group(), body = metal(this, 0x14171a, .55, .25), rim = metal(this, 0x3b3f42, .5, .5), glass = metal(this, 0x3c4a4c, .08, .6); const add = (geo, m, x, y, z) => { const q = new THREE.Mesh(geo, m); q.position.set(x, y, z); q.castShadow = q.receiveShadow = true; G.add(q); }; add(plate(.58, 1.22, .014, .45, .06), body, 0, 0, 0); add(plate(.40, .15, .006, .45, .02), glass, 0, .40, .010); for (const y of [.31, .49]) add(plate(.44, .022, .012, .45, .008), rim, 0, y, .010); add(plate(.30, .05, .004, .45, .01), rim, 0, .02, .010); for (const x of [-.24, .24]) for (const y of [-.5, -.1, .24, .56]) add(cache.rivet ??= new THREE.SphereGeometry(.012, 8, 6), rim, x, y, .010 - .45 * x * x); this.s.root.add(G); this.place();
  }
  place() { const s = this.s, c = s.crouch; this.sh.position.set(.02, .98 - c * .34, .52); this.sh.rotation.set(-.05 + (this.jolt || 0) * .22, 0, 0); }
  update(dt) {
    if (!this.dead && this.known && this.g.time - this.knownT < 6) this.state = 'rush'; super.update(dt); if (!this.dead) { this.jolt = Math.max(0, (this.jolt || 0) - dt * 5); this.place(); return; }
    if (this.fell === undefined) { this.fell = 0; this.s.root.updateMatrixWorld(true); this.g.gfx.scene.attach(this.sh); } if (this.fell < 1) { this.fell = Math.min(1, this.fell + dt * 1.9); const k = this.fell ** 2; this.sh.rotation.order = 'YXZ'; this.sh.rotation.set(k * Math.PI / 2 * .985, this.yaw, 0); const y = .62 * (1 - k) + .035; this.sh.position.y = Math.max(.035, y); if (this.fell === 1) this.g.audio.play('metalstep*', { pos: this.sh.position, gain: 1.4, rate: .7 }); }
  }
  hitTest(o, d, max) { const s = Math.sin(this.yaw), c = Math.cos(this.yaw), dn = d.x * s + d.z * c, r = super.hitTest(o, d, max); if (dn > -.05) return r; const y0 = this.pos.y + .98 - this.s.crouch * .34, t = ((this.pos.x + s * .52 - o.x) * s + (this.pos.z + c * .52 - o.z) * c) / dn; if (t < 0 || t > (r ? r.t : max)) return r; const x = (o.x + d.x * t - this.pos.x) * c - (o.z + d.z * t - this.pos.z) * s, y = o.y + d.y * t - y0; return Math.abs(x - .02) < .29 && Math.abs(y) < .61 ? { t, part: 'shield' } : r; }
  /** true: the shield stopped it */
  guard(part, b, d) { if (part !== 'shield' || b.dmg * b.e >= 88) return false; this.jolt = 1; this.cool = Math.max(this.cool, .22); this.hear(this.g.player.pos, 1); if (!b.vol || !b.vol.rung) { if (b.vol) b.vol.rung = true; this.g.audio.play('metal*', { pos: b.p, ref: 5, gain: 1.1 }); } this.g.hud.hit(false, false, true); return true; }
  remove() { super.remove(); this.sh.removeFromParent(); }
}
/** thick plates and a machine gun: slow, never hides. Aim for the head or use explosives */
export class Heavy extends Special {
  static tough = 3;
  constructor(g, pos, diff, boss = 0) {
    super(g, pos, diff); this.name = boss ? '指揮官' : '重装兵'; this.kind = boss ? 'boss' : 'heavy'; if (boss) { this.hp *= 1.5 + boss * .35; this.full0 = this.hp; } this.boss = boss; carry(this, 'm249'); this.tint(boss ? [.55, .30, .26] : [.42, .43, .42]); this.w = { ...RIFLE, mag: 100, cool: .076, rest: [.7, 1.4], speed: 900, dmg: .62, snd: 'saw*', rel: 5, err: 1.5, aim: 1.7, max: 60, n: d => 9 + (Math.random() * 12 | 0) }; this.mag = 100; this.near = boss ? 8 : 11; this.adv = 1.45; this.bold = true;
    const c = boss ? 0x33100c : 0x23271f, M = metal(this, c, .62, .35), D = metal(this, 0x0d0f10, .16, .5), E = metal(this, 0x4b4d48, .5, .6), R = this.s.rest, ch = R.chest, nk = R.neck, hd = R.head; // breastplate, belly plate, collar, back, shoulders, thighs, face shield
    wear(this, 'chest', plate(.40, .35, .034, 1.6, .05), M, [0, (ch.y + nk.y) / 2 + .015, ch.z + .190], -.10); wear(this, 'spine', plate(.37, .20, .028, 1.5), M, [0, R.spine.y + .045, R.spine.z + .185]); wear(this, 'chest', plate(.26, .06, .016, 1.6, .02), E, [0, (ch.y + nk.y) / 2 + .06, ch.z + .212], -.10); wear(this, 'chest', plate(.34, .42, .03, 1.2), M, [0, (ch.y + nk.y) / 2 - .02, ch.z - .165], 0, Math.PI); wear(this, 'chest', plate(.26, .12, .022, 3.2, .03), M, [0, nk.y + .035, nk.z + .125], -.45);
    for (const s of ['L', 'R']) { const k = s === 'L' ? 1 : -1, a = R['uarm' + s], t = R['thigh' + s], q = R['shin' + s]; wear(this, 'uarm' + s, plate(.20, .23, .026, 4.2, .05), M, [a.x + k * .090, a.y - .045, a.z + .01], 0, k * 1.35); wear(this, 'thigh' + s, plate(.18, .26, .02, 3.4, .04), M, [t.x + k * .02, (t.y + q.y) / 2 + .05, t.z + .105], 0, k * .25); wear(this, 'shin' + s, plate(.13, .28, .018, 5.5, .035), M, [q.x, q.y - .15, q.z + .085]); }
    wear(this, 'head', plate(.215, .17, .010, 4.4, .045), D, [0, hd.y + .025, hd.z + .165], -.06); wear(this, 'head', plate(.235, .026, .018, 4.2, .01), E, [0, hd.y + .118, hd.z + .163], -.06);
  }
  update(dt) { if (!this.dead && this.known && this.g.time - this.knownT < 6) this.state = 'rush'; super.update(dt); }
  damage(n, part, dir, p) {
    if (this.dead) return false; const k = part === 'head' ? .42 : part === 'blast' ? .85 : part === 'limb' ? .7 : .38; this.hp -= n * k; this.s.flinch.addScaledVector(t1.copy(dir).applyAxisAngle(UP, -this.yaw), Math.min(.5, n / 160)); if (part === 'torso' && p) this.g.fx.sparks(p, t2.copy(dir).negate(), 4); if (this.hp <= 0) { this.die(dir, part, p, n); return true; } this.hear(this.g.player.pos, 2); this.see = 1; if (part === 'head' || part === 'blast') { this.burst = 0; this.cool = Math.max(this.cool, .5); } return false;
  }
}
/** keeps his distance and fires rockets. The shout and the long aim give time to move or to shoot first */
export class Rocketeer extends Special {
  constructor(g, pos, diff) { super(g, pos, diff); this.name = 'RPG兵'; this.kind = 'rpg'; carry(this, 'rpg7'); this.tint([.80, .78, .52]); this.band(0xd8a81e); this.w = { ...RIFLE, mag: 1, cool: 1, rest: [1, 2], speed: 70, dmg: 0, snd: 'rpg0', far: 'rpg0', rel: 6.5, err: 1, aim: 5.2, min: 9, max: 70, n: () => 1 }; this.mag = 1; this.role = 'hold'; }
  full() { this.parts.q_rocket.visible = true; }
  update(dt) { super.update(dt); if (this.dead) return; if (this.onT > .15 && this.mag > 0 && this.visible && !this.warned) { this.warned = true; this.g.warn('RPG！', this.pos); this.say(1.3); } if (this.onT <= 0) this.warned = false; }
  shoot(muz, dist) {
    const g = this.g, P = g.player; this.burst = 0; this.mag = 0; this.cool = 2; this.warned = false; if (g.level.blocked(this.eye(t2), muz)) return; const a = V().copy(P.pos); a.y += .75; const k = dist * .035 * this.d.err; a.x += rnd(-k, k) + P.vel.x * dist / 95 * .5; a.z += rnd(-k, k) + P.vel.z * dist / 95 * .5; const T = dist / 90; a.y += 4.9 * T * T; const d = a.sub(muz).normalize(); this.parts.q_rocket.visible = false; g.ball.rocket(muz, d, 90, .0001, g.arms.geo.q_rocket, this.s.gun.material, this); g.fx.muzzle(muz, d, 1.6); g.audio.play('rpg0', { pos: muz, gain: 1, ref: 8, wet: .6 }); this.s.kick = 1.5; g.fx.puff(muz.clone().addScaledVector(d, -1.3), d.clone().negate(), 8, [.75, .74, .72], .4, 2, 4, .5);
  }
}
export const TROOPS = { rush: Rusher, shield: Shield, heavy: Heavy, rpg: Rocketeer, boss: Heavy };
export const LIMIT = { heavy: 2, rpg: 1, shield: 2, rush: 4, boss: 1 };
export const recruit = (g, p, diff, kind, rank = 1) => kind ? new TROOPS[kind](g, p, diff, kind === 'boss' ? rank : 0) : new Enemy(g, p, diff);
