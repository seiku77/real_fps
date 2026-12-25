// What stays between games: experience, rank and achievements. Kept in the same place as the settings.
export const RANKS = ['新兵', '二等兵', '一等兵', '上等兵', '伍長', '軍曹', '曹長', '准尉', '少尉', '中尉', '大尉', '少佐', '中佐', '大佐', '准将', '少将', '中将', '大将', '元帥'];
export const need = n => n <= 0 ? 0 : Math.round(120 * n ** 1.7 / 10) * 10;
const N = (k, n) => c => (c[k] || 0) >= n, KIND = (k, n) => c => (c.kinds[k] || 0) >= n;
export const FEATS = [
  { id: 'first', name: '初陣', text: '敵を1人倒す', ok: N('kills', 1) }, { id: 'k100', name: '百人斬り', text: '通算100人を倒す', ok: N('kills', 100) }, { id: 'k1000', name: '一騎当千', text: '通算1000人を倒す', ok: N('kills', 1000) },
  { id: 'h50', name: '正確無比', text: '頭部への命中で50人を倒す', ok: N('heads', 50) }, { id: 'm3', name: '早業', text: '三連続で倒す', ok: N('combo', 3) }, { id: 'm5', name: '神業', text: '五連続で倒す', ok: N('combo', 5) },
  { id: 'gas', name: '火気厳禁', text: 'ガスボンベの爆発で倒す', ok: N('gas', 1) }, { id: 'blast3', name: '一網打尽', text: '1回の爆発で3人を倒す', ok: N('blast', 3) },
  { id: 'heavy', name: '鉄を砕く', text: '重装兵を10人倒す', ok: KIND('heavy', 10) }, { id: 'shield', name: '盾の裏側', text: '盾兵を10人倒す', ok: KIND('shield', 10) }, { id: 'rpg', name: '撃たれる前に', text: 'RPG兵を10人倒す', ok: KIND('rpg', 10) }, { id: 'boss', name: '首級', text: '「連戦」で指揮官を倒す', ok: KIND('boss', 1) },
  { id: 'call3', name: '空が落ちる', text: '支援「全域砲撃」を呼ぶ', ok: N('call3', 1) }, { id: 'side40', name: '早撃ち名人', text: '副武器で40m以上先の敵を倒す', ok: N('side', 40) }, { id: 'guns', name: '武器庫', text: '10種類の銃で敵を倒す', ok: c => Object.keys(c.guns).length >= 10 }, { id: 'modes', name: '歴戦', text: '10種類のモードで結果を残す', ok: c => Object.keys(c.modes).length >= 10 },
  { id: 'clean', name: '無傷', text: '傷を受けずに波を1つ退ける', ok: N('clean', 1) }, { id: 'ops', name: '工場奪還', text: '「作戦」を達成する', ok: N('ops', 1) }, { id: 'opsh', name: '不可能任務', text: '「作戦」をむずかしいで達成する', ok: N('opsh', 1) },
  { id: 'g5', name: '連戦連勝', text: '「連戦」で5波を退ける', ok: N('wave', 5) }, { id: 'g10', name: '百戦錬磨', text: '「連戦」で10波を退ける', ok: N('wave', 10) }, { id: 'perk8', name: '完全武装', text: '「連戦」で強化を8つ集める', ok: N('perks', 8) },
];
const $ = s => document.querySelector(s), num = v => Number.isFinite(v) && v > 0 ? v : 0, map = o => o && typeof o === 'object' && !Array.isArray(o) ? o : {};
export class Career {
  constructor(g) { this.g = g; const s = map(g.set.career); this.c = {}; for (const k of ['xp', 'kills', 'heads', 'combo', 'gas', 'blast', 'call3', 'side', 'clean', 'ops', 'opsh', 'wave', 'perks']) this.c[k] = num(s[k]); for (const k of ['kinds', 'guns', 'modes', 'got']) this.c[k] = { ...map(s[k]) }; this.fresh = []; this.show(); }
  get rank() { let n = 0; while (n < RANKS.length - 1 && this.c.xp >= need(n + 1)) n++; return n; }
  max(k, v) { this.c[k] = Math.max(this.c[k] || 0, v); }
  kill({ kind, head, how, dist, combo, gun, side }) { const c = this.c; c.kills++; if (head) c.heads++; if (kind) c.kinds[kind] = (c.kinds[kind] || 0) + 1; this.max('combo', combo); if (how !== '爆発') { c.guns[gun] = 1; if (side) this.max('side', dist); } this.check(); }
  blast(by, n) { if (by === 'gas') this.c.gas += n; this.max('blast', n); this.check(); }
  called(k) { if (k === 3) this.c.call3++; this.check(); }
  mark(k, v = 1) { this.max(k, v); this.check(); }
  check() { for (const f of FEATS) if (!this.c.got[f.id] && f.ok(this.c)) { this.c.got[f.id] = 1; this.c.xp += 100; this.fresh.push(f.name); this.g.hud.feed(`実績「${f.name}」　${f.text}`); this.g.audio.play('chime', { gain: .5, vary: 0, wet: .1 }); this.save(); } }
  /** the end of a game: score becomes experience. Returns lines for the result screen */
  finish(mode, score, win) { const c = this.c; c.modes[mode] = 1; if (win && mode === 'ops') { c.ops = 1; if (this.g.set.diff === 'hard') c.opsh = 1; } this.check(); const a = this.rank0 ?? this.rank, up = Math.max(10, Math.round(score / 10)); c.xp += up; const b = this.rank; this.rank0 = b; this.save(); if (b > a) this.g.audio.play('chime', { gain: .7, rate: .75, vary: 0, wet: .2 }); const rows = [['階級', b > a ? `${RANKS[b]}に昇進` : RANKS[b]]]; if (this.fresh.length) rows.push(['新しい実績', this.fresh.length > 1 ? `${this.fresh.length}個` : this.fresh[0]]); this.fresh = []; return rows; }
  begin() { this.rank0 = this.rank; this.fresh = []; }
  save() { this.g.set.career = this.c; this.g.save(); this.show(); }
  line() { const n = this.rank, a = need(n), b = need(n + 1), last = n === RANKS.length - 1; return { name: RANKS[n], k: last ? 1 : (this.c.xp - a) / (b - a), left: last ? 0 : b - this.c.xp, got: Object.keys(this.c.got).length }; }
  show() {
    const r = this.line(), el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x !== undefined) e.textContent = x; return e; }; $('#rank b').textContent = r.name; $('#rank i i').style.transform = `scaleX(${r.k})`; $('#rank em').textContent = `実績 ${r.got} / ${FEATS.length}`;
    $('#k-head').replaceChildren(...[['階級', r.name], ['次の階級まで', r.left ? `あと${r.left}` : '最高位'], ['通算撃破', this.c.kills], ['頭部で撃破', this.c.heads], ['最多連続', this.c.combo]].flatMap(([a, b]) => [el('dt', '', a), el('dd', '', b)])); $('#k-list').replaceChildren(...FEATS.map(f => { const on = !!this.c.got[f.id], d = el('div', on ? 'on' : ''); d.append(el('b', '', f.name), el('span', '', f.text), el('em', '', on ? '達成' : '')); return d; }));
  }
}
