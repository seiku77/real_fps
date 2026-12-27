// Three days of the Second World War: the landing at Omaha Beach, the landing on Iwo Jima, and Iwo Jima from the other side.
// The dates, places and numbers shown to the player follow the usual accounts; the fighting itself is a game.
import * as THREE from 'three';
import { Mode, V, by } from './mode.js';
import { Man, MOUNT, SIDES, cloth } from './men.js';
import { Front } from './front.js';
import { patchDyn, ambUniform } from './gfx.js';
import { Real } from './real.js';
import { Life } from './life.js';
const rnd = (a, b) => a + Math.random() * (b - a), pick = a => a[Math.random() * a.length | 0], { min, max, abs, hypot, sin, cos } = Math, t1 = V(), t2 = V(), UP = V(0, 1, 0), clamp = THREE.MathUtils.clamp;

const NOTE = {
  dday: '1944年6月6日、連合軍約15万6千人がノルマンディーに上陸した。最も激しい戦いになったオマハ海岸では、この日だけで約2,400人の米兵が死傷したとされる。',
  iwo: '硫黄島の戦いは36日間続いた。約2万1千人の日本軍守備隊はほとんどが戦死し、米軍も約6,800人が亡くなった。負傷者を含む米軍の損害は、守備隊の人数を上回った。',
};
/** what all three share: friends, shells, machine guns to silence, stages one after another, and a place to start again from */
class War extends Mode {
  static wait = '戦場を準備しています'; static keep = {};
  mates = []; rounds = []; calm = false; no = -1; T = 0; plant = 0;
  get gas() { return false; } get few() { return this.g.mobile || this.g.vr.on; }
  crowd() { return [...this.mates, ...this.g.enemies]; }
  ally(side, p, o) { const m = new Man(this.g, side, p, { ally: true, ...o }); this.mates.push(m); return m; }
  foe(side, p, o) { return this.put(new Man(this.g, side, p, o)); }
  up() { return this.mates.filter(m => !m.dead); }
  get stage() { return this.stages[this.no]; }
  begin() {
    const g = this.g, L = this.L = g.level; L.open(false); L.sail(1); g.arms.wear(cloth(this.me, L), this.me === 'jp' ? [1.9, 1.62, 1.2] : null); g.mod.wind = by(g, 2, 1, 0); for (const w of Object.values(g.arms.w)) w.reserve = Math.round(w.reserve * 1.5); this.score = 0; this.shT = 3; if (g.set.real !== false) this.real = new Real(this, this.me === 'us' ? by(g, 40, 28, 18) : by(g, 14, 9, 6)); this.life = new Life(this); this.setup(); const K = War.keep, k = this.constructor.key; if (!g.again) delete K[k]; const s = K[k] || 0; if (s > 0) { this.resume(s); this.to(s); this.say('途中から再開', this.stage.sub, 4.5); } else this.arrive(); if (g.vr.on) g.vr.turned();
  }
  stand(x, z, yaw) { const P = this.g.player; P.pos.set(x, this.L.h(x, z), z); P.vel.set(0, 0, 0); P.yaw = yaw; P.pitch = 0; P.head.copy(P.pos).setY(P.pos.y + 1.66); }
  to(n) { this.no = n; const s = this.stage; this.T = 0; if (n > 0) War.keep[this.constructor.key] = n; for (const m of this.marks) m.remove(); this.marks = []; this.goalM = s.mark ? this.mark(s.mark[0], V(s.mark[1], this.L.h(s.mark[1], s.mark[2]), s.mark[2]), 1.9) : null; this.say(s.name, s.sub, 5); this.radio(); if (n > 0) { this.g.resupply(); this.g.hud.feed('弾薬を補給'); } s.on?.call(this); }
  /** only a few opponents are left of those who are still to be beaten */
  last() { const n = this.rest ?? this.left; return n !== undefined && (n <= 3 || this.stale > 10); }
  /** the places where defenders stand along a trench */
  places(L, step = 3.4) { const F = this.L.plan, out = []; let left = step / 2; for (let i = 1; i < L.length; i++) { const [ax, az] = L[i - 1], [bx, bz] = L[i], l = hypot(bx - ax, bz - az); while (left < l) { const x = ax + (bx - ax) * left / l, z = az + (bz - az) * left / l; if (!F.bunkers.some(b => abs(b.x - x) < 5.8 && abs(b.z - z) < 5.5) && !F.pits.some(p => hypot(p.x - x, p.z - z) < 3)) out.push(V(x, this.L.h(x, z), z)); left += step; } left -= l; } return out; }
  // ---------- machine guns
  guns(side) { this.nests = this.L.nests.map((n, i) => ({ n, side, left: n.open ? 1 : by(this.g, 1, 1, 2), men: [], t: 0, name: n.open ? '機関銃座' : 'トーチカ' })); for (const q of this.nests) this.crew(q); }
  crew(q) { const n = q.n, ally = q.side === this.me, o = { job: 'gun', arm: MOUNT[q.side], face: 0, arc: n.open ? 1.05 : .72, stoop: n.open ? 0 : .37, free: true, keen: 1.05 }; q.men.push(ally ? this.ally(q.side, n.man.clone(), { ...o, hp: 160 }) : this.foe(q.side, n.man.clone(), o)); }
  silence(dt) {
    const g = this.g, P = g.player.pos; for (const q of this.nests) { if (q.off || q.men.some(m => !m.dead)) { q.t = 0; continue; } q.t += dt; const near = min(P.distanceTo(q.n.man), ...this.up().map(m => m.pos.distanceTo(q.n.man))) < 8; if (!q.left || near) { q.off = true; if (q.m) q.m.off = true; if (q.side !== this.me) { this.score += 300; if (this.real) g.hud.feed(`${q.name}を制圧`); else g.hud.pop(`${q.name}を制圧`, '+300'); g.vr.toast(`${q.name}を制圧`, '+300', 1.6); this.radio(); } } else if (q.t > by(g, 15, 11, 8) && (!q.n.open || g.camDir(t1).dot(t2.subVectors(q.n.man, P)) < 0 || P.distanceTo(q.n.man) > 26)) { q.left--; q.t = 0; this.crew(q); } }
  }
  // ---------- shells
  /** rate: seconds between shells. The place is near enough to frighten, never on top of the player */
  barrage(dt, rate, box, near = 8) {
    if ((this.shT -= dt) > 0) return; this.shT = rnd(.5, 1.5) * rate; const P = this.g.player.pos; for (let i = 0; i < 20; i++) { const close = Math.random() < .5, a = rnd(0, 6.28), r = rnd(near + 1, 26), x = close ? P.x + sin(a) * r : rnd(box[0], box[1]), z = close ? P.z + cos(a) * r : rnd(box[2], box[3]); if (z < box[2] || z > box[3] || abs(x) > 72 || hypot(x - P.x, z - P.z) < near || this.L.isHard(x, z)) continue; this.rounds.push({ p: V(x, max(0, this.L.h(x, z)), z), t: 1.1, wet: this.L.h(x, z) < -.25 }); return; }
  }
  /** now and then a shell finds a comrade in full view: what happens in a war happens in front of him */
  witness(dt) {
    if (!this.real || this.calm || this.over !== undefined || this.sea !== undefined || (this.witT = (this.witT ?? rnd(12, 18)) - dt) > 0) return; const g = this.g, P = g.player, U = this.up(), c = g.camDir(t1).clone(); this.witT = 1; if (U.length < 4) return;
    const m = U.find(m => m.job !== 'gun' && m.job !== 'ride' && !m.free && (d => d > 11 && d < 30 && t2.subVectors(m.pos, P.pos).setY(0).normalize().dot(c) > .80)(m.pos.distanceTo(P.pos)) && !this.L.blocked(P.head, m.chest(V()))); if (m) { this.witT = rnd(26, 44); this.rounds.push({ p: V(m.pos.x + rnd(-.9, .9), this.L.h(m.pos.x, m.pos.z), m.pos.z + rnd(.4, 1.2)), t: 1.0, wet: false }); }
  }
  fall(dt) {
    const g = this.g; for (let i = this.rounds.length - 1; i >= 0; i--) { const s = this.rounds[i]; if (!s.w) { s.w = true; g.audio.play('incoming', { pos: s.p, gain: .8, ref: 12, vary: .18 }); } if ((s.t -= dt) > 0) continue; this.rounds.splice(i, 1); if (s.wet) this.splash(s.p, 1); else g.fx.explode(s.p); g.explosion(s.p, .42, { by: 'foe' }); for (const m of this.mates) { const d = m.pos.distanceTo(s.p); if (!m.dead && d < 6 && !this.L.blocked(t1.copy(s.p).setY(s.p.y + .4), m.chest(t2))) m.damage(140 * (1 - d / 6), 'blast', t2.subVectors(m.pos, s.p).setY(1).normalize().clone(), m.chest(V())); } }
  }
  splash(p, k = 1) { const F = this.g.fx; for (let i = 0; i < 46 * k; i++) { const a = rnd(0, 6.28), q = rnd(.02, .4), h = rnd(5, 17) * Math.sqrt(k); F.part({ p: V(p.x + cos(a) * .4, p.y + .1, p.z + sin(a) * .4), v: V(cos(a) * q * h * .5, h, sin(a) * q * h * .5), s: rnd(.3, .7) * k, life: rnd(1, 2.3), c: [.62, .66, .68], a: rnd(.5, .9), grow: 3, drag: 1.5, g: 8 }); } this.g.audio.play('boom', { pos: p, ref: 8, gain: .9, rate: .8 }); }
  /** men fall in behind while the player looks ahead */
  relief(dt, cap, o = {}) { if ((this.reT = (this.reT ?? 3) - dt) > 0 || this.up().length >= cap || this.real?.pool <= 0) return; this.reT = rnd(1.5, 3.5); const p = this.behind(); if (p) { this.ally(this.me, p, { job: 'push', lane: this.g.player.pos.x + rnd(-14, 14), ...o }); if (this.real) this.real.pool--; } }
  /** somewhere the player does not see, on the side his own people come from */
  behind() { const g = this.g, P = g.player, L = this.L, s = this.me === 'us' ? 1 : -1, S = this.me === 'us' ? [...L.lee] : L.back; for (let i = 0; i < 60; i++) { const p = pick(S), d = p.distanceTo(P.pos), f = (p.z - P.pos.z) * s; if (f < 4 || d < 13 || d > 48) continue; if (g.camDir(t1).dot(t2.subVectors(p, P.pos)) < 0 || L.blocked(P.head, t2.copy(p).setY(p.y + 1.2))) return p.clone(); } return null; }
  /** something burns in the distance: black smoke that leans with the wind */
  update(dt) {
    const g = this.g; this.T += dt; this.real?.update(dt); if (g.player.dead) return; this.rumble(dt); this.silence(dt); this.witness(dt); this.fall(dt); for (const m of this.mates) m.update(dt); const d = this.mates.filter(m => m.dead && m.deadT > 6); if (d.length > (this.few ? 4 : 8)) { const e = d.find(m => t1.subVectors(m.pos, g.player.pos).dot(g.camDir(t2)) < 0 || m.pos.distanceTo(g.player.pos) > 45); if (e) { e.remove(); this.mates.splice(this.mates.indexOf(e), 1); } } this.tidy(this.few ? 5 : 9);
    if (this.over !== undefined) { if ((this.over -= dt) <= 0) g.finish(true); return; } this.stage?.run?.call(this, dt);
  }
  frame(dt) { super.frame(dt); this.real?.frame(dt); this.life?.update(dt); }
  hint() { return this.real?.note || ''; }
  /** the last ones do not hide for ever: they are shown, and come out */
  flush(dt) {
    if ((this.lastT = (this.lastT ?? 0) + dt) < 14) return; const P = this.g.player.pos; for (const e of this.alive()) { if (!e.shown) { e.shown = this.mark('敵', e.pos, 2.1); e.job = 'push'; e.lane = P.x + rnd(-6, 6); } } for (const e of this.g.enemies) if (e.shown) { e.shown.at.set(e.pos.x, e.pos.y + 2.1, e.pos.z); if (e.dead) e.shown.off = true; }
  }
  /** the rest of the front: guns and machine guns far away on both sides */
  rumble(dt) { if ((this.rumT = (this.rumT ?? 2) - dt) > 0) return; const P = this.g.player.pos, a = this.g.audio, s = Math.random() < .5 ? -1 : 1, big = Math.random() < .6, p = V(P.x + s * rnd(120, 260), P.y + 5, P.z + rnd(-120, 60)); this.rumT = rnd(1.2, 4.2); if (big) a.play('boom', { pos: p, gain: .5, rate: rnd(.42, .60), ref: 34, wet: .9 }); else for (let i = 0, n = 4 + Math.random() * 9 | 0; i < n; i++) a.play('far*', { pos: p, gain: .22, rate: .9, ref: 30, delay: i * .085, wet: .9 }); }
  win(a, b) { if (this.over !== undefined) return; this.over = 4.5; delete War.keep[this.constructor.key]; for (const m of this.marks) m.off = true; this.say(a, b, 4.5); this.radio(); }
  status() { const s = this.stage; return [s?.name || this.head, (this.g.vr.on && this.real?.note) || s?.info?.call(this) || `味方 ${this.up().length}`]; }
  result(win, acc) { const g = this.g, s = g.stats; const R = this.real; return { title: win ? this.won : R?.lost ? '部隊壊滅' : '戦死', note: NOTE[this.constructor.front], score: s.kills * 100 + s.heads * 50 + this.score + max(0, this.no) * 300 + (win ? 2500 + (R ? (this.up().length + R.pool) * 15 : 0) : 0), rows: [...(R ? [['交代した兵士', R.lost + '名'], ['残った兵力', this.up().length + max(0, R.pool) + '名']] : []), ['到達', win ? '任務完了' : this.stage?.name || this.head], ['撃破', s.kills], ['命中率', acc + '%'], ['頭部命中', s.heads]] }; }
  end() { this.real?.end(); this.life?.end(); this.g.arms.wear(null); this.mates.forEach(m => m.remove()); this.mates = []; if (this.L) { this.L.deck = null; this.L.open(false); this.L.sail(1); } }
}

