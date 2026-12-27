// First-person body: movement, leaning, recoil, health, footsteps.
import * as THREE from 'three';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const { clamp, lerp } = THREE.MathUtils, damp = (r, dt) => 1 - Math.exp(-r * dt);
const t1 = V(), t2 = V(), wish = V();
export const SPAWN = { pos: V(1.6, 0, 30.5), yaw: .06 };

export class Player {
  constructor(game) { this.g = game; this.pos = V(); this.vel = V(); this.head = V(); this.reset(); }
  reset() {
    this.pos.copy(SPAWN.pos); this.vel.set(0, 0, 0); this.yaw = SPAWN.yaw; this.pitch = 0; this.hp = 100; this.dead = false; this.deadT = 0; this.ground = true;
    this.crouch = 0; this.crouched = false; this.wantCrouch = false; this.lean = 0; this.speed = 0; this.sprint = false; this.stamina = 1; this.lastHit = -99; this.safe = 0;
    this.recP = this.recY = this.recVP = this.recVY = 0; this.shake = 0; this.supp = 0; this.fall = 0; this.stepD = 0; this.landK = 0; this.dx = this.dy = 0; this.beat = 0; this.sway = 1; this.knock = 0; this.head.copy(this.pos).setY(this.pos.y + 1.66);
  }
  chest(o) { return o.set(lerp(this.pos.x, this.head.x, .6), this.pos.y + (this.head.y - this.pos.y) * .76, lerp(this.pos.z, this.head.z, .6)); }
  suppress(k) { this.supp = Math.min(1, this.supp + k * .35); this.shake = Math.min(1, this.shake + k * .22); }
  /** view climb from a shot; part of it stays and must be pulled back down by hand */
  recoil(d, ads) { const k = ads ? .82 : 1, c = this.crouched ? .8 : 1; this.recVP += d.kick[0] * 21 * k * c * (.85 + Math.random() * .3); this.recVY += (Math.random() * 2 - .85) * d.kick[1] * 19 * k * c; this.shake = Math.min(1, this.shake + .10); }
  damage(n, v, owner) {
    if (this.g.m?.versus) { if (!this.dead && n > 0) this.g.m.selfHurt(n); return; } // the host's referee keeps the count
    if (this.dead || this.g.state !== 'play') return; n *= this.g.hurtK * this.g.mod.armor; if (this.g.time < (this.safe || 0)) return; this.hp -= n; if (this.hp <= 0 && this.g.mod.wind > 0) { this.g.mod.wind--; this.hp = 60; this.safe = this.g.time + 1.2; this.g.linger(1.4); this.g.hud.pop('不屈', '立ち上がった'); this.g.vr.toast('不屈', '立ち上がった', 1.4); } this.lastHit = this.g.time; this.shake = Math.min(1.4, this.shake + .5); this.recVP += (Math.random() - .3) * .5; this.recVY += (Math.random() - .5) * .6;
    this.g.audio.play('flesh*', { gain: .9 }); if (Math.random() < .5) this.g.audio.play('hurt*', { gain: .7, rate: .95 }); this.g.onHurt(n, v, owner);
    if (this.hp <= 0) { this.hp = 0; this.dead = true; this.deadT = 0; this.g.onDeath(); }
  }
  /** in: {mx,mz (-1..1), sprint, crouch, jump, lean, ads, dx, dy (radians)} */
  update(dt, i, vr) {
    const L = this.g.level; this.shake *= Math.exp(-dt * 6); this.supp = Math.max(0, this.supp - dt * .55);
    if (this.dead) { this.deadT += dt; if (!vr) this.deathCam(dt); return; }
    if (this.g.time - this.lastHit > this.g.mod.wait && this.hp < 100) this.hp = Math.min(100, this.hp + dt * this.g.regen * this.g.mod.regen);
    if (this.hp < 38 && (this.beat -= dt) < 0) { this.beat = .82; this.g.audio.play('heart', { gain: .9 * (1 - this.hp / 38) + .25, vary: 0, wet: 0 }); }
    if (!vr) { this.yaw -= i.dx; this.pitch = clamp(this.pitch - i.dy, -1.5, 1.5); this.dx = lerp(this.dx, i.dx / Math.max(dt, .004) * .016, .5); this.dy = lerp(this.dy, i.dy / Math.max(dt, .004) * .016, .5); }
    // stance
    const want = i.crouch; if (want) this.crouched = true; else if (this.crouched) { t1.copy(this.pos).setY(this.pos.y + .9); t2.copy(this.pos).setY(this.pos.y + 1.80); if (!L.blocked(t1, t2)) this.crouched = false; }
    if (!vr) this.crouch += ((this.crouched ? 1 : 0) - this.crouch) * damp(9, dt);
    const mag = Math.min(1, Math.hypot(i.mx, i.mz)); this.sprint = i.sprint && i.mz > .3 && !this.crouched && !i.ads && this.stamina > .02 && mag > .4; this.stamina = clamp(this.stamina + (this.sprint ? -dt / 9 : dt / 5), 0, 1);
    const top = this.sprint ? 5.6 : this.crouched ? 1.55 : i.ads ? 1.95 : 3.5;
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw); wish.set(i.mx * c - i.mz * s, 0, -i.mx * s - i.mz * c); if (wish.lengthSq() > 1) wish.normalize(); if (i.mz < 0) wish.multiplyScalar(.8); wish.multiplyScalar(top * this.g.mod.move * (L.wade ? L.wade(this.pos) : 1));
    const k = damp(this.ground ? (mag > .05 ? 9 : 12) : 1.4, dt); this.vel.x += (wish.x - this.vel.x) * k; this.vel.z += (wish.z - this.vel.z) * k;
    if (i.jump && this.ground && !this.crouched) { this.vel.y = 3.55; this.ground = false; this.g.audio.play('cloth*', { gain: .5 }); }
    this.vel.y -= 9.81 * dt; const vy = this.vel.y, n = Math.max(1, Math.ceil(this.vel.length() * dt / .12)); let gr = false; for (let q = 0; q < n; q++) { this.pos.addScaledVector(this.vel, dt / n); gr = L.collide(this.pos, .29, this.crouched ? 1.15 : 1.78, this.vel) || gr; }
    if (gr) { if (!this.ground && vy < -2) { this.landK = Math.min(1, -vy / 6); this.step(1.1); } this.vel.y = Math.max(this.vel.y, -.5); } this.ground = gr || (this.ground && vy > -1.2); this.landK *= Math.exp(-dt * 7);
    this.speed = Math.hypot(this.vel.x, this.vel.z); if (this.ground && this.speed > .5) { this.stepD += this.speed * dt; const len = this.sprint ? 1.15 : this.crouched ? .62 : .80; if (this.stepD > len) { this.stepD = 0; this.step(this.sprint ? 1 : this.crouched ? .28 : .55); } }
    if (vr) return;
    // lean, blocked by walls
    let ln = i.lean; if (ln) { t1.copy(this.pos).setY(this.pos.y + 1.6 - this.crouch * .55); t2.set(c, 0, -s).multiplyScalar(ln); const h = L.ray(t1, t2, .62); if (h) ln *= Math.max(0, (h.distance - .2) / .42); } this.lean += (ln - this.lean) * damp(9, dt);
    // recoil spring
    this.recVP += -this.recP * 60 * dt; this.recVP *= Math.exp(-13 * dt); this.recVY += -this.recY * 50 * dt; this.recVY *= Math.exp(-12 * dt); const dp = this.recVP * dt, dyw = this.recVY * dt; this.pitch = clamp(this.pitch + dp * .42, -1.5, 1.5); this.yaw += dyw * .42; this.recP += dp * .58; this.recY += dyw * .58;
    this.place(dt);
  }
  step(g) { const L = this.g.level, h = L.ray(t1.copy(this.pos).setY(this.pos.y + .3), t2.set(0, -1, 0), .6), k = h && h.surf === 'metal' ? 'metalstep*' : h && (h.surf === 'dirt') ? 'soft*' : 'grit*'; this.g.audio.play(k, { gain: g * .75, vary: .09 }); if (Math.random() < .5) this.g.audio.play('cloth*', { gain: g * .22 }); if (g > .5) for (const e of this.g.enemies) if (!e.dead && e.pos.distanceTo(this.pos) < 15 * g) e.hear(this.pos, 2.5); }
  place(dt) {
    const cam = this.g.gfx.camera, t = this.g.time, s = Math.sin(this.yaw), c = Math.cos(this.yaw), w = this.g.arms.bobT * 2.1, m = clamp(this.speed / 3.5, 0, 1.3) * (this.ground ? 1 : 0) * (1 - this.g.arms.ads * .6);
    const eye = lerp(1.66, this.g.level.low ?? 1.08, this.crouch) - this.landK * .16 - Math.abs(Math.cos(w)) * .026 * m, lx = this.lean * .36 + Math.sin(w) * .012 * m;
    this.head.set(this.pos.x + c * lx, this.pos.y + eye - Math.abs(this.lean) * .07, this.pos.z - s * lx); this.head.x -= s * .06; this.head.z -= c * .06;
    const sh = this.shake * this.shake, j = f => Math.sin(t * f) * Math.cos(t * f * .73 + 1.3); cam.position.copy(this.head); cam.rotation.set(clamp(this.pitch + this.recP + sh * .016 * j(71) + (Math.sin(t * .8) + (this.sway > 1.2 ? .55 * Math.sin(t * 2.7) : 0)) * .0011 * this.sway, -1.55, 1.55), this.yaw + this.recY + sh * .014 * j(63) + (Math.sin(t * .53) + (this.sway > 1.2 ? .5 * Math.sin(t * 2.1 + 1) : 0)) * .0009 * this.sway, -this.lean * .14 + sh * .022 * j(57) + Math.sin(w) * .0026 * m); if (this.g.bodycam) { /* worn on the chest: steps knock it, breath lifts it, it tips into a turn */ const q = 1 - this.g.arms.ads * .72, side = this.vel.x * c - this.vel.z * s; this.tip = lerp(this.tip || 0, clamp(-side * .0085 - this.dx * .55, -.06, .06), damp(6, dt)); cam.rotation.x += q * (m * .0075 * Math.sin(w * 2 + .6) + .0022 * Math.sin(t * 1.55) + .0012 * Math.sin(t * 3.7 + 1)); cam.rotation.y += q * (m * .0055 * Math.sin(w + .4) + .0016 * Math.sin(t * 1.1 + 2)); cam.rotation.z += q * (m * .012 * Math.sin(w) + this.tip + .0025 * Math.sin(t * .9)); } { const n = this.g.arms?.nod; if (n) { cam.rotation.x = clamp(cam.rotation.x + n.x, -1.55, 1.55); cam.rotation.y += n.y; cam.rotation.z += n.z; } } if (this.knock) { const q = Math.abs(this.knock); cam.position.y = lerp(cam.position.y, this.pos.y + .27, q); cam.rotation.x = clamp(lerp(cam.rotation.x, .30, q * .8), -1.5, 1.5); cam.rotation.z += this.knock * .95; } cam.updateMatrixWorld();
  }
  deathCam(dt) { const cam = this.g.gfx.camera, k = 1 - Math.exp(-this.deadT * 3.2), y = this.pos.y + lerp(this.head.y - this.pos.y, .22, Math.min(1, k * 1.02)); cam.position.set(this.head.x, y, this.head.z); cam.rotation.set(lerp(this.pitch, .15, k), this.yaw, 1.25 * k); cam.updateMatrixWorld(); }
}
