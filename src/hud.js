// DOM heads-up display and menus.
const $ = (s, r = document) => r.querySelector(s);
import { fireMode } from './weapons.js';
import { CALLS } from './support.js';
export const fmt = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
export class Hud {
  constructor(game) { this.g = game; this.el = $('#hud'); this.c = {}; for (const k of ['ammo', 'res', 'wname', 'fmode', 'nade', 'hp', 'obj', 'sub', 'msg', 'hint', 'hit', 'cross', 'dirs', 'feed', 'scope', 'pop', 'aid', 'mag']) this.c[k] = $('#h-' + k); this.last = {}; this.hitT = 0; this.dirs = []; }
  set(k, v) { if (this.last[k] === v) return; this.last[k] = v; this.c[k].textContent = v; }
  show(v) { this.el.hidden = !v; }
  hit(kill, head, stop) { const h = this.c.hit; h.className = 'hit' + (kill ? ' kill' : stop ? ' stop' : head ? ' head' : ''); this.hitT = kill ? .42 : .16; h.style.opacity = 1; }
  /** the name of the man who fell, on black; nothing: take it away */
  fallen(name, years = '') { const e = this.fell ??= document.getElementById('h-fallen'); e.innerHTML = ''; this.el.classList.toggle('dark', !!name); if (!name) return; const a = document.createElement('b'), b = document.createElement('span'); a.textContent = name; b.textContent = years; e.append(a, b); this.g.vr?.toast(name, years, 3); }
  msg(t, sub = '', time = 3.4) { this.c.msg.innerHTML = ''; const a = document.createElement('b'), b = document.createElement('span'); a.textContent = t; b.textContent = sub; this.c.msg.append(a, b); this.c.msg.classList.add('on'); clearTimeout(this.mt); this.mt = setTimeout(() => this.c.msg.classList.remove('on'), time * 1000); this.g.vr?.toast(t, sub, time); }
  feed(t) { const d = document.createElement('div'); d.textContent = t; this.c.feed.prepend(d); while (this.c.feed.children.length > 4) this.c.feed.lastChild.remove(); setTimeout(() => d.remove(), 3600); }
  /** short news under the crosshair: a name and what it is worth */
  pop(a, b = '', bad = false) { const d = document.createElement('div'), x = document.createElement('b'), y = document.createElement('span'); if (bad) d.className = 'bad'; x.textContent = a; y.textContent = b; d.append(x, y); this.c.pop.prepend(d); while (this.c.pop.children.length > 3) this.c.pop.lastChild.remove(); setTimeout(() => d.remove(), 1900); }
  aid() {
    const s = this.g.support, on = s.on, k = s.level, el = this.c.aid; if (el.hidden === on) el.hidden = !on; if (!on) return; const p = Math.round(s.pt * 4), key = p + '|' + k + this.g.input.touch; if (key === this.last.aid) return; this.last.aid = key; el.classList.toggle('on', k > 0); el.querySelector('b').textContent = k ? CALLS[k].name : '支援'; el.querySelector('span').textContent = k ? this.g.input.touch ? '「支援」で呼ぶ' : 'V で呼ぶ' : '倒すと溜まる'; el.querySelectorAll('i i').forEach((q, i) => { const a = CALLS[i]?.cost || 0, b = CALLS[i + 1].cost; q.style.transform = `scaleX(${Math.min(1, Math.max(0, (s.pt - a) / (b - a)))})`; });
  }
  hurtFrom(p, warn) { const i = document.createElement('i'); if (warn) i.className = 'warn'; this.c.dirs.append(i); this.dirs.push({ i, p: p.clone(), t: 1.4 }); if (this.dirs.length > 5) this.dirs.shift().i.remove(); }
  update(dt) {
    const g = this.g, w = g.arms.cur, P = g.player; this.set('ammo', String(w.ammo)); this.set('res', g.m?.endless ? '∞' : String(w.reserve)); this.set('wname', w.d.name); this.set('fmode', fireMode(w)); this.set('nade', '手榴弾 ' + g.arms.nades); { const r = g.m?.real; this.set('mag', r && r.look > 0 && g.arms.rel < 0 ? '弾倉 ' + r.ammo : ''); } this.c.ammo.classList.toggle('low', w.ammo <= w.d.cap * .25);
    const hp = Math.round(P.hp); if (this.last.hp !== hp) { this.last.hp = hp; this.c.hp.style.transform = `scaleX(${hp / 100})`; this.c.hp.parentNode.classList.toggle('low', hp < 40); }
    const sc = g.away && !P.dead && g.arms.ads > .5 && g.snipe.scoped(w); this.c.scope.hidden = !sc; if (g.input.touch && this.last.tb !== !!sc) { this.last.tb = !!sc; for (const [k, a, b] of [['swap', '武器', '倍率'], ['torch', 'ライト', '測距'], ['jump', '跳ぶ', '息止め']]) $('.tb-' + k).textContent = sc ? b : a; } if (sc) { const L = g.snipe.lines(w), k = L.join('|') + '|' + Math.round(g.snipe.air * 40); if (k !== this.last.sc) { this.last.sc = k; this.c.scope.innerHTML = L.filter(Boolean).map((t, i) => i ? `<span>${t}</span>` : `<b>${t}</b>`).join('') + `<i style="transform:scaleX(${g.snipe.air.toFixed(3)})"></i>`; } }
    if (g.away) { const [a, b] = g.snipe.status(); this.set('obj', a); this.set('sub', b); } else if (g.m) { const [a, b] = g.m.status(); this.set('obj', a); this.set('sub', b); } else { const r = g.range; this.set('obj', r.wait > 0 ? '準備' : fmt(r.time)); this.set('sub', `命中 ${r.hits}　得点 ${r.points}`); }
    let h = g.m?.hint?.() || ''; if (!g.m?.pilot && !P.dead && g.arms.rel < 0) { if (w.ammo === 0 && !h) h = w.reserve ? (g.input.touch ? '装填してください' : 'R で装填') : '弾切れ：武器を切り替えてください'; else if (sc && !g.input.touch && g.stats.time < 60) h = 'ホイール 倍率　T 測距して合わせる　Z / X 照準距離　Shift 息を止める'; else if (g.input.free && !g.input.touch && g.time < 14) h = 'マウスを画面の端へ寄せると向きを変え続けます'; } this.set('hint', h); this.c.hint.classList.toggle('low', !!sc);
    this.aid(); this.ways(g.bare ? [] : g.m?.marks || []); this.hitT -= dt; if (this.hitT <= 0 && this.c.hit.style.opacity !== '0') this.c.hit.style.opacity = 0;
    const a = g.arms, sp = a.ads > .35 || a.rel >= 0 || a.lower > .5 || P.dead || g.bodycam; this.c.cross.style.opacity = sp ? 0 : 1; if (!sp) { const px = Math.round(Math.tan(g.spread()) / Math.tan(g.gfx.camera.fov * Math.PI / 360) * innerHeight / 2 + 4); if (px !== this.last.px) { this.last.px = px; this.c.cross.style.setProperty('--g', px + 'px'); } }
    this.dirs = this.dirs.filter(d => { d.t -= dt; if (d.t <= 0) { d.i.remove(); return false; } const an = Math.atan2(d.p.x - P.pos.x, d.p.z - P.pos.z) - P.yaw - Math.PI; d.i.style.transform = `rotate(${-an}rad)`; d.i.style.opacity = Math.min(1, d.t); return true; });
  }
  /** arrows at the edge of the screen for goals that are out of view */
  ways(marks) {
    const W = this.way ??= Array.from({ length: 4 }, () => { const i = document.createElement('i'); $('#h-ways').append(i); return i; }), c = this.g.gfx.camera, q = this.wv ??= this.g.player.head.clone(); let n = 0; for (const m of marks) { if (m.off || n >= W.length || Math.hypot(m.at.x - this.g.player.pos.x, m.at.z - this.g.player.pos.z) < 3) continue; q.copy(m.at).applyMatrix4(c.matrixWorldInverse); const back = q.z > 0; q.applyMatrix4(c.projectionMatrix); let x = q.x, y = q.y; if (back) { x = -x; y = -y; } if (!back && Math.abs(x) < .93 && Math.abs(y) < .9) continue; const k = Math.max(Math.abs(x) / .90, Math.abs(y) / .80, 1e-3), i = W[n++]; x /= k; y /= k; i.hidden = false; i.style.color = m.color; i.style.left = (x * 50 + 50) + '%'; i.style.top = (50 - y * 50) + '%'; i.style.transform = `translate(-50%,-50%) rotate(${Math.atan2(-y * innerHeight, x * innerWidth)}rad)`; } for (; n < W.length; n++) W[n].hidden = true;
  }
  clear() { this.dirs.forEach(d => d.i.remove()); this.dirs = []; this.c.feed.innerHTML = ''; this.c.pop.innerHTML = ''; this.c.msg.classList.remove('on'); }
}
