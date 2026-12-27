// VR: working the weapon with real hand movements. Magazines are pulled out and pushed in, slides, charging handles and bolts follow the hand.
import * as THREE from 'three';
import { knobAt, KNOB_O, KNOB_Q, FREE } from './weapons.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion(), { clamp } = THREE.MathUtils, DOWN = V(0, -1, 0);
const REACH = { handle: .10, mag: .11 }, PULL = .045, LIFT_H = .046; // metres of hand travel that free a magazine / turn a bolt fully up

export class Hands {
  constructor(vr) { this.vr = vr; this.g = vr.g; this.dot = new THREE.Mesh(new THREE.SphereGeometry(.0065, 14, 10), new THREE.MeshBasicMaterial({ color: 0xffb450, transparent: true, opacity: .75, depthTest: false, depthWrite: false, toneMapped: false })); this.dot.renderOrder = 40; this.dot.visible = false; this.g.gfx.scene.add(this.dot); this.g.gfx.scope.hide.push(this.dot); this.inv = new THREE.Matrix4(); this.at = { left: V(), right: V() }; this.last = { left: V(), right: V() }; this.lp = V(); this.lq = Q(); this.rp = V(); this.rq = Q(); this.gp = V(); this.gq = Q(); this.mp = V(); this.mq = Q(); this.reset(); }
  /** job: what the left hand is doing (mag, handle). bolt: the right hand has left the grip to work the action. mag: carried magazine, clip or round */
  reset() { this.mag?.stow?.(); this.job = null; this.bolt = false; this.mag = null; this.fresh = true; this.cocked = false; this.blend = 0; this.near = null; this.dot.visible = false; const A = this.g.arms; if (A) { A.held.visible = false; for (const w of Object.values(A.w)) if (w.pose && !w.d.act) w.pose = null; } }
  get manual() { return !this.g.set.vrAuto; }
  sound(n, gain = .9) { this.g.audio.play(n, { pos: this.gp0 || this.vr.gp, gain, ref: 1 }); }

  // ---------------------------------------------------------------- the gun while the right hand is away from it
  /** the action needs a hand: worth letting go of the grip */
  wants(w) { const d = w.d, k = d.knob || d.handle; if (!d.long || !k || k.x < 0) return false; return d.act === 'bolt' ? w.need || w.locked || !!w.pose || w.ammo < d.cap : w.locked && w.ammo > 0 || (w.k === 'garand' && !w.locked && w.ammo < d.cap); }
  /** call after the normal pose is known; changes gp and gq when the left hand carries the gun alone */
  carry(w, gp, gq, dt) {
    const vr = this.vr, L = vr.h.left; if (!this.bolt && vr.two && vr.down('right', 1) && this.wants(w)) { this.bolt = true; this.cocked = false; this.lp.copy(L.grip.p); this.lq.copy(L.ray.q).invert(); this.rp.copy(gp).sub(L.grip.p); this.rq.copy(gq); this.fresh = true; vr.pulse('right', .3, 25); }
    if (this.bolt) { const q = L.ray.q.clone().multiply(this.lq); gp.copy(this.rp).applyQuaternion(q).add(L.grip.p); gq.copy(this.rq).premultiply(q); this.gp.copy(gp); this.gq.copy(gq); if (!vr.held('right', 1) || !vr.two) { this.bolt = false; this.blend = 1; this.letGo(w); } }
    else if (this.blend > 0) { this.blend = Math.max(0, this.blend - dt / .16); const k = this.blend * this.blend * (3 - 2 * this.blend); gp.lerp(this.gp, k); gq.slerp(this.gq, k); }
  }

