// What every mode is built from: labels over places, a small base class with shared tools, and waves of opponents.
import * as THREE from 'three';
import { G, patchDyn, ambUniform, LAMPS } from './gfx.js';
import { DIFF } from './enemy.js';
import { recruit, LIMIT } from './troops.js';
export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), rnd = (a, b) => a + Math.random() * (b - a), fmt = s => `${Math.max(0, s) / 60 | 0}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`, mix = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
const t1 = V(), t2 = V();
export const by = (g, e, n, h) => ({ easy: e, normal: n, hard: h })[g.set.diff];

/** a floating label above a place, with its distance. The same sprite serves the screen and the headset */
export class Mark {
  constructor(g, text) { this.g = g; this.text = text; const c = this.c = document.createElement('canvas'); c.width = 192; c.height = 144; this.m = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false, depthWrite: false, transparent: true, toneMapped: false, sizeAttenuation: false })); this.m.material.map.colorSpace = THREE.SRGBColorSpace; this.m.scale.set(.128, .096, 1); this.m.renderOrder = 55; this.at = this.m.position; this.color = '#ffb14a'; this.ink = '#fff'; this.key = ''; g.gfx.scene.add(this.m); if (!g.m?.pilot) g.gfx.scope.hide.push(this.m); }
  update(on) {
    this.m.visible = on; if (!on) return; const e = this.g.m?.pilot ? this.g.m.pos : this.g.player.pos, d = Math.round(Math.hypot(this.at.x - e.x, this.at.z - e.z)), k = `${this.text}|${d}|${this.color}`; if (k === this.key) return; this.key = k; const x = this.c.getContext('2d'); x.clearRect(0, 0, 192, 144); x.textAlign = 'center'; x.lineJoin = 'round'; x.strokeStyle = 'rgba(0,0,0,.75)'; x.fillStyle = this.color;
    x.lineWidth = 9; x.font = '800 46px "Hiragino Sans","Noto Sans JP","Yu Gothic UI",sans-serif'; x.strokeText(this.text, 96, 48); x.fillText(this.text, 96, 48); x.lineWidth = 7; x.font = '600 30px "Hiragino Sans","Noto Sans JP",sans-serif'; x.strokeText(d + 'm', 96, 86); x.fillStyle = this.ink; x.fillText(d + 'm', 96, 86); x.fillStyle = this.color; x.beginPath(); x.moveTo(82, 100); x.lineTo(110, 100); x.lineTo(96, 120); x.closePath(); x.lineWidth = 5; x.stroke(); x.fill(); this.m.material.map.needsUpdate = true;
  }
  remove() { this.m.removeFromParent(); this.m.material.map.dispose(); this.m.material.dispose(); const h = this.g.gfx.scope.hide, i = h.indexOf(this.m); if (i >= 0) h.splice(i, 1); }
}

