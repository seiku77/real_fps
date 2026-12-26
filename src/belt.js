// A belt of cartridges, link by link: it hangs from the feed tray, swings, moves on with every shot and runs out of the bag until its end comes free.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion(), { clamp } = THREE.MathUtils, t1 = V(), t2 = V(), t3 = V(), q1 = Q(), q2 = Q(), m4 = new THREE.Matrix4(), ONE = V(1, 1, 1), UP = V(0, 1, 0);
const PITCH = .0112, R = .0056, Z = -.1165, SHOWN = 12, DRAPED = 9; // metres from round to round, half a round, where the rounds lie along the gun; links between tray and bag, links that hang out of a closed bag
const FEED = V(-.0137, .0172, Z), MOUTH = V(-.0420, -.0600, Z), LIP = { x: -.0310, y: .0115 }, TOP = -.0550;

/** the triangles of g whose piece (everything that hangs together) passes the test, as a geometry of their own */
function part(g, own) {
  const I = [], seen = new Map(), idx = g.index.array; for (let t = 0; t < idx.length; t += 3) if (own(idx[t])) I.push(idx[t], idx[t + 1], idx[t + 2]);
  const from = []; const ix = I.map(i => { if (!seen.has(i)) { seen.set(i, from.length); from.push(i); } return seen.get(i); }), o = new THREE.BufferGeometry();
  for (const [k, a] of Object.entries(g.attributes)) { const n = a.itemSize, A = new a.array.constructor(from.length * n), st = a.isInterleavedBufferAttribute ? a.data.stride : n, of = a.isInterleavedBufferAttribute ? a.offset : 0; from.forEach((i, j) => { for (let c = 0; c < n; c++) A[j * n + c] = a.array[i * st + of + c]; }); o.setAttribute(k, new THREE.BufferAttribute(A, n, a.normalized)); }
  o.setIndex(ix); o.userData.set = g.userData.set; return o;
}
/** The bag was modelled in one piece with a stiff belt. g.userData: bag without it, one link by itself, and the bag as it is carried, its belt hanging over the side */
export function unlink(g) {
  const P = g.attributes.position, n = P.count, up = new Int32Array(n), key = new Map(), top = i => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; }; for (let i = 0; i < n; i++) { const k = `${Math.round(P.getX(i) * 1e5)},${Math.round(P.getY(i) * 1e5)},${Math.round(P.getZ(i) * 1e5)}`; if (!key.has(k)) key.set(k, i); up[i] = key.get(k); }
  const I = g.index.array; for (let t = 0; t < I.length; t += 3) { const a = top(I[t]); up[top(I[t + 1])] = a; up[top(I[t + 2])] = a; } const box = new Map(); for (let i = 0; i < n; i++) { const r = top(i); if (!box.has(r)) box.set(r, new THREE.Box3()); box.get(r).expandByPoint(t1.fromBufferAttribute(P, i)); }
  const round = new Set(), one = new Set(), mid = V(-.0405, -.0066, 0); for (const [r, b] of box) { b.getSize(t1); b.getCenter(t2); if (t1.x < .004 || t1.x > .012 || t1.y > .012 || t1.z > .05 || b.min.z < -.146 || b.max.z > -.087) continue; round.add(r); if (Math.hypot(t2.x - mid.x, t2.y - mid.y) < .002) one.add(r); }
  if (one.size !== 3) throw new Error('belt: no single link found'); const bag = part(g, i => !round.has(top(i))), link = part(g, i => one.has(top(i))).translate(-mid.x, -mid.y, -Z); bag.computeBoundingBox(); const u = g.userData; u.bag = bag; u.link = link; bag.userData.side = bag.boundingBox.min.x; const B = new Belt(g); B.set('free', DRAPED); u.full = mergeGeometries([bag, ...B.N.map(k => link.clone().applyMatrix4(m4.compose(k.p, k.q, ONE)))]); u.full.userData.set = g.userData.set;
}