/** the way in by boat, across the beach, through the line and beyond */
class Landing extends War {
  me = 'us'; won = '海岸を確保';
  static kit(lo) { return { ...lo, pri: ['garand', 'thompson', 'bar'].includes(lo.pri) ? lo.pri : 'garand', sec: 'colt' }; }
  setup() {
    const g = this.g, L = this.L, F = L.plan; this.foeS = F.foe; this.cap = this.few ? 5 : 8; this.guns(F.foe); const S = this.places(F.trench[0]).sort(() => Math.random() - .5), n = min(S.length, by(g, 4, 6, 8) - (this.few ? 1 : 0)); for (let i = 0; i < n; i++) this.foe(F.foe, S[i], { face: rnd(-.3, .3), keen: 1 }); this.need = n;
  }
  /** the ride: boat, men and player move together; nobody can be hit until the ramp is down */
  arrive() {
    const g = this.g, L = this.L, C = L.craft; this.sea = 0; this.rideT = 12; this.calm = true; this.no = -1; const p = L.sail(0); L.deck = { x: C.at.x, y: p.y + .09, z: p.z, w: 1.25 }; this.stand(C.at.x + .1, p.z + 1.3, 0); g.player.pos.y = L.deck.y; g.player.safe = g.time + 99; const at = [[-.95, -3.9], [.05, -3.9], [.95, -3.7], [-.95, -2.5], [.95, -2.3], [-.95, -1.0], [.95, -.7], [-.95, .5]].slice(0, this.few ? 5 : 7); for (const [x, z] of at) { const m = this.ally('us', V(C.at.x + x, 0, p.z + z), { job: 'ride', lane: C.at.x + x * 9 }); m.seat = [x, z]; m.yaw = Math.PI + rnd(-.15, .15); m.low = rnd(.15, .5); m.pos.set(C.at.x + x, L.deck.y, p.z + z); }
    this.boats(); this.say(...this.brief, 7); this.radio(); this.noise = 0;
  }
  /** men already on the sand when the player arrives */
  boats() { const F = this.L.plan; for (const [x, z] of F.boats) for (let i = 0; i < (this.few ? 1 : 2); i++) this.ally('us', this.spot(x + rnd(-2, 2), z - 7 - rnd(0, 6)), { job: 'push', lane: x + rnd(-6, 6) }); }
  early(dt) {
    if (this.sea === undefined) return; const g = this.g, L = this.L, C = L.craft, P = g.player; if (this.sea < 1) { this.sea = min(1, this.sea + dt / this.rideT); const k = this.sea, q = k < .85 ? k * 1.0625 : .903 + (1 - ((1 - k) / .15) ** 2) * .097, z0 = L.deck.z, p = L.sail(min(q, 1), this.t); L.deck.z = p.z; L.deck.y = p.y + .09; P.pos.z += p.z - z0; P.pos.y = L.deck.y; if (this.sea >= 1) { this.drop = 0; g.audio.play('metalstep*', { gain: 1.4, rate: .45, vary: 0 }); g.audio.play('boom', { gain: .35, rate: 1.6, vary: 0 }); } }
    else if (this.drop < 1) { this.drop = min(1, this.drop + dt / .9); L.sail(1, 0, this.drop); if (this.drop >= 1) this.ashore(); }
    for (const m of this.mates) if (m.job === 'ride') m.pos.set(C.at.x + m.seat[0], L.deck ? L.deck.y : m.pos.y, L.deck ? L.deck.z + m.seat[1] : m.pos.z);
  }
  ashore() { const g = this.g; this.sea = undefined; this.L.deck = null; g.player.safe = g.time + 2.2; this.mates.filter(m => m.job === 'ride').sort((a, b) => a.pos.z - b.pos.z).forEach((m, i) => { m.job = 'push'; m.tm = i * .22; m.free = true; setFree(m); }); g.audio.play('radio*', { gain: .8, vary: 0 }); this.calm = this.quiet; if (this.real && !this.quiet) this.cut = this.mates.filter(m => m.free && !m.dead).sort((a, b) => a.pos.z - b.pos.z).slice(0, this.few ? 1 : 3).map((m, i) => ({ m, t: .30 + i * .34 })); this.to(0); }
  /** the machine guns were laid on the ramp: the first men out do not get far */
  rake(dt) { const g = this.g; for (const c of this.cut) if ((c.t -= dt) < 0 && !c.m.dead) { const p = c.m.chest(V()); for (let i = 0; i < 5; i++) g.audio.play('crackby*', { pos: p, gain: .8, ref: 4, delay: i * .06 }); const q = V(rnd(-.3, .3), .05, 1).normalize(); g.audio.play('flesh*', { pos: p, ref: 4 }); g.fx.blood(p, q); c.m.damage(400, 'torso', q, p); } if (this.cut.every(c => c.m.dead)) this.cut = null; }
  resume(n) { const s = this.stages[n], [x, z] = s.from; this.no = n; this.calm = false; if (s.open) this.L.open(true); this.stand(x, z, 0); this.g.player.safe = this.g.time + 3; if (s.cleared) { for (const q of this.nests) { q.off = true; q.men.forEach(m => { this.g.enemies.splice(this.g.enemies.indexOf(m), 1); m.remove(); }); q.men = []; } for (const e of [...this.g.enemies]) e.remove(); this.g.enemies.length = 0; } for (let i = 0; i < this.cap; i++) { const p = this.spot(x + rnd(-14, 14), z + rnd(1, 9)); this.ally('us', p, { job: 'push', lane: p.x }); } }
  line(m) { const s = this.stage; if (m.ally) return s ? typeof s.line === 'function' ? s.line.call(this) : s.line : 40; return min(this.g.player.pos.z - 3, this.L.plan.water - 14); }
  update(dt) {
    super.update(dt); const g = this.g, P = g.player; if (this.sea !== undefined) { this.noise = (this.noise ?? 0) - dt; if (this.noise < 0) { this.noise = rnd(.5, 1.6); const x = P.pos.x + rnd(-26, 26), z = P.pos.z + rnd(-30, 12); if (abs(x - P.pos.x) > 6 && !this.quiet) { this.rounds.push({ p: V(x, 0, z), t: 1.1, wet: true }); } if (this.sea > .45 && !this.quiet) for (let i = 0; i < 4; i++) { const q = V(P.pos.x + rnd(-1.5, 1.5), 1.7, P.pos.z - 5.4); g.fx.sparks(q, V(0, .4, 1), 3); g.audio.play('metal*', { pos: q, gain: .9, ref: 3, delay: i * .07 }); } } return; }
    if ((this.lag = (this.lag ?? 6) - dt) < 0) { this.lag = 1; for (const m of this.up()) if (m.pos.z > this.L.plan.water - 1 && m.pos.distanceTo(P.pos) > 9 && g.camDir(t1).dot(t2.subVectors(m.pos, P.pos)) < 0) { m.pos.copy(this.spot(m.pos.x, this.L.plan.water - 5)); m.free = false; m.path = []; } } // nobody stays in the boat for good
    if (this.cut) this.rake(dt);
    if (this.over === undefined && this.stage?.boats) this.relief(dt, this.cap);
  }
  /** the last stand of the defenders: they come back from inland */
  back(dt, total) {
    if (this.toCome === undefined) { this.toCome = total; this.cameT = 4; } const g = this.g, n = this.alive().length; if (this.toCome > 0 && n < (this.few ? 5 : 8) && (this.cameT -= dt) < 0) { this.cameT = rnd(.4, 1.6); const [x, z] = pick(this.L.plan.rear), p = this.spot(x + rnd(-3, 3), z + rnd(-2, 2)); if (p.distanceTo(g.player.pos) > 16) { this.toCome--; this.foe(this.foeS, p, { job: 'push', lane: g.player.pos.x + rnd(-13, 13), rest: [1.2, 3.6] }); } } if (this.stage.rush && !this.rushed && this.T > 9 && this.toCome > 2) this.charge_(); this.stale = this.rest === this.toCome + n && !this.toCome ? (this.stale ?? 0) + dt : 0; this.rest = this.toCome + n; if (this.rest === 0) this.win(...this.fin); else if (this.rest < 3 || this.stale > 10) this.flush(dt);
  }
  /** a group comes on together with fixed bayonets */
  charge_() { this.rushed = true; const g = this.g, P = g.player.pos, k = min(this.toCome, this.few ? 4 : by(g, 4, 6, 8)), S = this.L.plan.rear.map(([x, z]) => V(x, 0, z)).filter(p => hypot(p.x - P.x, p.z - P.z) > 18).sort((a, b) => a.distanceTo(P) - b.distanceTo(P)), at = S[0]; if (!at) return; for (let i = 0; i < k; i++) { this.toCome--; const e = this.foe(this.foeS, this.spot(at.x + rnd(-6, 6), at.z + rnd(-4, 3)), { job: 'rush', arm: 'type99' }); e.top *= rnd(1, 1.15); g.audio.play(Math.random() < .5 ? 'hurt*' : 'die*', { pos: e.eye(V()), gain: 1.6, ref: 9, rate: rnd(.6, .8), delay: rnd(0, 1.2), vary: 0 }); } this.say('突撃して来る！', '銃剣を付けた兵が、一斉に走って来る', 3); g.vr.pulse('left', 1, 200); }
}
/** out of the boat first, then the map of walkable ground counts */
const setFree = m => { const u = m.update; m.update = function (dt) { u.call(this, dt); const L = this.g.level; if (this.free && L.nav[L.cell(this.pos.x, this.pos.z)]) { this.free = false; } }; };
const zone = [-66, 66, 12, 62], silent = q => `機関銃 残り${q.filter(n => !n.off).length}`;

