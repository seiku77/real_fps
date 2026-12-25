// Rules of play: every mode in one list, and one small class for each kind of mission.
import * as THREE from 'three';
import { G, patchDyn, ambUniform, LAMPS } from './gfx.js';
import { Enemy, Runner, Guard, DIFF } from './enemy.js';
import { Target, plateGeometry } from './range.js';
import { SPAWN } from './player.js';
import { DEFS } from './weapons.js';
import { SLOTS } from './loadout.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), rnd = (a, b) => a + Math.random() * (b - a), { clamp } = THREE.MathUtils, t1 = V(), t2 = V(), fmt = s => `${Math.max(0, s) / 60 | 0}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`, mix = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
const by = (g, e, n, h) => ({ easy: e, normal: n, hard: h })[g.set.diff];

/** a floating label above a place, with its distance. The same sprite serves the screen and the headset */
class Mark {
  constructor(g, text) { this.g = g; this.text = text; const c = this.c = document.createElement('canvas'); c.width = 192; c.height = 144; this.m = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false, depthWrite: false, transparent: true, toneMapped: false, sizeAttenuation: false })); this.m.material.map.colorSpace = THREE.SRGBColorSpace; this.m.scale.set(.128, .096, 1); this.m.renderOrder = 55; this.at = this.m.position; this.color = '#ffb14a'; this.key = ''; g.gfx.scene.add(this.m); g.gfx.scope.hide.push(this.m); }
  update(on) {
    this.m.visible = on; if (!on) return; const d = Math.round(Math.hypot(this.at.x - this.g.player.pos.x, this.at.z - this.g.player.pos.z)), k = `${this.text}|${d}|${this.color}`; if (k === this.key) return; this.key = k; const x = this.c.getContext('2d'); x.clearRect(0, 0, 192, 144); x.textAlign = 'center'; x.lineJoin = 'round'; x.strokeStyle = 'rgba(0,0,0,.75)'; x.fillStyle = this.color;
    x.lineWidth = 9; x.font = '800 46px "Hiragino Sans","Noto Sans JP","Yu Gothic UI",sans-serif'; x.strokeText(this.text, 96, 48); x.fillText(this.text, 96, 48); x.lineWidth = 7; x.font = '600 30px "Hiragino Sans","Noto Sans JP",sans-serif'; x.strokeText(d + 'm', 96, 86); x.fillStyle = '#fff'; x.fillText(d + 'm', 96, 86); x.fillStyle = this.color; x.beginPath(); x.moveTo(82, 100); x.lineTo(110, 100); x.lineTo(96, 120); x.closePath(); x.lineWidth = 5; x.stroke(); x.fill(); this.m.material.map.needsUpdate = true;
  }
  remove() { this.m.removeFromParent(); this.m.material.map.dispose(); this.m.material.dispose(); const h = this.g.gfx.scope.hide, i = h.indexOf(this.m); if (i >= 0) h.splice(i, 1); }
}

