// The join screen and the room before a match, and the glue between the session and the game.
import { Session } from './session.js';
import { LIMITS, tidy, Versus } from './versus.js';
import { RULES } from './referee.js';
const $ = s => document.querySelector(s), el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x !== undefined) e.textContent = x; return e; };
const ROUTE = { host: '部屋主', lan: 'LAN内', direct: '直接', relay: '中継', wait: '接続中' };
export const CODE = /^[A-HJ-NP-Z2-9]{5}$/;

export class Lobby {
  constructor(game) {
    this.g = game; this.ses = null; this.busy = false;
    const on = (id, f) => $(id).addEventListener('click', () => { game.audio.start(); f(); });
    on('#b-versus', () => this.open()); on('#l-back', () => game.go('menu')); on('#l-create', () => this.enter()); on('#l-enter', () => this.enter($('#l-code').value.trim().toUpperCase()));
    on('#l-start', () => { if (this.ses?.start()) this.field(); }); on('#l-field', () => this.field()); on('#l-leave', () => { this.leave(); this.open(); }); on('#l-custom', () => game.custom.show()); on('#l-vr', () => game.vr.enter()); on('#l-copy', () => this.copy());
    $('#l-code').addEventListener('keydown', e => { if (e.key === 'Enter') $('#l-enter').click(); });
    $('#hud .obj').addEventListener('pointerdown', () => { if (game.m?.versus) game.m.boardOn = !game.m.boardOn; });
    addEventListener('pagehide', () => this.ses?.leave());
  }
  /** opened from a link to a room */
  invite() { const code = new URLSearchParams(location.search).get('room')?.toUpperCase(); if (code && CODE.test(code)) { this.open(); $('#l-code').value = code; } }
  get name() { return $('#l-name').value.trim().slice(0, RULES.name); }
  open() { if (!$('#l-name').value) $('#l-name').value = this.g.set.name || ''; this.error(''); this.g.go('lobby'); this.render(); }
  error(t) { $('#l-err').textContent = t; }
  /** make a room, or go into the one with this code */
  async enter(code) {
    if (this.busy) return; if (!this.name) { this.error('名前を入れてください。'); $('#l-name').focus(); return; } if (code !== undefined && !CODE.test(code)) { this.error('部屋コードは5文字の英数字です。'); return; }
    this.busy = true; this.error('つないでいます…'); this.g.set.name = this.name; this.g.save(); const ses = this.session();
    try { code ??= await ses.create(); this.ses = ses; await ses.join(code); if (this.ses !== ses) return; this.error(''); this.label(true); history.replaceState(null, '', '?room=' + code); }
    catch (e) { ses.leave(); if (this.ses === ses) this.ses = null; this.error(e.message); }
    finally { this.busy = false; this.render(); }
  }
  session() {
    const g = this.g, ses = new Session({
      name: this.name, limits: LIMITS, tidy, lo: () => tidy(g.set.loadout),
      on: (k, d) => {
        if (this.ses !== ses) return; const m = g.m?.versus ? g.m : null;
        if (k === 'change') { m?.sync(); this.render(); } else if (k === 'event') m?.event(d); else if (k === 'pos') m?.pos(d); else if (k === 'phase') this.phase(d); else if (k === 'note') { if (m) g.hud.feed(d); else this.error(d); }
      },
    });
    return ses;
  }
  phase(e) {
    const g = this.g, m = g.m?.versus ? g.m : null;
    if (e.phase === 'play') { if (m && !m.over) return; this.back(); if (g.input.touch || g.vr.on) this.field(); }
    else if (e.phase === 'end') { if (m && !m.over) { m.over = true; g.versusEnd(m.result(e.list, e.lost)); } else this.render(); }
  }
  /** into the running match */
  field() { if (this.ses?.phase !== 'play') return; const g = this.g; if (g.m?.versus && !g.m.over) { g.resume(); return; } g.versus(new Versus(g, this.ses)); }
  /** from the result screen, or when a new match begins: the room again */
  back() { const g = this.g; if (g.state === 'custom') g.custom.close(); g.toRoom(); this.render(); }
  leave() { if (!this.ses) return; this.ses.leave(); this.ses = null; this.label(false); history.replaceState(null, '', location.pathname); this.render(); }
  /** the pause and result screens read differently while in a room */
  label(on) { document.body.classList.toggle('in-room', on); $('#b-quit').textContent = on ? '部屋を出る' : 'タイトルへ戻る'; $('#b-menu').textContent = on ? '部屋を出る' : 'タイトルへ戻る'; $('#b-again').textContent = on ? '待合室へ' : 'もう一度'; }
  async copy() { const url = location.origin + location.pathname + '?room=' + this.ses.code; try { await navigator.clipboard.writeText(url); this.error('招待リンクをコピーしました。'); } catch { this.error(url); } }
  render() {
    const s = this.ses, inside = !!s?.id; $('#l-join').hidden = inside; $('#l-room').hidden = !inside; if (!inside) return;
    $('#l-vr').disabled = $('#b-vr').disabled; $('#l-show').textContent = s.code; const L = s.list().sort((a, b) => a.id - b.id);
    $('#l-list').replaceChildren(...L.map(p => { const li = el('li'), route = p.id === s.host ? 'host' : p.route || 'wait'; li.append(el('b', '', p.name + (p.id === s.id ? '（あなた）' : '')), el('span', '', ROUTE[route]), el('em', '', p.id !== s.host && p.ping ? p.ping + 'ms' : '')); return li; }));
    const run = s.phase === 'play'; $('#l-start').hidden = !s.isHost || run; $('#l-start').disabled = L.length < 2; $('#l-field').hidden = !run;
    $('#l-state').textContent = run ? '試合中です。「戦場へ」で参加できます。' : L.length < 2 ? 'コードか招待リンクを相手に伝えてください。2人以上で始められます。' : s.isHost ? `${L.length} / ${RULES.max}人　そろったら開始してください。` : '部屋主が開始するのを待っています。';
    this.g.vr?.lobby?.();
  }
}
