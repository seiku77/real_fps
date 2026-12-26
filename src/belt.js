// A belt of cartridges, link by link: it hangs from the feed tray, swings, moves on with every shot and runs out of the bag until its end comes free. Guns with a belt that holds together let the empty end out on the far side.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion(), { clamp } = THREE.MathUtils, t1 = V(), t2 = V(), t3 = V(), q1 = Q(), q2 = Q(), m4 = new THREE.Matrix4(), ONE = V(1, 1, 1);
/** One entry per gun that eats belts. Written for a belt that comes from the left; side 1 turns everything over to the right.
 *  p: metres from round to round, r: half a round, z: where the rounds lie along the gun. n: links between tray and bag, hang: links that hang out of a closed bag
 *  feed: the round in the feedway, flat: how far the belt lies on the tray, drop: where it goes down from there to the mouth of the bag. lip: outer edge of the tray, top: lid of the bag
 *  over: the belt end of a closed bag hangs down its side. tail: the empty belt comes out on the far side (links that are seen, from where it falls) */
export const BELTS = {
  m249: { side: -1, p: .0112, r: .0056, z: -.1165, n: 12, hang: 9, feed: [-.0137, .0172], flat: .026, drop: [-.044, .034], mouth: [-.0420, -.0600], lip: [-.0310, .0115], top: -.0550, over: true },
  mg42: { side: -1, p: .0158, r: .0066, z: -.1880, n: 5, hang: 4, feed: [-.0120, .0186], flat: .034, drop: [-.0565, .042], mouth: [-.0600, -.0060], lip: [-.0400, .0112], top: .0080, link: 'mg_link', tail: { n: 15, husk: 'mg_husk', edge: .0400 } },
  pkm: { side: 1, p: .0158, r: .0066, z: -.1720, n: 7, hang: 5, feed: [-.0120, .0112], flat: .034, drop: [-.0520, .042], mouth: [-.0480, -.0600], lip: [-.0380, .0037], top: -.0560, over: true, link: 'pk_link', tail: { n: 15, husk: 'pk_husk', edge: .0340 } },
};

/** the triangles of g whose piece (everything that hangs together) passes the test, as a geometry of their own */
function part(g, own) {
  const I = [], seen = new Map(), idx = g.index.array; for (let t = 0; t < idx.length; t += 3) if (own(idx[t])) I.push(idx[t], idx[t + 1], idx[t + 2]);
  const from = []; const ix = I.map(i => { if (!seen.has(i)) { seen.set(i, from.length); from.push(i); } return seen.get(i); }), o = new THREE.BufferGeometry();
  for (const [k, a] of Object.entries(g.attributes)) { const n = a.itemSize, A = new a.array.constructor(from.length * n), st = a.isInterleavedBufferAttribute ? a.data.stride : n, of = a.isInterleavedBufferAttribute ? a.offset : 0; from.forEach((i, j) => { for (let c = 0; c < n; c++) A[j * n + c] = a.array[i * st + of + c]; }); o.setAttribute(k, new THREE.BufferAttribute(A, n, a.normalized)); }
  o.setIndex(ix); o.userData.set = g.userData.set; return o;
}
/** The bag was modelled in one piece with a stiff belt. g.userData: bag without it, one link by itself, and the bag as it is carried, its belt hanging out */
export function unlink(g) {
  const P = g.attributes.position, n = P.count, up = new Int32Array(n), key = new Map(), top = i => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; }; for (let i = 0; i < n; i++) { const k = `${Math.round(P.getX(i) * 1e5)},${Math.round(P.getY(i) * 1e5)},${Math.round(P.getZ(i) * 1e5)}`; if (!key.has(k)) key.set(k, i); up[i] = key.get(k); }
  const I = g.index.array; for (let t = 0; t < I.length; t += 3) { const a = top(I[t]); up[top(I[t + 1])] = a; up[top(I[t + 2])] = a; } const box = new Map(); for (let i = 0; i < n; i++) { const r = top(i); if (!box.has(r)) box.set(r, new THREE.Box3()); box.get(r).expandByPoint(t1.fromBufferAttribute(P, i)); }
  const round = new Set(), one = new Set(), mid = V(-.0405, -.0066, 0); for (const [r, b] of box) { b.getSize(t1); b.getCenter(t2); if (t1.x < .004 || t1.x > .012 || t1.y > .012 || t1.z > .05 || b.min.z < -.146 || b.max.z > -.087) continue; round.add(r); if (Math.hypot(t2.x - mid.x, t2.y - mid.y) < .002) one.add(r); }
  if (one.size !== 3) throw new Error('belt: no single link found'); link(g, BELTS.m249, part(g, i => !round.has(top(i))), part(g, i => one.has(top(i))).translate(-mid.x, -mid.y, -BELTS.m249.z));
}
/** g: a bag of the gun that uses belt C. bag, one: the same without any belt, and one link round the origin */
export function link(g, C, bag, one, husk) { const u = g.userData; u.bag = bag; u.link = one; u.husk = husk; bag.computeBoundingBox(); const B = new Belt(g, null, C); B.set('free', C.hang); u.full = mergeGeometries([bag, ...B.N.map(k => one.clone().applyMatrix4(m4.compose(k.p, k.q, ONE)))]); u.full.userData.set = u.set; }
/** every bag and box there is */
export function belts(geo) { for (const k of ['b_pouch', 'b_box']) unlink(geo[k]); for (const [C, l] of [[BELTS.mg42, ['mg_drum']], [BELTS.pkm, ['pk_box', 'pk_box2']]]) for (const k of l) { const bag = geo[k].clone(); bag.userData = { set: geo[k].userData.set }; link(geo[k], C, bag, geo[C.link], geo[C.tail.husk]); } }

