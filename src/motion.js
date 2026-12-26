// How the men in the yard move: strides cut from motion capture (tools/motion.py) mixed by the way they go, and feet that stay where they were put.
import * as THREE from 'three';
const { clamp, lerp, smoothstep: ss } = THREE.MathUtils, V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion(), wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const W = 45, ROT = [3, 7, 11, 15, 19, 26, 37], BODY = ['hips', 'spine', 'chest', 'neck', 'head'], FOOT = { L: 23, R: 34 }, REACH = .856;
const v1 = V(), v2 = V(), tar = V(), pole = V(), q1 = Q(), q2 = Q(), q3 = Q(), eu = new THREE.Euler(), FWD = V(0, 0, 1), BALL = V(0, -.077, .13), HEEL = V(0, -.077, -.05), UP = V(0, 1, 0);
export class Moves {
  constructor(bin, meta) {
    this.d = Float32Array.from(new Int16Array(bin), x => x / 16384); this.c = meta;
    for (const c of Object.values(meta)) { c.mid = {}; for (const f of 'LR') { let x = 0, z = 0; for (let i = 0; i < c.n; i++) { const o = (c.at + i) * W + FOOT[f]; x += this.d[o]; z += this.d[o + 2]; } c.mid[f] = [x / c.n, z / c.n]; } }
  }
  /** adds sample t (broken, in a loop) of a clip to a pose, w: weight */
  add(out, c, t, w) {
    const d = this.d, n = c.n, i = Math.floor(t) % n, f = t - Math.floor(t), a = (c.at + i) * W, b = (c.at + (i + 1) % n) * W; let r = 0;
    for (let k = 0; k < W; k++) { if (k === ROT[r]) { let s = 0, g = 0; for (let j = 0; j < 4; j++) { s += d[a + k + j] * d[b + k + j]; g += d[a + k + j] * out[k + j]; } const e = s < 0 ? -1 : 1, h = (g < 0 ? -1 : 1) * w; for (let j = 0; j < 4; j++) out[k + j] += (d[a + k + j] * (1 - f) + d[b + k + j] * f * e) * h; k += 3; r++; } else out[k] += (d[a + k] * (1 - f) + d[b + k] * f) * w; }
  }
}
export class Gait {
  constructor(M, sick) { this.M = M; this.sick = sick; this.ph = Math.random(); this.cy = Math.random() * 12 | 0; this.t = Math.random() * 10; this.go = 0; this.al = 0; this.u = V(); this.acc = V(); this.h = V(); this.hv = V(); // what a hit does to the balance
    this.o = V(); this.a = new Float32Array(W); this.b = new Float32Array(W); this.w = {}; this.f = { L: { s: -1 }, R: { s: -1 } }; this.fresh = true; }
  /** which strides, and how much of each: vx to the left, vz ahead, in m/s */
  mix(s, sp) {
    const w = this.w; for (const k in w) w[k] = 0; const put = (k, x) => { if (x > .002) w[k] = (w[k] || 0) + x; }, j = ss(sp, 2.9, 4.1);
    if (this.sick) { const r = ss(sp, 1.5, 3.1), f = ss(sp, .5, 1.3); put('zw', (1 - r) * (1 - f)); put('zf', (1 - r) * f); put('jog', r * (1 - j)); put('run', r * j); return; }
    const r = s.run, e = 1 - r, a = Math.atan2(this.u.x, this.u.z), side = Math.abs(a) / (Math.PI / 2), k = ss(sp, .85, 1.5), fw = e * Math.max(0, 1 - side), bw = e * Math.max(0, side - 1), sd = e - fw - bw, calm = fw * (1 - this.al), hot = fw - calm, n = a > 0 ? 'l' : 'r';
    put('jog', r * (1 - j)); put('run', r * j); put('walk', calm); put('fw', hot * (1 - k)); put('ff', hot * k); put('bw', bw * (1 - k)); put('bf', bw * k); put(n + 'w', sd * (1 - k)); put(n + 'f', sd * k);
  }
  pose(s, dt) {
    const M = this.M, C = M.c, A = this.a, B = this.b, root = s.root, yaw = root.rotation.y, cr = this.sick ? 0 : s.crouch, B_ = s.bones, R = s.rest, WQ = s.W; dt = Math.min(dt, .1);
    // --- the way he goes, and how hard he pushes for it
    v1.copy(s.dir).setY(0); if (v1.lengthSq() > 1e-6) v1.normalize(); v1.multiplyScalar(s.speed); v2.copy(this.u); this.u.lerp(v1, 1 - Math.exp(-dt * 12)); if (dt > 0) this.acc.lerp(v2.subVectors(this.u, v2).divideScalar(dt), 1 - Math.exp(-dt * 7)); const sp = this.u.length(), was = this.go > .4;
    this.go = clamp(this.go + Math.sign((s.speed > .25 ? 1 : 0) - this.go) * dt * 5.5, 0, 1); this.al += ((s.aim > .3 || s.crouch > .3 ? 1 : 0) - this.al) * (1 - Math.exp(-dt * 4)); const go = this.go * this.go * (3 - 2 * this.go), moving = this.go > .4;
    for (let i = 0, m = Math.max(1, Math.ceil(dt / .02)), e = dt / m; i < m; i++) { this.hv.addScaledVector(s.flinch, e * 26).addScaledVector(this.h, -e * 52).multiplyScalar(Math.exp(-e * 8)); this.h.addScaledVector(this.hv, e); } const h = this.h.clampLength(0, .45);
    // --- standing
    this.t += dt; A.fill(0); const lo = this.sick ? 0 : this.al; if (lo < .998) M.add(A, C.rest, this.t * C.rest.rate, 1 - lo); if (lo > .002) M.add(A, C.idle, this.t * C.idle.rate, lo);
    // --- walking: the mixed stride is stretched and hurried to the speed he really has, half and half
    let mx = 0, mz = 0, rate = 0; if (this.go > 0) {
      this.mix(s, sp); B.fill(0); let sum = 0; for (const k in this.w) sum += this.w[k]; for (const k in this.w) { const w = this.w[k] / (sum || 1), c = C[k]; if (!w) continue; mx += c.move[0] * w; mz += c.move[1] * w; rate += w / c.dur; }
      const len = Math.hypot(mx, mz), q = clamp(Math.sqrt(sp / Math.max(.05, len * rate)), .55, 1.4), hz = rate * q, ux = this.u.x / hz - mx, uz = this.u.z / hz - mz, l2 = len * len + .02;
      if (moving && !was) { const l = this.f.L, r = this.f.R; if (l.x !== undefined) { const c = Math.cos(yaw), n = Math.sin(yaw), dx = l.x - r.x, dz = l.z - r.z; this.ph = (dx * c - dz * n) * this.u.x + (dx * n + dz * c) * this.u.z < 0 ? .52 : .02; } } // the foot behind goes first
      this.ph += hz * dt; if (this.ph >= 1) { this.ph -= 1; this.cy = (this.cy + 1) % 12; }
      for (const k in this.w) { const w = this.w[k] / sum, c = C[k]; if (w) M.add(B, c, (this.cy % c.k + this.ph) * 32, w); }
      for (const f of 'LR') { let x = 0, z = 0; for (const k in this.w) { const w = this.w[k] / sum; if (w) { x += C[k].mid[f][0] * w; z += C[k].mid[f][1] * w; } } const o = FOOT[f], g = ((B[o] - x) * mx + (B[o + 2] - z) * mz) / l2; B[o] += g * ux; B[o + 2] += g * uz; }
      let r = 0; for (let k = 0; k < W; k++) { if (k === ROT[r]) { let g = 0; for (let j = 0; j < 4; j++) g += A[k + j] * B[k + j]; g = g < 0 ? -go : go; for (let j = 0; j < 4; j++) A[k + j] = A[k + j] * (1 - go) + B[k + j] * g; k += 3; r++; } else A[k] += (B[k] - A[k]) * go; }
    }
    const kn = cr * (1 - go); if (kn > 0) for (const f of 'LR') { const o = FOOT[f], l = f === 'L'; A[o] += ((l ? .15 : -.15) - A[o]) * kn; A[o + 2] += ((l ? .29 : -.33) - A[o + 2]) * kn; } // down on one knee
    // --- feet, in the world: where the ball of the foot is (the heel rolls over it) and the way it points
    const c = Math.cos(yaw), n = Math.sin(yaw), px = root.position.x, pz = root.position.z, E = this.f; s.strike = false; let worst = null, we = 0;
    for (const f of 'LR') {
      const o = FOOT[f], F = E[f]; q1.set(A[o + 3], A[o + 4], A[o + 5], A[o + 6]).normalize(); if (kn > 0) { q2.setFromEuler(eu.set(f === 'R' ? .9 * kn : 0, f === 'L' ? .08 : -.44, 0, 'YXZ')); q1.slerp(q2, kn); } (F.q ??= Q()).copy(q1); v1.set(0, 0, 1).applyQuaternion(q1); F.na = Math.atan2(v1.x, v1.z) + yaw; const b = (F.b ??= V()).copy(BALL).applyQuaternion(q1), hl = v2.copy(HEEL).applyQuaternion(q1), bx = A[o] + b.x + h.x * .9, bz = A[o + 2] + b.z + h.z * .9; F.sole = -Math.min(b.y, hl.y); F.nx = px + bx * c + bz * n; F.nz = pz - bx * n + bz * c; F.up = 0;
      if (this.fresh || Math.hypot(F.x - F.nx, F.z - F.nz) > 1.1) { F.x = F.nx; F.z = F.nz; F.a = F.na; F.s = -1; F.on = false; }
      if (moving) {
        if (!was) { F.on = F.lost = false; F.ox = F.x - F.nx; F.oz = F.z - F.nz; F.oa = wrap(F.a - F.na); } F.s = -1; F.sw = F.on ? 0 : Math.min(1, (F.sw || 0) + dt * 16); const down = A[o + 10] > .5; if (down && !F.on && !F.lost) { F.on = true; F.ox = F.x - F.nx; F.oz = F.z - F.nz; F.oa = wrap(F.a - F.na); s.strike = true; } if (!down) { F.on = false; F.lost = false; }
        if (F.on && (Math.hypot(F.x - F.nx, F.z - F.nz) > .24 || Math.abs(wrap(F.a - F.na)) > .8)) { F.on = false; F.lost = true; }
        if (F.on) { F.ox = F.x - F.nx; F.oz = F.z - F.nz; F.oa = wrap(F.a - F.na); } else { const k = Math.exp(-dt * (F.lost ? 7 : 11)); F.ox = (F.ox || 0) * k; F.oz = (F.oz || 0) * k; F.oa = (F.oa || 0) * k; F.x = F.nx + F.ox; F.z = F.nz + F.oz; F.a = F.na + F.oa; }
      } else {
        if (was) { F.on = false; if (A[o + 1] > .13 || A[o + 10] < .3) { F.s = 0; F.fx = F.x; F.fz = F.z; F.fa = F.a; F.h = Math.max(0, A[o + 1] - F.sole); } }
        if (F.s >= 0) { F.s = Math.min(1, F.s + dt / .34); const k = F.s * F.s * (3 - 2 * F.s); F.x = lerp(F.fx, F.nx, k); F.z = lerp(F.fz, F.nz, k); F.a = F.fa + wrap(F.na - F.fa) * k; F.up = Math.sin(Math.PI * F.s) * (.045 + .10 * Math.min(1, Math.hypot(F.nx - F.fx, F.nz - F.fz))); if (F.s >= 1) { F.s = -1; s.strike = s.speed > .1; } }
        else { const e = Math.hypot(F.x - F.nx, F.z - F.nz) / .13 + Math.abs(wrap(F.a - F.na)) / .48; if (e > 1 && e > we) { we = e; worst = F; } }
      }
    }
    if (worst && E.L.s < 0 && E.R.s < 0) { worst.s = 0; worst.h = 0; worst.fx = worst.x; worst.fz = worst.z; worst.fa = worst.a; } // one step at a time
    this.fresh = false;
    // --- hips: over the feet, low enough for both to reach the ground
    const lean = v2.set(clamp(this.acc.x * .020, -.15, .15), 0, clamp(this.acc.z * .020, -.17, .15)), fl = s.flinch, H = s.hipP; q1.set(A[3], A[4], A[5], A[6]).normalize(); if (kn > 0) q1.slerp(q2.setFromEuler(eu.set(.10, -.30, 0, 'YXZ')), kn * .6);
    WQ.hips.copy(q2.setFromEuler(eu.set(lean.z * .4, 0, -lean.x * .4))).multiply(q1);
    H.addVectors(R.thighL, R.thighR).multiplyScalar(-.5).add(R.hips).applyQuaternion(WQ.hips); H.x += A[0] + fl.x * .05 + h.x * .55; H.y += A[1] + (this.sick ? 0 : s.aim * (1 - s.run) * .022) - h.length() * .28 - kn * .36 - cr * go * .10; H.z += A[2] - kn * .06 + fl.z * .04 + h.z * .55; // the table gives the middle between the hip joints
    for (const f of 'LR') { const F = E[f], o = FOOT[f], dx = F.x - px, dz = F.z - pz, b = v1.copy(F.b).applyAxisAngle(UP, wrap(F.a - F.na)); F.mx = dx * c - dz * n - b.x; F.mz = dx * n + dz * c - b.z; const y = Math.max(F.sole + .034 * (F.sw || 0), A[o + 1]); F.my = moving ? F.on ? F.sole + (F.air = (F.air || 0) * Math.exp(-dt * 25)) : (F.air = y - F.sole, y) : F.sole + F.up + (F.s >= 0 ? (F.h || 0) * (1 - F.s) : F.air = 0); if (moving && !F.on && A[o + 10] < .5) continue; v1.subVectors(R['thigh' + f], R.hips).applyQuaternion(WQ.hips); const d2 = (H.x + v1.x - F.mx) ** 2 + (H.z + v1.z - F.mz) ** 2; H.y = Math.min(H.y, F.my + Math.sqrt(Math.max(.05, REACH * REACH - d2)) - v1.y); }
    if (this.hy === undefined || Math.abs(this.hy - H.y) > .5) this.hy = H.y; this.hy += (H.y - this.hy) * (1 - Math.exp(-dt * 30)); H.y = this.hy; B_.hips.position.copy(H); s.setLocal('hips');
    // --- legs
    for (const f of 'LR') { const F = E[f], o = FOOT[f], sg = f === 'L' ? 1 : -1; pole.set(A[o + 7], A[o + 8], A[o + 9]); if (kn > 0) pole.lerp(v1.set(sg * .16 + (f === 'L' ? .06 : -.31), 0, 1), kn); pole.applyAxisAngle(UP, clamp(wrap(F.a - F.na), -.8, .8) * .5); s.limb('thigh' + f, 'shin' + f, s.L.thigh, s.L.shin, tar.set(F.mx, F.my, F.mz), pole, 'foot' + f, FWD); WQ['foot' + f].copy(q2.setFromAxisAngle(UP, wrap(F.a - F.na))).multiply(F.q); s.setLocal('foot' + f); }
    // --- back, neck and head: as recorded, plus where he looks, what hits him, how he pushes off
    const p = s.pitch, am = s.aim, t = s.breath, up = this.sick ? 0 : am * (1 - s.run) * (1 - kn) * lerp(.05, .24, go); /* the actor stooped lower than the cover in the yard allows: up again, so that the rifle clears it */ BODY.forEach((b, i) => {
      if (!i) return; const o = 3 + i * 4, k = [0, .30, .55, .7, 1][i], g = [0, .25, .4, .2, .3][i]; q1.set(A[o], A[o + 1], A[o + 2], A[o + 3]).normalize();
      if (kn > 0 && i < 3) q1.slerp(q2.setFromEuler(eu.set(i === 1 ? .20 : .26, -.36, 0, 'YXZ')), kn * .6);
      if (i > 2 && !this.sick) q1.slerp(q2.setFromEuler(i === 3 ? eu.set(.10 + am * .13, -.15 * (1 - am * .3), am * -.05, 'YXZ') : eu.set(.02 + am * .07, (1 - am) * Math.sin(t * .37) * .28, am * -.17, 'YXZ')), .35 + .5 * am);
      if (i === 3 && this.sick) { q2.set(A[19], A[20], A[21], A[22]).normalize(); q3.set(A[11], A[12], A[13], A[14]).normalize(); q2.slerp(q3, clamp(q2.angleTo(q3) - .55, 0, 2) / Math.max(.01, q2.angleTo(q3))); this.hd = (this.hd || Q()).copy(q2); q1.copy(q3).slerp(q2, .5); } if (i === 4 && this.sick) q1.copy(this.hd); // the neck bends no further than skin allows
      WQ[b].copy(q2.setFromEuler(eu.set(-p * k + fl.z * g - (i === 2 ? s.kick * .03 : 0) - (i < 3 ? up : 0) + (i < 3 ? lean.z + h.z * .8 : lean.z * .3 + h.z * .35), 0, fl.x * g - (i < 3 ? h.x * .8 : h.x * .35) - (i < 3 ? lean.x : lean.x * .3)))).multiply(q1); s.setLocal(b);
    });
    v1.set(0, 0, 1).applyQuaternion(WQ.chest); this.cyaw = Math.atan2(v1.x, v1.z); s.phase = this.ph;
  }
}