export class DDay extends Landing {
  static key = 'dday'; static front = 'dday'; head = '上陸用舟艇'; quiet = false;
  brief = ['1944年6月6日　午前6時30分', 'ノルマンディー　オマハ海岸。歩板が倒れたら、全力で走れ']; fin = ['海岸を確保', '内陸への道が開いた'];
  stages = [
    { name: '海岸を走り抜けろ', sub: '障害物と砲弾の穴に隠れながら、堤防の陰まで進む', mark: ['堤防', -6, 6.0], line: 9, boats: true, info() { return `堤防まで ${max(0, Math.round(this.g.player.pos.z - 7))}m`; }, run(dt) { this.barrage(dt, by(this.g, 2.6, 1.9, 1.4), zone); if (this.g.player.pos.z < 9) { this.score += 300; this.to(1); } } },
    { name: '鉄条網を爆破', sub: '堤防の切れ目を抜け、印の場所で止まって爆薬を仕掛ける', mark: ['爆薬', -3.4, -4.3], line: 6.5, boats: true, from: [-6, 7.5], info() { return this.fuse !== undefined ? '離れろ！' : this.plant > 0 ? `設置中 ${Math.round(this.plant * 100)}%` : `味方 ${this.up().length}`; }, run(dt) { this.barrage(dt, by(this.g, 4, 3, 2.2), [-66, 66, 14, 58]); this.wire(dt); } },
    { name: '丘を登れ', sub: '鉄条網の切れ目から丘へ。トーチカと機関銃を沈黙させる', line() { return this.g.player.pos.z > -20 ? -14 : -44; }, boats: true, from: [-3, -2], open: true, on() { this.flags(); }, info() { return silent(this.nests); }, run() { if (this.nests.every(q => q.off)) { this.score += 500; this.to(3); } } },
    { name: '塹壕を確保', sub: '残った敵が反撃に来る。塹壕を使って守り抜く', line: -47, boats: true, from: [2, -47.4], open: true, cleared: true, info() { return `残敵 ${this.rest ?? ''}`; }, run(dt) { this.back(dt, by(this.g, 8, 12, 16)); } },
  ];
  odds(m) { return m.ally ? .30 : this.no === 0 ? 2.4 : .9; }
  /** each machine gun gets a label */
  flags() { for (const q of this.nests) if (!q.off) q.m = this.mark(q.name, V(q.n.man.x, q.n.at.y, q.n.man.z + (q.n.open ? 0 : 1.5)), q.n.open ? 1.4 : 2.9); }
  wire(dt) {
    const g = this.g, P = g.player, at = t1.set(-3.4, 0, -4.3), d = hypot(P.pos.x - at.x, P.pos.z - at.z); if (this.fuse !== undefined) { const a = Math.ceil(this.fuse); this.fuse -= dt; if (a !== Math.ceil(this.fuse)) g.audio.play('beep', { gain: .6, rate: 1.3, vary: 0 }); if (this.fuse <= 0) { const p = V(this.L.plan.gap, this.L.h(this.L.plan.gap, this.L.plan.wire), this.L.plan.wire); this.bomb.visible = false; this.fuse = undefined; g.fx.explode(p); g.explosion(p, .8, { by: 'charge' }); this.L.open(true); this.score += 300; this.to(2); } return; }
    if (d < 2.1) { this.goalM.off = true; if (P.speed < 1) { this.plant = min(1, this.plant + dt / by(g, 2.5, 3.5, 4.5)); if ((this.clk = (this.clk || 0) - dt) < 0) { this.clk = .55; g.audio.play('sel', { gain: .6, rate: rnd(.8, 1.3) }); } } if (this.plant >= 1) { this.fuse = 5; this.charge(); this.say('点火！', '堤防の陰まで離れろ', 3); g.vr.pulse('left', .7, 120); } } else { this.goalM.off = false; this.plant = max(0, this.plant - dt * .3); }
  }
  /** a long pipe of explosive pushed under the wire */
  charge() { const p = this.L.plan, x = p.gap, z = p.wire + .6, amb = ambUniform(); this.L.sampleAmb(V(x, this.L.h(x, z) + .5, z), amb.value); const m = this.bomb = new THREE.Mesh(new THREE.CylinderGeometry(.035, .035, 2.6, 12).rotateX(Math.PI / 2), patchDyn(new THREE.MeshStandardMaterial({ color: 0x3b3d2a, roughness: .6, metalness: .3 }), { amb })); m.position.set(x, this.L.h(x, z) + .14, z); m.rotation.x = .10; m.castShadow = true; this.add(m); }
}

