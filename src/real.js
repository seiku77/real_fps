// The rules of the battles: no crosshair, no counter, wounds that bleed until they are dressed, fire that pins a man down, and when he falls the next one goes on.
import { V, by } from './mode.js';
import { Man } from './men.js';
const rnd = (a, b) => a + Math.random() * (b - a), pick = a => a[Math.random() * a.length | 0], { min, max } = Math, t1 = V();
const WHO = { us: [['二等兵', '一等兵', '伍長', '軍曹'], ['ミラー', 'ハリス', 'ベイカー', 'コリンズ', 'ウォード', 'ペリー', 'グラント', 'ローガン', 'テイラー', 'フォスター', 'ドイル', 'ケリー', 'ブルックス', 'サリバン']], jp: [['一等兵', '上等兵', '兵長', '伍長'], ['佐藤', '高橋', '中村', '小林', '加藤', '吉田', '山口', '松本', '井上', '木村', '清水', '森', '池田', '石川']] };
export const gist = (n, cap) => { const k = n / cap; return n === 0 ? '空' : k > .92 ? 'いっぱい' : k > .62 ? '半分より多い' : k > .36 ? '半分ほど' : '残りわずか'; };

export class Real {
  /** pool: men who can still follow */
  constructor(m, pool) { const g = this.g = m.g; this.m = m; this.pool = pool; this.lost = 0; this.fade = 0; this.dirt = 0; this.fresh(); g.regen = 0; g.mod.wind = 0; g.hud.el.classList.add('real'); this.look = 4; }
  fresh() { this.bleed = 0; this.wrap = 0; this.still = 0; this.look = 3; this.shots = this.g.stats.shots; this.was = -1; this.who = this.name(); }
  name() { const [r, n] = WHO[this.m.me]; return `${pick(r)} ${pick(n)}`; }
  hurt(n) { if (n < 7) return; this.bleed = min(3, this.bleed + (n > 38 ? 2 : 1)); this.wrap = 0; this.still = min(this.still, 0); }
  /** an explosion d metres away */
  shock(d) { const P = this.g.player, k = max(0, 1 - d / 26); if (!k) return; P.supp = min(1, P.supp + k * .95); if (d < 15) this.dirt = min(1, this.dirt + (1 - d / 15) * 1.3); }
  /** a look into the magazine */
  check() { if (this.look > 0 && this.look < 2.4) return; this.look = 3.2; this.peek = .8; this.g.audio.play('cloth*', { gain: .5 }); this.g.audio.play('sel', { gain: .3, rate: .8 }); }
  /** the gun is lowered while the hands are needed elsewhere */
  get busy() { return this.wrap > 0 || this.peek > 0; }
  get ammo() { const w = this.g.arms.cur, n = Math.ceil(w.reserve / w.d.cap); return `${gist(w.ammo, w.d.cap)}　予備 ${n}`; }
  get note() { return this.bleed ? this.wrap > 0 ? `止血中 ${Math.round(this.wrap * 100)}%` : '出血：物陰で止まると手当てする' : ''; }
  /** while the player lives */
  update(dt) {
    const g = this.g, P = g.player, A = g.arms, d = by(g, .55, .9, 1.3); if (this.bleed) { P.hp -= this.bleed * d * dt; if (P.hp <= 0) { P.hp = 0; P.dead = true; P.deadT = 0; g.onDeath(); return; } }
    const quiet = P.speed < .4 && A.rel < 0 && g.stats.shots === this.shots; this.shots = g.stats.shots; this.still = quiet ? this.still + dt : 0;
    if (this.bleed && this.still > .9) { if (this.wrap === 0) this.snd = 0; this.wrap += dt / by(g, 2.4, 3.2, 4); if ((this.snd -= dt) < 0) { this.snd = rnd(.45, .75); g.audio.play('cloth*', { gain: 1.1, rate: rnd(.8, 1.1) }); } if (this.wrap >= 1) { this.bleed = 0; this.wrap = 0; P.hp = min(100, P.hp + by(g, 26, 16, 10)); g.hud.feed('止血した'); g.vr.pulse('left', .4, 80); } } else this.wrap = 0;
    this.look = max(0, this.look - dt); this.peek = max(0, (this.peek || 0) - dt); if ((this.was >= 0 && A.rel < 0) || this.gun !== A.cur.k) this.look = 2.6; this.was = A.rel; this.gun = A.cur.k;
    P.supp = min(1, P.supp + dt * .30 * (P.supp > .02)); /* it fades more slowly than elsewhere */ P.sway = 1 + P.supp * 5 + (P.hp < 45 ? 1.6 : 0) + (P.stamina < .4 ? (1 - P.stamina * 2.5) * 3 : 0); if (P.supp > .55 && (this.beat = (this.beat || 0) - dt) < 0) { this.beat = .62; g.audio.play('heart', { gain: .5, vary: 0, wet: 0 }); }
  }
  /** always */
  frame(dt) { const g = this.g, P = g.player, F = g.gfx.fx; this.dirt = max(0, this.dirt - dt / 7); this.fade = P.dead ? (g.endT < .7 ? min(1, this.fade + dt * 6) : this.fade) : max(0, this.fade - dt / 1.1); F.fade = this.fade; F.supp = P.dead ? 0 : P.supp; F.dirt = this.dirt; }
  /** the player has fallen: another man of the unit takes over. false: nobody is left */
  next() {
    const g = this.g, m = this.m, P = g.player, L = g.level, far = q => m.alive().every(e => e.pos.distanceTo(q) > 9), M = m.up().filter(q => q.job !== 'gun' && q.job !== 'ride' && !q.free).sort((a, b) => a.pos.distanceTo(P.pos) - b.pos.distanceTo(P.pos)), mate = M.find(q => far(q.pos)) || M[0], at = mate ? mate.pos.clone() : this.pool > 0 ? m.behind() : null; if (!at) return false;
    const body = new Man(g, m.me, P.pos.clone(), { ally: true }); body.root.position.copy(body.pos); body.yaw = P.yaw + Math.PI; body.s.update(.016); m.mates.push(body); body.die(t1.set(Math.sin(P.yaw), .1, Math.cos(P.yaw)).clone(), 'torso', body.chest(V()), 30);
    if (mate) { mate.remove(); m.mates.splice(m.mates.indexOf(mate), 1); } else this.pool--; this.lost++; const yaw = m.me === 'us' ? 0 : Math.PI; P.reset(); m.stand(at.x, at.z, yaw); P.safe = g.time + 2.6; g.arms.reset(); for (const w of Object.values(g.arms.w)) w.reserve = Math.round(w.reserve * 1.5); g.arms.root.visible = true; g.slow = 1; g.gfx.fx.dead = 0; g.gfx.fx.hurt = 0; this.fade = 1; this.dirt = 0; this.fresh(); if (g.vr.on) g.vr.turned(); g.input.crouchT = false;
    m.say(this.who, `次の兵士として戦いを続ける　残る兵力 ${m.up().length + this.pool}`, 4); m.radio(); return true;
  }
  end() { const F = this.g.gfx.fx; F.fade = F.supp = F.dirt = 0; this.g.hud.el.classList.remove('real'); }
}