class Mode {
  constructor(g) { this.g = g; this.marks = []; this.things = []; this.fires = []; this.lamps = []; this.t = 0; }
  // what the game asks a mode
  begin() {} update() {} killed() {} plate() {} result(win) { return { title: win ? '任務完了' : '戦死', score: 0, rows: [] }; } status() { return ['', '']; }
  // tools shared by the modes
  mark(text, p, h = 2.2) { const m = new Mark(this.g, text); m.at.set(p.x, p.y + h, p.z); this.marks.push(m); return m; }
  add(o) { this.g.gfx.scene.add(o); this.things.push(o); return o; }
  spot(x, z) { const L = this.g.level; return L.cellPos(L.nearestFree(x, z), V()); }
  say(a, b, t = 3.6) { this.g.hud.msg(a, b, t); }
  radio() { this.g.audio.play('radio*', { gain: .45, vary: 0 }); }
  alive() { return this.g.enemies.filter(e => !e.dead); }
  put(e) { this.g.enemies.push(e); return e; }
  /** a rifleman who appears out of sight. know: he already has an idea where the player is */
  soldier(know, near) { const g = this.g, p = near ? this.around(near) : g.spawnPoint(); if (!p) return null; const e = new Enemy(g, p, DIFF[g.set.diff]); if (know) { e.known = g.player.pos.clone().add(V(rnd(-7, 7), 0, rnd(-7, 7))); e.knownT = g.time + rnd(1, 5); } return this.put(e); }
  around(c, r = 7) { const g = this.g, L = g.level; for (let i = 0; i < 40; i++) { const p = L.cellPos(L.nearestFree(c.x + rnd(-r, r), c.z + rnd(-r, r)), V()); if (p.distanceTo(g.player.pos) > 14 && p.distanceTo(c) < r + 3 && !g.enemies.some(e => !e.dead && e.pos.distanceTo(p) < 1.5)) return p; } return null; }
  /** old bodies are cleared away behind the player's back */
  tidy(max = 7) { const g = this.g, d = g.enemies.filter(e => e.dead && e.deadT > 5); if (d.length <= max) return; g.camDir(t2); const e = d.find(e => t1.subVectors(e.pos, g.player.head).normalize().dot(t2) < .3) || (d.length > max + 4 && d[0]); if (e) { e.remove(); g.enemies.splice(g.enemies.indexOf(e), 1); } }
  /** a pile of burning timber */
  fire(x, z) {
    const g = this.g, p = this.spot(x, z), amb = ambUniform(), M = new THREE.Group(); g.level.sampleAmb(V(p.x, .4, p.z), amb.value); const wood = patchDyn(new THREE.MeshStandardMaterial({ color: 0x1c130d, roughness: .95 }), { amb }), glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(5.5, 1.15, .16) });
    for (let i = 0; i < 9; i++) { const l = rnd(.45, .8), b = new THREE.Mesh(new THREE.BoxGeometry(rnd(.06, .11), rnd(.05, .09), l), wood), a = i * 2.4; b.position.set(Math.sin(a) * .13, .05 + (i / 3 | 0) * .07, Math.cos(a) * .13); b.rotation.set(rnd(-.3, .3), a + 1.2, rnd(-.2, .2)); b.castShadow = true; M.add(b); } for (let i = 0; i < 6; i++) { const b = new THREE.Mesh(new THREE.IcosahedronGeometry(rnd(.03, .06), 0), glow); b.position.set(rnd(-.18, .18), rnd(.02, .12), rnd(-.18, .18)); M.add(b); } M.position.copy(p); this.add(M); this.fires.push({ p: V(p.x, .62, p.z), t: rnd(0, 9), s: 0 });
  }
  burn(dt) {
    const g = this.g, P = g.player.head; this.fires.forEach((f, i) => { f.t += dt; const k = .82 + .12 * Math.sin(f.t * 11.3 + i) + .10 * Math.sin(f.t * 23.7) * Math.sin(f.t * 3.1); G.uLP.value[i].set(f.p.x + Math.sin(f.t * 7) * .03, f.p.y + .1, f.p.z, 11); G.uLD.value[i].set(k, 0, 0, 0);
      const d = P.distanceTo(f.p); if (d < 45 && (f.s -= dt) < 0) { f.s = .055; const q = V(f.p.x + rnd(-.16, .16), rnd(.08, .22), f.p.z + rnd(-.16, .16)); g.fx.part({ p: q, v: V(rnd(-.12, .12), rnd(.7, 1.35), rnd(-.12, .12)), s: rnd(.09, .19), life: rnd(.35, .75), c: [2.6, .72, .10], a: .55, k: -1, grow: -.5, drag: .4 }); if (Math.random() < .28 && d < 30) g.fx.part({ p: q.clone().setY(.75), v: V(rnd(-.1, .1) + .12, rnd(.6, .9), rnd(-.1, .1)), s: rnd(.16, .26), life: rnd(1.6, 2.8), c: [.020, .016, .013], a: .22, grow: 2.2, drag: .5 }); if (Math.random() < .10 && d < 25) g.fx.line(q, V(rnd(-.5, .5), rnd(1.2, 2.6), rnd(-.5, .5)), .008, .0016, [7, 2.4, .5], rnd(.5, 1.2), -.4, false); } });
    // hand lamps of the closest sentries use the remaining lights
    const n = this.fires.length, L = this.lamps.filter(e => !e.dead).sort((a, b) => a.pos.distanceToSquared(P) - b.pos.distanceToSquared(P)); for (let i = n; i < LAMPS; i++) { const e = L[i - n], A = G.uLP.value[i], D = G.uLD.value[i]; if (!e) { A.w = 0; continue; } e.beam(A, D); }
  }
  frame(dt) { this.t += dt; if (G.uNight.value) this.burn(dt); if (!this.g.player.dead) this.update(dt); const on = !this.g.bare; for (const m of this.marks) m.update(on && !m.off); }
  clear() { for (const m of this.marks) m.remove(); for (const o of this.things) { o.removeFromParent(); o.traverse(q => { q.geometry?.dispose(); }); } this.marks = []; this.things = []; for (const v of G.uLP.value) v.w = 0; this.end?.(); }
}
const common = (g, acc) => [['撃破', g.stats.kills], ['命中率', acc + '%'], ['頭部命中', g.stats.heads], ['時間', fmt(g.stats.time)]];