export class Iwo extends Landing {
  static key = 'iwo'; static front = 'iwo'; head = '上陸用舟艇'; quiet = true;
  brief = ['1945年2月19日　午前9時', '硫黄島　南海岸。砂浜は静まり返っている']; fin = ['台地を確保', '摺鉢山への道が見えた'];
  stages = [
    { name: '黒い砂の段丘を登れ', sub: '敵の姿は見えない。段丘の陰まで進む', mark: ['段丘', 2, 30.5], line: 31, boats: true, info() { return this.calm ? '静かすぎる……' : `段丘まで ${max(0, Math.round(this.g.player.pos.z - 31))}m`; }, run(dt) { const P = this.g.player.pos; if (this.calm) { if (P.z < 45 || this.T > 14) { this.calm = false; this.shT = 0; this.say('砲撃だ！　伏せろ', '砂の中に隠された陣地が、一斉に撃ち始めた', 4); this.g.vr.pulse('left', 1, 250); } return; } this.barrage(dt, by(this.g, 2.2, 1.5, 1.1), [-66, 66, 16, 58]); if (P.z < 32.5) { this.score += 300; this.to(1); } } },
    { name: '隠された陣地', sub: '地面に埋もれたトーチカと機関銃を沈黙させる', line() { return this.g.player.pos.z > 20 ? 20 : 12; }, boats: true, from: [2, 33], on() { DDay.prototype.flags.call(this); }, info() { return silent(this.nests); }, run(dt) { this.barrage(dt, by(this.g, 5, 3.6, 2.6), [-66, 66, 16, 58]); if (this.nests.every(q => q.off)) { this.score += 500; this.to(2); } } },
    { name: '壕を進め', sub: '塹壕を通って、奥の台地へ', mark: ['台地', -13, -34], line() { return this.g.player.pos.z - 1; }, boats: true, from: [8.5, 9.6], cleared: true, on() { const S = [...this.places(this.L.plan.trench[1]), ...this.places(this.L.plan.trench[2])].filter(p => p.z < -3); for (let i = 0; i < by(this.g, 3, 5, 6); i++) { const p = S.splice(Math.random() * S.length | 0, 1)[0]; if (p && p.distanceTo(this.g.player.pos) > 12) this.foe('jp', p, { face: rnd(-.5, .5) }); } }, info() { return `台地まで ${Math.round(hypot(this.g.player.pos.x + 13, this.g.player.pos.z + 34))}m`; }, run() { const P = this.g.player.pos; if (P.z < -29) { this.score += 300; this.to(3); } } },
    { name: '反撃を防げ', sub: '台地を守り抜く', rush: true, line: -30, boats: true, from: [-13, -31], cleared: true, info() { return `残敵 ${this.rest ?? ''}`; }, run(dt) { this.back(dt, by(this.g, 8, 12, 15)); } },
  ];
}