export class Belt {
  constructor(g, mat) { this.side = g.userData.bag.userData.side; this.N = []; this.mode = ''; this.left = 0; this.phase = 0; this.g = V(0, -9.8, 0); this.was = V(); this.vel = V(); this.acc = V(); if (mat) { this.m = new THREE.InstancedMesh(g.userData.link, mat, SHOWN); this.m.frustumCulled = false; this.m.name = 'belt'; this.m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); } }
  node(p) { const a = this.tilt = (this.tilt || 0) + 2.4; return { p: p.clone(), o: p.clone(), q: Q(), t: Q().setFromEuler(new THREE.Euler(Math.sin(a) * .035, Math.cos(a * 1.7) * .035, 0)) }; }
  /** laid out at once and left to settle */
  set(mode, rounds) {
    this.mode = mode; this.left = rounds; this.phase = 0; this.fast = 0; this.N.length = 0; const n = Math.min(rounds, mode === 'free' ? DRAPED : SHOWN); for (let i = 0; i < n; i++) { const s = i * PITCH; if (mode === 'free') { const k = (n - 1 - i) * PITCH; this.N.push(this.node(k < .02 ? V(MOUTH.x - .001, MOUTH.y + k, Z) : V(this.side - .008, -.036 - (k - .045), Z).lerp(V(MOUTH.x, -.036, Z), clamp((.045 - k) / .025, 0, 1)))); } else this.N.push(this.node(s < .026 ? V(FEED.x - s, FEED.y, Z) : V(-.044, FEED.y - (s - .034), Z))); }
    this.g.set(0, -9.8, 0); this.acc.set(0, 0, 0); this.end = null; this.bag = null; for (let i = 0; i < 90; i++) this.step(.008); this.draw();
  }
  /** how it lies in the closed gun, for a weapon that is only looked at */
  still(rounds) { this.set('feed', rounds); return this; }
  /** w: the weapon it feeds. dt: time since the last call */
  update(dt, w) {
    const rounds = w.magIn ? w.ammo : w.hand || 0, mode = w.grip ? 'hand' : w.magIn && w.laid ? 'feed' : 'free'; this.m.visible = w.mag.visible && rounds > 0; if (!this.m.visible) { this.mode = ''; return; } if (!(dt > 0)) return;
    if (!this.mode || (rounds !== this.left && !(mode === 'feed' && rounds < this.left && this.left - rounds < 4)) || !this.N.length) this.set(mode === 'hand' ? 'free' : mode, rounds);
    for (; this.left > rounds; this.left--) { this.N.shift(); this.phase = Math.min(2, this.phase + 1); if (this.left > SHOWN) this.N.push(this.node(t1.copy(this.N[this.N.length - 1].p).add(t2.set(0, -PITCH, 0)))); for (const k of this.N) k.o.x -= .0010 * Math.random(), k.o.y -= .0012 * (Math.random() - .3); } if (!this.N.length) { this.m.visible = false; return; }
    if (mode !== this.mode) { this.mode = mode; this.fast = .02; } this.phase = Math.max(0, this.phase - dt / .070); this.fast = Math.min(1, this.fast + dt * 1.6); // the hand or the tray takes hold without a jump
    const want = Math.min(rounds, mode === 'free' ? DRAPED : SHOWN); this.pay = (this.pay || 0) + dt; if (this.N.length !== want && this.pay > .03) { this.pay = 0; const T = this.N[this.N.length - 1]; if (this.N.length < want) this.N.push(this.node(T.p)); else if (mode !== 'feed') this.N.pop(); }
    // which way is down for the gun, and how it is thrown about
    q1.setFromRotationMatrix(m4.extractRotation(w.g.matrixWorld)).invert(); t1.setFromMatrixPosition(w.g.matrixWorld); t2.subVectors(t1, this.was).divideScalar(dt); if (t2.lengthSq() > 200) t2.copy(this.vel); t3.subVectors(t2, this.vel).divideScalar(-dt).clampLength(0, 26); this.acc.lerp(t3, .35); this.was.copy(t1); this.vel.copy(t2); this.g.set(0, -9.8, 0).add(this.acc).applyQuaternion(q1);
    this.end = w.grip; this.bag = w.mag; const n = clamp(Math.ceil(dt / .008), 1, 5); for (let i = 0; i < n; i++) this.step(Math.min(dt / n, .012)); this.draw();
  }
  step(h) {
    const N = this.N, n = N.length, f = Math.exp(-7 * h), b = this.bag, feed = this.mode === 'feed', tail = this.left > n || !feed; if (!n) return;
    for (const k of N) { t1.subVectors(k.p, k.o).multiplyScalar(f).clampLength(0, .03); k.o.copy(k.p); k.p.add(t1).addScaledVector(this.g, h * h); }
    const head = this.mode === 'free' ? null : this.end && this.mode === 'hand' ? this.end : t3.copy(FEED).setX(FEED.x - this.phase * PITCH).clone(), root = tail ? this.out(t3.copy(MOUTH).setY(MOUTH.y - (feed ? this.phase * PITCH : 0))).clone() : null;
    for (let it = 0; it < 12; it++) {
      if (head) { if (this.fast < 1) { const k = N[0]; k.p.copy(k.o).add(t1.subVectors(head, k.o).clampLength(0, h * (.4 + this.fast * 9))); } else N[0].p.copy(head); } if (root) N[n - 1].p.copy(root);
      for (let i = 0; i < n - 1; i++) this.tie(N[i].p, N[i + 1].p, PITCH, PITCH, !!head && !i, !!root && i === n - 2); for (let i = 0; i < n - 2; i++) this.tie(N[i].p, N[i + 2].p, PITCH * 1.62, 9, !!head && !i, !!root && i === n - 3); // links only fold so far
      for (let i = 0; i < n; i++) for (let j = i + 3; j < n; j++) this.tie(N[i].p, N[j].p, R * 1.9, 9, !!head && !i, !!root && j === n - 1);
      for (let i = head ? 1 : 0; i < n - (root ? 1 : 0); i++) this.clear(N[i].p, root && i > n - 4);
    }
    if (b) for (let i = 0; i < n; i++) { const k = n > 1 ? i / (n - 1) : 0; q2.identity(); if (this.mode === 'free') q2.copy(b.quaternion); else q2.slerp(b.quaternion, k); N[i].q.copy(q2).multiply(N[i].t); } else for (const k of N) k.q.copy(k.t);
  }
  /** a point of the bag, where the bag is now */
  out(p) { return this.bag ? p.applyQuaternion(this.bag.quaternion).add(this.bag.position) : p; }
  /** keeps two rounds between lo and hi apart. A, B: held fast */
  tie(a, b, lo, hi, A, B) { t1.subVectors(b, a); const l = t1.length() || 1e-6, d = l < lo ? l - lo : l > hi ? l - hi : 0; if (!d || (A && B)) return; t1.multiplyScalar(d / l / (A || B ? 1 : 2)); if (!A) a.add(t1); if (!B) b.sub(t1); }
  /** nothing goes through the tray, the side of the gun or the bag. inside: links at the mouth may be in the lid */
  clear(p, inside) {
    if (p.z > -.26 && p.z < .1 && p.x < .03 && p.x > LIP.x - R && p.y < LIP.y + R && p.y > -.052) { const up = LIP.y + R - p.y, out = p.x - LIP.x + R; if (up < out) p.y += up; else p.x -= out; }
    if (inside) return; const b = this.bag; t1.copy(p); if (b) t1.sub(b.position).applyQuaternion(q2.copy(b.quaternion).invert()); if (t1.y < TOP + R && t1.y > -.21 && t1.x > this.side - R && t1.x < -this.side && t1.z > -.2 && t1.z < -.02) { const up = TOP + R - t1.y, out = t1.x - this.side + R; if (up < out) t1.y += up; else t1.x -= out; if (b) t1.applyQuaternion(b.quaternion).add(b.position); p.copy(t1); }
  }
  draw() { if (!this.m) return; this.m.count = this.N.length; this.N.forEach((k, i) => this.m.setMatrixAt(i, m4.compose(k.p, k.q, ONE))); this.m.instanceMatrix.needsUpdate = true; }
}
