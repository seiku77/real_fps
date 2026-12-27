// One stay in a room: who is in it, what phase the match is in, and the passing of events and positions.
// The host's device holds the referee; every other player speaks only to the host.
import { Net } from './net.js';
import { Referee } from './referee.js';
export const VERSION = 1;
const SIZE = 18, wrap16 = v => Math.max(-32767, Math.min(32767, Math.round(v)));
/** positions as bytes: count, then for each: id, time(ms), x y z (cm), yaw pitch, flags, weapon, lean */
export function pack(list) {
  const b = new ArrayBuffer(1 + list.length * SIZE), d = new DataView(b); d.setUint8(0, list.length);
  list.forEach((s, i) => { const o = 1 + i * SIZE; d.setUint8(o, s.id); d.setUint32(o + 1, s.t >>> 0); d.setInt16(o + 5, wrap16(s.x * 100)); d.setInt16(o + 7, wrap16(s.y * 100)); d.setInt16(o + 9, wrap16(s.z * 100)); d.setInt16(o + 11, wrap16(s.yaw * 1e4)); d.setInt16(o + 13, wrap16(s.pitch * 1e4)); d.setUint8(o + 15, s.flags); d.setUint8(o + 16, s.w); d.setInt8(o + 17, Math.max(-127, Math.min(127, Math.round(s.lean * 100)))); });
  return b;
}
export function unpack(b) {
  if (!b || b.byteLength < 1) return []; const d = new DataView(b), n = d.getUint8(0); if (b.byteLength < 1 + n * SIZE) return [];
  return Array.from({ length: n }, (_, i) => { const o = 1 + i * SIZE; return { id: d.getUint8(o), t: d.getUint32(o + 1), x: d.getInt16(o + 5) / 100, y: d.getInt16(o + 7) / 100, z: d.getInt16(o + 9) / 100, yaw: d.getInt16(o + 11) / 1e4, pitch: d.getInt16(o + 13) / 1e4, flags: d.getUint8(o + 15), w: d.getUint8(o + 16), lean: d.getInt8(o + 17) / 100 }; });
}
const now = () => performance.now() / 1000;