/** waves of riflemen: the original mission, the endless one and the realistic one */
class Waves extends Mode {
  constructor(g, o = {}) { super(g); Object.assign(this, { size: w => [3, 4, 5, 6, 8, 10][w - 1], cap: w => w > 4 ? 6 : 5, last: 6, ...o }); }
  begin() { const g = this.g; g.waves = this.last; g.next = this.wait ?? 4; this.say(...(this.intro || ['第七廃工廠', '敷地内の武装勢力をすべて排除してください']), 4); this.radio(); }
  make(w) { return this.soldier(w > 1 || Math.random() < .5); }
  update(dt) {
    const g = this.g, n = this.alive().length; if (g.queue === 0 && n === 0) {
      if (g.wave > 0 && !g.cleared) { g.cleared = true; g.next = 6.5; if (g.wave >= this.last) { this.say('敷地を制圧', '残敵なし'); g.next = 3.5; } else { this.supply(g.wave); } }
      if ((g.next -= dt) <= 0) { if (g.wave >= this.last) { g.finish(true); return; } g.wave++; g.cleared = false; g.queue = this.size(g.wave); this.spT = 0; this.say(`第${g.wave}波`, this.count?.(g.queue) ?? `敵兵 ${g.queue}名`, 2.6); this.radio(); }
    }
    if (g.queue > 0 && n < this.cap(g.wave) && (this.spT -= dt) <= 0 && this.make(g.wave)) { g.queue--; this.spT = rnd(.15, .5); } this.tidy();
  }
  supply(w) { this.g.resupply(); this.say(`第${w}波を撃退`, '弾薬を補給しました。次の接近に備えてください', 4.5); }
  status() { const g = this.g; return [g.wave ? `第${g.wave}波${this.last < 99 ? ` / ${this.last}` : ''}` : '接敵準備', g.wave ? `残敵 ${g.remaining()}` : '']; }
  result(win, acc) { const g = this.g, s = g.stats; return { title: win ? '制圧完了' : '戦死', score: s.kills * 100 + s.heads * 50 + (win ? 1000 : 0), rows: [['到達', `第${g.wave}波`], ...common(g, acc)] }; }
}
class Survive extends Waves {
  constructor(g) { super(g, { last: Infinity, size: w => Math.min(20, 2 + Math.ceil(w * 1.4)), cap: w => Math.min(8, 4 + (w >> 1)), intro: ['サバイバル', '倒れるまで、終わらない波を食い止めてください'] }); }
  supply(w) { const g = this.g, A = g.arms; for (const q of Object.values(A.w)) q.reserve = Math.max(q.reserve, Math.min(q.d.reserve, q.reserve + Math.ceil(q.d.reserve * .45))); if (w % 2 === 0) A.nades = Math.min(5, A.nades + 2); this.say(`第${w}波を撃退`, w % 2 ? '弾薬を一部補給しました' : '弾薬と手榴弾を補給しました', 4); }
  result(win, acc) { const r = super.result(win, acc); r.score += Math.max(0, this.g.wave - 1) * 250; return r; }
}
class Real extends Waves {
  constructor(g) { super(g, { last: 4, size: w => 2 + w, cap: () => 4, intro: ['実戦', '画面表示なし。傷は波を退けた時だけ手当てできます'] }); g.bare = true; g.regen = 0; g.hurtK = 2.4; g.woundK = 2.2; }
  supply(w) { const g = this.g; g.resupply(); g.player.hp = Math.min(100, g.player.hp + 45); this.say(`第${w}波を撃退`, '止血し、弾薬を補給しました', 4); }
  result(win, acc) { const r = super.result(win, acc); r.score = r.score * 2; return r; }
}
/** the infected: no guns, no cover, only numbers */
class Horde extends Waves {
  constructor(g) { super(g, { last: Infinity, size: w => 5 + w * 3, cap: w => Math.min(g.vr.on || g.mobile ? 8 : 12, 5 + w), wait: 5, intro: ['感染者の夜', '近づかれる前に倒してください。Fでライトを点けられます'] }); }
  begin() { for (const [x, z] of [[4, 17], [-10, 8], [15, 2], [-14, -14]]) this.fire(x, z); this.g.torch = true; super.begin(); }
  count(n) { return `感染者 ${n}体`; }
  make(w) { const g = this.g, p = g.spawnPoint(20); return p && this.put(new Runner(g, p, DIFF[g.set.diff], w)); }
  supply(w) { const g = this.g; g.resupply(); this.say(`第${w}波を撃退`, '弾薬を補給しました。まだ来ます', 4); }
  result(win, acc) { const r = super.result(win, acc); r.title = '感染'; r.score = this.g.stats.kills * 60 + this.g.stats.heads * 40 + Math.max(0, this.g.wave - 1) * 300; return r; }
}

