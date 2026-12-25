// Positional audio: one sprite, HRTF panning, distance delay, occlusion, indoor reverb.
import * as THREE from 'three';
export class Audio {
  constructor() { this.ctx = null; this.vol = .8; }
  async load(A) { const [mp3, idx] = await Promise.all([A.bin('sfx.mp3'), A.json('sfx.json')]); this.raw = mp3; this.idx = idx; }
  async start() {
    if (this.ctx) { this.ctx.resume(); return; } const C = window.AudioContext || window.webkitAudioContext; if (!C) return; const c = this.ctx = new C(); c.resume();
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -9; comp.ratio.value = 6; comp.attack.value = .001; comp.release.value = .16; this.out = c.createGain(); this.out.gain.value = this.vol; this.muffle = c.createBiquadFilter(); this.muffle.type = 'lowpass'; this.muffle.frequency.value = 20000; this.out.connect(this.muffle).connect(comp).connect(c.destination);
    const n = c.sampleRate * 1.3 | 0, ir = c.createBuffer(2, n, c.sampleRate); for (let k = 0; k < 2; k++) { const d = ir.getChannelData(k); let lp = 0; for (let i = 0; i < n; i++) { const t = i / c.sampleRate; lp += (Math.random() * 2 - 1 - lp) * (.55 * Math.exp(-t * 2.2) + .05); d[i] = lp * Math.exp(-t * 5.2) * (i < 300 ? i / 300 : 1); } } this.rev = c.createConvolver(); this.rev.buffer = ir; this.revG = c.createGain(); this.revG.gain.value = 0; this.rev.connect(this.revG).connect(this.out);
    try { this.buf = await c.decodeAudioData(this.raw.slice(0)); this.raw = null; const d = this.buf.getChannelData(0); let i = 0; while (i < d.length && Math.abs(d[i]) < .3) i++; this.off = i / this.buf.sampleRate - .1; this.amb(); } catch (e) { console.warn('audio decode failed', e); }
  }
  amb() { const [s, l] = this.idx.amb, c = this.ctx, src = c.createBufferSource(); src.buffer = this.buf; src.loop = true; src.loopStart = s + this.off; src.loopEnd = s + this.off + l; const g = c.createGain(); g.gain.value = .32; src.connect(g).connect(this.out); src.start(0, s + this.off); this.ambG = g; }
  setIndoor(k) { if (!this.ctx) return; this.revG.gain.setTargetAtTime(.10 + k * 1.0, this.ctx.currentTime, .25); this.ambG?.gain.setTargetAtTime(.32 - .2 * k, this.ctx.currentTime, .4); }
  listener(cam) { const c = this.ctx; if (!c) return; const l = c.listener, m = cam.matrixWorld.elements, t = c.currentTime + .02; (this.pos ??= new THREE.Vector3()).setFromMatrixPosition(cam.matrixWorld); if (l.positionX) { l.positionX.linearRampToValueAtTime(m[12], t); l.positionY.linearRampToValueAtTime(m[13], t); l.positionZ.linearRampToValueAtTime(m[14], t); l.forwardX.linearRampToValueAtTime(-m[8], t); l.forwardY.linearRampToValueAtTime(-m[9], t); l.forwardZ.linearRampToValueAtTime(-m[10], t); l.upX.linearRampToValueAtTime(m[4], t); l.upY.linearRampToValueAtTime(m[5], t); l.upZ.linearRampToValueAtTime(m[6], t); } else { l.setPosition(m[12], m[13], m[14]); l.setOrientation(-m[8], -m[9], -m[10], m[4], m[5], m[6]); } }
  /** name may end in * for a random variant */
  play(name, { pos, gain = 1, rate = 1, vary = .05, ref = 3, delay = 0, occ = false, wet = .5 } = {}) {
    const c = this.ctx; if (!c || !this.buf) return; if (name.endsWith('*')) { const k = name.slice(0, -1); let n = 0; while (this.idx[k + n]) n++; name = k + (Math.random() * n | 0); } const e = this.idx[name]; if (!e) return; const src = c.createBufferSource(); src.buffer = this.buf; const r = rate * (1 + (Math.random() * 2 - 1) * vary); src.playbackRate.value = r; const g = c.createGain(); g.gain.value = gain; let node = src, t = c.currentTime + delay;
    if (pos) { const d = this.pos ? pos.distanceTo(this.pos) : 0; t += d / 343; const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = Math.max(500, (occ ? 2200 : 19000) * Math.exp(-d / 95)); const p = c.createPanner(); p.panningModel = this.lite ? 'equalpower' : 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = ref; p.rolloffFactor = 1.05; if (p.positionX) { p.positionX.value = pos.x; p.positionY.value = pos.y; p.positionZ.value = pos.z; } else p.setPosition(pos.x, pos.y, pos.z); node.connect(f); f.connect(p); node = p; if (occ) g.gain.value *= .6; }
    node.connect(g); g.connect(this.out); if (wet) { const w = c.createGain(); w.gain.value = wet; g.connect(w).connect(this.rev); } src.start(t, e[0] + this.off, e[1]);
  }
  ringing(k) { if (!this.ctx) return; const f = this.muffle.frequency, t = this.ctx.currentTime; f.cancelScheduledValues(t); f.setValueAtTime(Math.max(300, 20000 * (1 - k) ** 3), t); f.exponentialRampToValueAtTime(20000, t + 2.2 * k + .2); }
  setVolume(v) { this.vol = v; if (this.out) this.out.gain.value = v; }
}