export class Mode {
  constructor(g) { this.g = g; this.marks = []; this.things = []; this.fires = []; this.lamps = []; this.t = 0; }
  /** help over the radio, and gas cylinders in the yard */
  get aid() { return true; } get gas() { return true; }
  /** kills fill the gauge and count towards the service record */
  get tally() { return true; }
  /** shot from the hide in the valley; with the long magnified rifle handed out; a signal when it is over */
  get far() { return false; } get scope() { return false; } get chime() { return false; }
  // what the game asks a mode
  begin() {} update() {} killed() {} plate() {} result(win) { return { title: win ? '任務完了' : '戦死', score: 0, rows: [] }; } status() { return ['', '']; }
  /** what the wrist display of the headset shows */
  watch() { return this.status(); }
  // tools shared by the modes
  mark(text, p, h = 2.2) { const m = new Mark(this.g, text); m.at.set(p.x, p.y + h, p.z); this.marks.push(m); return m; }
  add(o) { this.g.gfx.scene.add(o); this.things.push(o); return o; }
  spot(x, z) { const L = this.g.level; return L.cellPos(L.nearestFree(x, z), V()); }
  say(a, b, t = 3.6) { this.g.hud.msg(a, b, t); }
  radio() { this.g.audio.play('radio*', { gain: .45, vary: 0 }); }
  alive() { return this.g.enemies.filter(e => !e.dead); }
  put(e) { this.g.enemies.push(e); return e; }
  /** a rifleman who appears out of sight. know: he already has an idea where the player is */
  soldier(know, near, kind) { const g = this.g, p = near ? this.around(near) : g.spawnPoint(); if (!p) return null; if (kind && this.alive().filter(e => e.kind === kind).length >= LIMIT[kind]) kind = null; const e = recruit(g, p, DIFF[g.set.diff], kind, Math.max(1, (g.wave || 5) / 5 | 0)); if (kind && !this.met?.[kind]) { (this.met ??= {})[kind] = 1; g.hud.feed(`${e.name}を確認`); } if (know || kind === 'boss') { e.known = g.player.pos.clone().add(V(rnd(-7, 7), 0, rnd(-7, 7))); e.knownT = g.time + rnd(1, 5); } return this.put(e); }
  /** now and then a specialist among the men who keep coming */
  odd(from = 40, k = .22) { return this.t > from && Math.random() < k ? ['rush', 'rush', 'shield', 'rpg'][Math.random() * 4 | 0] : null; }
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
export const common = (g, acc) => [['撃破', g.stats.kills], ['命中率', acc + '%'], ['頭部命中', g.stats.heads], ['時間', fmt(g.stats.time)]];

/** waves of riflemen: the original mission, the endless one and the realistic one */
export class Waves extends Mode {
  constructor(g, o = {}) { super(g); Object.assign(this, { size: w => [3, 4, 5, 6, 8, 10][w - 1], cap: w => w > 4 ? 6 : 5, last: 6, ...o }); }
  begin() { const g = this.g; g.waves = this.last; g.next = this.wait ?? 4; this.say(...(this.intro || ['第七廃工廠', '敷地内の武装勢力をすべて排除してください']), 4); this.radio(); }
  /** who comes in wave w: a list with one entry for each man, null for a rifleman */
  roster(w, n) { const L = Array(n).fill(null); (this.cast?.[w] || []).forEach((k, i) => { if (i < n) L[i] = k; }); return mix(L); }
  make(w) { if (this.listW !== w) { this.listW = w; this.list = this.roster(w, this.g.queue); } const k = this.list[0], e = this.soldier(w > 1 || Math.random() < .5, null, k); if (e) this.list.shift(); return e; }
  update(dt) {
    const g = this.g, n = this.alive().length; if (g.queue === 0 && n === 0) {
      if (g.wave > 0 && !g.cleared) { g.cleared = true; if (this.hurt0 === (g.stats.hurt || 0)) { g.career.mark('clean'); g.stats.bonus = (g.stats.bonus || 0) + 150; g.hud.pop('無傷で撃退', '+150'); } g.next = 6.5; if (g.wave >= this.last) { this.say('敷地を制圧', '残敵なし'); g.next = 3.5; } else { this.supply(g.wave); } }
      if ((g.next -= dt) <= 0) { if (g.wave >= this.last) { g.finish(true); return; } g.wave++; g.cleared = false; g.queue = this.size(g.wave); this.spT = 0; this.hurt0 = g.stats.hurt || 0; this.say(`第${g.wave}波`, this.count?.(g.queue) ?? `敵兵 ${g.queue}名`, 2.6); this.radio(); }
    }
    if (g.queue > 0 && n < this.cap(g.wave) && (this.spT -= dt) <= 0 && this.make(g.wave)) { g.queue--; this.spT = rnd(.15, .5); } this.tidy();
  }
  /** the last man of a wave falls slowly */
  killed() { if (this.g.wave > 0 && this.g.remaining() === 0) this.g.linger(); }
  supply(w) { this.g.resupply(); this.say(`第${w}波を撃退`, '弾薬を補給しました。次の接近に備えてください', 4.5); }
  status() { const g = this.g; return [g.wave ? `第${g.wave}波${this.last < 99 ? ` / ${this.last}` : ''}` : '接敵準備', g.wave ? `残敵 ${g.remaining()}` : '']; }
  result(win, acc) { const g = this.g, s = g.stats; return { title: win ? '制圧完了' : '戦死', score: s.kills * 100 + s.heads * 50 + (win ? 1000 : 0), rows: [['到達', `第${g.wave}波`], ...common(g, acc)] }; }
}