/** three areas that have to be held at the same moment */
const RING = (r, w) => new THREE.RingGeometry(r - w, r, 64).rotateX(-Math.PI / 2);
class Control extends Mode {
  begin() {
    const g = this.g; this.left = by(g, 420, 330, 270); this.R = 4.6; this.spT = 0; this.p = [['A', -13, 9], ['B', -13.5, -15], ['C', 22, -9]].map(([n, x, z]) => { const at = this.spot(x, z), ring = this.add(new THREE.Mesh(RING(this.R, .14), new THREE.MeshBasicMaterial({ transparent: true, opacity: .55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, toneMapped: false }))); ring.position.copy(at).setY(.035); ring.renderOrder = 5; return { n, at, ring, v: -1, own: -1, m: this.mark(n, at, 2.9) }; });
    this.say('拠点制圧', 'A・B・Cの3地点を、同時に確保してください', 4.5); this.radio(); for (const p of this.p) for (let i = 0; i < 2; i++) { const e = this.soldier(false, p.at); if (e) e.post = p.at; }
  }
  update(dt) {
    const g = this.g, P = g.player; this.tidy(); if ((this.left -= dt) <= 0) { this.left = 0; this.late = true; g.finish(false); return; } const E = this.alive(); this.here = null;
    for (const p of this.p) {
      const me = Math.hypot(P.pos.x - p.at.x, P.pos.z - p.at.z) < this.R, foe = E.filter(e => Math.hypot(e.pos.x - p.at.x, e.pos.z - p.at.z) < this.R + .6).length; if (me) this.here = p; p.foe = foe; if (me && !foe) p.v = Math.min(1, p.v + dt / 3.4); else if (foe && !me) p.v = Math.max(-1, p.v - dt / 9);
      const o = p.v >= 1 ? 1 : p.v <= -1 ? -1 : p.own > 0 && p.v > 0 ? 1 : p.own < 0 && p.v < 0 ? -1 : 0; if (o !== p.own) { if (o > 0) { this.taken = (this.taken || 0) + 1; this.say(`${p.n}地点を確保`, this.p.filter(q => q !== p && q.own > 0).length === 2 ? '' : '残りの地点へ向かってください', 2.4); g.audio.play('beep', { gain: .5, vary: 0 }); if (this.taken % 2 === 0) g.resupply(); for (const e of E) if (Math.random() < .5) e.post = p.at; } else if (p.own > 0) { this.say(`${p.n}地点が奪われています`, '', 2.4); g.audio.play('beep', { gain: .5, rate: .6, vary: 0 }); } p.own = o; }
      const c = p.v > .02 ? '#8fd0ff' : p.v < -.02 ? '#ff7a5c' : '#e9e4d4'; p.m.color = me && !foe && p.v < 1 ? '#ffffff' : p.own > 0 ? '#8fd0ff' : p.own < 0 ? '#ff7a5c' : '#e9e4d4'; p.ring.material.color.set(c); p.ring.material.opacity = me ? .8 : .45;
    }
    if (this.p.every(p => p.own > 0)) { g.finish(true); return; } const cap = by(g, 4, 5, 6); if (E.length < cap && (this.spT -= dt) < 0) { this.spT = by(g, 7, 5, 3.6); const mine = this.p.filter(p => p.own > 0), e = this.soldier(Math.random() < .35); if (e) e.post = (mine.length ? mine[Math.random() * mine.length | 0] : this.p[Math.random() * 3 | 0]).at; }
  }
  status() { const h = this.here, own = this.p.map(p => `${p.n}${p.own > 0 ? '○' : p.own < 0 ? '×' : '－'}`).join(' '); return [`${fmt(this.left)}　${own}`, h ? h.foe && h.v < 1 ? `${h.n}地点に敵がいます` : h.v < 1 ? `${h.n}地点を確保中 ${Math.round((h.v + 1) * 50)}%` : `${h.n}地点を確保済み` : '']; }
  result(win, acc) { const g = this.g; return { title: win ? '全拠点を確保' : this.late ? '時間切れ' : '戦死', score: g.stats.kills * 60 + this.p.filter(p => p.own > 0).length * 300 + (win ? 1500 + Math.round(this.left * 8) : 0), rows: [['確保', `${this.p.filter(p => p.own > 0).length} / 3`], ...common(g, acc)] }; }
}

