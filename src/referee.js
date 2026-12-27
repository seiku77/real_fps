// The rules of a match between people, kept by the host's device: health, score, time and coming back.
// Pure logic, no three.js and no network, so it can be tested in Node.
export const RULES = { max: 8, goal: 20, time: 600, hp: 100, wait: 5, regen: 14, respawn: 3, safe: 1.5, name: 12, blast: 230 };
const HEAD = 3.6 * 1.12; // the largest a single bullet can grow to from its base damage
const num = v => typeof v === 'number' && Number.isFinite(v), vec = v => Array.isArray(v) && v.length === 3 && v.every(q => num(q) && Math.abs(q) < 2000);
export const board = list => [...list].sort((a, b) => b.kills - a.kills || a.deaths - b.deaths || a.id - b.id);

export class Referee {
  /** limits: {weapon: {dmg, rpm, pel}}. emit(to, event, except): to null means everyone. Times are in seconds */
  constructor(limits, emit, rules = RULES) { this.limits = limits; this.emit = emit; this.R = rules; this.players = new Map(); this.phase = 'wait'; this.endAt = 0; }
  add(id, name) { if (!this.players.has(id)) this.players.set(id, this.fresh({ id, name })); else this.players.get(id).name = name; }
  remove(id) { this.players.delete(id); }
  /** nobody is in the field until he asks to come in */
  fresh(p) { return Object.assign(p, { kills: 0, deaths: 0, hp: this.R.hp, alive: false, safe: 0, hurtAt: -99, deadAt: -99, tokens: 8, shotAt: -99, credit: 0, recent: {}, nades: [] }); }
  board() { return board(this.players.values()).map(p => ({ id: p.id, name: p.name, kills: p.kills, deaths: p.deaths, alive: p.alive })); }
  left(now) { return Math.max(0, this.endAt - now); }
  start(now) {
    this.phase = 'play'; this.endAt = now + this.R.time; for (const p of this.players.values()) this.fresh(p); // each comes in when his device is ready
    this.emit(null, { k: 'phase', phase: 'play', left: this.R.time, list: this.board() });
  }
  end() { if (this.phase !== 'play') return; this.phase = 'end'; this.emit(null, { k: 'phase', phase: 'end', left: 0, list: this.board() }); }
  tick(now) { if (this.phase === 'play' && now >= this.endAt) this.end(); }
  /** health after the wounds that have closed by now */
  health(p, now) { return Math.min(this.R.hp, p.hp + Math.max(0, now - p.hurtAt - this.R.wait) * this.R.regen); }
  /** an event sent by one player. false: it does not fit the rules and is dropped */
  msg(from, e, now) {
    this.tick(now); const p = this.players.get(from); if (!p || this.phase !== 'play' || !e) return false;
    if (e.k === 'spawn') { if (p.alive || now - p.deadAt < this.R.respawn - .25) return false; p.alive = true; p.hp = this.R.hp; p.hurtAt = -99; p.safe = now + this.R.safe; this.emit(null, { k: 'spawned', id: from }); return true; }
    if (e.k === 'shot') {
      const w = Object.hasOwn(this.limits, e.w) && this.limits[e.w]; if (!w || !p.alive || !vec(e.o) || !vec(e.d)) return false; const rate = w.rpm / 60;
      // messages held up on the way arrive together, so a short bunch is allowed
      p.tokens = Math.min(Math.max(4, rate * 1.5), p.tokens + Math.max(0, now - p.shotAt) * rate * 1.25); p.shotAt = now; if (p.tokens < 1) return false; p.tokens--;
      p.credit = Math.min(120, p.credit + (w.pel || 1)); p.recent[e.w] = now; p.safe = 0; this.emit(null, { k: 'shot', id: from, w: e.w, o: e.o, d: e.d }, from); return true;
    }
    if (e.k === 'nade') { p.nades = p.nades.filter(n => now - n.t < 7); if (!p.alive || !vec(e.o) || !vec(e.v) || p.nades.length >= 4 || now - (p.nades.at(-1)?.t ?? -9) < .4) return false; p.nades.push({ t: now, hit: new Set() }); p.safe = 0; this.emit(null, { k: 'nade', id: from, o: e.o, v: e.v }, from); return true; }
    if (e.k === 'boom') { if (!vec(e.p)) return false; this.emit(null, { k: 'boom', id: from, p: e.p }, from); return true; }
    if (e.k === 'self') { if (!p.alive || now < p.safe || !num(e.n) || e.n <= 0) return false; return this.wound(p, p, Math.min(e.n, this.R.blast), now, {}); }
    if (e.k === 'hit') {
      const t = this.players.get(e.to); if (!t || t === p || !t.alive || now < t.safe || !num(e.n) || e.n <= 0) return false; if (!p.alive && now - p.deadAt > 4) return false;
      let n = e.n, w = null;
      if (e.part === 'blast') { const g = p.nades.find(q => now - q.t < 7 && !q.hit.has(t.id)); if (!g || n > this.R.blast) return false; g.hit.add(t.id); }
      else { const fired = Object.entries(p.recent).filter(([, at]) => now - at < 6).sort((a, b) => b[1] - a[1]).map(q => q[0]); if (p.credit < 1 || !fired.length || n > Math.max(...fired.map(k => this.limits[k].dmg)) * HEAD) return false; p.credit--; w = fired[0]; }
      return this.wound(t, p, n, now, { w, head: e.part === 'head', blast: e.part === 'blast' });
    }
    return false;
  }
  wound(t, by, n, now, how) {
    t.hp = this.health(t, now) - n; t.hurtAt = now; if (t.hp > 0) { this.emit(t.id, { k: 'hp', hp: t.hp, from: by.id }); return true; }
    t.hp = 0; t.alive = false; t.deadAt = now; t.deaths++; if (by !== t) by.kills++;
    this.emit(null, { k: 'kill', a: by.id, b: t.id, w: how.w || null, head: !!how.head, blast: !!how.blast || by === t, n: Math.round(n) }); if (by.kills >= this.R.goal) this.end(); return true;
  }
}
