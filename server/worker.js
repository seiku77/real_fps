// The meeting place for matches: gives out room codes, keeps the list of who is in a room, passes on what two
// browsers need to find each other, and carries the traffic of those who cannot. It knows nothing of the game.
import { DurableObject } from 'cloudflare:workers';

const ORIGINS = [/^https:\/\/seiku77\.github\.io$/, /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/];
const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', MAX = 8, GRACE = 6000, IDLE = 600000, TEXT = 16384, BIN = 512;
const code = () => [...crypto.getRandomValues(new Uint8Array(5))].map(v => ABC[v % ABC.length]).join('');
const clean = s => String(s ?? '').replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e]/g, '').trim().slice(0, 12) || '名無し';

export default {
  async fetch(req, env) {
    const url = new URL(req.url), origin = req.headers.get('Origin') || ''; if (!ORIGINS.some(r => r.test(origin))) return new Response('forbidden', { status: 403 });
    const cors = { 'access-control-allow-origin': origin, vary: 'Origin' };
    if (url.pathname === '/ping') return new Response('pong', { headers: cors });
    if (url.pathname === '/new' && req.method === 'POST') { for (let i = 0; i < 4; i++) { const c = code(); if (await env.ROOMS.get(env.ROOMS.idFromName(c)).reserve()) return Response.json({ code: c }, { headers: cors }); } return new Response('busy', { status: 503, headers: cors }); }
    const m = url.pathname.match(/^\/room\/([A-HJ-NP-Z2-9]{5})$/); if (m && req.headers.get('Upgrade') === 'websocket') return env.ROOMS.get(env.ROOMS.idFromName(m[1])).fetch(req);
    return new Response('not found', { status: 404, headers: cors });
  },
};

/** one room. It sleeps between messages, so what it must remember is in storage or on the sockets */
export class Room extends DurableObject {
  constructor(ctx, env) { super(ctx, env); ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong')); }
  async reserve() { if (await this.ctx.storage.get('room')) return false; await this.save({ next: 1, host: 0, v: null, keys: {}, gone: {}, empty: Date.now() }); return true; }
  async save(room) { await this.ctx.storage.put('room', room); const at = [...Object.values(room.gone), ...(room.empty ? [room.empty + IDLE] : [])]; if (at.length) await this.ctx.storage.setAlarm(Math.min(...at)); }
  fetch() {
    if (this.ctx.getWebSockets().length >= MAX * 2) return new Response('busy', { status: 503 });
    const [client, server] = Object.values(new WebSocketPair()); this.ctx.acceptWebSocket(server); server.serializeAttachment({ id: 0 }); return new Response(null, { status: 101, webSocket: client });
  }
  /** those who are in, without the socket that is just leaving */
  live(not) { return this.ctx.getWebSockets().filter(w => w !== not && w.deserializeAttachment()?.id); }
  of(id, not) { return this.live(not).find(w => w.deserializeAttachment().id === id); }
  tell(ws, o) { try { ws.send(typeof o === 'string' || o instanceof ArrayBuffer || ArrayBuffer.isView(o) ? o : JSON.stringify(o)); } catch { /* it is closing */ } }
  all(o, not) { for (const w of this.live(not)) this.tell(w, o); }
  async webSocketMessage(ws, data) {
    const me = ws.deserializeAttachment();
    if (typeof data !== 'string') { // [to][payload] becomes [from][payload]
      if (!me.id || data.byteLength < 2 || data.byteLength > BIN) return; const b = new Uint8Array(data.slice(0)), to = b[0]; if (me.id !== me.host && to !== me.host) return; b[0] = me.id; const w = this.of(to); if (w) this.tell(w, b); return;
    }
    if (data.length > TEXT) return; let m; try { m = JSON.parse(data); } catch { return; } if (!m || typeof m !== 'object') return;
    if (m.t === 'hello') { if (!me.id) await this.hello(ws, m); return; }
    if (!me.id) return;
    if (m.t === 'leave') { await this.drop(ws, true); ws.close(1000, 'left'); return; }
    if ((m.t === 'sig' || m.t === 'r') && (me.id === me.host || m.to === me.host)) { const w = this.of(m.to); if (w) this.tell(w, { t: m.t, from: me.id, d: m.d }); }
  }
  async hello(ws, m) {
    const no = why => { this.tell(ws, { t: 'no', why }); ws.close(4000, why); }, room = await this.ctx.storage.get('room'); if (!room) return no('none'); if (room.v !== null && room.v !== m.v) return no('version');
    const key = String(m.key || '').slice(0, 40); if (!key) return no('none'); let id = room.keys[key];
    const old = id && this.of(id, ws), back = !!id && (!!old || !!room.gone[id]); if (old) { old.serializeAttachment({ id: 0 }); old.close(4001, 'replaced'); }
    if (!back && this.live(ws).length + Object.keys(room.gone).length >= MAX) return no('full');
    if (!id) { if (Object.keys(room.keys).length >= 200) return no('full'); id = room.next++; room.keys[key] = id; }
    delete room.gone[id]; room.v = m.v; room.empty = 0; if (room.host !== id && !this.of(room.host, ws) && !room.gone[room.host]) room.host = id;
    const name = clean(m.name); ws.serializeAttachment({ id, name, host: room.host }); await this.save(room);
    // every socket knows who the host is, so that messages can be checked without reading storage
    for (const w of this.live(ws)) w.serializeAttachment({ ...w.deserializeAttachment(), host: room.host });
    this.tell(ws, { t: 'welcome', you: id, host: room.host, players: this.live().map(w => w.deserializeAttachment()).map(a => ({ id: a.id, name: a.name })) });
    if (!back) this.all({ t: 'join', id, name }, ws);
  }
  /** left: he said goodbye. Otherwise the line broke, and he has a few seconds to come back */
  async drop(ws, left) {
    const a = ws.deserializeAttachment(); if (!a?.id) return; ws.serializeAttachment({ id: 0 }); const room = await this.ctx.storage.get('room'); if (!room) return;
    if (left) this.gone(room, a.id, ws); else room.gone[a.id] = Date.now() + GRACE;
    if (!this.live(ws).length && !Object.keys(room.gone).length) room.empty = Date.now(); await this.save(room);
  }
  gone(room, id, not) {
    delete room.gone[id]; this.all({ t: 'left', id }, not); if (room.host !== id) return; const L = this.live(not).map(w => w.deserializeAttachment().id).sort((a, b) => a - b); room.host = L[0] || 0;
    for (const w of this.live(not)) w.serializeAttachment({ ...w.deserializeAttachment(), host: room.host }); if (room.host) this.all({ t: 'host', id: room.host }, not);
  }
  async webSocketClose(ws) { await this.drop(ws, false); try { ws.close(1000); } catch { /* already closed */ } }
  async webSocketError(ws) { await this.drop(ws, false); }
  async alarm() {
    const room = await this.ctx.storage.get('room'); if (!room) return; const now = Date.now();
    for (const [id, at] of Object.entries(room.gone)) if (at <= now) this.gone(room, +id);
    if (this.live().length || Object.keys(room.gone).length) room.empty = 0; else if (room.empty && now - room.empty >= IDLE) { await this.ctx.storage.deleteAll(); return; } else room.empty ||= now;
    await this.save(room);
  }
}
