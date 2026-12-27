// The line between players. The room server only brings them together; then each guest talks straight to the host
// (WebRTC). Those who cannot within a few seconds are carried by the server instead. Above this file it is all one:
// send(id, message) arrives once and in order, pos(id, bytes) may be lost.
// the published room server (server/)
const PUBLISHED = 'https://real-fps-rooms.seiku.workers.dev', LOCAL = 'http://localhost:8787';
const ICE = [{ urls: 'stun:stun.cloudflare.com:3478' }], PATIENCE = 8000, BACKLOG = 4096;
const WHY = { none: 'その部屋はありません。コードを確かめてください。', full: '部屋が満員です（8人まで）。', version: 'ゲームの版が違います。ページを再読み込みしてください。', replaced: '別の画面で同じ参加者がつながりました。' };

/** where the room server is. A page opened on this computer prefers a server running here */
export async function server() {
  if (globalThis.NET_SERVER) return globalThis.NET_SERVER;
  if (['localhost', '127.0.0.1'].includes(location.hostname)) { try { if ((await fetch(LOCAL + '/ping', { signal: AbortSignal.timeout(800) })).ok) return LOCAL; } catch { /* none running here */ } }
  if (!PUBLISHED) throw new Error('部屋の仲介サーバーがまだ公開されていません。');
  return PUBLISHED;
}