  // ---------------------------------------------------------------- what can be held
  handle(w, o = V()) { const d = w.d, s = w.pose; if (d.act === 'bolt') return knobAt(d, s ? s.lift : w.locked ? 1 : 0, s ? s.back : w.locked ? 1 : 0, o); const k = d.open ? s?.back || 0 : s ? s.pull ?? s.back : w.locked && !d.slave && !d.shut ? 1 : 0; return o.copy(d.knob || d.handle).setZ((d.knob || d.handle).z + k * d.mover[1]); }
  /** nearest thing the free left hand could take hold of */
  find(w) {
    const d = w.d, p = this.at.left, dir = d.mout || DOWN; let best = null, s = 1; const add = (k, at, r) => { const n = p.distanceTo(at) / r; if (n < s) { s = n; best = { k, at, n }; } };
    if ((d.knob || d.handle) && (!d.open || w.locked)) add('handle', this.handle(w), REACH.handle * (w.locked || w.need ? 1.25 : 1)); if (d.plant && w.planted) add('knob', V().set(.045, 0, .015), .09); if (d.load === 'mag' && w.magIn && !d.single && !d.plant) add('mag', V().copy(d.mag.p), REACH.mag); if (best && this.vr.nearGuard && p.distanceTo(d.L.p) < p.distanceTo(best.at) * .8) return null; return best;
  }
  /** there is room for what the belt offers */
  empty(w) { return w.d.load === 'tube' ? w.ammo < w.d.cap : w.d.rows ? w.d.cap - w.ammo >= 5 : !w.magIn; }
  belt() { const p = this.vr.h.left.grip.p, h = this.vr.head.p; return p.y < h.y - .42 && Math.hypot(p.x - h.x, p.z - h.z) < .48 || !!this.vr.body?.pouch(p); }
  /** left grip pressed. returns true when the hand is now busy */
  press(w, A) {
    const vr = this.vr, d = w.d; if (this.bolt) return false; if (this.empty(w) && this.belt() && w.reserve > 0 && vr.autoT < 0) { if (w.boxed) w.draw(); this.take(w, A, true); this.g.audio.play('cloth*', { gain: .7 }); vr.pulse('left', .35, 30); return true; }
    const f = this.find(w); if (!f) return false; this.job = f.k; this.ky = vr.h.left.grip.p.y; this.cocked = false; this.s0 = this.at.left.clone(); this.last.left.copy(this.at.left); vr.two = false; vr.pulse('left', .4, 25); return true;
  }
  /** put a magazine, clip or single round into the left hand; from the gun it keeps the place it was held at */
  take(w, A, belt, one = w.d.strip === false) {
    const L = this.vr.h.left, k = A.held, src = one && w.m.k_round || w.mag, S = w.m.k_strip || w.m[w.d.loader], iq = L.ray.q.clone().invert(); this.mag = w; this.one = one; k.geometry = src === w.mag ? w.load(belt ? w.hand : w.ammo) : src.geometry; k.material = src.material; k.visible = true; if (!this.strip) { this.strip = new THREE.Mesh(); this.strip.frustumCulled = false; k.add(this.strip); } this.strip.visible = !one && !!S; if (S) { this.strip.geometry = S.geometry; this.strip.material = S.material; this.strip.name = S.name; }
    if (belt) { this.mq.identity(); this.mp.copy(w.d.mag.p).negate(); this.away = true; } else { this.mq.copy(iq).multiply(w.g.quaternion); this.mp.copy(w.mag.position).applyQuaternion(w.g.quaternion).add(w.g.position).sub(L.grip.p).applyQuaternion(iq); this.away = false; }
  }
  /** left grip released */
  release(w, A) { if (this.job) this.letGo(w); this.job = null; if (this.mag) { this.mag = null; A.held.visible = false; if (w.boxed && this.belt()) { w.stow(); this.sound('pouch', .7); this.vr.pulse('left', .3, 30); return; } w.hand = null; this.vr.drop(A.held, A.held.position, A.held.quaternion, this.vr.h.left.vel?.clone().multiplyScalar(1.2)); } }
  /** a hand leaves the action: springs take over, a turning bolt stays where it is */
  letGo(w) { if (w.mag.position.lengthSq() > 0) w.mag.position.set(0, 0, 0); if (!w.pose) return; if (w.d.act === 'bolt') { if (!w.locked && w.pose.lift < .18 && w.pose.back < .06) w.pose = null; return; } w.pose = null; if (this.cocked && w.locked && w.ammo > 0) this.vr.shut(w); else if (this.cocked && !w.locked && !w.d.open) { w.cyc = .5; this.sound(w.d.release); } this.cocked = false; }

