// Rewards for shooting well: a gauge that buys help over the radio, names for quick kills, and a short slow-down at the end of a fight.
import * as THREE from 'three';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), rnd = (a, b) => a + Math.random() * (b - a), t1 = V(), t2 = V(), DOWN = V(0, -1, 0);
export const CALLS = [null, { name: '偵察', cost: 4, text: '敵の位置を12秒間表示する' }, { name: '迫撃砲', cost: 9, text: '狙った場所に7発を撃ち込む' }, { name: '全域砲撃', cost: 16, text: '敵のいる場所すべてに砲弾が落ちる。屋内には届かない' }];
const MULTI = [, , ['二連続', 50], ['三連続', 100], ['四連続', 200], ['五連続', 300], ['止まらない', 400]], WORTH = { rush: .5, shield: 1, rpg: 1, heavy: 2.5, boss: 5 };

export class Support {
  constructor(g) { this.g = g; this.shells = []; this.spots = []; this.pt = 0; this.seen = 0; this.combo = 0; this.comboT = 0; }
  get on() { const m = this.g.m; return !!m && m.aid && !this.g.bare; }
  get level() { let n = 0; for (let i = 1; i < CALLS.length; i++) if (this.pt >= CALLS[i].cost) n = i; return this.on ? n : 0; }
  /** a man is down: points for the gauge, and extra score for doing it fast or from afar */
  kill(s, how, dist) {
    const g = this.g, st = g.stats, head = how === '頭部'; if (!g.m || g.m.pilot || !g.m.tally) return; this.combo = this.comboT > 0 ? this.combo + 1 : 1; this.comboT = 4; const w = g.arms.cur; let pts = 0; const names = []; const m = MULTI[Math.min(this.combo, MULTI.length - 1)]; if (m) { names.push(m[0]); pts += m[1]; } if (dist >= 45 && how !== '爆発' && !s.metal) { names.push(`${dist}m`); pts += 50; } if (s.kind && WORTH[s.kind]) { const v = { rush: 50, shield: 75, rpg: 75, heavy: 200, boss: 600 }[s.kind]; pts += v; names.push(s.name); }
    if (pts) { st.bonus = (st.bonus || 0) + pts; if (!g.bare) { g.hud.pop(names.join('　'), '+' + pts); if (this.combo > 1) g.audio.play('streak', { gain: .55, rate: 2 ** (Math.min(this.combo - 2, 7) / 12 * 2), vary: 0, wet: .1 }); if (this.combo > 2) g.vr.toast(m[0], '+' + pts, 1.1); } }
    st.combo = Math.max(st.combo || 0, this.combo); g.career.kill({ kind: s.kind, head, how, dist, combo: this.combo, gun: w.k, side: !w.d.long }); if (this.on) this.gain((1 + (head ? .5 : 0) + (WORTH[s.kind] || 0)) * g.mod.call);
  }
  gain(n) { const a = this.level; this.pt = Math.min(CALLS[3].cost, this.pt + n); if (this.level > a) { const c = CALLS[this.level], g = this.g; g.audio.play('radio*', { gain: .4, vary: 0 }); g.hud.feed(`支援「${c.name}」が使えます`); g.vr.pulse('left', .6, 80); } }
  /** o, dir: where the player points */
  call(o, dir) {
    const g = this.g, k = this.level; if (!this.on) return false; if (!k) { g.hud.feed('支援はまだ使えません'); return false; } this.pt = 0; g.stats.calls = (g.stats.calls || 0) + 1; g.audio.play('radio*', { gain: .7, vary: 0 }); g.career.called(k);
    if (k === 1) { this.seen = 12; g.hud.pop('偵察', '敵の位置を表示'); } else if (k === 2) {
      const h = g.level.ray(o, dir, 70), P = g.player.pos, at = h ? h.point.clone() : t1.copy(o).addScaledVector(dir, 40).clone(); const d = t2.subVectors(at, P).setY(0); if (d.length() < 11) { d.lengthSq() > .01 ? d.normalize() : d.copy(dir).setY(0).normalize(); at.copy(P).addScaledVector(d, 11); } for (let i = 0; i < 7; i++) { const a = rnd(0, 6.28), r = i ? 4.6 * Math.sqrt(Math.random()) : 0; this.shell(at.x + Math.cos(a) * r, at.z + Math.sin(a) * r, 1.7 + i * .42 + rnd(0, .15)); } g.hud.pop('迫撃砲', '着弾まで2秒');
    } else { const E = g.enemies.filter(e => !e.dead); for (let i = 0; i < 16; i++) this.shells.push({ e: E.length ? E[i % E.length] : null, t: 2 + i * .32 + rnd(0, .12), w: false }); g.hud.pop('全域砲撃', '屋外から離れてください'); }
    return true;
  }
  shell(x, z, t) { this.shells.push({ x, z, t, w: false }); }
  /** the shell for a man follows him until it is on its way */
  aim(s) { const g = this.g, L = g.level, P = g.player.pos; if (s.x === undefined) { let p = s.e && !s.e.dead ? s.e.pos : g.enemies.find(e => !e.dead)?.pos; if (!p || p.distanceTo(P) < 9) { for (let i = 0; i < 20; i++) { p = L.cellPos(L.freeCells[Math.random() * L.freeCells.length | 0], V()); if (p.distanceTo(P) > 14) break; } } s.x = p.x + rnd(-1.4, 1.4); s.z = p.z + rnd(-1.4, 1.4); } const h = L.ray(t1.set(s.x, 45, s.z), DOWN, 60); s.p = h ? h.point.clone() : V(s.x, 0, s.z); }
  update(dt) {
    const g = this.g; this.comboT -= dt; for (let i = this.shells.length - 1; i >= 0; i--) { const s = this.shells[i]; s.t -= dt; if (!s.w && s.t < 1.05) { s.w = true; this.aim(s); g.audio.play('incoming', { pos: s.p, gain: 1, ref: 14, vary: .12 }); } if (s.w && !s.f && s.t < .30) { s.f = true; g.fx.line(s.p.clone().addScaledVector(DOWN, -48), V(0, -160, 0), 2.2, .05, [1.6, 1.2, .8], .30, 0, false); } if (s.t <= 0) { this.shells.splice(i, 1); g.fx.explode(s.p); g.explosion(s.p, .5, { by: 'shell' }); } }
    this.seen = Math.max(0, this.seen - dt); this.show(this.seen > 0 && !g.bare);
  }
  /** diamonds over the men that a scout has found; they shine through walls */
  show(on) {
    const g = this.g; if (!on && !this.lit) return; this.lit = on; if (!this.mat) { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); x.translate(32, 32); x.rotate(Math.PI / 4); x.fillStyle = 'rgba(0,0,0,.6)'; x.fillRect(-19, -19, 38, 38); x.fillStyle = '#ff5b3e'; x.fillRect(-13, -13, 26, 26); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; this.mat = new THREE.SpriteMaterial({ map: t, depthTest: false, depthWrite: false, transparent: true, toneMapped: false, sizeAttenuation: false }); }
    let n = 0; if (on) for (const e of g.enemies) { if (e.dead) continue; let s = this.spots[n]; if (!s) { s = this.spots[n] = new THREE.Sprite(this.mat); s.scale.setScalar(.028); s.renderOrder = 54; g.gfx.scene.add(s); g.gfx.scope.hide.push(s); } n++; s.visible = true; s.position.copy(e.pos).setY(e.pos.y + (e.metal ? .5 : 2.15 - (e.s?.crouch || 0) * .4)); } for (; n < this.spots.length; n++) this.spots[n].visible = false;
  }
  clear() { this.shells.length = 0; this.pt = 0; this.seen = 0; this.combo = 0; this.comboT = 0; this.show(false); }
}