/** three charges with a running clock */
class Bombs extends Mode {
  begin() {
    const g = this.g; this.left = by(g, 200, 150, 115); this.done = 0; this.p = mix([[-13, -23], [25, -23], [14, -12], [-9, 20], [28, 12], [-24, 8], [-21, 23.5], [10, 25]]).filter((a, i, l) => !l.slice(0, i).some(b => Math.hypot(a[0] - b[0], a[1] - b[1]) < 17)).slice(0, 3).map(([x, z], i) => { const at = this.spot(x, z), o = this.charge(at); return { n: 'ABC'[i], at, o, k: 0, m: this.mark('爆弾' + 'ABC'[i], at, 1.5) }; }); this.beepT = 0;
    this.say('爆弾解除', `${this.p.length}個の爆弾のそばで、止まっていると解除できます`, 5); this.radio(); for (const p of this.p) for (let i = 0; i < by(g, 1, 2, 3); i++) { const e = this.soldier(false, p.at); if (e) e.post = p.at; }
  }
  /** blocks of explosive, a timer with red digits and loose wires */
  charge(at) {
    const g = this.g, M = new THREE.Group(), amb = ambUniform(); g.level.sampleAmb(V(at.x, .6, at.z), amb.value); const mat = (c, r = .7, m = 0) => patchDyn(new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m }), { amb }), box = (w, h, d, x, y, z, m, r = 0) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); b.rotation.y = r; b.castShadow = b.receiveShadow = true; M.add(b); return b; };
    const clay = mat(0xb8a988, .85), tape = mat(0x23251f, .5), crate = mat(0x39402f, .8), red = mat(0x9b1d12, .5), yel = mat(0xb08a14, .5), dark = mat(0x111311, .45, .3); box(.62, .26, .40, 0, .13, 0, crate); box(.66, .035, .44, 0, .265, 0, crate); for (let i = 0; i < 4; i++) box(.115, .07, .27, -.195 + i * .13, .318, 0, clay, rnd(-.03, .03)); box(.54, .012, .035, 0, .357, -.07, tape); box(.54, .012, .035, 0, .357, .07, tape); box(.20, .06, .12, 0, .388, 0, dark);
    for (const [c, a, b] of [[red, -.2, .06], [yel, .19, -.05], [red, .07, .1], [dark, -.07, -.1]]) { const w = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(a * .3, .40, b * .4), V(a * .7, .45, b), V(a, .41, b), V(a * 1.05, .35, b * .9)]), 14, .0045, 5), c); w.castShadow = true; M.add(w); }
    const c = document.createElement('canvas'); c.width = 128; c.height = 64; const tx = new THREE.CanvasTexture(c), f = new THREE.Mesh(new THREE.PlaneGeometry(.17, .085), new THREE.MeshBasicMaterial({ map: tx, color: new THREE.Color(3, 3, 3) })); f.position.set(0, .421, 0); f.rotation.x = -Math.PI / 2; M.add(f); M.position.copy(at).setY(0); M.rotation.y = rnd(-.5, .5) + Math.atan2(g.player.pos.x - at.x, g.player.pos.z - at.z); M.userData = { c, tx }; return this.add(M);
  }
  face(p, t) { const { c, tx } = p.o.userData, x = c.getContext('2d'); if (p.txt === t) return; p.txt = t; x.fillStyle = '#080303'; x.fillRect(0, 0, 128, 64); x.fillStyle = p.off ? '#37e06a' : '#ff2a18'; x.font = '700 46px ui-monospace,Menlo,Consolas,monospace'; x.textAlign = 'center'; x.fillText(t, 64, 48); tx.needsUpdate = true; }
  update(dt) {
    const g = this.g, P = g.player; this.tidy(); if (this.boom) { if ((this.boom -= dt) <= 0) g.finish(false); return; } this.left -= dt; this.now = null; for (const p of this.p) { this.face(p, p.off ? 'SAFE' : fmt(this.left)); if (p.off) continue; const near = Math.hypot(P.pos.x - p.at.x, P.pos.z - p.at.z) < 1.7 && P.pos.y < 1; if (near) this.now = p; if (near && P.speed < 1.2) { p.k += dt / by(g, 4, 6, 7.5); if ((this.clk = (this.clk || 0) - dt) < 0) { this.clk = .8; g.audio.play('sel', { gain: .5, rate: rnd(1.4, 1.9) }); } if (p.k >= 1) this.safe(p); } else p.k = Math.max(0, p.k - dt * .25); }
    if ((this.beepT -= dt) < 0) { this.beepT = clamp(this.left / 60, .16, 1); for (const p of this.p) if (!p.off) g.audio.play('beep', { pos: t1.copy(p.at).setY(.4), gain: .55, rate: 1.9, ref: 2.2, vary: 0 }); }
    if (this.done >= this.p.length) { g.finish(true); return; } if (this.left <= 0) { this.left = 0; this.boom = 1.5; for (const p of this.p) if (!p.off) { g.fx.explode(t1.copy(p.at).setY(.3)); g.explosion(p.at.clone().setY(.3)); p.o.visible = false; } }
    const E = this.alive(); if (E.length < by(g, 3, 4, 5) && this.t > 25 && (this.spT = (this.spT ?? 0) - dt) < 0) { this.spT = by(g, 12, 9, 6); this.soldier(true); }
  }
  safe(p) { const g = this.g; p.off = true; p.m.off = true; this.done++; this.left += by(g, 60, 45, 35); g.audio.play('beep', { gain: .7, rate: .8, vary: 0 }); const n = this.p.length - this.done; this.say(`爆弾${p.n}を解除`, n ? `残り${n}個。時間を延長しました` : '', 3); g.resupply(); if (n) for (let i = 0; i < by(g, 1, 2, 3); i++) this.soldier(true); }
  status() { const p = this.now; return [`${fmt(this.left)}　解除 ${this.done} / ${this.p.length}`, p ? `爆弾${p.n}を解除中 ${Math.round(p.k * 100)}%${this.g.player.speed > 1.2 ? '　止まってください' : ''}` : '']; }
  result(win, acc) { const g = this.g; return { title: win ? '全爆弾を解除' : this.boom !== undefined ? '爆発' : '戦死', score: this.done * 500 + g.stats.kills * 60 + (win ? 1000 + Math.round(this.left * 10) : 0), rows: [['解除', `${this.done} / ${this.p.length}`], ...common(g, acc)] }; }
}

