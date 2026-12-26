// Changing a magazine, step by step: out of the gun, into the pouch or onto the ground, the next one up, home, and the bolt. Broken off half-way, the gun stays as it was left.
import * as THREE from 'three';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion(), rnd = (a, b) => a + Math.random() * (b - a), { clamp } = THREE.MathUtils, sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const DOWN = V(0, -1, 0), OUT = V(-.05, -.34, .16), eu = new THREE.Euler(), q1 = Q(), t1 = V(), t2 = V();
/** the left hand on a magazine that is `off` away from its place and turned about c (a point of the seated magazine; default: where it is held) */
const hold = (d, off = V(), rx = 0, ry = 0, rz = 0, c = d.mag.p) => { const q = Q().setFromEuler(eu.set(rx, ry, rz)); return { p: V().subVectors(d.mag.p, c).applyQuaternion(q).add(c).add(off), q: q.multiply(d.mag.q) }; };

/** a hand by where its forearm goes and what the palm looks at */
const arm = (e, n) => { const z = V(...e).normalize(), x = V(...n); x.addScaledVector(z, -x.dot(z)).normalize(); return Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, V().crossVectors(z, x), z)); }, OVER = arm([-.80, -.42, .42], [.15, -1, -.35]), BESIDE = arm([-.52, -.66, .54], [1, -.15, 0]);

/** keyframes of the hand [time, position, rotation, passes through without stopping] */
class Path {
  constructor(from) { this.t = 0; this.K = [[0, from.p.clone(), from.q.clone(), false]]; }
  to(dt, o, thru = false) { this.t += dt; this.K.push([this.t, o.p.clone(), o.q.clone(), thru]); return this.t; }
  /** the hand stays where it is */
  wait(dt) { const k = this.K[this.K.length - 1]; this.t += dt; this.K.push([this.t, k[1], k[2], false]); }
  slope(i, o) { const K = this.K, k = K[i]; if (!k[3] || !K[i + 1]) return o.set(0, 0, 0); return o.subVectors(K[i + 1][1], K[i - 1][1]).divideScalar(K[i + 1][0] - K[i - 1][0]); }
  at(s, o) {
    const K = this.K; let i = 0; while (i < K.length - 2 && s >= K[i + 1][0]) i++; const a = K[i], b = K[i + 1], T = b[0] - a[0], u = clamp((s - a[0]) / T, 0, 1), u2 = u * u, u3 = u2 * u, h = 3 * u2 - 2 * u3, h0 = u3 - 2 * u2 + u, h1 = u3 - u2;
    o.p.copy(a[1]).multiplyScalar(1 - h).addScaledVector(b[1], h).addScaledVector(this.slope(i, t1), h0 * T).addScaledVector(this.slope(i + 1, t1), h1 * T); o.q.copy(a[2]).slerp(b[2], clamp(h + (a[3] ? h0 : 0) + (b[3] ? h1 : 0), 0, 1)); return o;
  }
}

