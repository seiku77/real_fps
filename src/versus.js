// The match between people, seen from one player's device: the others as soldiers in the yard, what the referee
// says, coming back after death. The rules themselves are in referee.js.
import * as THREE from 'three';
import { Enemy, DIFF } from './enemy.js';
import { Mode, V, rnd } from './mode.js';
import { DEFS } from './weapons.js';
import { PRI, SEC, SLOTS, STANDARD, clean, resolve } from './loadout.js';
import { RULES, board } from './referee.js';

/** rockets and the set-down discharger fly and burst in their own way; they are not in this yet */
export const BANNED = ['rpg7', 'm79', 'faust', 'juteki'];
export const WEAPONS = [...PRI, ...SEC].filter(k => !BANNED.includes(k));
export function tidy(lo) { const r = clean(lo); if (BANNED.includes(r.pri)) r.pri = STANDARD().pri; return r; }
/** the most any choice of parts can make of each weapon, for the referee */
export const LIMITS = Object.fromEntries(WEAPONS.map(k => {
  const b = DEFS[k]; let dmg = b.dmg, mul = 1, pel = b.pel || 1;
  for (const s of SLOTS[k]) { let m = 1; for (const o of s.o) { if (o.dmg) dmg = Math.max(dmg, o.dmg); if (o.f?.dmg) m = Math.max(m, o.f.dmg); if (o.pel) pel = Math.max(pel, o.pel); } mul *= m; }
  return [k, { dmg: dmg * mul, rpm: b.rpm, pel }];
}));
const FLAG = { crouch: 1, sprint: 2, ads: 4, reload: 8, dead: 16 }, TINT = [[1, .72, .66], [.66, .80, 1], [.80, 1, .66], [1, .94, .60], [.92, .70, 1], [.62, 1, .98], [1, .80, .55], [.85, .85, .85]];
const t1 = V(), t2 = V(), wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), damp = (r, dt) => 1 - Math.exp(-r * dt), ms = () => performance.now() >>> 0;

/** the parts of one weapon as the others see it: one shape for each material */
const shapes = new Map();
function join(list) {
  const out = {}, I = []; let n = 0; const keys = ['position', 'normal', 'uv', '_paint'].filter(k => list.every(q => q.attributes[k]));
  for (const k of keys) out[k] = [];
  for (const q of list) { for (const k of keys) { const a = q.attributes[k]; for (let i = 0; i < a.count; i++) for (let c = 0; c < a.itemSize; c++) out[k].push(a.getComponent(i, c)); } const c = q.attributes.position.count; if (q.index) for (const i of q.index.array) I.push(i + n); else for (let i = 0; i < c; i++) I.push(i + n); n += c; }
  const g = new THREE.BufferGeometry(); for (const k of keys) g.setAttribute(k, new THREE.Float32BufferAttribute(out[k], list[0].attributes[k].itemSize)); g.setIndex(I); return g;
}
function shape(geo, k, d) {
  const id = k + ':' + [...d.meshes, d.magMesh].join() + ':' + d.stockZ; let o = shapes.get(id); if (o) return o; const sets = {};
  for (const p of [...d.meshes, d.magMesh]) { const g = geo[p]; if (!g) continue; const q = g.userData.bag || g; (sets[g.userData.set] ??= []).push(d.stockZ && (p === 'r_stock' || p === 'r_stock2') ? q.clone().translate(0, 0, d.stockZ) : q); }
  shapes.set(id, o = Object.entries(sets).map(([set, L]) => { const g = join(L); g.userData.set = set; return g; })); return o;
}