export class Belt {
  constructor(g, mat, C) {
    this.C = C; const M = this.M = -C.side, b = this.box = g.userData.bag.boundingBox; this.far = M > 0 ? [b.min.x, b.max.x] : [-b.max.x, -b.min.x]; // everything is reckoned as if the belt came from the left
    this.z = C.z; this.N = []; this.H = []; this.gone = 0; this.mode = ''; this.left = 0; this.phase = 0; this.g = V(0, -9.8, 0); this.was = V(); this.vel = V(); this.acc = V(); this.FEED = this.at(...C.feed); this.MOUTH = this.at(...C.mouth); this.side = this.far[0] * M;
    const mesh = (geo, n, name) => { const m = new THREE.InstancedMesh(geo, mat, n); m.frustumCulled = false; m.name = name; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); return m; }; if (mat) { this.m = mesh(g.userData.link, C.n, 'belt'); if (C.tail) { this.t = mesh(g.userData.husk, C.tail.n, 'husks'); this.t.count = 0; this.m.add(this.t); this.EXIT = this.at(-C.feed[0], C.feed[1]); } }
  }
  /** a point given for a belt from the left */
  at(x, y) { return V(x * this.M, y, this.z); }
  /** where the hand finds the loose end */
  get end0() { const C = this.C; return C.over ? this.at(this.far[0] - .010, C.mouth[1] + .008) : this.at(C.mouth[0], C.mouth[1] + .030); }
  node(p) { const a = this.tilt = (this.tilt || 0) + 2.4; return { p: p.clone(), o: p.clone(), q: Q(), t: Q().setFromEuler(new THREE.Euler(Math.sin(a) * .035, Math.cos(a * 1.7) * .035, 0)) }; }
  /** laid out at once and left to settle */
  set(mode, rounds) {
    const C = this.C, my = C.mouth[1]; this.mode = mode; this.left = rounds; this.phase = 0; this.fast = 0; this.N.length = 0; const n = Math.min(rounds, mode === 'free' ? C.hang : C.n); for (let i = 0; i < n; i++) { const s = i * C.p; if (mode === 'free') { const k = (n - 1 - i) * C.p; this.N.push(this.node(!C.over ? this.at(C.mouth[0] + k * .3, my + k) : k < .02 ? this.at(C.mouth[0] - .001, my + k) : this.at(this.far[0] - .002 - C.r, my + .024 - (k - .045)).lerp(this.at(C.mouth[0], my + .024), clamp((.045 - k) / .025, 0, 1)))); } else this.N.push(this.node(s < C.flat ? this.at(C.feed[0] - s, C.feed[1]) : this.at(C.drop[0], C.feed[1] - (s - C.drop[1])))); }
    this.g.set(0, -9.8, 0); this.acc.set(0, 0, 0); this.end = null; this.bag = null; for (let i = 0; i < 90; i++) this.step(.008); this.draw();
  }
  /** how it lies in the closed gun, for a weapon that is only looked at */
  still(rounds) { this.set('feed', rounds); return this; }
  /** w: the weapon it feeds. dt: time since the last call */
  update(dt, w) {
    const C = this.C, rounds = w.magIn ? w.ammo : w.hand || 0, mode = w.grip ? 'hand' : w.magIn && w.laid ? 'feed' : 'free', on = w.mag.visible && rounds > 0; if (!on && !this.H.length) { this.m.visible = false; this.mode = ''; return; } this.m.visible = true; if (!(dt > 0)) return;
    // which way is down for the gun, and how it is thrown about
    q1.setFromRotationMatrix(m4.extractRotation(w.g.matrixWorld)).invert(); t1.setFromMatrixPosition(w.g.matrixWorld); t2.subVectors(t1, this.was).divideScalar(dt); if (t2.lengthSq() > 200) t2.copy(this.vel); t3.subVectors(t2, this.vel).divideScalar(-dt).clampLength(0, 26); this.acc.lerp(t3, .35); this.was.copy(t1); this.vel.copy(t2); this.g.set(0, -9.8, 0).add(this.acc).applyQuaternion(q1); const n = clamp(Math.ceil(dt / .008), 1, 5), h = Math.min(dt / n, .012); this.phase = Math.max(0, this.phase - dt / Math.min(.070, 55 / w.d.rpm));
    if (C.tail) this.trail(rounds, mode, n, h); if (!on) { this.m.count = 0; this.N.length = 0; this.mode = ''; return; }
    if (!this.mode || (rounds !== this.left && !(mode === 'feed' && rounds < this.left && this.left - rounds < 4)) || !this.N.length) this.set(mode === 'hand' ? 'free' : mode, rounds);
    for (; this.left > rounds; this.left--) { this.N.shift(); this.phase = Math.min(2, this.phase + 1); if (this.left > C.n) this.N.push(this.node(t1.copy(this.N[this.N.length - 1].p).add(t2.set(0, -C.p, 0)))); for (const k of this.N) k.o.x -= .0010 * Math.random() * this.M, k.o.y -= .0012 * (Math.random() - .3); } if (!this.N.length) { this.m.count = 0; return; }
    if (mode !== this.mode) { this.mode = mode; this.fast = .02; } this.fast = Math.min(1, this.fast + dt * 1.6); // the hand or the tray takes hold without a jump
    const want = Math.min(rounds, mode === 'free' ? C.hang : C.n); this.pay = (this.pay || 0) + dt; if (this.N.length !== want && this.pay > .03) { this.pay = 0; const T = this.N[this.N.length - 1]; if (this.N.length < want) this.N.push(this.node(T.p)); else if (mode !== 'feed') this.N.pop(); }
    this.end = w.grip; this.bag = w.mag; for (let i = 0; i < n; i++) this.step(h); this.draw();
  }
  /** the empty belt on the other side: one pocket more with every shot. It falls when nothing holds it any more */
  trail(rounds, mode, n, h) {
    const C = this.C, H = this.H; if (mode === 'feed' && rounds < this.last && this.last - rounds < 4) for (let i = this.last - rounds; i--;) { H.unshift(this.node(t1.copy(this.EXIT).setX(this.EXIT.x - C.p * this.M))); H[0].o.x -= .0012 * this.M; if (H.length > C.tail.n) H.pop(); this.drop = 0; } this.last = rounds;
    if (!H.length) { this.t.count = 0; return; } const held = mode === 'feed' && rounds > 0 && !this.drop, x0 = -C.feed[0] - this.phase * C.p, flat = held ? Math.min(H.length, Math.floor((C.tail.edge + C.r - x0) / C.p) + 1) : 0, at = k => H[k].p.set((x0 + k * C.p) * this.M, C.feed[1], this.z); /* pockets that are still between the cover and the tray */ if (!held && (this.drop = (this.drop || 0) + n * h) > .7) { H.length = 0; this.t.count = 0; return; }
    const G = t2.set(0, -9.8, 0).applyQuaternion(q1).addScaledVector(t1.subVectors(this.g, t2), .22).clone(); /* light and slack: the kicks of the gun hardly carry it along */ for (let i = 0; i < n; i++) { this.fall(H, h, G, 11); for (let it = 0; it < 10; it++) { for (let k = 0; k < flat; k++) at(k); this.chain(H, held, null); for (let k = flat; k < H.length; k++) { const q = H[k].p; this.body(q, -1, C.tail.edge, C.lip[1]); q.z = this.z + clamp(q.z - this.z, -.0016 * (k - flat + 1), .0016 * (k - flat + 1)); /* a belt bends over its pins, hardly sideways */ } } } for (const k of H) k.q.copy(k.t); this.lay(this.t, H);
  }
  fall(N, h, g = this.g, drag = 7) { const f = Math.exp(-drag * h); for (const k of N) { t1.subVectors(k.p, k.o).multiplyScalar(f).clampLength(0, .03); k.o.copy(k.p); k.p.add(t1).addScaledVector(g, h * h); } }
  chain(N, head, root) {
    const n = N.length, { p, r } = this.C; for (let i = 0; i < n - 1; i++) this.tie(N[i].p, N[i + 1].p, p, p, !!head && !i, !!root && i === n - 2); for (let i = 0; i < n - 2; i++) this.tie(N[i].p, N[i + 2].p, p * 1.62, 9, !!head && !i, !!root && i === n - 3); // links only fold so far
    for (let i = 0; i < n; i++) for (let j = i + 3; j < n; j++) this.tie(N[i].p, N[j].p, r * 1.9, 9, !!head && !i, !!root && j === n - 1);
  }
  step(h) {
    const N = this.N, C = this.C, n = N.length, b = this.bag, feed = this.mode === 'feed', tail = this.left > n || !feed; if (!n) return; this.fall(N, h);
    const head = this.mode === 'free' ? null : this.end && this.mode === 'hand' ? this.end : t3.copy(this.FEED).setX(this.FEED.x - this.phase * C.p * this.M).clone(), root = tail ? this.out(t3.copy(this.MOUTH).setY(this.MOUTH.y - (feed ? this.phase * C.p : 0))).clone() : null;
    for (let it = 0; it < 12; it++) {
      if (head) { if (this.fast < 1) { const k = N[0]; k.p.copy(k.o).add(t1.subVectors(head, k.o).clampLength(0, h * (.4 + this.fast * 9))); } else N[0].p.copy(head); } if (root) N[n - 1].p.copy(root);
      this.chain(N, head, root); for (let i = head ? 1 : 0; i < n - (root ? 1 : 0); i++) this.clear(N[i].p, root && i > n - 4);
    }
    if (b) for (let i = 0; i < n; i++) { const k = n > 1 ? i / (n - 1) : 0; q2.identity(); if (this.mode === 'free') q2.copy(b.quaternion); else q2.slerp(b.quaternion, k); N[i].q.copy(q2).multiply(N[i].t); } else for (const k of N) k.q.copy(k.t);
  }
  /** a point of the bag, where the bag is now */
  out(p) { return this.bag ? p.applyQuaternion(this.bag.quaternion).add(this.bag.position) : p; }
  /** keeps two rounds between lo and hi apart. A, B: held fast */
  tie(a, b, lo, hi, A, B) { t1.subVectors(b, a); const l = t1.length() || 1e-6, d = l < lo ? l - lo : l > hi ? l - hi : 0; if (!d || (A && B)) return; t1.multiplyScalar(d / l / (A || B ? 1 : 2)); if (!A) a.add(t1); if (!B) b.sub(t1); }
  /** the tray and the side of the gun. s: 1 where the belt comes in, -1 where it leaves; edge: how far out the tray reaches */
  body(p, s, edge, y) { const M = this.M * s, r = this.C.r, x = p.x * M; if (p.z > this.z - .15 && p.z < .1 && x < .03 && x > -edge - r && p.y < y + r && p.y > -.052) { const up = y + r - p.y, out = x + edge + r; if (up < out) p.y += up; else p.x -= out * M; } }
  /** nothing goes through the tray, the side of the gun or the bag. inside: links at the mouth may be in the lid */
  clear(p, inside) {
    const { r, lip, top } = this.C, B = this.box, M = this.M; this.body(p, 1, -lip[0], lip[1]);
    if (inside) return; const b = this.bag; t1.copy(p); if (b) t1.sub(b.position).applyQuaternion(q2.copy(b.quaternion).invert()); const x = t1.x * M; if (t1.y < top + r && t1.y > B.min.y && x > this.far[0] - r && x < this.far[1] && t1.z > B.min.z && t1.z < B.max.z) { const up = top + r - t1.y, out = x - this.far[0] + r; if (up < out) t1.y += up; else t1.x -= out * M; if (b) t1.applyQuaternion(b.quaternion).add(b.position); p.copy(t1); }
  }
  lay(m, N) { m.count = N.length; N.forEach((k, i) => m.setMatrixAt(i, m4.compose(k.p, k.q, ONE))); m.instanceMatrix.needsUpdate = true; }
  draw() { if (this.m) this.lay(this.m, this.N); }
}