  // ---------------------------------------------------------------- movement
  update(w, A, gp, gq) {
    const vr = this.vr, d = w.d; this.inv.compose(gp, gq, ONE).invert(); for (const s of ['left', 'right']) this.at[s].copy(vr.h[s].grip.p).applyMatrix4(this.inv);
    const s = this.bolt ? 'right' : 'left', D = V().subVectors(this.at[s], this.last[s]); if (this.fresh) { D.set(0, 0, 0); this.fresh = false; } this.last.left.copy(this.at.left); this.last.right.copy(this.at.right); if (d.act === 'pump' && this.manual) this.pump(w, A, D.z);
    if (this.bolt || this.job === 'handle') { if (d.act === 'bolt') this.turnBolt(w, A, D.y, D.z, s); else this.rack(w, A, D.z, s); }
    if (this.job === 'knob') { const y = vr.h.left.grip.p.y, P = A.post; if (P) { const a = Math.round(w.range); w.range = clamp(w.range + (y - this.ky) * (P.span[1] - P.span[0]) * 2.4, ...P.span); if (Math.round(w.range / 5) !== Math.round(a / 5)) { vr.pulse('left', .2, 10); this.sound('sel', .35); } } this.ky = y; }
    if (this.job === 'mag') { const dir = d.mout || DOWN, m = V().subVectors(this.at.left, this.s0).dot(dir); w.mag.position.copy(dir).multiplyScalar(clamp(m, 0, PULL)); if (m > PULL) { if (d.dump) w.mag.position.set(0, 0, 0); else { this.take(w, A, false); this.sound('magout'); } vr.eject(w, !d.dump); this.job = null; vr.pulse('left', .6, 35); } }
    if (this.mag) {
      const L = vr.h.left, k = A.held; k.quaternion.copy(L.ray.q).multiply(this.mq); k.position.copy(this.mp).applyQuaternion(L.ray.q).add(L.grip.p); k.updateMatrixWorld(true); const gap = V().copy(d.magAt).applyMatrix4(k.matrixWorld).applyMatrix4(this.inv).distanceTo(d.magAt); if (gap > .10) this.away = true;
      if (this.away && this.empty(w) && gap < (d.load === 'mag' ? .075 : .10) && (d.load !== 'top' || w.locked)) { const one = this.one; this.mag = null; k.visible = false; if (this.strip.visible) A.toss(this.strip.name, V(.9, 1.5, .3)); vr.insert(w, gp, one ? 1 : d.rows ? 5 : 999); vr.pulse('left', .6, 40); }
    }
    if (d.rows) { w.feeding = w.inHand = !!this.mag && this.mag === w; if (w.inHand) w.mag.visible = false; }
    // a small light on whatever the free hand would take
    const free = vr.h.left.ok && !this.job && !this.mag && !vr.two && !vr.nade && !vr.held('left', 1), f = free ? this.find(w) : null; this.dot.visible = !!f; if (f) this.dot.position.copy(f.at).applyQuaternion(gq).add(gp); if ((f?.k || null) !== this.near) { this.near = f?.k || null; if (f) vr.pulse('left', .15, 12); }
  }
  /** lift, pull, push, turn down. The bolt only slides while it is turned up, and only turns while it is forward */
  turnBolt(w, A, dy, dz, s) {
    const d = w.d, open = w.locked ? 1 : 0, q = w.pose ||= { lift: open, back: open }, l0 = q.lift, b0 = q.back; if (b0 < .06) q.lift = clamp(l0 + dy / LIFT_H, 0, 1); if (q.lift > .72) { q.back = clamp(b0 + dz / d.mover[1], 0, 1); if (q.back > .06) q.lift = 1; }
    if (l0 < .72 && q.lift >= .72) { this.sound('bup', .85); this.vr.pulse(s, .35, 20); }
    if (b0 < .9 && q.back >= .9) { if (w.need) A.spent(); w.need = false; w.work = 0; w.locked = true; w.opened = 1; if (w.ammo < d.cap) w.magIn = false; w.mag.visible = w.ammo > 0; this.vr.pulse(s, .7, 40); }
    if (b0 >= .5 && q.back < .5) this.sound('bdn'); if (b0 >= .06 && q.back < .06) this.vr.pulse(s, .5, 25);
    if (q.back < .06 && (q.lift === 0 || (q.lift < .18 && l0 >= .18))) { if (l0 >= .18) { this.sound('sel', .8); this.vr.pulse(s, .5, 30); } if (w.locked) { w.locked = false; w.magIn = true; } w.pose = null; w.opened = 0; }
  }
  /** shotgun: the hand that steadies the gun also slides the fore-end back and forth */
  pump(w, A, dz) {
    if (!this.vr.two || !w.need) { if (w.pose && !w.need) w.pose = null; return; } if (w.work > 0) return; const q = w.pose ||= { lift: 0, back: 0 }, b0 = q.back; q.back = clamp(b0 + dz / w.d.pump[1], 0, 1);
    if (b0 < .9 && q.back >= .9) { if (!q.far) A.empty(); q.far = true; this.sound('pumpb'); this.vr.pulse('left', .7, 40); }
    if (q.back < .07 && b0 >= .07 && q.far) { w.pose = null; this.sound('pumpf'); this.vr.pulse('left', .7, 40); if (w.ammo) { w.need = false; w.out = false; } else w.out = true; }
  }
  /** slide, charging handle or operating rod: pulled against its spring */
  rack(w, A, dz, s) {
    const d = w.d, slide = !d.open && !d.slave, held = !d.open && w.locked && !d.shut; if (!w.pose) w.pose = d.open || !held || d.slave ? { back: held ? 1 : 0, pull: 0 } : { back: 1, pull: 1 }; const q = w.pose; q.pull = clamp(q.pull + dz / d.mover[1], 0, 1); q.back = held ? 1 : q.pull; if (slide && held && q.pull >= .85) this.cocked = true;
    if (this.cocked || q.pull < .9) return; this.cocked = true; this.vr.pulse(s, .7, 40); this.sound(slide || d.slave && !d.open ? 'slide' : 'bup', .7);
    if (d.open) { w.locked = false; w.cyc = 1; w.pose = null; this.job = null; this.sound('boltrel', .9); } else if (w.k === 'garand' && !w.locked && w.ammo < d.cap) { w.pose = null; this.job = null; this.vr.eject(w); }
  }
  /** hand models that hold on to something */
  show(w, A, gp, gq) {
    const L = this.vr.h.left; if (this.bolt) { const p = w.d.act === 'bolt' || w.d.knob ? this.handle(w).add(KNOB_O) : this.handle(w); A.place('R', { q: KNOB_Q }, gp, gq, p); }
    if (this.mag) A.place('L', w.d.mag, A.held.position, A.held.quaternion); else if (this.job === 'mag') A.place('L', w.d.mag, gp, gq, V().copy(w.d.mag.p).add(w.mag.position)); else if (this.job === 'handle') { const p = this.handle(w).applyQuaternion(gq).add(gp); A.place('L', FREE, p.sub(V().copy(FREE.p).applyQuaternion(L.ray.q)), L.ray.q); } else return false; return true;
  }
  /** what to do next, for the wrist display */
  hint(w) {
    const d = w.d, r = this.vr.two && this.wants(w) ? '右グリップで' : ''; if (d.rows) return this.mag ? '箱の上から落とす' : w.locked && w.ammo ? r + 'ハンドルを引く' : d.cap - w.ammo >= 5 && w.reserve ? (w.ammo ? '連射（腰でクリップ）' : '腰でクリップ') : w.ammo ? '連射' : '予備弾なし'; if (d.plant && !this.mag && w.ammo) return w.planted ? `射程 ${Math.round(w.range)}m` : '下げて地面に据える'; if (this.mag) return d.load === 'tube' ? '弾を下から込める' : this.one ? '弾を上から込める' : d.load === 'top' ? '上から押し込む' : d.single ? '前に構え直す' : d.gone ? '筒先に差し込む' : d.dump ? '後ろから差し込む' : '弾倉を差し込む'; if (d.act === 'pump') return w.need && w.ammo ? (this.vr.two ? '前床を引いて戻す' : '左手で前床を握る') : w.ammo ? 'ポンプ式' : w.reserve ? '腰で弾を取る' : '予備弾なし'; if (d.single && !w.magIn) return w.reserve ? '腰で次の1本を取る' : '予備なし'; if (d.dump || d.gone) return !w.magIn ? (w.reserve ? '腰で弾を取る' : '予備弾なし') : w.ammo ? d.kind : d.turn ? '弾倉を左に開く' : '銃身を下に折る'; if (d.act === 'bolt') { if (w.pose || w.locked) return !w.magIn && w.reserve && w.ammo < d.cap && w.locked ? '腰で弾を取る' : 'ボルトを戻す'; if (w.need) return r + 'ボルトを引く'; return w.ammo ? 'ボルト式' : 'ボルトを引く'; }
    if (!w.magIn) return w.reserve ? (d.load === 'top' ? '腰でクリップ' : '腰で弾倉を取る') : '予備弾なし'; if (w.locked && w.ammo) return d.long ? r + 'ハンドルを引く' : 'スライドを引く'; if (!w.ammo) return d.load === 'top' ? 'ハンドルを引く' : '弾倉を抜く'; return w.auto ? '連射' : '単射';
  }
}
const ONE = V(1, 1, 1);