/** every weapon once, a new one after a few kills */
const LADDER = ['rifle', 'thompson', 'mp40', 'type100', 'type99mg', 'garand', 'sniper', 'type99', 'kar98k', 'pistol', 'colt', 'nambu'];
class GunGame extends Mode {
  begin() { this.i = 0; this.k = 0; this.need = by(this.g, 1, 2, 2); this.spT = 0; this.give(); const A = this.g.arms; A.cur.g.visible = false; A.cur = A.only; A.cur.g.visible = true; this.say('ガンゲーム', `${this.need}人倒すごとに武器が変わります。全${LADDER.length}種の使用時間を競います`, 5); this.radio(); }
  give() { const A = this.g.arms, w = A.w[LADDER[this.i]]; w.reset(); w.reserve = 999; A.only = w; }
  update(dt) {
    const g = this.g, A = g.arms; this.tidy(); if (A.cur !== A.only) { if (g.vr.on) g.vr.swap(A); else if (A.sw < 0) A.select(A.only); } A.only.reserve = Math.max(A.only.reserve, 200); const E = this.alive(); for (const e of E) if (!e.known) { e.known = g.player.pos.clone().add(V(rnd(-6, 6), 0, rnd(-6, 6))); e.knownT = g.time; }
    if (E.length < by(g, 4, 5, 6) && (this.spT -= dt) < 0) { this.spT = rnd(.6, 1.6); this.soldier(true); }
  }
  killed() { const g = this.g; if (++this.k < this.need) return; this.k = 0; if (++this.i >= LADDER.length) { this.i = LADDER.length; g.finish(true); return; } this.give(); g.audio.play('beep', { gain: .5, rate: 1.3, vary: 0 }); g.hud.feed(`${this.i + 1} / ${LADDER.length}　${DEFS[LADDER[this.i]].short}`); g.player.hp = Math.min(100, g.player.hp + 25); }
  status() { return [`武器 ${Math.min(this.i + 1, LADDER.length)} / ${LADDER.length}　${fmt(this.g.stats.time)}`, `次まであと${this.need - this.k}人`]; }
  result(win, acc) { const g = this.g; return { title: win ? '全武器を制覇' : '戦死', score: this.i * 200 + g.stats.heads * 30 + (win ? Math.max(0, 5000 - Math.round(g.stats.time * 10)) : 0), rows: [['武器', `${this.i} / ${LADDER.length}`], ...common(g, acc)] }; }
  end() { const A = this.g.arms; A.only = null; A.cur.g.visible = false; A.cur = A.pri; }
}