export class Net {
  /** version: players must have the same one. on(kind, ...) hears welcome, join, left, host, msg, pos, lost */
  constructor(version, on) { this.v = version; this.on = on; this.peers = new Map(); this.others = new Set(); this.id = 0; this.host = 0; this.code = ''; this.key = Array.from(crypto.getRandomValues(new Uint32Array(3)), n => n.toString(36)).join(''); this.timer = setInterval(() => this.beat(), 2000); this.beats = 0; this.closed = false; }
  get isHost() { return !!this.id && this.id === this.host; }
  async create() {
    this.base = await server(); let r; try { r = await fetch(this.base + '/new', { method: 'POST', signal: AbortSignal.timeout(10000) }); } catch { throw new Error('部屋の仲介サーバーにつながりません。'); }
    if (!r.ok) throw new Error('部屋を作れませんでした。時間をおいて試してください。'); return (await r.json()).code;
  }
  async join(code, name) { this.base ??= await server(); this.code = code; this.name = name; await this.open(); }
  open() {
    return new Promise((done, fail) => {
      let ws, inside = false; try { ws = new WebSocket(this.base.replace(/^http/, 'ws') + '/room/' + this.code); } catch { fail(new Error('部屋の仲介サーバーにつながりません。')); return; }
      this.ws = ws; ws.binaryType = 'arraybuffer'; const late = setTimeout(() => ws.close(), 10000);
      ws.onopen = () => ws.send(JSON.stringify({ t: 'hello', name: this.name, v: this.v, key: this.key }));
      ws.onmessage = ({ data }) => {
        if (typeof data !== 'string') { const b = new Uint8Array(data); if (b.length > 1) this.on('pos', b[0], data.slice(1)); return; }
        if (data === 'pong') return; const m = JSON.parse(data);
        if (m.t === 'welcome') { inside = true; clearTimeout(late); this.welcome(m); done(); } else if (m.t === 'no') { clearTimeout(late); this.refused = true; fail(new Error(WHY[m.why] || '部屋に入れませんでした。')); } else this.server(m);
      };
      ws.onclose = () => { clearTimeout(late); if (!inside) { fail(new Error('部屋の仲介サーバーにつながりません。')); return; } if (this.ws === ws && !this.closed && !this.refused) this.again(1); };
    });
  }
  /** the line to the server broke. The players who are connected directly do not notice */
  again(n) { if (n > 5) { this.on('lost'); return; } setTimeout(() => { if (!this.closed) this.open().catch(() => !this.refused && this.again(n + 1)); }, n * 900); }
  welcome(m) {
    const was = this.host; this.id = m.you; this.host = m.host; if (was && was !== m.host) this.forget();
    this.others = new Set(m.players.map(p => p.id)); this.on('welcome', m.players, m.host); if (this.isHost) for (const p of m.players) if (p.id !== this.id && !this.peers.has(p.id)) this.connect(p.id);
  }
  server(m) {
    if (m.t === 'join') { this.others.add(m.id); this.on('join', m.id, m.name); if (this.isHost) { this.drop(m.id); this.connect(m.id); } }
    else if (m.t === 'left') { this.others.delete(m.id); this.drop(m.id); this.on('left', m.id); }
    else if (m.t === 'host') { if (m.id === this.host) return; this.host = m.id; this.forget(); this.on('host', m.id); if (this.isHost) for (const id of this.others) if (id !== this.id) this.connect(id); }
    else if (m.t === 'sig') this.signal(m.from, m.d);
    else if (m.t === 'r') { this.relay(m.from, true); this.heard(m.from, m.d); }
  }
  say(o) { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(o)); }
  // ---------------------------------------------------------------- the direct line
  peer(id) { let p = this.peers.get(id); if (!p) this.peers.set(id, p = { queue: [], ice: [], relay: false, ready: false, ping: 0, kind: 'direct', chain: Promise.resolve() }); return p; }
  make(id) {
    const p = this.peer(id), pc = p.pc = new RTCPeerConnection({ iceServers: ICE });
    p.ev = pc.createDataChannel('ev', { negotiated: true, id: 0 }); p.fast = pc.createDataChannel('pos', { negotiated: true, id: 1, ordered: false, maxRetransmits: 0 }); p.fast.binaryType = 'arraybuffer';
    const ready = () => { if (p.ev.readyState !== 'open' || p.fast.readyState !== 'open' || p.ready || p.relay) return; p.ready = true; clearTimeout(p.timer); this.flush(id); setTimeout(() => this.look(p), 1000); };
    p.ev.onopen = p.fast.onopen = ready; p.ev.onmessage = e => this.heard(id, JSON.parse(e.data)); p.fast.onmessage = e => this.on('pos', id, e.data);
    pc.onicecandidate = e => { if (e.candidate && !p.relay) this.say({ t: 'sig', to: id, d: { ice: e.candidate } }); };
    pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed') this.relay(id); }; p.ev.onclose = () => { if (this.peers.get(id) === p && p.ready) this.relay(id); };
    return p;
  }
  /** the host calls each guest */
  async connect(id) {
    const p = this.peer(id); if (!globalThis.RTCPeerConnection) { this.relay(id); return; }
    this.make(id); p.timer = setTimeout(() => { if (!p.ready) this.relay(id); }, PATIENCE);
    try { await p.pc.setLocalDescription(); this.say({ t: 'sig', to: id, d: { sdp: p.pc.localDescription } }); } catch { this.relay(id); }
  }
  signal(from, d) {
    if (!d) return; if (d.relay) { this.relay(from, true); return; }
    let p = this.peer(from);
    if (d.sdp?.type === 'offer') { if (this.peers.get(from)?.pc) { const q = p.queue; this.drop(from); p = this.peer(from); p.queue = q; } if (!globalThis.RTCPeerConnection) { this.relay(from); return; } this.make(from); }
    p.chain = p.chain.then(async () => {
      if (d.ice) { if (p.pc?.remoteDescription) await p.pc.addIceCandidate(d.ice); else p.ice.push(d.ice); return; }
      if (!d.sdp || !p.pc || p.relay) return; await p.pc.setRemoteDescription(d.sdp); if (d.sdp.type === 'offer') { await p.pc.setLocalDescription(); this.say({ t: 'sig', to: from, d: { sdp: p.pc.localDescription } }); } for (const c of p.ice.splice(0)) await p.pc.addIceCandidate(c);
    }).catch(e => { console.warn('connection', e.message); this.relay(from); });
  }
  /** give up on the direct line to this player. told: it was he who said so */
  relay(id, told) { const p = this.peer(id); if (p.relay) return; p.relay = true; clearTimeout(p.timer); if (!told) this.say({ t: 'sig', to: id, d: { relay: true } }); p.pc?.close(); this.flush(id); }
  /** same network or across the internet */
  async look(p) { try { const s = await p.pc.getStats(); let pair; for (const r of s.values()) if (r.type === 'transport') pair = s.get(r.selectedCandidatePairId); pair ??= [...s.values()].find(r => r.type === 'candidate-pair' && r.nominated && r.state === 'succeeded'); if (pair && s.get(pair.localCandidateId)?.candidateType === 'host' && s.get(pair.remoteCandidateId)?.candidateType === 'host') p.kind = 'lan'; } catch { /* stays 'direct' */ } }
  route(id) { const p = this.peers.get(id); return !p ? 'wait' : p.relay ? 'relay' : p.ready ? p.kind : 'wait'; }
  // ---------------------------------------------------------------- traffic
  flush(id) { const p = this.peers.get(id); for (const m of p.queue.splice(0)) this.send(id, m); }
  send(id, m) {
    const p = this.peer(id); if (p.relay) this.say({ t: 'r', to: id, d: m }); else if (p.ready && p.ev.readyState === 'open') p.ev.send(JSON.stringify(m)); else if (p.queue.length < 300) p.queue.push(m);
  }
  /** positions: an old one is worth nothing, so it is dropped rather than queued */
  pos(id, bytes) {
    const p = this.peers.get(id); if (!p) return; if (p.relay) { const ws = this.ws; if (ws?.readyState !== 1 || ws.bufferedAmount > BACKLOG) return; const b = new Uint8Array(bytes.byteLength + 1); b[0] = id; b.set(new Uint8Array(bytes), 1); ws.send(b); } else if (p.ready && p.fast.readyState === 'open' && p.fast.bufferedAmount < BACKLOG) p.fast.send(bytes);
  }
  heard(id, m) {
    if (!m || typeof m !== 'object') return; if (m.k === 'ping') this.send(id, { k: 'pong', at: m.at }); else if (m.k === 'pong') { const p = this.peers.get(id); if (p) p.ping = Math.round(performance.now() - m.at); } else this.on('msg', id, m);
  }
  beat() {
    for (const [id, p] of this.peers) if (p.ready || p.relay) { if (!p.relay || this.beats % 5 === 0) this.send(id, { k: 'ping', at: performance.now() }); }
    if (++this.beats % 12 === 0 && this.ws?.readyState === 1) this.ws.send('ping');
  }
  drop(id) { const p = this.peers.get(id); if (!p) return; this.peers.delete(id); clearTimeout(p.timer); p.pc?.close(); }
  forget() { for (const id of [...this.peers.keys()]) this.drop(id); }
  close() { this.closed = true; clearInterval(this.timer); this.say({ t: 'leave' }); this.forget(); const ws = this.ws; this.ws = null; setTimeout(() => ws?.close(), 50); }
}