export class Session {
  /** lo(): this player's weapons. limits: for the referee. tidy: makes another's weapons safe to use. on(kind, data): change, phase, event, pos, note */
  constructor({ name, lo, limits, tidy, on }) {
    this.name = name; this.lo = lo; this.limits = limits; this.tidy = tidy; this.on = on; this.players = new Map(); this.phase = 'wait'; this.endsAt = 0; this.ref = null; this.fresh = new Map(); this.sent = new Map(); this.count = 0; this.ticks = 0;
    this.net = new Net(VERSION, (k, ...a) => this['net_' + k]?.(...a)); this.timer = setInterval(() => this.tick(), 1000);
  }
  get id() { return this.net.id; } get host() { return this.net.host; } get isHost() { return this.net.isHost; } get code() { return this.net.code; }
  get me() { return this.players.get(this.id); }
  create() { return this.net.create(); }
  join(code) { return this.net.join(code, this.name); }
  list() { return [...this.players.values()].sort((a, b) => b.kills - a.kills || a.deaths - b.deaths || a.id - b.id); }
  left() { return Math.max(0, this.endsAt - now()); }
  leave() { clearInterval(this.timer); this.net.close(); this.ref = null; }
  /** how this player is connected: the host from each guest's side, each guest from the host's */
  route(id) { if (id === this.id) return 'me'; return this.players.get(id)?.route || (this.isHost ? this.net.route(id) : id === this.host ? this.net.route(id) : ''); }
  // ---------------------------------------------------------------- from the line
  entry(id, name) { return { id, name, kills: 0, deaths: 0, alive: false, lo: null }; }
  net_welcome(players, host) {
    const again = this.players.size > 0; for (const p of players) if (!this.players.has(p.id)) this.players.set(p.id, this.entry(p.id, p.name));
    if (again) for (const id of [...this.players.keys()]) if (!players.some(p => p.id === id)) this.net_left(id); // gone while the line was down
    if (again && this.wasHost === host) return; if (again) { this.net_host(host); return; }
    this.wasHost = host; if (this.isHost) this.referee(); else this.net.send(host, { k: 'me', lo: this.lo() }); this.on('change');
  }
  net_join(id, name) { this.players.set(id, this.entry(id, name)); if (this.ref) { this.ref.add(id, name); this.roster(); } this.on('change'); this.on('note', `${name}が入りました`); }
  net_left(id) { const p = this.players.get(id); if (!p) return; this.players.delete(id); this.fresh.delete(id); this.sent.delete(id); this.on('event', { k: 'left', id }); if (this.ref) { this.ref.remove(id); this.roster(); } this.on('change'); this.on('note', `${p.name}が抜けました`); }
  /** the host left: the match cannot go on. The next in line takes over */
  net_host(id) {
    this.wasHost = id; this.ref = null; this.fresh.clear(); this.sent.clear(); if (this.phase === 'play') { this.phase = 'wait'; this.on('phase', { k: 'phase', phase: 'end', list: this.list(), lost: true }); } this.phase = 'wait';
    if (this.isHost) this.referee(); else this.net.send(id, { k: 'me', lo: this.lo() }); this.on('change');
  }
  net_lost() { this.on('note', '仲介サーバーとの接続が切れました。新しい人は入れません。'); }
  net_msg(from, m) {
    if (this.isHost) {
      const p = this.players.get(from); if (!p) return;
      if (m.k === 'me') { p.lo = this.tidy(m.lo); this.roster(); if (this.phase === 'play') this.net.send(from, { k: 'phase', phase: 'play', left: this.ref.left(now()), list: this.ref.board() }); } else this.ref?.msg(from, m, now());
    } else if (from === this.host) this.apply(m);
  }
  net_pos(from, bytes) {
    const L = unpack(bytes); if (this.isHost) { const s = L[0]; if (!s || !this.players.has(from)) return; s.id = from; this.on('pos', s); this.keep(s); this.forward(); } else if (from === this.host) for (const s of L) this.on('pos', s);
  }
  // ---------------------------------------------------------------- host
  referee() {
    this.ref = new Referee(this.limits, (to, e, except) => this.out(to, e, except)); for (const p of this.players.values()) { this.ref.add(p.id, p.name); if (p.id === this.id) p.lo = this.lo(); } this.roster();
  }
  out(to, e, except) {
    if (to === null) { for (const id of this.players.keys()) if (id !== this.id && id !== except) this.net.send(id, e); if (except !== this.id) this.apply(e); } else if (to === this.id) this.apply(e); else this.net.send(to, e);
    if (e.k === 'kill' || e.k === 'spawned') this.roster();
  }
  roster() {
    if (!this.ref) return; const list = this.ref.board().map(p => ({ ...p, lo: this.players.get(p.id)?.lo || null, ping: p.id === this.id ? 0 : this.net.peers.get(p.id)?.ping || 0, route: p.id === this.id ? 'host' : this.net.route(p.id) }));
    for (const id of this.players.keys()) if (id !== this.id) this.net.send(id, { k: 'roster', list }); this.apply({ k: 'roster', list });
  }
  keep(s) { s.n = ++this.count; this.fresh.set(s.id, s); }
  /** everyone else's latest position to each guest, no oftener than his line is good for */
  forward() {
    const t = now(); for (const id of this.players.keys()) {
      if (id === this.id) continue; let o = this.sent.get(id); if (!o) this.sent.set(id, o = { at: 0, n: 0 }); if (t - o.at < (this.net.route(id) === 'relay' ? 1 / 15 : 1 / 30) * .8) continue;
      const L = [...this.fresh.values()].filter(s => s.id !== id && s.n > o.n); if (!L.length) continue; o.at = t; o.n = this.count; this.net.pos(id, pack(L));
    }
  }
  start() { if (!this.ref || this.players.size < 2) return false; this.players.get(this.id).lo = this.lo(); this.roster(); this.fresh.clear(); this.ref.start(now()); this.roster(); return true; }
  tick() { if (!this.ref) return; this.ref.tick(now()); if (++this.ticks % 2 === 0) this.roster(); }
  // ---------------------------------------------------------------- the game's side
  /** something this player did, or asks for */
  send(e) { if (this.ref) this.ref.msg(this.id, e, now()); else this.net.send(this.host, e); }
  sendPos(s) { s.id = this.id; if (this.ref) { this.keep(s); this.forward(); } else this.net.pos(this.host, pack([s])); }
  /** positions per second worth sending */
  get rate() { return !this.isHost && this.net.route(this.host) === 'relay' ? 15 : 30; }
  apply(e) {
    if (e.k === 'roster') { this.players = new Map(e.list.map(p => [p.id, { ...p, lo: p.lo && this.tidy(p.lo) }])); this.on('change'); return; }
    if (e.k === 'phase') { this.phase = e.phase; this.endsAt = now() + (e.left || 0); for (const p of e.list || []) Object.assign(this.players.get(p.id) || {}, p); this.on('phase', e); return; }
    const p = this.players.get(e.id ?? e.b); if (p) { if (e.k === 'kill') p.alive = false; if (e.k === 'spawned') p.alive = true; } this.on('event', e);
  }
}