/** by night, past sentries with lamps */
class Stealth extends Mode {
  /** the player keeps the chosen weapon if it can be silenced */
  static kit(lo) { const has = k => SLOTS[k].some(s => s.id === 'muzzle' && s.o.some(o => o.id === 'supp')), q = structuredClone(lo); if (!has(q.pri)) q.pri = 'rifle'; if (!has(q.sec)) q.sec = 'pistol'; for (const k of [q.pri, q.sec]) q[k].muzzle = 'supp'; return q; }
  begin() {
    const g = this.g; g.torch = false; for (const [x, z] of [[7, 9], [-12, -10], [22, -14]]) this.fire(x, z); const D = DIFF[g.set.diff], routes = [[[4, 14], [13, 12], [13, 4], [5, 4]], [[-8, 12], [-18, 9], [-22, 3], [-10, 4]], [[-15, -8], [-24, -12], [-24, -22], [-14, -20]], [[-8, -18], [-6, -8], [-17, -6]], [[4, -6], [6, -18], [2, -28]], [[17, -26], [26, -28], [31, -14], [31, -2]], [[18, 2], [28, 6], [28, 18], [20, 25]], [[-26, 29], [-26, 12], [-14, 13]], [[12, -8], [12, -20], [20, -12]]];
    routes.slice(0, by(g, 6, 8, 9)).forEach((r, i) => { const e = this.put(new Guard(g, r.map(q => this.spot(...q)), D)); e.lamp = i % 4 !== 3; if (e.lamp) this.lamps.push(e); }); this.boss = this.put(new Guard(g, [[-16, -15], [-20, -18], [-13, -17]].map(q => this.spot(...q)), D, true)); this.m = this.mark('指揮官', this.boss.pos, 2.6); this.exit = SPAWN.pos.clone(); this.raised = 0; this.queue = 0; this.spT = 0;
    this.say('夜間潜入', '見つからずに指揮官を倒し、出発点へ戻ってください。銃には消音器を付けました', 6); this.radio();
  }
  update(dt) {
    const g = this.g, P = g.player, E = this.alive(), seen = E.filter(e => e.alert); this.hot = seen.length; this.eye = Math.max(0, ...E.map(e => e.alert ? 1 : e.see));
    if (seen.length && !this.raised) { this.calm = (this.calm || 0) + dt; if (this.calm > 5) { this.raised = 1; this.queue = by(g, 3, 5, 7); this.say('警報', '敵の増援が来ます', 3); g.audio.play('radio*', { gain: .8, vary: 0 }); for (const e of E) e.hear(P.pos, 8); } } else if (!seen.length) this.calm = 0;
    if (this.queue > 0 && E.length < 13 && (this.spT -= dt) < 0 && this.soldier(true)) { this.queue--; this.spT = 1.5; } if (this.boss.dead) { if (!this.got) { this.got = true; this.m.text = '脱出'; this.say('指揮官を排除', '出発点へ戻ってください', 4); } this.m.at.copy(this.exit).setY(2.2); if (Math.hypot(P.pos.x - this.exit.x, P.pos.z - this.exit.z) < 3) g.finish(true); } else this.m.at.copy(this.boss.pos).setY(2.7);
  }
  status() { return [this.got ? '出発点へ戻る' : '指揮官を排除する', this.raised ? '警報発令中' : this.hot ? '見つかりました' : this.eye > .12 ? `気配を怪しまれています ${Math.round(this.eye * 100)}%` : '気づかれていません']; }
  result(win, acc) { const g = this.g; return { title: win ? this.raised ? '任務完了' : '影の仕事' : '戦死', score: (this.got ? 1000 : 0) + (win ? 1000 + (this.raised ? 0 : 1500) + Math.max(0, 1200 - Math.round(g.stats.time * 3)) : 0) + g.stats.kills * 30, rows: [['警報', this.raised ? 'あり' : 'なし'], ...common(g, acc)] }; }
}

/** a timed course through the yard: red plates are hostile, white ones are not */
const COURSE = [[3, 22], [-4, 10], [-11, 1], [-9, -9], [-20, -20], [1, -27], [14, -22], [22, -3], [20, 11]];
class Course extends Mode {
  begin() {
    const g = this.g, L = g.level; let seed = 31; const R = () => (seed = seed * 16807 % 2147483647) / 2147483647, geo = { plate: plateGeometry() }, all = []; this.pen = 0; this.i = 0; this.go = 3.5; this.time = 0;
    this.st = COURSE.map(([x, z], i) => { const at = this.spot(x, z), eye = V(at.x, 1.6, at.z), t = []; for (let k = 0; k < 900 && t.length < (i % 2 ? 4 : 3) + 1; k++) { const c = L.cellPos(L.freeCells[R() * L.freeCells.length | 0], V()), d = c.distanceTo(at); if (d < 5 || d > 19 || all.some(p => p.distanceTo(c) < 2.2)) continue; if ([[0, .8], [-.22, 1.25], [.22, 1.25]].some(([u, y]) => L.blocked(eye, V(c.x + u, y, c.z)))) continue; all.push(c); const o = new Target(g, c, Math.atan2(at.x - c.x, at.z - c.z), geo); o.friend = t.length === 0 && i > 0; o.face.color.setHex(0xb8451c); if (o.friend) { o.face.color.setHex(0xf4f7fb); this.cross(o); } this.things.push(o.g); t.push(o); } return { at, t }; });
    g.ball.targets = this.st.flatMap(s => s.t); this.m = this.mark('1', this.st[0].at, 2.0); this.total = this.st.reduce((n, s) => n + s.t.filter(t => !t.friend).length, 0); this.hit = 0; for (const w of Object.values(g.arms.w)) w.reserve = w.d.long ? 600 : 200; this.say('突入訓練', '順番に進み、赤い鋼板をすべて倒してください。青い印の的は撃たないこと', 5);
  }
  cross(o) { const m = new THREE.MeshBasicMaterial({ color: 0x1f6fd0 }); for (const [w, h] of [[.24, .07], [.07, .24]]) { const b = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m); b.position.set(0, .42, .0085); o.plate.add(b); } }
  update(dt) {
    const g = this.g, P = g.player; for (const s of this.st) for (const t of s.t) t.anim(dt); if (this.go > 0) { if ((this.go -= dt) <= 0) g.audio.play('beep', { gain: .8, vary: 0 }); P.pos.x = SPAWN.pos.x; P.pos.z = SPAWN.pos.z; return; } this.time += dt; const s = this.st[this.i]; if (!s) return;
    if (!s.on && Math.hypot(P.pos.x - s.at.x, P.pos.z - s.at.z) < 2.4) { s.on = true; for (const t of s.t) { t.up = true; t.v = 0; t.born = g.time; } g.audio.play('beep', { gain: .5, rate: 1.4, vary: 0 }); this.m.off = true; }
    if (s.on && s.t.every(t => t.friend || !t.up)) { s.t.forEach(t => { t.up = false; }); if (++this.i >= this.st.length) { g.finish(true); return; } this.m.off = false; this.m.text = String(this.i + 1); this.m.at.copy(this.st[this.i].at).setY(2.0); }
  }
  plate(t, b) { const g = this.g; if (t.friend) { this.pen += 5; g.hud.feed('撃ってはいけない的　+5秒'); g.audio.play('beep', { gain: .7, rate: .5, vary: 0 }); return; } const head = b.p.y > 1.32; this.hit++; g.stats.hits++; if (head) { g.stats.heads++; this.pen -= .5; } g.hud.hit(true, head); g.vr.hit?.(true); g.hud.feed(`${Math.round(b.dist)}m${head ? ' 頭部　-0.5秒' : ''}`); }
  status() { return [this.go > 0 ? '準備' : `${(this.time + this.pen).toFixed(1)}秒`, `地点 ${Math.min(this.i + 1, this.st.length)} / ${this.st.length}　鋼板 ${this.hit} / ${this.total}`]; }
  result(win, acc) { const g = this.g, T = Math.max(1, this.time + this.pen); return { title: '訓練終了', score: win ? Math.max(100, Math.round(12000 - T * 60)) : 0, rows: [['記録', T.toFixed(1) + '秒'], ['加算と短縮', `${this.pen >= 0 ? '+' : ''}${this.pen.toFixed(1)}秒`], ['命中率', acc + '%'], ['頭部命中', g.stats.heads]] }; }
  end() { this.g.ball.targets = []; }
}