/** another player's soldier. Where he is comes over the line; we show him a moment late, so that he moves evenly */
export class Remote extends Enemy {
  constructor(g, id, name, lo) {
    super(g, V(0, -50, 0), DIFF.normal); this.id = id; this.name = name; this.alert = true; this.buf = []; this.off = null; this.lag = 120; this.worst = 0; this.at = 0; this.rel = 0; this.hot = 0; this.wk = null; this.lo = lo; this.shown = false; this.root.visible = false; this.parts = [];
    this.tint(TINT[id % TINT.length]);
  }
  hear() {} say() {}
  remove() { for (const m of this.parts) m.material.dispose(); super.remove(); }
  /** the weapon in his hands */
  hold(k) {
    if (k === this.wk || !WEAPONS.includes(k)) return; this.wk = k; const s = this.s, d = resolve(DEFS[k], k, this.lo || STANDARD()), L = shape(this.g.arms.geo, k, d);
    s.gun.material.dispose(); for (const m of this.parts) { m.removeFromParent(); m.material.dispose(); }
    const mat = set => s.F.gunMat(s.amb, false, set); s.gun.geometry = L[0]; s.gun.material = mat(L[0].userData.set);
    this.parts = L.slice(1).map(q => { const m = new THREE.Mesh(q, mat(q.userData.set)); m.castShadow = true; m.frustumCulled = false; s.gun.add(m); return m; });
    s.hold = { R: d.R, L: d.L }; s.mz = d.bore.clone(); this.def = d;
  }
  /** a position arrived */
  push(q) {
    const now = performance.now(), off = q.t - now; if (this.at) this.worst = Math.max(this.worst * .98, now - this.at); this.at = now;
    // the least delayed message tells the difference of the two clocks best
    this.off = this.off === null || Math.abs(off - this.off) > 1000 ? off : off > this.off ? off : this.off + (off - this.off) * .02;
    const B = this.buf; if (B.length && q.t <= B.at(-1).t) return; B.push(q); if (B.length > 60) B.shift(); this.hold(WEAPONS[q.w]);
  }
  sample() {
    const B = this.buf; if (!B.length) return null; this.lag += (Math.min(260, Math.max(70, this.worst * 1.4 + 20)) - this.lag) * .03; const t = performance.now() + this.off - this.lag;
    while (B.length > 2 && B[1].t <= t) B.shift(); const a = B[0], b = B[1] || a, k = b === a ? 1 : Math.min(1.25, Math.max(0, (t - a.t) / (b.t - a.t))), far = Math.hypot(b.x - a.x, b.z - a.z) > 4;
    const j = far ? 1 : k, l = (p, q) => p + (q - p) * j; return { x: l(a.x, b.x), y: l(a.y, b.y), z: l(a.z, b.z), yaw: a.yaw + wrap(b.yaw - a.yaw) * j, pitch: l(a.pitch, b.pitch), lean: l(a.lean, b.lean), flags: (j > .5 ? b : a).flags };
  }
  /** a bullet or a blast of ours met him: the referee is told, he decides */
  damage(n, part) { if (this.dead) return false; this.s.flinch.z -= Math.min(.6, n / 60); this.g.m.tell({ k: 'hit', to: this.id, n: Math.round(n * 10) / 10, part }); return false; }
  fall(n = 40, head = false, blast = false) {
    if (this.dead) return; const from = this.g.player.head, dir = V(this.pos.x - from.x, blast ? 1.5 : 0, this.pos.z - from.z).normalize(); this.die(dir, head ? 'head' : blast ? 'blast' : 'torso', this.pos.clone().setY(this.pos.y + (head ? 1.6 : 1.2)), n);
  }
  update(dt) {
    if (this.dead) { if (this.shown) super.update(dt); return; } const q = this.sample(); if (!q) return; const s = this.s, L = this.g.level;
    const dx = q.x - this.pos.x, dz = q.z - this.pos.z, jump = !this.shown || Math.hypot(dx, dz) > 4; this.pos.set(q.x, q.y, q.z); this.yaw = q.yaw + Math.PI; // the camera looks along -z, a soldier along +z
    if (!this.shown) { this.shown = true; this.root.visible = true; this.vel.set(0, 0, 0); this.lt = 0; }
    this.vel.lerp(t1.set(jump ? 0 : dx / Math.max(dt, 1e-3), 0, jump ? 0 : dz / Math.max(dt, 1e-3)), damp(12, dt)); const sp = this.vel.length(), sprint = !!(q.flags & FLAG.sprint) && sp > 2.5;
    if ((this.lt -= dt) < 0) { this.lt = .07; L.sampleAmb(t1.copy(this.pos).setY(this.pos.y + 1.1), s.amb.value); }
    this.hot = Math.max(0, this.hot - dt); if (q.flags & FLAG.reload) { if (this.rel <= 0) { this.rel = 1; this.g.audio.play('magout', { pos: this.eye(), gain: .7, ref: 1.4 }); this.g.audio.play('magin', { pos: this.eye(), gain: .7, ref: 1.4, delay: 1.5 }); } } else this.rel = 0; if (this.rel > 0) this.rel = Math.max(.02, this.rel - dt / (this.def?.reload || 2.4)); s.reload = this.rel;
    s.aim += ((sprint ? 0 : 1) - s.aim) * damp(8, dt); s.run += ((sprint ? 1 : 0) - s.run) * damp(8, dt); s.crouch += ((q.flags & FLAG.crouch ? 1 : 0) - s.crouch) * damp(9, dt); s.speed = sp > .15 ? Math.min(sp, 5) : 0; s.pitch = q.pitch; s.turn = 0;
    if (sp > .15) { const c = Math.cos(this.yaw), n = Math.sin(this.yaw), vx = this.vel.x / sp, vz = this.vel.z / sp; s.dir.lerp(t1.set(vx * c - vz * n, 0, vx * n + vz * c), damp(10, dt)); }
    this.root.position.copy(this.pos); this.root.rotation.y = this.yaw; s.update(dt);
    this.stepD += sp * dt; if (s.mo ? s.strike : this.stepD > (sprint ? 1.05 : .78)) { s.strike = false; this.stepD = 0; if (!(q.flags & FLAG.crouch) && sp > 1) this.g.audio.play(L.isHard(this.pos.x, this.pos.z) ? 'grit*' : 'soft*', { pos: this.pos, gain: sprint ? 1.1 : .65, ref: 1.6, occ: true }); }
  }
  /** he fired: flash, noise, and a bullet that only we can be missed by */
  shot(k, o, d) {
    this.hold(k); const g = this.g, def = k === this.wk ? this.def : DEFS[k]; this.hot = .8; this.s.kick = 1;
    const from = V(...o), dir = V(...d).normalize(), muz = this.shown ? this.s.muzzle(V()) : from.clone(); if (muz.distanceToSquared(from) > 4) muz.copy(from);
    for (let i = 0; i < (def.pel || 1); i++) { const u = dir.clone(); if (i) u.add(t2.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).multiplyScalar(def.cone || .03)).normalize(); g.ball.fire(from, u, def.speed, 0, false, !def.quiet && i === 0 && Math.random() < .3, this, def.drag); }
    g.fx.muzzle(muz, dir, def.long ? 1 : .7, false, def.flash === 0); g.audio.play(def.quiet ? (def.long ? 'supp*' : 'suppp*') : def.snd, { pos: muz, gain: def.quiet ? .7 : 1.2, ref: def.quiet ? 2 : 6, wet: .8, vary: .04 });
  }
}

