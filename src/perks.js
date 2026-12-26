// "Streak of battles": after every wave three cards appear in front of the player, and shooting one makes him stronger for the rest of the game.
import * as THREE from 'three';
import { V, rnd, mix, common, Waves } from './mode.js';
const FONT = '"Hiragino Sans","Noto Sans JP","Yu Gothic UI",sans-serif', UP = V(0, 1, 0), t1 = V(), t2 = V();
/** f(m, n): what n levels do to the modifiers of the game */
export const PERKS = [
  { id: 'power', name: '火力強化', text: '与える傷が25%増える', max: 4, c: '#d9622b', f: (m, n) => { m.dmg *= 1 + .25 * n; } },
  { id: 'head', name: '急所狙い', text: '頭部への威力が50%増える', max: 3, c: '#d9622b', f: (m, n) => { m.head *= 1 + .5 * n; } },
  { id: 'rpm', name: '速射', text: '連射が15%速くなる', max: 3, c: '#d9622b', f: (m, n) => { m.rpm *= 1 + .15 * n; } },
  { id: 'pierce', name: '貫通弾', text: '弾が敵を貫き、後ろの敵にも当たる', max: 2, c: '#d9622b', f: (m, n) => { m.pierce += n; } },
  { id: 'cap', name: '大型弾倉', text: '弾倉に入る弾が40%増える', max: 3, c: '#4d8fb8', f: (m, n) => { m.cap *= 1 + .4 * n; }, ok: g => [g.arms.pri, g.arms.sec].some(w => w.d.load === 'mag' && !w.d.dump && !w.d.gone) },
  { id: 'fast', name: '早込め', text: '装填が30%速くなる', max: 3, c: '#4d8fb8', f: (m, n) => { m.haste *= 1 + .3 * n; }, ok: g => !g.vr.on || g.set.vrAuto },
  { id: 'save', name: '弾薬回収', text: '倒すと、弾倉に弾が3発戻る', max: 3, c: '#4d8fb8', f: (m, n) => { m.give += 3 * n; } },
  { id: 'armor', name: '防弾着', text: '受ける傷が20%減る', max: 4, c: '#5f9a55', f: (m, n) => { m.armor *= .8 ** n; } },
  { id: 'leech', name: '戦意', text: '倒すと、体力が8戻る', max: 3, c: '#5f9a55', f: (m, n) => { m.leech += 8 * n; } },
  { id: 'regen', name: '応急手当', text: '傷の回復が早く始まり、速く進む', max: 2, c: '#5f9a55', f: (m, n) => { m.wait -= 1.7 * n; m.regen *= 1 + .7 * n; } },
  { id: 'wind', name: '不屈', text: '倒れても、1度だけ立ち上がる', max: 2, c: '#5f9a55', f: (m, n) => { m.wind += n; } },
  { id: 'move', name: '俊足', text: '足が12%速くなる', max: 3, c: '#b79a3c', f: (m, n) => { m.move *= 1 + .12 * n; } },
  { id: 'boom', name: '連鎖爆発', text: '倒した敵が、時々爆発する', max: 3, c: '#b79a3c', f: (m, n) => { m.boom += .1 + .2 * n; } },
  { id: 'blast', name: '爆薬', text: '爆発の威力が35%増え、波ごとに手榴弾を2個もらう', max: 3, c: '#b79a3c', f: (m, n) => { m.blast *= 1 + .35 * n; m.nades += 2 * n; } },
  { id: 'call', name: '無線手', text: '支援が50%早く溜まる', max: 2, c: '#b79a3c', f: (m, n) => { m.call *= 1 + .5 * n; } },
  { id: 'focus', name: '見切り', text: '体力が35を切ると、周りが遅く見える', max: 1, c: '#b79a3c', f: m => { m.focus = 1; } },
];
export const MODS = () => ({ dmg: 1, head: 1, rpm: 1, pierce: 0, cap: 1, haste: 1, give: 0, armor: 1, leech: 0, wait: 5, regen: 1, wind: 0, move: 1, boom: 0, blast: 1, nades: 0, call: 1, focus: 0 });
const geo = new THREE.PlaneGeometry(.60, .78), back = new THREE.PlaneGeometry(.64, .82);
class Card {
  constructor(m, p, lv, i) {
    this.mode = m; this.p = p; this.up = true; this.t = -i * .12; const c = document.createElement('canvas'); c.width = 480; c.height = 624; const x = c.getContext('2d'); x.fillStyle = '#0c0f0a'; x.fillRect(0, 0, 480, 624); x.fillStyle = p.c; x.fillRect(0, 0, 480, 150); x.textAlign = 'center'; x.fillStyle = '#fff'; x.font = `800 72px ${FONT}`; x.fillText(p.name, 240, 100, 440); x.textAlign = 'left'; x.fillStyle = '#f1ecdf'; x.font = `700 48px ${FONT}`; let l = '', y = 230; for (const q of p.text) { if (x.measureText(l + q).width > 400 && !'、。'.includes(q)) { x.fillText(l, 38, y); y += 66; l = ''; } l += q; } x.fillText(l, 38, y);
    for (let k = 0; k < p.max; k++) { x.fillStyle = k < lv ? p.c : k === lv ? '#fff' : '#343a33'; x.fillRect(38 + k * 56, 548, 44, 14); } x.textAlign = 'right'; x.fillStyle = '#c9c5b6'; x.font = `600 38px ${FONT}`; x.fillText(String(i + 1), 446, 566); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; this.m = new THREE.Group(); const f = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: t, toneMapped: false, transparent: true })), b = new THREE.Mesh(back, new THREE.MeshBasicMaterial({ color: 0xe9e2d0, toneMapped: false, transparent: true })); f.position.z = .006; f.renderOrder = 41; b.renderOrder = 40; this.m.add(b, f); m.g.gfx.scene.add(this.m); this.inv = new THREE.Matrix4();
  }
  put(p, at) { this.m.position.copy(p); this.m.lookAt(at.x, p.y, at.z); this.m.updateMatrixWorld(); this.inv.copy(this.m.matrixWorld).invert(); }
  hitTest(o, d, max) { if (!this.up || this.t < .1) return null; const a = t1.copy(o).applyMatrix4(this.inv), b = t2.copy(d).transformDirection(this.inv); if (Math.abs(b.z) < 1e-4) return null; const t = -a.z / b.z; return t < 0 || t > max || Math.abs(a.x + b.x * t) > .32 || Math.abs(a.y + b.y * t) > .41 ? null : { t, part: 'card' }; }
  hit() { if (this.up) this.mode.choose(this); }
  remove() { this.m.removeFromParent(); this.m.children.forEach(q => { q.material.map?.dispose(); q.material.dispose(); }); }
}
export class Gauntlet extends Waves {
  constructor(g) { super(g, { last: Infinity, size: w => Math.min(18, 3 + Math.ceil(w * 1.25)), cap: w => Math.min(g.vr.on || g.mobile ? 7 : 9, 4 + (w >> 1)), wait: 5, intro: ['連戦', '波を退けるたびに、強化を1つ選べます'] }); this.own = {}; this.cards = null; this.picks = 0; this.n = 0; }
  begin() { super.begin(); const r = this.g.career.rank; this.picks = (r >= 5) + (r >= 9); if (this.picks) this.say('連戦', `階級の特典：初めに強化を${this.picks}つ選べます`, 5); }
  count(n) { return this.g.wave % 5 === 0 ? `指揮官が部下${n - 1}名を連れて来ます` : `敵兵 ${n}名`; }
  roster(w, n) { const L = Array(n).fill(null); let i = 0; const put = (k, q = 1) => { while (q-- > 0 && i < n) L[i++] = k; }; if (w % 5 === 0) put('boss'); if (w > 1) put('rush', 1 + (w >> 2)); if (w > 2) put('shield', 1 + (w >> 3)); if (w > 3) put('rpg', 1 + (w >> 3)); if (w > 5) put('heavy', w % 5 ? 1 + (w - 6 >> 2) : 0); const b = w % 5 === 0 ? [L.shift()] : []; return [...b, ...mix(L)]; }
  supply(w) { const g = this.g; g.resupply(); g.arms.nades = Math.min(8, g.arms.nades + g.mod.nades); g.player.hp = Math.min(100, g.player.hp + 30); g.career.mark('wave', w); this.picks++; this.say(`第${w}波を撃退`, '強化を1つ選んでください', 3.5); }
  /** three different cards that still have levels left */
  deal() { const g = this.g, L = mix(PERKS.filter(p => (this.own[p.id] || 0) < p.max && (!p.ok || p.ok(g)))).slice(0, 3); this.picks--; if (!L.length) return; this.cards = L.map((p, i) => new Card(this, p, this.own[p.id] || 0, i)); g.ball.targets = this.cards; this.place(); g.audio.play('chime', { gain: .4, rate: 1.2, vary: 0, wet: .1 }); }
  /** in front of the player if there is room, else in the clearest direction */
  place() {
    const g = this.g, P = g.player, L = g.level, e = this.eye = P.head.clone(); g.camDir(t1).setY(0).normalize(); const y0 = Math.atan2(t1.x, t1.z); let best = 0, yaw = y0, W = g.vr.on ? 2.7 : 2.05, D = W; for (const da of [0, .35, -.35, .7, -.7, 1.1, -1.1, 1.6, -1.6, 2.2, -2.2, Math.PI]) { let m = W; for (const s of [-.95, -.5, 0, .5, .95]) { const q = t2.set(Math.sin(y0 + da), 0, Math.cos(y0 + da)); const to = V(e.x + q.x * 3.2 + q.z * s, e.y - .1, e.z + q.z * 3.2 - q.x * s).sub(e), l = to.length(), h = L.ray(e, to.divideScalar(l), l + .2); if (h) m = Math.min(m, h.distance - .25); } if (m > best + .05) { best = m; yaw = y0 + da; D = m; } if (best >= W - .06) break; }
    D = Math.max(1.2, D); const f = V(Math.sin(yaw), 0, Math.cos(yaw)), r = V(-f.z, 0, f.x), n = this.cards.length, k = Math.max(.62, Math.min(1, D / 2)); this.cards.forEach((c, i) => { c.k = k; c.m.scale.setScalar(c.k); c.put(V().copy(e).addScaledVector(f, D).addScaledVector(r, (i - (n - 1) / 2) * .72 * k).setY(e.y - .04), e); });
  }
  choose(c) { const g = this.g; if (!this.cards) return; if (typeof c === 'number') c = this.cards[c]; if (!c) return; const p = c.p; this.own[p.id] = (this.own[p.id] || 0) + 1; this.n++; this.cards.forEach(q => { q.up = false; q.go = q === c ? .35 : .15; }); this.gone = this.cards; this.cards = null; g.ball.targets = []; g.audio.play('perk', { gain: .7, vary: 0, wet: .1 }); g.hud.pop(p.name, p.text); g.vr.toast(p.name, p.text, 1.6); this.tune(p.id === 'wind' ? 1 : 0); g.career.mark('perks', this.n); g.next = Math.max(g.next, this.picks ? 1 : 3); }
  /** wind: a second life that has been used up does not come back with the next card */
  tune(wind = 0) { const g = this.g, m = MODS(), left = g.mod.wind; for (const p of PERKS) if (this.own[p.id]) p.f(m, this.own[p.id]); m.wind = left + wind; g.mod = m; g.arms.haste = m.haste; this.key = `${m.cap}|${m.rpm}`; }
  /** magazines and rate of fire live on the weapon, which is rebuilt whenever parts are changed */
  fit() { for (const w of Object.values(this.g.arms.w)) { const d = w.d; if (d.tuned === this.key) continue; const b = d.plain ??= { cap: d.cap, rpm: d.rpm }, big = d.load === 'mag' && !d.dump && !d.gone; d.tuned = this.key; d.cap = big ? Math.ceil(b.cap * this.g.mod.cap) : b.cap; d.rpm = b.rpm * this.g.mod.rpm; if (big) w.pack(); } }
  update(dt) {
    const g = this.g; if (this.key) this.fit(); if (this.gone) { let on = false; for (const c of this.gone) { c.go -= dt; const k = Math.max(0, c.go); if (c.go > 0) { on = true; c.m.scale.setScalar(c.k * (1 + (.35 - k) * .5)); c.m.children.forEach(q => { q.material.opacity = Math.min(1, k * 5); }); } else c.m.visible = false; } if (!on) { this.gone.forEach(c => c.remove()); this.gone = null; } }
    if (this.cards) { g.next = Math.max(g.next, 2); for (const c of this.cards) { c.t += dt; const k = Math.min(1, Math.max(0, c.t / .22)); c.m.scale.setScalar(Math.max(.001, c.k * (1 - (1 - k) ** 3))); } if (g.player.head.distanceTo(this.eye) > 5) this.place(); } else if (this.picks > 0 && !this.gone && (g.wave ? g.cleared && g.next < 5.4 : this.t > 1.5)) this.deal(); super.update(dt);
  }
  hint() { return this.cards ? this.g.input.touch ? '強化のカードを1枚撃つ' : '強化のカードを1枚撃つ（1・2・3キーでも選べます）' : ''; }
  status() { const g = this.g, b = g.enemies.find(e => e.boss && !e.dead); if (this.cards) return [g.wave ? `第${g.wave}波を撃退` : '接敵準備', '強化のカードを撃つ']; return b ? [`第${g.wave}波　指揮官`, `体力 ${Math.max(1, Math.round(b.hp / b.full0 * 100))}%　残敵 ${g.remaining()}`] : super.status(); }
  result(win, acc) { const g = this.g, w = Math.max(0, g.wave - 1), names = PERKS.filter(p => this.own[p.id]).map(p => p.name + (this.own[p.id] > 1 ? this.own[p.id] : '')); return { title: '戦死', score: g.stats.kills * 100 + g.stats.heads * 50 + w * 300, rows: [['退けた波', w], ...common(g, acc), ['強化', names.length ? `${this.n}個` : 'なし']] }; }
  end() { const g = this.g; for (const c of [...(this.cards || []), ...(this.gone || [])]) c.remove(); this.cards = this.gone = null; g.ball.targets = []; g.arms.haste = 1; for (const w of Object.values(g.arms.w)) if (w.d.plain) { Object.assign(w.d, w.d.plain); w.d.tuned = w.d.plain = undefined; w.ammo = Math.min(w.ammo, w.d.cap + w.d.plus); } }
}
