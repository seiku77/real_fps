// Gas cylinders around the yard: a hit makes them spit fire, and a moment later everything near them is gone.
import * as THREE from 'three';
import { patchDyn, ambUniform } from './gfx.js';
import { segCapsule } from './weapons.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), rnd = (a, b) => a + Math.random() * (b - a), a = V(), b = V(), H = 1.28, R = .135;
let body, valve, tex;
function build() {
  const P = [[0, .02], [.10, .015], [.128, .03], [.135, .06], [.135, .95], [.130, 1.02], [.112, 1.09], [.080, 1.135], [.046, 1.155], [.042, 1.175], [0, 1.175]].map(p => new THREE.Vector2(...p)); body = new THREE.LatheGeometry(P, 28); const p = body.attributes.position, u = body.attributes.uv; for (let i = 0; i < p.count; i++) u.setY(i, p.getY(i) / 1.2);
  const parts = [new THREE.CylinderGeometry(.020, .024, .06, 12).translate(0, 1.20, 0), new THREE.CylinderGeometry(.013, .013, .075, 10).rotateZ(Math.PI / 2).translate(.038, 1.205, 0), new THREE.TorusGeometry(.036, .007, 8, 20).rotateX(Math.PI / 2).translate(0, 1.255, 0), new THREE.CylinderGeometry(.006, .006, .07, 6).rotateZ(Math.PI / 2).translate(0, 1.255, 0), new THREE.CylinderGeometry(.008, .008, .05, 6).translate(0, 1.24, 0)], pos = [], nor = [], idx = []; for (const g of parts) { const n = pos.length / 3; pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array); idx.push(...[...g.index.array].map(i => i + n)); } valve = new THREE.BufferGeometry(); valve.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); valve.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); valve.setIndex(idx);
  const c = document.createElement('canvas'); c.width = 1024; c.height = 1024; const x = c.getContext('2d'), Y = y => 1024 * (1 - y / 1.2); let s = 5; const r = () => (s = s * 16807 % 2147483647) / 2147483647; x.fillStyle = '#8e1c10'; x.fillRect(0, 0, 1024, 1024); x.fillStyle = '#b9b2a2'; x.fillRect(0, 0, 1024, Y(.99)); x.fillStyle = '#d6cfbd'; x.fillRect(0, Y(.80), 1024, Y(.55) - Y(.80));
  for (const X of [256, 768]) { x.save(); x.translate(X, Y(.675)); x.rotate(Math.PI / 4); x.fillStyle = '#b3180f'; x.fillRect(-62, -62, 124, 124); x.strokeStyle = '#efe9da'; x.lineWidth = 5; x.strokeRect(-53, -53, 106, 106); x.restore(); x.fillStyle = '#fff'; x.beginPath(); x.moveTo(X, Y(.735)); x.bezierCurveTo(X + 52, Y(.69), X + 30, Y(.63), X, Y(.628)); x.bezierCurveTo(X - 34, Y(.63), X - 44, Y(.68), X - 12, Y(.70)); x.bezierCurveTo(X - 6, Y(.70), X - 6, Y(.72), X, Y(.735)); x.fill(); x.fillStyle = '#1b1613'; x.font = '800 60px "Hiragino Sans","Noto Sans JP","Yu Gothic UI",sans-serif'; x.textAlign = 'center'; for (const w of X > 512 ? [0, 1024] : [512]) x.fillText('火気厳禁', w, Y(.655)); }
  for (let i = 0; i < 900; i++) { const X = r() * 1024, y = r() * 1024, k = r(), q = 1 + 7 * r() ** 4; x.fillStyle = k > .5 ? `rgba(52,28,16,${.25 + .5 * r()})` : `rgba(20,14,10,${.2 * r()})`; x.fillRect(X, y, q, q * (1 + 2.5 * r())); } for (let i = 0; i < 60; i++) { x.strokeStyle = `rgba(205,190,170,${.12 + .3 * r()})`; x.lineWidth = 1 + r(); const X = r() * 1024, y = r() * 1024; x.beginPath(); x.moveTo(X, y); x.lineTo(X + 60 * (r() - .5), y + 34 * (r() - .5)); x.stroke(); } const g = x.createLinearGradient(0, 1024, 0, Y(.10)); g.addColorStop(0, 'rgba(24,16,10,.85)'); g.addColorStop(1, 'rgba(24,16,10,0)'); x.fillStyle = g; x.fillRect(0, Y(.10), 1024, 1024 - Y(.10)); tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
}
class Cylinder {
  constructor(g, p, c) { if (!body) build(); this.g = g; this.pos = p; this.c = c; this.up = true; this.fuse = -1; this.amb = ambUniform(); g.level.sampleAmb(V(p.x, .7, p.z), this.amb.value); this.m = new THREE.Group(); const add = (geo, o) => { const m = new THREE.Mesh(geo, patchDyn(new THREE.MeshStandardMaterial(o), { amb: this.amb })); m.castShadow = m.receiveShadow = true; this.m.add(m); }; add(body, { map: tex, roughness: .48, metalness: .15 }); add(valve, { color: 0x8a6a32, roughness: .4, metalness: .9 }); this.m.position.copy(p); this.m.rotation.y = rnd(0, 6.28); g.gfx.scene.add(this.m); this.post = { x: p.x, z: p.z, r: R, h: H }; g.level.posts.push(this.post); g.level.nav[c] = 0; }
  hitTest(o, d, max) { if (!this.up) return null; const t = segCapsule(o, d, max, a.copy(this.pos).setY(this.pos.y + R), b.copy(this.pos).setY(this.pos.y + 1.10), R); return t === null ? null : { t, part: 'gas' }; }
  hit(p, d, game, r) { if (r?.mine && !r.vol?.n) { if (r.vol) r.vol.n = 1; game.stats.hits++; } game.audio.play('steel', { pos: p, ref: 6, gain: .7, rate: .8 }); if (this.fuse < 0) { this.jet = { p: p.clone(), d: d.clone().negate().setY(.25).normalize() }; this.light(r?.dmg > 80 ? .06 : .42); } }
  light(t) { if (this.fuse >= 0) return; this.fuse = t; this.g.audio.play('gas', { pos: this.pos, gain: 1.1, ref: 4, vary: .1 }); }
  update(dt) {
    if (this.fuse < 0) return true; const j = this.jet; if (j) for (let i = 0; i < 2; i++) this.g.fx.part({ p: j.p.clone().addScaledVector(j.d, rnd(0, .1)), v: j.d.clone().multiplyScalar(rnd(4, 8)), s: rnd(.05, .09), life: rnd(.08, .2), c: [9, 4, 1], a: .8, k: -1, grow: 4, drag: 3 }); if ((this.fuse -= dt) > 0) return true; this.up = false; this.free(); const at = this.pos.clone().setY(.35); this.g.fx.explode(at, 'gas'); this.g.explosion(at, .6, { by: 'gas' }); return false;
  }
  free() { this.m.removeFromParent(); this.m.children.forEach(m => m.material.dispose()); const P = this.g.level.posts, i = P.indexOf(this.post); if (i >= 0) P.splice(i, 1); this.lv.nav[this.c] = 1; }
}
export class Gas {
  constructor(g) { this.g = g; this.list = g.ball.props; }
  /** beside obstacles where men take cover, never in a narrow passage, spread over the yard */
  scatter(n = 11) {
    const L = this.g.level, N = L.navN, P = this.g.player.pos; if (!L.cover?.length) return; for (let k = 0; k < 900 && this.list.length < n; k++) { const c = L.cover[Math.random() * L.cover.length | 0], p = L.cellPos(c, V()); if (!L.nav[c] || p.distanceTo(P) < 7 || this.list.some(q => q.pos.distanceTo(p) < (this.list.length % 3 === 2 ? .9 : 6.5))) continue; let free = 0; for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) free += L.nav[c + j * N + i] || 0; if (free < 15) continue; const q = new Cylinder(this.g, p, c); q.lv = L; this.list.push(q); }
  }
  put(x, z) { const L = this.g.level, c = L.nearestFree(x, z), q = new Cylinder(this.g, L.cellPos(c, V()), c); q.lv = L; this.list.push(q); return q; }
  /** a blast nearby sets them off one after the other */
  shake(p) { for (const q of this.list) { const d = q.pos.distanceTo(p); if (q.up && d < 5) q.light(.08 + d * .07); } }
  update(dt) { for (let i = this.list.length - 1; i >= 0; i--) if (!this.list[i].update(dt)) this.list.splice(i, 1); }
  clear() { for (const q of this.list) q.free(); this.list.length = 0; }
}