/** fast: the old magazine is left on the ground, with whatever is in it. from: where the left hand is now. stress 0..1: fingers that shake miss */
export function planMag(A, w, { fast = false, from, k0 = 0, stress = 0 }) {
  const d = w.d, dir = d.well || d.mout || DOWN, out = d.out || OUT, U = d.reload / (d.belt ? 4.6 : d.long ? 2.35 : 1.75), P = { box: true, fast, k0, E: [], J: [], work: [[0, 1]], lid: false, car: false, turn: null, stage: !w.magIn ? 1 : !w.laid ? 1.9 : w.locked && w.ammo > 0 && d.charge ? 2 : 0 }, path = P.path = new Path(from), R = d.rock, long = d.long, play = (n, gain, o) => A.audio.play(n, { gain, ...o });
  const go = (dt, o, thru) => path.to(dt * U * rnd(.96, 1.04), o, thru), on = (f, ahead = 0) => P.E.push({ t: path.t - ahead * U, f }), along = (n, q = V()) => q.copy(dir).multiplyScalar(n), jolt = (k, ahead = 0) => { const t = path.t - ahead * U; P.J.push([t, k]); P.E.push({ t, f: () => A.jerk(k) }); };
  const top = dir.y > .5, side = Math.abs(dir.x) > .7, pouch = (x = 0, y = 0) => hold(d, V().copy(out).add(t1.set(x, y, 0)), long ? .55 : .35, 0, top ? 1.1 : side ? .5 : .30), swing = q => hold(d, V(...(q ? [-.004, 0, 0] : [0, 0, 0])), R[1], 0, 0, R[0]), deep = d.deep || (long ? .085 : .095), empty = w.ammo === 0;
  const cover = { p: d.lid?.at || V(-.010, .066, -.150), q: OVER }, ajar = { p: d.lid?.up || V(-.024, .170, -.085), q: cover.q }, B = d.belt && w.belt, m = B ? B.M : 1; // m: -1 for a belt from the right
  // the bolt
  const rack = () => {
    const pull = d.draw ? d.mover[1] : 0, far = d.charge.x > .01, q = far ? d.L.q : BESIDE, c = z => ({ p: V().copy(d.charge).setZ(d.charge.z + z), q }); if (!long && !pull && !d.tug) go(.22, d.L); /* the thumb of the right hand */ else go(far ? .34 : .24, c(0)); const t = path.t; P.turn = [t - .30 * U, t, 0, 0, far]; if (pull) { path.wait(.04 * U); const a = path.t; go(.15, c(pull)); P.pull = [a, path.t]; path.wait(.02 * U); } else if (d.tug) { go(.08, { p: V(0, -.003, .009).add(d.charge), q }); } else if (long) go(.06, { p: V(.008, 0, 0).add(d.charge), q });
    on(() => { w.locked = false; w.cyc = d.open ? 1 : .5; w.pose = null; play(d.belt ? 'bup' : d.release, .95); }); jolt(.7); path.wait(.03 * U); if (d.belt) { const a = path.t; go(.13, c(0)); P.push = [a, path.t]; on(() => play('sel', .7, { rate: .8 })); } /* the bolt stays back, the handle goes home */ P.turn[2] = path.t; P.turn[3] = path.t + .3 * U;
  };
  if (d.belt && P.stage < 2 && w.locked && !w.ammo) rack();
  if (d.lid && P.stage < 2) { go(.44, cover); on(() => { P.lid = true; }); go(.24, ajar); }
  const pinch = V(.004, -.034, -.004), hang = B ? B.end0 : V(), at = (p, x = 0, y = 0) => ({ p: V().copy(p).sub(pinch).add(t1.set(x * m, y, 0)), q: cover.q }), tray = B ? B.FEED : V(), grab = f => on(() => { P.hold = f ? pinch : null; }); // fingertips of the left hand on the end of a belt
  if (d.belt && P.stage === 0 && w.ammo > 0) { go(.20, at(tray)); on(() => { w.laid = false; play('strip', .4, { rate: 1.1 }); }); grab(1); go(.12, at(tray, -.020, .034), true); go(.18, at(hang, -.012, .030), true); grab(0); }
  if (P.stage === 0) { // the old one
    const loose = () => { w.pull(); P.car = true; P.stage = .5; }, gone = v => { P.car = false; P.stage = 1; A.shedMag(v); };
    if (fast && d.free) { path.t += .20 * U; on(() => { play('magout', .85); loose(); gone(along(.55).add(V(rnd(-.35, .25), 0, rnd(-.25, .25)))); }); path.t -= .20 * U; } // the button lets it fall by itself
    else {
      go(long ? .40 : .30, hold(d)); on(() => play('magout', .85), -.05); path.wait(.05 * U); if (R) { go(.17, swing()); on(loose, .10); go(.12, { p: swing().p.add(along(.06)), q: swing().q }, true); } else { go(.06, hold(d)); on(loose); go(long ? .16 : .15, hold(d, along(deep + .03), .06), true); }
      if (top) go(.14, hold(d, V(-.14, .10, .05), .2, 0, .7), true); if (fast) { go(.13, hold(d, along(deep + .10).add(V(-.10, .02, .03)), .3, 0, .5), true); on(() => gone(V(-1.4, top ? -.6 : side ? .1 : -.5, .25))); go(.26, pouch(0, -.05), true); } else { go(.34, pouch(-.02, -.03)); on(() => { P.car = false; P.stage = 1; w.stow(); play('pouch', .55); }); path.wait(.06 * U); go(.10, pouch(.05, -.05)); }
    }
  }
  if (P.stage < 1 || P.stage === 1) { // the next one
    if (P.stage === 1 || (fast && d.free)) go(long ? .62 : .50, pouch(0, -.05)); else go(.12, pouch(.02, -.05)); on(() => { w.draw(); P.car = true; P.stage = 1.5; play('pouch', .45, { rate: 1.12 }); }, .02); path.wait(.07 * U); P.work.push([path.t - .3 * U, .74]);
    const e = rnd(-.005, .005), lip = R ? { p: swing().p.add(along(.050)), q: swing().q } : hold(d, along(deep + .012).add(V(e, 0, .004)), .10, 0, e * 14); if (top) go(.30, hold(d, V(-.16, .12, .05), .1, 0, .6), true); go(top ? .24 : long ? .46 : .38, lip); P.work.push([path.t, 1.08]);
    if (stress > .3 && Math.random() < stress * .6) { P.miss = true; on(() => { play('scrape', .7); A.jerk(.25); }); go(.10, { p: V(.014, .010, .012).add(lip.p), q: lip.q.clone().multiply(q1.setFromEuler(eu.set(.10, 0, .16))) }); go(.17, { p: V(-.004, -.026, .012).add(lip.p), q: lip.q }); go(.15, lip); }
    path.wait(.05 * U); if (R) { go(.09, swing(true)); on(() => play('sel', .5, { rate: .7 })); go(.15, hold(d, V(), R[1] * .25, 0, 0, R[0]), true); go(.07, hold(d)); } else { go(.13, hold(d, along(.018)), true); go(.06, hold(d)); }
    on(() => { w.seat(!d.belt); P.car = false; P.stage = 2; play('magin', .95); }, .02); jolt(1, .01); const down = !top && !side && !d.lid;
    if (down && long && !R) { const b = w.mag.geometry.boundingBox || (w.mag.geometry.computeBoundingBox(), w.mag.geometry.boundingBox), c = V((b.min.x + b.max.x) / 2, b.min.y - .004, d.mag.p.z - .004), away = { p: c.clone().add(V(0, -.055, .006)), q: d.L.q }; go(.14, away); go(.07, { p: c, q: d.L.q }); on(() => play('tap', .8)); jolt(.8); } else if (down) { go(.05, hold(d, along(.012))); go(.05, hold(d)); on(() => play('tap', .4)); } else path.wait(.07 * U);
  }
  if (d.belt && P.stage !== 2) { go(P.stage === 1.9 ? .24 : .30, at(hang)); grab(1); path.wait(.05 * U); go(.20, at(tray, -.040, .040), true); go(.20, at(tray, -.006, .012), true); go(.12, at(tray)); on(() => { w.laid = true; play('strip', .75, { rate: .8 }); }); grab(0); jolt(.3); path.wait(.10 * U); go(.20, ajar, true); go(.18, cover); on(() => { P.lid = false; }, .14); jolt(.8); path.wait(.05 * U); }
  if (d.charge && (P.stage === 2 || (!d.belt && w.locked && (empty || !w.magIn)))) rack();
  go(long ? .40 : P.turn && !d.draw && !d.tug ? .12 : .30, d.L); P.end = path.t; P.work.push([P.end, 1]); P.E.sort((a, b) => a.t - b.t); return P;
}
/** a look at how many are left: the magazine comes down a little way and goes back */
export function planLook(A, w, from) {
  const d = w.d, dir = d.well || d.mout || DOWN, path = new Path(from), P = { box: true, look: true, k0: 0, E: [], J: [], work: [[0, 1]], path, stage: 0 }, R = d.rock, low = R ? hold(d, V(), R[1] * .8, 0, 0, R[0]) : hold(d, V().copy(dir).multiplyScalar(d.long ? .050 : .042), .08), on = f => P.E.push({ t: path.t, f });
  path.to(.36, hold(d)); on(() => { P.car = true; A.audio.play('magout', { gain: .45 }); }); path.to(.22, low); path.wait(.62); path.to(.18, hold(d)); on(() => { P.car = false; A.audio.play('magin', { gain: .55 }); A.jerk(.5); }); path.to(.36, d.L); P.end = path.t; P.work.push([P.end, 1]); return P;
}
/** moves time on. o: takes the pose of the left hand. returns the turn of the gun: how far into the work it is, and 0..1 rolled over for a handle on the far side */
export function runMag(P, A, w, dt, o) {
  const d = w.d, s = A.rel += dt; while (P.E.length && s >= P.E[0].t) P.E.shift().f(); P.path.at(Math.min(s, P.end), o); const m = w.mag;
  if (P.car) { q1.copy(d.mag.q).invert().premultiply(o.q); m.quaternion.copy(q1); m.position.copy(o.p).sub(t2.copy(d.mag.p).applyQuaternion(q1)); m.visible = true; } else { m.position.set(0, 0, 0); m.quaternion.identity(); m.visible = w.magIn; }
  if (!w.magIn) P.out = true; w.grip = P.hold ? (P.tip ??= V()).copy(P.hold).add(o.p) : null; w.pose = P.push && !w.locked && s < P.push[1] ? { back: 1, pull: 1 - sm(...P.push, s) } : w.locked && d.draw ? { back: Math.max(P.pull ? sm(P.pull[0], P.pull[1], s) : 0, d.open || d.shut || P.out ? 0 : 1) } : null; // without a magazine nothing holds the bolt back
  const W = P.work; let i = 0; while (i < W.length - 2 && s >= W[i + 1][0]) i++; const a = W[i], b = W[i + 1], T = P.turn, k = (P.k0 + (1 - P.k0) * sm(0, .28, s)) * (1 - sm(P.end - .34, P.end, s)); let j = 0; for (const [t, g] of P.J) j += g * Math.exp(-(((s - t) / .045) ** 2)); return { k: k * (a[1] + (b[1] - a[1]) * sm(a[0], b[0], s)), jolt: j, turn: T ? sm(T[0], T[1], s) * (1 - sm(T[2], T[3], s)) * (T[4] ? 1 : .25) : 0 };
}