/** order of the menu. at: yard | night | valley; the valley modes are run by snipe.js, the range by range.js */
export const MODES = [
  { key: 'ops', name: '作戦', at: 'yard', text: '敵部隊の6つの波を、すべて退ける', cls: Waves },
  { key: 'dom', name: '拠点制圧', at: 'yard', text: '3つの地点を同時に確保する。敵は取り返しに来る', cls: Control },
  { key: 'bomb', name: '爆弾解除', at: 'yard', text: '時間内に3個の爆弾を探し、守りながら解除する', cls: Bombs },
  { key: 'gun', name: 'ガンゲーム', at: 'yard', text: '倒すたびに武器が変わる。12種すべてを使い切る', cls: GunGame },
  { key: 'surv', name: 'サバイバル', at: 'yard', text: '終わりのない波。どこまで耐えられるか', cls: Survive },
  { key: 'real', name: '実戦', at: 'yard', text: '画面表示も自動回復もなし。互いに数発で倒れる', cls: Real },
  { key: 'stealth', name: '夜間潜入', at: 'night', text: '見張りの灯りを避け、指揮官だけを倒して戻る', cls: Stealth },
  { key: 'horde', name: '感染者の夜', at: 'night', text: '暗闇から走って来る群れを、近づかれる前に倒す', cls: Horde },
  { key: 'snipe', name: '狙撃任務', at: 'valley', text: '215mから730m先の4つの拠点を順に制圧する' },
  { key: 'duel', name: '狙撃手対決', at: 'valley', text: '隠れた敵の狙撃手と、撃たれる前に撃つ1対1' },
  { key: 'defend', name: '防衛線', at: 'valley', text: '斜面を攻め上がる敵を、陣地にたどり着く前に止める' },
  { key: 'range', name: '射撃訓練', at: 'range', text: '90秒間、立ち上がる鋼板を撃つ' },
  { key: 'run', name: '突入訓練', at: 'range', text: '敷地を駆け抜け、9地点の鋼板を最速で倒す', cls: Course },
  { key: 'long', name: '長距離射場', at: 'range', text: '200mから800mの鋼板を3分間撃つ' },
];
export const PLACES = { yard: '工場', night: '夜の工場', valley: '谷', range: '訓練' };
export const modeOf = k => MODES.find(m => m.key === k);
export const bestKey = (k, diff) => k === 'range' || k === 'run' ? k : `${k}_${diff}`;
export const rules = k => modeOf(k)?.cls;
export const isNight = k => modeOf(k)?.at === 'night';