/** the same beach seen from the trench */
export class Defence extends War {
  static key = 'iwojp'; static front = 'iwo'; me = 'jp'; head = '守備隊'; won = '持久';
  static kit(lo) { return { ...lo, pri: ['type99', 'type100', 'type99mg', 'type11', 'juteki'].includes(lo.pri) ? lo.pri : 'type99', sec: 'nambu' }; }
  stages = [
    { name: '引きつけろ', sub: '米軍が上陸した。砂浜の奥へ入るまで撃つな', info() { return this.calm ? '射撃を待て' : `敵 ${this.alive().length}`; }, run(dt) { const g = this.g; if (this.calm) { const E = this.alive(), z = min(...E.map(e => e.pos.z), 99); if (g.stats.shots > 0 || z < 41 || this.T > 26) { this.calm = false; this.say('撃て！', '塹壕から頭を出し過ぎるな', 3); this.g.vr.pulse('left', 1, 200); } } this.wave(dt, 1); } },
    { name: '浜を守れ', sub: '後続が次々に上陸して来る', from: [1, 10.6], info() { return `敵 ${this.left}　突破 ${this.lost} / ${this.most}`; }, run(dt) { this.barrage(dt, by(this.g, 5, 3.8, 2.8), [-60, 60, -14, 8]); this.wave(dt, 2); } },
    { name: '第二線へ後退', sub: '連絡壕を通って、奥の陣地まで下がる', mark: ['第二線', -14, -30], from: [1, 10.6], on() { this.retreat(); }, info() { return `第二線まで ${Math.round(hypot(this.g.player.pos.x + 14, this.g.player.pos.z + 30))}m`; }, run(dt) { this.barrage(dt, by(this.g, 3.4, 2.6, 2), [-60, 60, -24, 12]); this.chase(dt); if (this.g.player.pos.z < -25) { this.score += 400; this.to(3); } } },
    { name: '第二線を守れ', sub: '最後の弾まで持ちこたえる', from: [-13.6, -29], info() { return `敵 ${this.left}`; }, run(dt) { this.barrage(dt, by(this.g, 7, 5, 4), [-60, 60, -48, -8]); this.wave(dt, 3); } },
  ];
  setup() {
    const g = this.g, F = this.L.plan; this.lost = 0; this.most = by(g, 7, 5, 4); this.size = by(g, [8, 14, 11], [10, 18, 14], [12, 23, 18]); this.cap = this.few ? 6 : 10; this.guns('jp'); const S = this.places(F.trench[0], 4.2).filter(p => abs(p.x - 1) > 3).sort((a, b) => abs(a.x) - abs(b.x)); for (let i = 0; i < (this.few ? 4 : 7) && i < S.length; i++) this.ally('jp', S[i], { face: rnd(-.25, .25), hp: 130 });
  }
  arrive() { this.stand(1, 10.6, Math.PI); this.calm = true; this.to(0); this.say('1945年2月19日　午前9時', '硫黄島　南海岸。米軍が浜に上陸した。奥へ入るまで撃つな', 7); }
  resume(n) { const s = this.stages[n]; this.no = n; this.calm = false; this.stand(...s.from, Math.PI); this.g.player.safe = this.g.time + 3; if (n === 3) this.retreat(true); }
  line(m) { return m.ally ? 9 : this.no < 2 ? 9 : this.g.player.pos.z + 5; }
  odds(m) { return m.ally ? .20 : .55; }
  /** boats keep landing men until the number of the stage is reached */
  wave(dt, k) {
    const g = this.g, F = this.L.plan; if (this.wk !== k) { this.wk = k; this.toCome = this.size[k - 1]; this.cameT = k === 1 ? 0 : 2; } const E = this.alive(), n = E.length; this.stale = this.left === this.toCome + n ? (this.stale ?? 0) + dt : 0; this.left = this.toCome + n; if (k !== 2 && !this.toCome && !this.calm && (n < 3 || this.stale > 14)) this.flush(dt);
    if (this.toCome > 0 && n < this.cap && (this.cameT -= dt) < 0) { this.cameT = k === 1 ? rnd(.1, .7) : rnd(.5, 2.2); const b = pick([...F.boats, [F.start, F.water]]), p = k === 3 ? this.far() || ((this.noT = (this.noT ?? 0) + 1) > 4 ? this.spot(g.player.pos.x + rnd(-20, 20), min(F.water - 8, g.player.pos.z + rnd(34, 44))) : null) : this.spot(b[0] + rnd(-2, 2), F.water - 3 - rnd(0, 4)); if (p) { this.noT = 0; this.toCome--; this.foe('us', p, { job: 'push', lane: k === 3 ? g.player.pos.x + rnd(-14, 14) : clamp(b[0] * .8 + rnd(-10, 10), -46, 46), rest: [1.5, 4.5] }); } }
    if (k === 2) for (const e of E) if (!e.in && e.pos.z < 13.5) { e.in = true; this.lost++; e.job = 'push'; if (this.lost < this.most) g.warn('塹壕に入られた', e.pos); } if (this.left === 0 || (k === 2 && this.lost >= this.most)) { this.score += 500; if (this.no === 3) this.win('持久', '守備隊は、なお地下にこもって戦い続けた'); else this.to(this.no + 1); }
  }
  /** those who follow come up out of sight */
  far() { const g = this.g, P = g.player; for (let i = 0; i < 40; i++) { const p = pick(this.L.freeCells), q = this.L.cellPos(p, V()), d = q.distanceTo(P.pos); if (q.z > P.pos.z + 18 && d < 48 && abs(q.x - P.pos.x) < 26 && this.L.blocked(P.head, t1.copy(q).setY(q.y + 1.5))) return q; } return null; }
  chase(dt) { if (this.alive().length < by(this.g, 2, 3, 5) && (this.cameT = (this.cameT ?? 0) - dt) < 0) { this.cameT = rnd(3, 5); const p = this.far(); if (p) this.foe('us', p, { job: 'push', lane: this.g.player.pos.x + rnd(-12, 12), rest: [1.5, 4] }); } }
  retreat(now) { const S = [...this.places(this.L.plan.trench[1], 3.2), ...this.places(this.L.plan.trench[2], 4)].filter(p => p.z < -24 && hypot(p.x + 13.6, p.z + 29) > 2.5); if (now) { for (const m of [...this.mates]) m.remove(); this.mates = []; for (let i = 0; i < (this.few ? 3 : 5) && S.length; i++) this.ally('jp', S.splice(Math.random() * S.length | 0, 1)[0], { hp: 130, face: rnd(-.4, .4) }); for (const q of this.nests) { q.off = true; } return; } for (const m of this.up()) if (m.job === 'post' && S.length) { m.home = S.splice(Math.random() * S.length | 0, 1)[0]; m.tm = 0; } for (const q of this.nests) q.left = 0; }
}
