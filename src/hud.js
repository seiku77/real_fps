// DOM heads-up display and menus.
const $ = (s, r = document) => r.querySelector(s);
export const fmt = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
export class Hud {
  constructor(game) { this.g = game; this.el = $('#hud'); this.c = {}; for (const k of ['ammo', 'res', 'wname', 'fmode', 'nade', 'hp', 'obj', 'sub', 'msg', 'hint', 'hit', 'cross', 'dirs', 'feed', 'scope']) this.c[k] = $('#h-' + k); this.last = {}; this.hitT = 0; this.dirs = []; }
  set(k, v) { if (this.last[k] === v) return; this.last[k] = v; this.c[k].textContent = v; }
  show(v) { this.el.hidden = !v; }
  hit(kill, head) { const h = this.c.hit; h.className = 'hit' + (kill ? ' kill' : head ? ' head' : ''); this.hitT = kill ? .42 : .16; h.style.opacity = 1; }
  msg(t, sub = '', time = 3.4) { this.c.msg.innerHTML = ''; const a = document.createElement('b'), b = document.createElement('span'); a.textContent = t; b.textContent = sub; this.c.msg.append(a, b); this.c.msg.classList.add('on'); clearTimeout(this.mt); this.mt = setTimeout(() => this.c.msg.classList.remove('on'), time * 1000); this.g.vr?.toast(t, sub, time); }
  feed(t) { const d = document.createElement('div'); d.textContent = t; this.c.feed.prepend(d); while (this.c.feed.children.length > 4) this.c.feed.lastChild.remove(); setTimeout(() => d.remove(), 3600); }
  hurtFrom(p) { const i = document.createElement('i'); this.c.dirs.append(i); this.dirs.push({ i, p: p.clone(), t: 1.4 }); if (this.dirs.length > 5) this.dirs.shift().i.remove(); }
  update(dt) {
    const g = this.g, w = g.arms.cur, P = g.player; this.set('ammo', String(w.ammo)); this.set('res', String(w.reserve)); this.set('wname', w.d.name); this.set('fmode', w.auto ? '連射' : w.d.act === 'bolt' ? 'ボルト式' : '単射'); this.set('nade', '手榴弾 ' + g.arms.nades); this.c.ammo.classList.toggle('low', w.ammo <= w.d.cap * .25);
    const hp = Math.round(P.hp); if (this.last.hp !== hp) { this.last.hp = hp; this.c.hp.style.transform = `scaleX(${hp / 100})`; this.c.hp.parentNode.classList.toggle('low', hp < 40); }
    const sc = g.away && !P.dead && g.arms.ads > .5 && g.snipe.scoped(w); this.c.scope.hidden = !sc; if (g.input.touch && this.last.tb !== !!sc) { this.last.tb = !!sc; for (const [k, a, b] of [['swap', '武器', '倍率'], ['torch', 'ライト', '測距'], ['jump', '跳ぶ', '息止め']]) $('.tb-' + k).textContent = sc ? b : a; } if (sc) { const L = g.snipe.lines(w), k = L.join('|') + '|' + Math.round(g.snipe.air * 40); if (k !== this.last.sc) { this.last.sc = k; this.c.scope.innerHTML = L.filter(Boolean).map((t, i) => i ? `<span>${t}</span>` : `<b>${t}</b>`).join('') + `<i style="transform:scaleX(${g.snipe.air.toFixed(3)})"></i>`; } }
    if (g.away) { const [a, b] = g.snipe.status(); this.set('obj', a); this.set('sub', b); } else if (g.mode === 'range') { const r = g.range; this.set('obj', r.wait > 0 ? '準備' : fmt(r.time)); this.set('sub', `命中 ${r.hits}　得点 ${r.points}`); } else { this.set('obj', g.wave ? `第${g.wave}波 / ${g.waves}` : '接敵準備'); this.set('sub', g.wave ? `残敵 ${g.remaining()}` : ''); }
    let h = ''; if (!P.dead && g.arms.rel < 0) { if (w.ammo === 0) h = w.reserve ? (g.input.touch ? '装填してください' : 'R で装填') : '弾切れ：武器を切り替えてください'; else if (sc && !g.input.touch && g.stats.time < 60) h = 'ホイール 倍率　T 測距して合わせる　Z / X 照準距離　Shift 息を止める'; else if (g.input.free && !g.input.touch && g.time < 14) h = 'マウスを画面の端へ寄せると向きを変え続けます'; } this.set('hint', h); this.c.hint.classList.toggle('low', !!sc);
    this.hitT -= dt; if (this.hitT <= 0 && this.c.hit.style.opacity !== '0') this.c.hit.style.opacity = 0;
    const a = g.arms, sp = a.ads > .35 || a.rel >= 0 || a.lower > .5 || P.dead; this.c.cross.style.opacity = sp ? 0 : 1; if (!sp) { const px = Math.round(Math.tan(g.spread()) / Math.tan(g.gfx.camera.fov * Math.PI / 360) * innerHeight / 2 + 4); if (px !== this.last.px) { this.last.px = px; this.c.cross.style.setProperty('--g', px + 'px'); } }
    this.dirs = this.dirs.filter(d => { d.t -= dt; if (d.t <= 0) { d.i.remove(); return false; } const an = Math.atan2(d.p.x - P.pos.x, d.p.z - P.pos.z) - P.yaw - Math.PI; d.i.style.transform = `rotate(${-an}rad)`; d.i.style.opacity = Math.min(1, d.t); return true; });
  }
  clear() { this.dirs.forEach(d => d.i.remove()); this.dirs = []; this.c.feed.innerHTML = ''; this.c.msg.classList.remove('on'); }
}