/** what the recorded effects lack: magazines that fall, a palm on the floor plate, the flap of a pouch, metal on metal */
export function foley(A) {
  const c = A.ctx; if (!c || A.own?.tap) return; const R = c.sampleRate, O = A.own ??= {}, make = (T, f, peak) => { const n = R * T | 0, b = c.createBuffer(1, n, R), d = b.getChannelData(0); f(d, n); let m = 0; for (let i = 0; i < n; i++) m = Math.max(m, Math.abs(d[i])); for (let i = 0; i < n; i++) d[i] *= peak / (m || 1) * Math.min(1, (n - i) / 300); return b; };
  const hiss = (d, t0, T, lo, hi, g, env) => { let a = 0, b = 0; const s = t0 * R | 0, n = Math.min(T * R | 0, d.length - s), kl = 1 - Math.exp(-6.283 * hi / R), kh = 1 - Math.exp(-6.283 * lo / R); for (let i = 0; i < n; i++) { a += (Math.random() * 2 - 1 - a) * kl; b += (a - b) * kh; d[s + i] += (a - b) * g * env(i / R); } }, ring = (d, t0, F, q, g) => { const s = t0 * R | 0; F.forEach((f, k) => { for (let i = 0; s + i < d.length; i++) { const e = Math.exp(-i / R * q * (1 + k * .4)); if (e < .002) break; d[s + i] += Math.sin(6.2832 * f * i / R + k) * e * g / (k + 1); } }); };
  const knock = (d, t, g, F, q) => { hiss(d, t, .05, 180, 2600, g * 2.2, x => Math.exp(-x * 150)); hiss(d, t, .02, 2500, 9000, g * .8, x => Math.exp(-x * 420)); ring(d, t, F, q, g * .5); };
  for (let i = 0; i < 3; i++) { const p = .9 + .1 * i, F = [410 * p, 930 * p, 1710 * p], G = [1240 * p, 2570 * p, 3890 * p, 5300 * p], hop = [0, .13 + .02 * i, .215 + .03 * i, .262 + .035 * i]; O['magfall' + i] = make(.5, d => hop.forEach((t, k) => knock(d, t, [1, .5, .28, .14][k], F, 95)), .8); O['magring' + i] = make(.6, d => hop.forEach((t, k) => { knock(d, t, [1, .5, .28, .14][k], F, 80); ring(d, t, G, 34, [.55, .3, .16, .08][k]); }), .8); }
  O.tap = make(.16, d => { hiss(d, 0, .1, 90, 900, 3, x => Math.exp(-x * 60)); hiss(d, .002, .05, 1200, 5000, 1, x => Math.exp(-x * 160)); ring(d, .001, [230, 520], 70, .5); }, .75);
  O.pouch = make(.34, d => { hiss(d, 0, .3, 500, 4200, 1.4, x => Math.min(1, x / .05) * Math.exp(-x * 11) * (.6 + .4 * Math.sin(x * 160 + Math.sin(x * 47) * 3))); hiss(d, .12, .06, 200, 1500, 1.8, x => Math.exp(-x * 70)); }, .5);
  O.scrape = make(.22, d => { knock(d, 0, .8, [880, 1930], 80); hiss(d, .02, .16, 1800, 6500, 1.2, x => Math.min(1, x / .02) * Math.exp(-x * 20) * (.5 + .5 * Math.sin(x * 900))); knock(d, .11, .4, [1040, 2300], 90); }, .6);
}
