// Practice mode: knock-down steel silhouettes scattered through the yard.
import * as THREE from 'three';
import { patchDyn, ambUniform } from './gfx.js';
import { Mode, fmt } from './mode.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

export function plateGeometry() { // IPSC-like outline, 0 = hinge at the bottom
  const s = new THREE.Shape([[-.15, 0], [.15, 0], [.225, .18], [.225, .56], [.16, .68], [.075, .70], [.075, .86], [-.075, .86], [-.075, .70], [-.16, .68], [-.225, .56], [-.225, .18]].map(p => new THREE.Vector2(...p)));
  const g = new THREE.ExtrudeGeometry(s, { depth: .010, bevelEnabled: true, bevelSize: .0015, bevelThickness: .0015, bevelSegments: 1 }); g.translate(0, 0, -.005); return g;
}
export class Target {
  constructor(game, p, face, geo, k = 1) {
    this.pos = p; this.k = k; this.g = new THREE.Group(); this.g.position.copy(p); this.g.rotation.y = face; this.g.scale.setScalar(k); this.amb = ambUniform(); game.level.sampleAmb(V(p.x, p.y + 1, p.z), this.amb.value);
    const mat = (c, r, m) => patchDyn(new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m }), { amb: this.amb });
    const steel = mat(0x4a4844, .62, .55); this.face = mat(0xc9c3b4, .55, .1); this.plate = new THREE.Mesh(geo.plate, [this.face, steel]); this.plate.position.y = .62;
    const add = (w, h, d, x, y, z) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), steel); b.position.set(x, y, z); this.g.add(b); };
    add(.05, .62, .05, 0, .31, -.03); add(.62, .035, .06, 0, .018, .10); add(.62, .035, .06, 0, .018, -.22); add(.06, .03, .44, 0, .016, -.06); add(.34, .04, .035, 0, .61, -.03);
    this.g.add(this.plate); this.g.traverse(o => { o.castShadow = o.receiveShadow = true; }); this.up = false; this.a = 1; this.v = 0; this.wob = 0; this.inv = new THREE.Matrix4(); game.gfx.scene.add(this.g); this.anim(1);
  }
  anim(dt) { const want = this.up ? 0 : 1; if (this.up) this.a += (0 - this.a) * (1 - Math.exp(-dt * 9)); else { this.v += dt * 16; this.a += this.v * dt; if (this.a > want) { this.a = want; this.v *= -.28; if (Math.abs(this.v) < .3) this.v = 0; } } this.plate.rotation.x = -this.a * 1.45; this.g.updateMatrixWorld(true); this.inv.copy(this.plate.matrixWorld).invert(); }
  hitTest(o, d, max) { if (!this.up || this.a > .5) return null; const a = o.clone().applyMatrix4(this.inv), b = d.clone().transformDirection(this.inv); if (Math.abs(b.z) < 1e-4) return null; const t = -a.z / b.z; if (t < 0 || t * this.k > max) return null; const x = Math.abs(a.x + b.x * t), y = a.y + b.y * t; if (y < 0 || y > .86 || x > (y > .70 ? .075 : y > .56 ? .20 : .225)) return null; return { t: t * this.k, part: y > .70 ? 'head' : 'torso' }; }
  hit(p, d, game, b) { this.up = false; this.v = 4; game.audio.play('steel', { pos: p, ref: b.dist > 120 ? 60 : 8, gain: 1, vary: .04 }); game.onPlate(this, b, p); }
}
export class Range {
  constructor(game) {
    this.game = game; const L = game.level, eye = V(1.6, 1.6, 29.5), geo = { plate: plateGeometry() }, picks = []; let seed = 7; const R = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    for (const [a, b] of [[9, 14], [9, 16], [14, 22], [16, 24], [22, 31], [24, 34], [32, 44], [34, 50], [44, 62]]) for (let k = 0; k < 900; k++) { const c = L.cellPos(L.freeCells[R() * L.freeCells.length | 0]), d = Math.hypot(c.x - eye.x, c.z - eye.z); if (d < a || d > b || picks.some(p => p.distanceTo(c) < 3)) continue; if (L.blocked(eye, V(c.x, .8, c.z)) || L.blocked(eye, V(c.x - .25, 1.3, c.z)) || L.blocked(eye, V(c.x + .25, 1.3, c.z))) continue; picks.push(c); break; }
    this.t = picks.map(p => new Target(game, p, Math.atan2(eye.x - p.x, eye.z - p.z), geo)); this.show(false);
  }
  show(v) { this.on = v; this.t.forEach(t => { t.g.visible = v; t.up = false; }); this.game.ball.targets = v ? this.t : []; }
  start() { this.show(true); this.time = 90; this.hits = 0; this.points = 0; this.wait = 3; this.live = 0; this.best = 0; this.lastUp = null; }
  raise() { const c = this.t.filter(t => !t.up && t !== this.lastUp); if (!c.length) return; const t = c[Math.random() * c.length | 0]; t.up = true; t.v = 0; t.born = this.game.time; this.lastUp = t; }
  update(dt) { if (this.on) for (const t of this.t) t.anim(dt); }
}
/** ninety seconds of plates that stand up and go down again */
export class Drill extends Mode {
  get aid() { return false; } get gas() { return false; } get tally() { return false; } get chime() { return true; }
  begin() { const g = this.g; g.range.start(); for (const w of Object.values(g.arms.w)) w.reserve = w.d.long ? 600 : 200; g.hud.msg('射撃訓練', '90秒間、立ち上がる鋼板を撃ち倒してください'); }
  update(dt) { const g = this.g, R = g.range; if (R.wait > 0) { R.wait -= dt; if (R.wait <= 0) g.audio.play('beep', { vary: 0, gain: .8 }); return; } R.time -= dt; if (R.t.filter(t => t.up).length < 3 && (R.live -= dt) < 0) { R.live = .35; R.raise(); } if (R.time <= 0) { R.time = 0; g.finish(true); } }
  plate(t, b) { const g = this.g, R = g.range, d = b.dist, q = g.time - t.born; R.hits++; g.stats.hits++; const head = b.p.y > .62 + .70; if (head) g.stats.heads++; const pt = Math.round((60 + d * 3) * Math.min(1.5, Math.max(.5, 1.5 - q * .16)) * (head ? 1.5 : 1)); R.points += pt; g.hud.hit(true, head); g.vr.hit?.(true); g.hud.feed(`+${pt}　${Math.round(d)}m${head ? ' 頭部' : ''}`); }
  end() { this.g.range.show(false); }
  status() { const R = this.g.range; return [R.wait > 0 ? '準備' : fmt(R.time), `命中 ${R.hits}　得点 ${R.points}`]; }
  watch() { const R = this.g.range; return [R.wait > 0 ? '準備' : Math.ceil(R.time) + '秒', '']; }
  result(win, acc) { const g = this.g, R = g.range; return { title: '訓練終了', score: R.points, rows: [['得点', R.points], ['命中', R.hits + '枚'], ['命中率', acc + '%'], ['頭部命中', g.stats.heads]] }; }
}