/** the match as a mode of the game */
export class Versus extends Mode {
  constructor(g, ses) { super(g); this.ses = ses; this.versus = true; this.others = new Map(); this.sendT = 0; this.backT = 0; this.over = false; }
  get aid() { return false; }
  get gas() { return false; }
  get me() { return this.ses.id; }
  tell(e) { if (!this.over) this.ses.send(e); }
  begin() {
    const g = this.g, A = g.arms, P = g.player; this.points = spread(g.level);
    this.fire0 = A.tryFire; const self = this; A.tryFire = function (pressed, held, origin, dir, spr, vr) { const w = this.cur, o = origin.toArray().map(q => +q.toFixed(2)), d = dir.toArray().map(q => +q.toFixed(4)), ok = self.fire0.call(this, pressed, held, origin, dir, spr, vr); if (ok) self.tell({ k: 'shot', w: w.k, o, d }); return ok; };
    this.throw0 = g.nades.throw; g.nades.throw = function (p, v) { self.throw0.call(this, p, v); self.tell({ k: 'nade', o: p.toArray(), v: v.toArray() }); };
    this.board = document.querySelector('#h-board'); this.board.hidden = true; this.sync(); this.place(this.others.size > 0); this.tell({ k: 'spawn' }); this.say('対戦開始', `${RULES.goal}人撃破か、時間切れで終了`, 3);
  }
  clear() { if (this.board) this.board.hidden = true; if (this.fire0) delete this.g.arms.tryFire; if (this.throw0) delete this.g.nades.throw; this.fire0 = this.throw0 = null; super.clear(); }
  /** soldiers for those who are here, gone for those who left */
  sync() {
    const g = this.g; for (const p of this.ses.players.values()) {
      if (p.id === this.me) continue; let r = this.others.get(p.id); if (r && r.name !== p.name) r.name = p.name;
      if (!r && p.alive) { r = new Remote(g, p.id, p.name, p.lo); r.hold(p.lo?.pri && WEAPONS.includes(p.lo.pri) ? p.lo.pri : 'rifle'); this.others.set(p.id, r); g.enemies.push(r); }
    }
    for (const id of this.others.keys()) if (!this.ses.players.has(id)) this.gone(id);
  }
  gone(id) { const r = this.others.get(id); if (!r) return; this.others.delete(id); const E = this.g.enemies, i = E.indexOf(r); if (i >= 0) E.splice(i, 1); r.remove(); }
  /** a place to come in: far from the others and out of their sight if possible */
  place(seen) {
    const g = this.g, L = g.level, P = g.player, foes = [...this.others.values()].filter(r => !r.dead && r.shown);
    let best = this.points[(this.ses.list().map(p => p.id).sort((a, b) => a - b).indexOf(this.me) + this.points.length) % this.points.length];
    if (seen && foes.length) { let score = -1e9; for (let i = 0; i < 40; i++) { const p = i < 8 ? this.points[i] : L.cellPos(L.freeCells[Math.random() * L.freeCells.length | 0], V()); let near = 60, sight = 0; for (const r of foes) { near = Math.min(near, r.pos.distanceTo(p)); const eye = r.eye(t2); if (!L.blocked(t1.copy(p).setY(1.6), eye) || !L.blocked(t1.copy(p).setY(.7), eye)) sight++; } const s = Math.min(near, 30) - sight * 25 + Math.random() * 6; if (s > score) { score = s; best = p.clone(); } } }
    P.pos.copy(best).setY(0); P.head.copy(P.pos).setY(1.66); P.yaw = Math.atan2(P.pos.x, P.pos.z); // facing the middle of the yard
    P.safe = g.time + RULES.safe; if (g.vr.on) g.vr.turned(); else P.place(0);
  }
  respawn() {
    const g = this.g, P = g.player, A = g.arms, inv = [...this.others.values()]; P.reset(); A.reset(); A.root.visible = true; g.slow = 1; g.gfx.fx.dead = 0; g.input.crouchT = false; g.throwT = -1; this.place(inv.length > 0); g.hud.msg('', '');
  }
  /** our own grenade */
  selfHurt(n) { this.tell({ k: 'self', n: Math.round(n) }); }
  /** wounds as the referee counts them */
  wounded(hp, from) {
    const g = this.g, P = g.player; if (P.dead) return; const n = Math.max(0, P.hp - hp); P.hp = hp; P.lastHit = g.time; if (n <= 0) return;
    const r = this.others.get(from), v = r ? t1.subVectors(P.head, r.pos).setY(0).normalize() : t1.set(0, 0, 1); P.shake = Math.min(1.4, P.shake + .5); P.recVP += (Math.random() - .3) * .5; P.recVY += (Math.random() - .5) * .6;
    g.audio.play('flesh*', { gain: .9 }); if (Math.random() < .5) g.audio.play('hurt*', { gain: .7, rate: .95 }); g.onHurt(n, v, r);
  }
  /** what the referee announces */
  event(e) {
    const g = this.g, P = g.player;
    if (e.k === 'shot') this.others.get(e.id)?.shot(e.w, e.o, e.d);
    else if (e.k === 'nade') { const N = g.nades; (this.throw0 || N.throw).call(N, V(...e.o), V(...e.v)); N.list.at(-1).show = true; }
    else if (e.k === 'hp') this.wounded(e.hp, e.from);
    else if (e.k === 'left') this.gone(e.id);
    else if (e.k === 'spawned') { if (e.id === this.me) { this.asked = false; if (P.dead) this.respawn(); } else { this.gone(e.id); this.sync(); } }
    else if (e.k === 'kill') this.kill(e);
  }
  kill(e) {
    const g = this.g, P = g.player, name = id => id === this.me ? 'あなた' : this.ses.players.get(id)?.name || '?', how = e.blast ? '爆発' : e.head ? '頭部' : DEFS[e.w]?.short || DEFS[e.w]?.name || '';
    g.hud.feed(e.a === e.b ? `${name(e.b)}が自爆` : `${name(e.a)} ▸ ${name(e.b)}　${how}`);
    if (e.a === this.me && e.b !== this.me) { g.stats.kills++; if (e.head) g.stats.heads++; g.hud.hit(true, e.head); g.vr.hit?.(true); g.audio.play('kill', { gain: .4, vary: 0, wet: 0 }); g.vr.toast(`${name(e.b)}を倒した`, '', 1.5); }
    if (e.b === this.me) { if (P.dead) return; P.hp = 0; P.dead = true; P.deadT = 0; this.backT = RULES.respawn; this.asked = false; g.onDeath(); this.killer = e.a === e.b ? '' : name(e.a); g.vr.toast('倒された', this.killer ? `相手: ${this.killer}` : '', 2.5); }
    else this.others.get(e.b)?.fall(e.n, e.head, e.blast);
  }
  /** our position, for the others */
  scores() {
    const on = this.boardOn || this.g.input.k.has('Tab'); this.board.hidden = !on; if (!on) return; const L = this.ses.list(), key = JSON.stringify(L.map(p => [p.id, p.kills, p.deaths])); if (key === this.boardKey) return; this.boardKey = key;
    this.board.replaceChildren(...[['順位', '名前', '撃破', '死'], ...L.map((p, i) => [i + 1, p.name, p.kills, p.deaths])].map((row, i) => { const tr = document.createElement('tr'); if (i && L[i - 1].id === this.me) tr.className = 'me'; tr.append(...row.map(v => { const c = document.createElement(i ? 'td' : 'th'); c.textContent = v; return c; })); return tr; }));
  }
  report(dt) {
    const g = this.g, P = g.player, A = g.arms, rate = this.ses.rate; if ((this.sendT -= dt) > 0) return; this.sendT = Math.max(this.sendT + 1 / rate, 0);
    const flags = (P.crouched ? FLAG.crouch : 0) | (P.sprint ? FLAG.sprint : 0) | (A.ads > .5 ? FLAG.ads : 0) | (A.rel >= 0 ? FLAG.reload : 0) | (P.dead ? FLAG.dead : 0);
    this.ses.sendPos({ t: ms(), x: P.pos.x, y: P.pos.y, z: P.pos.z, yaw: wrap(P.yaw), pitch: P.pitch, flags, w: Math.max(0, WEAPONS.indexOf(A.cur.k)), lean: P.lean });
  }
  pos(q) { if (q.flags & FLAG.dead) return; let r = this.others.get(q.id); if (!r) { if (!this.ses.players.get(q.id)?.alive) return; this.sync(); r = this.others.get(q.id); } r?.push(q); }
  frame(dt) {
    this.t += dt; const g = this.g, P = g.player; if (this.over) return;
    if (P.dead) { this.backT -= dt; if (this.backT <= 0 && !(this.askT > 0)) { this.askT = 1; this.tell({ k: 'spawn' }); } this.askT -= dt; }
    this.report(dt); this.scores();
  }
  status() { const L = this.ses.list(), me = L.findIndex(p => p.id === this.me), t = Math.ceil(this.ses.left()), p = L[me]; return [`残り ${t / 60 | 0}:${String(t % 60).padStart(2, '0')}　${me + 1}位 / ${L.length}人`, this.g.player.dead ? `復帰まで ${Math.max(0, Math.ceil(this.backT))}` : `撃破 ${p?.kills ?? 0} / ${RULES.goal}　首位 ${L[0]?.kills ?? 0}`]; }
  result(list, lost) {
    const L = board(list), me = L.findIndex(p => p.id === this.me), p = L[me];
    return { title: lost ? '部屋主が抜けました' : me === 0 ? '優勝' : `${me + 1}位で終了`, score: p?.kills || 0, rows: L.map((q, i) => [`${i + 1}位　${q.name}${q.id === this.me ? '（あなた）' : ''}`, `${q.kills}撃破 / ${q.deaths}死`]), note: lost ? '次の部屋主の待合室に戻ります。' : '' };
  }
}
/** eight places far from one another, the same on every device */
function spread(L) {
  const P = L.freeCells.map(c => L.cellPos(c, V())), out = [P[0]]; const near = P.map(p => p.distanceTo(P[0]));
  while (out.length < RULES.max) { let b = 0; for (let i = 1; i < P.length; i++) if (near[i] > near[b]) b = i; out.push(P[b]); for (let i = 0; i < P.length; i++) near[i] = Math.min(near[i], P[i].distanceTo(P[b])); }
  return out;
}
