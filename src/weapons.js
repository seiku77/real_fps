// Ballistics + first-person weapon handling (flat screen and VR share the same weapon state).
import * as THREE from 'three';
import { G, patchDyn, ambUniform } from './gfx.js';
import { frame, GUN, soldierMat } from './rig.js';
import { resolve, clean, L_VERT } from './loadout.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion(), rnd = (a, b) => a + Math.random() * (b - a), clamp = THREE.MathUtils.clamp, lerp = THREE.MathUtils.lerp, sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const eu = new THREE.Euler(), t1 = V(), t2 = V(), t3 = V(), t4 = V(), q1 = Q(), q2 = Q(), m4 = new THREE.Matrix4();

// ---------------------------------------------------------------- bullets
export class Ballistics {
  constructor(level, fx, audio) { this.level = level; this.fx = fx; this.audio = audio; this.list = fx.bullets = []; this.targets = []; }
  fire(p, dir, speed, dmg, mine, tr, owner) { this.list.push({ p: p.clone(), v: dir.clone().multiplyScalar(speed), dmg, mine, tr, dist: 0, owner, e: 1, pass: false }); }
  update(dt, game) {
    const L = this.list, head = game.player.head; for (let i = L.length - 1; i >= 0; i--) {
      const b = L[i]; let sp = b.v.length(); b.v.multiplyScalar(1 - .00085 * sp * dt); b.v.y -= 9.81 * dt; let left = sp * dt, dead = false; const d = t1.copy(b.v).normalize().clone();
      for (let guard = 0; guard < 4 && left > 1e-4 && !dead; guard++) {
        let h = this.level.ray(b.p, d, left), best = h ? h.distance : left, hit = null; if (b.mine) for (const s of game.enemies) { if (s.dead) continue; const r = s.hitTest(b.p, d, best); if (r) { best = r.t; hit = { s, part: r.part }; } } if (b.mine) for (const s of this.targets) { const r = s.hitTest(b.p, d, best); if (r) { best = r.t; hit = { s, part: r.part, plate: true }; } }
        if (!b.mine && !game.player.dead) { const r = segCapsule(b.p, d, best, t2.copy(game.player.pos).setY(game.player.pos.y + .25), t3.copy(head).setY(head.y - .02), .235); if (r !== null) { best = r; hit = { player: true }; } if (!b.pass) { const k = clamp(t4.subVectors(head, b.p).dot(d), 0, best), n = t4.copy(b.p).addScaledVector(d, k), D = n.distanceTo(head); if (k > 0 && k < best && D < 2.4 && !hit) { b.pass = true; this.audio.play(D < 1.1 ? 'crackby0' : 'whiz*', { pos: n, gain: .9 * (1 - D / 3), ref: 1.6, vary: .15 }); game.player.suppress(1 - D / 2.6); } } }
        b.p.addScaledVector(d, best); b.dist += best; left -= best;
        if (hit?.player) { game.player.damage(b.dmg * b.e, b.v, b.owner); dead = true; } else if (hit?.plate) { hit.s.hit(b.p, d, game, b); this.fx.sparks(b.p, d.clone().negate(), 10); dead = true; } else if (hit) { game.hitEnemy(hit.s, hit.part, b, d); this.fx.blood(b.p, d); dead = true; }
        else if (h) { if (b.mine) game.nearMiss(h.point); if (b.mine || b.dist < 70) this.fx.impact(h, d); else this.fx.decal(h.point, h.normal, h.surf, .1); const pen = h.surf === 'wood' ? 1.7 : h.raw === 'rust' ? .10 : 0; dead = true; if (pen && b.e > .3) { t2.copy(h.point).addScaledVector(d, pen); const x = this.level.ray(t2, t3.copy(d).negate(), pen - .004); const th = x ? pen - x.distance : pen; if (x && th < pen - .01 && !this.level.blocked(t2, x.point.clone().addScaledVector(d, .01))) { dead = false; b.e *= h.surf === 'wood' ? .62 : .5; b.v.multiplyScalar(.7); d.x += rnd(-.025, .025); d.y += rnd(-.025, .025); d.z += rnd(-.025, .025); d.normalize(); b.v.copy(d).multiplyScalar(sp * .7); b.p.copy(x.point).addScaledVector(d, .012); left = Math.max(0, left - th); this.fx.puff(x.point, d, 4, [.6, .47, .33], .08, .7, 2, .4); this.fx.chip(x.point, d, 5, [.34, .22, .11], .016); } } }
      } if (dead || b.dist > 320 || b.p.y < -1) L.splice(i, 1);
    }
  }
}
/** distance along ray to a capsule, or null */
export function segCapsule(o, d, max, a, b, r) { const ba = c1.subVectors(b, a), oa = c2.subVectors(o, a), bb = ba.dot(ba), bd = ba.dot(d), bo = ba.dot(oa), rd = d.dot(oa), oo = oa.dot(oa); let A = bb - bd * bd, B = bb * rd - bo * bd, C = bb * oo - bo * bo - r * r * bb, h = B * B - A * C; if (h >= 0) { const t = (-B - Math.sqrt(h)) / (A || 1e-9), y = bo + t * bd; if (y > 0 && y < bb) return t > 0 && t < max ? t : null; const oc = y <= 0 ? oa : c3.subVectors(o, b); B = d.dot(oc); C = oc.dot(oc) - r * r; h = B * B - C; if (h > 0) { const q = -B - Math.sqrt(h); return q > 0 && q < max ? q : null; } } return null; }
const c1 = V(), c2 = V(), c3 = V();

// ---------------------------------------------------------------- weapon definitions
export const DEFS = {
  rifle: { name: 'DK-7 カービン', core: ['rifle', 'bolt', 'charge', 'trigger'], cap: 30, reserve: 180, rpm: 780, speed: 880, dmg: 36, snd: 'rifle*', auto: true, bore: V(0, 0, -.512), eject: V(.024, .003, -.045), hip: V(.098, -.128, -.30), hipR: [.012, .035, -.02], ads: V(0, -.0725, -.150), fov: 50, vmFov: [54, 40], kick: [.011, .0045], push: .030, rot: .034, reload: 2.35, spread: .016, R: GUN.R, L: GUN.L, mag: frame([1, 0, 0], [0, 1, .10], [0, -.165, -.088], -1), magAt: V(0, -.075, -.075), zero: .0725 / 60 },
  pistol: { name: 'P9 ピストル', core: ['pistol', 'slide', 'ptrigger'], cap: 17, reserve: 68, rpm: 420, speed: 370, dmg: 29, snd: 'pistol*', auto: false, bore: V(0, 0, -.095), eject: V(.014, .008, -.005), hip: V(.075, -.115, -.42), hipR: [.01, .03, -.02], ads: V(0, -.0182, -.47), fov: 60, vmFov: [54, 46], kick: [.017, .006], push: .016, rot: .085, reload: 1.75, spread: .020, R: frame([-1, 0, 0], [0, .94, -.34], [.002, -.076, .074], 1), L: frame([.90, .25, .30], [-.10, .95, -.25], [-.006, -.088, .050], -1), mag: frame([.6, .75, 0], [0, .3, -.9], [0, -.150, .088], -1), magAt: V(0, -.07, .07), zero: .0182 / 30 },
};
const WRIST = { rifle: { R: V(.34, -.46, .82), L: null }, rifleV: { L: V(-.34, -.62, .71) }, pistol: { R: V(.36, -.50, .79), L: V(-.46, -.52, .72) } }; // wanted forearm direction, gun space
function bendWrist(geo, s, q, want) {
  if (!want) return geo; const sg = s === 'R' ? -1 : 1, wr = V(s === 'R' ? -.035 : -.044, 0, sg * .080), e = V(.050, -.006, sg * .243).normalize(), w = want.clone().normalize().applyQuaternion(q.clone().invert()), R = Q().setFromUnitVectors(e, w), r = Q(), I = Q(), g = geo.clone(), P = g.attributes.position, N = g.attributes.normal, p = V(), n = V();
  for (let i = 0; i < P.count; i++) { p.fromBufferAttribute(P, i).sub(wr); const t = sm(-.030, .030, p.dot(e)); if (t <= 0) continue; r.copy(I).slerp(R, t); p.applyQuaternion(r).add(wr); n.fromBufferAttribute(N, i).applyQuaternion(r); P.setXYZ(i, p.x, p.y, p.z); N.setXYZ(i, n.x, n.y, n.z); } return g;
}
const MAG = new Set(['mag', 'mag20', 'mag45', 'mag60', 'pmag', 'pmag24']), ON_SLIDE = new Set(['p_dot']);
/** Meshes of one weapon in any fit. Also used for the preview on the customisation screen. */
export class Build {
  constructor(k, geo, gunMat, amb, view) { this.k = k; this.geo = geo; this.g = new THREE.Group(); this.view = view; this.paint = { uPc: { value: [V(), V(), V()] }, uPk: { value: 0 } }; this.mats = { gun: gunMat(amb, view, 'gun', this.paint), att: gunMat(amb, view, 'att', this.paint) }; this.m = {}; this.lens = new Lens(this, amb); }
  mesh(p) { const m = new THREE.Mesh(this.geo[p], this.mats[this.geo[p].userData.set]); m.frustumCulled = false; m.name = p; return m; }
  fit(d) {
    for (const p in this.m) this.m[p].removeFromParent(); this.m = {}; for (const p of [...d.meshes, d.magMesh]) { const m = this.m[p] = this.mesh(p); if (p === 'r_stock' || p === 'r_stock2') m.position.z = d.stockZ; } for (const p in this.m) (ON_SLIDE.has(p) ? this.m.slide : this.g).add(this.m[p]);
    const c = d.finish; this.paint.uPk.value = !c ? 0 : c.length > 1 ? 2 : 1; if (c) this.paint.uPc.value.forEach((v, i) => v.set(...(c[i] || c[0]))); this.mag = this.m[d.magMesh]; this.trig = this.m[this.k === 'rifle' ? 'trigger' : 'ptrigger']; this.lens.fit(d);
  }
}
/** Sight glass. Dot and holo reticles are collimated: fixed to the bore direction, not to the glass. The scope shows a second, magnified render. */
class Lens {
  constructor(b, amb) {
    this.b = b; this.m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { uVMProj: G.uVMProj, uIsVM: b.view ? G.uIsVM : { value: 0 }, tScope: G.tScope, c: { value: V() }, r: { value: new THREE.Vector2() }, cr: { value: 0 }, kind: { value: 0 }, live: { value: 0 }, zero: { value: 0 } }, vertexShader: 'uniform mat4 uVMProj; uniform float uIsVM; varying vec3 p; varying vec3 vE; void main(){ p=position; vE=(inverse(modelMatrix)*vec4(cameraPosition,1.)).xyz; vec4 v=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*v; if(uIsVM>.5){ gl_Position=uVMProj*v; gl_Position.z=gl_Position.z*.04-gl_Position.w*.96; } }', fragmentShader: `uniform sampler2D tScope; uniform vec3 c; varying vec3 vE; uniform vec2 r; uniform float cr,kind,live,zero; varying vec3 p;
      float ln(float d,float w,float aa){ return 1.-smoothstep(w,w+aa,abs(d)); }
      void main(){ vec2 l=p.xy-c.xy, bx=abs(l)-r+cr; float sd=length(max(bx,0.))+min(max(bx.x,bx.y),0.)-cr; if(sd>0.) discard; float rim=smoothstep(-.0030,0.,sd); vec3 eye=vE, d=normalize(p-eye); vec2 a=d.xy/-d.z; a.y+=zero; float q=length(a), w=fwidth(q)+1e-6; vec4 o;
       if(kind<1.5){ float dt=1.-smoothstep(kind<.5?.0013:.0007,(kind<.5?.0013:.0007)+w*1.3,q); float g=exp(-q*q*90000.)*.30; if(kind>.5){ dt+=ln(q-.0125,.0004,w*1.2)*.85+g*.0; float an=max(abs(a.x),abs(a.y)), mn=min(abs(a.x),abs(a.y)); dt+=step(.0125,an)*step(an,.0165)*ln(mn,.0004,w)*.85; g+=exp(-pow((q-.0125)*900.,2.))*.05; }
        o=vec4(vec3(9.,.28,.12)*(dt+g)+vec3(.010,.018,.026)*(1.-rim), .05+rim*.5); }
       else { vec2 n=l/r; float R=length(n), aa=fwidth(R)+1e-5; vec2 of=(eye.xy-c.xy)*vec2(1.)/r.x; float pup=1.-smoothstep(.70,1.02,length(n-of*2.4)); pup*=1.-smoothstep(.90,.985,R); vec3 s=texture2D(tScope,n*.5+.5).rgb; vec2 ab=n*.004*R*R; s.r=texture2D(tScope,n*.5+.5+ab).r; s.b=texture2D(tScope,n*.5+.5-ab).b;
        float ax=abs(n.x), k=0.; k=max(k,ln(n.y,.0022,aa)*step(.10,ax)); k=max(k,ln(n.y,.011,aa)*step(.52,ax)); k=max(k,ln(n.x,.0022,aa)*step(n.y,-.10)); k=max(k,ln(n.x,.011,aa)*step(n.y,-.62)); for(int i=1;i<5;i++){ float y=float(i)*.115; k=max(k,ln(n.y+y,.0022,aa)*step(ax,.075-float(i)*.010)); k=max(k,ln(ax-.10-float(i)*.09,.0022,aa)*step(abs(n.y),.018)); }
        float chev=ln(n.y+ax*1.35+.001,.0085,aa)*step(ax,.048)*step(n.y,.012); s*=1.-k*.96; s=mix(s,vec3(2.4,.07,.03),chev); s*=.93; vec3 off=vec3(.012,.014,.020)+vec3(.05,.03,.09)*pow(max(0.,1.-length(n-vec2(-.35,.45))),2.); o=vec4(mix(off,s,pup*live),1.); }
       gl_FragColor=o;
#include <tonemapping_fragment>
#include <colorspace_fragment>
}` });
    this.q = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.m); this.q.renderOrder = 30; this.q.frustumCulled = false; this.front = new THREE.Mesh(new THREE.BufferGeometry(), patchDyn(new THREE.MeshStandardMaterial({ roughness: .03, metalness: .9, transparent: true, depthWrite: false, side: THREE.DoubleSide }), { amb, view: b.view })); this.front.renderOrder = 29; this.front.frustumCulled = false;
  }
  fit(d) {
    const L = this.L = d.lens; this.q.removeFromParent(); this.front.removeFromParent(); if (!L) return; const u = this.m.uniforms; u.c.value.set(0, L.y, L.z); u.r.value.set(...L.r); u.cr.value = L.c; u.kind.value = L.kind; u.live.value = 0; this.q.geometry.dispose(); this.q.geometry = new THREE.PlaneGeometry(L.r[0] * 2.02, L.r[1] * 2.02).translate(0, L.y, L.z);
    const [x, y, z, r, col, op, r2] = L.glass; this.front.geometry.dispose(); this.front.geometry = (r2 ? new THREE.PlaneGeometry(r * 2, r2 * 2) : new THREE.CircleGeometry(r, 40)).translate(x, y, z); this.front.material.color.set(col); this.front.material.opacity = op; const on = L.slide ? this.b.m.slide : this.b.g; on.add(this.q, this.front);
  }
  /** eye in world space; returns how well the eye is lined up with a magnified scope (0..1) */
  look(eye, zero) { if (!this.L) return 0; const u = this.m.uniforms, e = this.q.worldToLocal(V().copy(eye)); u.zero.value = zero; if (this.L.kind !== 2) return 0; const dz = e.z - this.L.z, k = dz > .02 && dz < .30 && Math.hypot(e.x, e.y - this.L.y) < .030 ? 1 : 0; u.live.value = k; return k; }
}
export class Weapon extends Build {
  constructor(k, geo, gunMat, amb, lo) { super(k, geo, gunMat, amb, true); this.d = resolve(DEFS[k], k, lo); this.fit(this.d); this.reset(); this.cyc = 1; }
  /** change parts while keeping the ammunition that is carried */
  refit(lo) { const all = this.ammo + this.reserve; this.d = resolve(DEFS[this.k], this.k, lo); this.fit(this.d); this.mag.visible = this.magIn; this.ammo = Math.min(this.ammo, this.d.cap + 1); this.reserve = all - this.ammo; }
  reset() { this.ammo = this.d.cap; this.reserve = this.d.reserve; this.auto = this.d.auto; this.locked = false; this.magIn = true; this.chamber = true; this.cool = 0; }
  get rounds() { return this.ammo; }
  /** animate bolt / slide / trigger */
  anim(dt, trig) { this.cyc = Math.min(1, this.cyc + dt / .072); const b = this.cyc < 1 ? Math.sin(this.cyc * Math.PI) : 0, back = this.locked ? 1 : b; if (this.k === 'rifle') this.m.bolt.position.z = back * .062; else this.m.slide.position.z = back * .036; this.trig.rotation.x = -trig * .28; this.trig.position.z = trig * .004; this.cool -= dt; }
}
export class Arms {
  constructor(gfx, level, fx, audio, ball, geo, hands, tex, gunMat, loadout) {
    this.gunMat = gunMat; this.lo = clean(loadout);
    this.gfx = gfx; this.level = level; this.fx = fx; this.audio = audio; this.ball = ball; this.amb = ambUniform(); this.root = new THREE.Group(); gfx.scene.add(this.root); this.w = { rifle: new Weapon('rifle', geo, gunMat, this.amb, this.lo.rifle), pistol: new Weapon('pistol', geo, gunMat, this.amb, this.lo.pistol) }; this.cur = this.w.rifle;
    // each weapon gets its own pair of hands, with the wrists bent so the forearms come from the shoulders
    this.sets = {}; for (const [k, b] of [['rifle', 'rifle'], ['rifleV', 'rifle'], ['pistol', 'pistol']]) { const set = this.sets[k] = {}, fr = { R: DEFS[b].R, L: k === 'rifleV' ? L_VERT : DEFS[b].L }; for (const s of 'RL') { if (!WRIST[k][s] && k === 'rifleV') continue; const g = set[s] = new THREE.Group(); g.visible = false; this.root.add(g); hands.scene.traverse(o => { if (o.isMesh && o.name[0] === s) { const m = new THREE.Mesh(bendWrist(o.geometry, s, fr[s].q, WRIST[k][s]), soldierMat(o.material.name, tex, this.amb, null, false)); m.frustumCulled = false; g.add(m); } }); } }
    for (const w of Object.values(this.w)) { this.root.add(w.g); w.g.visible = false; } this.held = new THREE.Mesh(geo.mag, this.w.rifle.mats.gun); this.held.visible = false; this.held.frustumCulled = false; this.root.add(this.held); this.nadeM = new THREE.Mesh(geo.grenade, gunMat(this.amb, true)); this.nadeM.visible = false; this.nadeM.frustumCulled = false; this.root.add(this.nadeM); this.geo = geo;
    this.cur.g.visible = true; this.ads = 0; this.pos = V(); this.vel = V(); this.rot = V(); this.rv = V(); this.lag = V(); this.bobT = 0; this.rel = -1; this.sw = -1; this.next = null; this.trig = 0; this.held0 = false; this.lower = 0; this.inspect = 0; this.nade = -1; this.nades = 3; this.shots = 0; this.gunM = new THREE.Matrix4(); this.L = { p: V(), q: Q() }; this.R = { p: V(), q: Q() }; this.freeL = null;
  }
  get hand() { const k = this.cur.k; return { R: this.sets[k].R, L: (this.sets[this.cur.d.hand] || this.sets[k]).L }; }
  hideOther() { const h = this.hand; for (const s of Object.values(this.sets)) for (const g of Object.values(s)) if (g !== h.R && g !== h.L) g.visible = false; }
  /** visible laser: a bright spot where the shot would land */
  laser(on, o, d, enemies) {
    if (!this.spot) { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, '#fff'); g.addColorStop(.22, '#fff'); g.addColorStop(.36, 'rgba(255,255,255,.22)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); this.spot = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })); this.spot.material.color.setRGB(.5, 16, 2.4); this.gfx.scene.add(this.spot); }
    const s = this.spot; s.visible = false; if (!on) return; const h = this.level.ray(o, d, 120); let t = h ? h.distance : 121; for (const e of enemies) { if (e.dead) continue; const r = e.hitTest(o, d, t); if (r) t = r.t; } if (t > 120) return; s.visible = true; s.position.copy(o).addScaledVector(d, Math.max(.05, t - .02 - t * .002)); s.scale.setScalar(Math.max(.012, t * .0030) * (.94 + Math.random() * .12));
  }
  setLoadout(lo) { this.lo = clean(lo); for (const k in this.w) this.w[k].refit(this.lo[k]); this.rel = this.sw = -1; this.next = null; this.held.visible = false; }
  reset() { for (const w of Object.values(this.w)) { w.reset(); w.g.visible = false; w.mag.visible = true; w.mag.position.set(0, 0, 0); w.mag.rotation.set(0, 0, 0); } this.cur = this.w.rifle; this.cur.g.visible = true; this.rel = this.sw = this.nade = -1; this.nades = 3; this.ads = 0; this.held.visible = this.nadeM.visible = false; this.shots = 0; }
  select(k) { if (this.sw >= 0 || this.w[k] === this.cur) return; this.next = this.w[k]; this.sw = 0; this.rel = -1; this.restoreMag(); this.audio.play('cloth*', { gain: .7 }); }
  restoreMag() { this.cur.mag.visible = this.cur.magIn; this.cur.mag.position.set(0, 0, 0); this.cur.mag.rotation.set(0, 0, 0); this.held.visible = false; }
  startReload() { const w = this.cur; if (this.rel >= 0 || this.sw >= 0 || this.nade >= 0 || w.ammo > w.d.cap || (w.ammo >= w.d.cap && w.chamber && w.ammo > w.d.cap) || w.reserve <= 0 || w.ammo === w.d.cap + 1) return; this.rel = 0; this.ev = 0; this.audio.play('cloth*', { gain: .5 }); }
  fillMag() { const w = this.cur, cham = w.ammo > 0 ? 1 : 0, want = w.d.cap + cham - w.ammo, n = Math.min(want, w.reserve); w.ammo += n; w.reserve -= n; w.magIn = true; }
  canFire() { return this.rel < 0 && this.sw < 0 && this.nade < 0 && this.lower < .4 && this.cur.cool <= 0; }
  /** one trigger evaluation. returns true if a round went off */
  tryFire(pressed, held, origin, dir, spread, vr) {
    const w = this.cur; if (!(pressed || (w.auto && held))) return false; if (!vr && !this.canFire()) return false; if (w.cool > 0) return false; if (w.ammo <= 0 || w.locked) { if (pressed) { this.audio.play('dry'); w.cool = .15; } return false; }
    w.cool = 60 / w.d.rpm + Math.max(w.cool, -.017); w.ammo--; w.cyc = 0; if (w.ammo === 0) { w.locked = true; } this.shots++; const a = Math.random() * 6.28, r = spread * Math.sqrt(Math.random()); const d = t1.copy(dir), up = Math.abs(d.y) > .95 ? t2.set(1, 0, 0) : t2.set(0, 1, 0), x = t3.crossVectors(d, up).normalize(), y = t4.crossVectors(x, d); d.addScaledVector(x, Math.cos(a) * r).addScaledVector(y, Math.sin(a) * r).normalize();
    this.ball.fire(origin, d, w.d.speed, w.d.dmg, true, this.shots % 4 === 0); this.audio.play(w.d.quiet ? (w.k === 'rifle' ? 'supp*' : 'suppp*') : w.d.snd, { gain: w.d.quiet ? .62 : w.d.loud > 1 ? 1.1 : .95, wet: w.d.quiet ? .35 : .8, vary: .03, rate: w.d.loud > 1 ? 1.05 : 1 }); const mz = this.point(w.d.bore, V()); const gd = V(0, 0, -1).transformDirection(this.gunM); this.fx.muzzle(mz, gd, (w.k === 'rifle' ? 1 : .7) * (w.d.flash || 1), true, w.d.flash === 0);
    const ej = this.point(w.d.eject, V()), rt = V(1, .45, .15).transformDirection(this.gunM).multiplyScalar(rnd(2.0, 3.2)); rt.x += rnd(-.3, .3); rt.y += rnd(.3, .9); this.fx.casing(ej, rt, q1.setFromRotationMatrix(m4.extractRotation(this.gunM)), w.k !== 'rifle'); return true;
  }
  point(l, out) { return out.copy(l).applyMatrix4(this.gunM); }
  kick(k = 1) { const d = this.cur.d; this.vel.z += d.push * 26 * k; this.vel.y += d.push * 3 * k; this.rv.x += d.rot * 26 * k * rnd(.8, 1.2); this.rv.y += rnd(-1, 1) * d.rot * 7 * k; this.rv.z += rnd(-1, 1) * d.rot * 14 * k; }
  spring(dt) { const n = Math.ceil(dt / .008), h = dt / n; for (let i = 0; i < n; i++) { this.vel.addScaledVector(this.pos, -420 * h).multiplyScalar(Math.exp(-24 * h)); this.pos.addScaledVector(this.vel, h); this.rv.addScaledVector(this.rot, -340 * h).multiplyScalar(Math.exp(-21 * h)); this.rot.addScaledVector(this.rv, h); } }
  place(s, fr, gunP, gunQ, off) { const h = this.hand[s]; h.quaternion.copy(gunQ).multiply(fr.q); h.position.copy(off || fr.p).applyQuaternion(gunQ).add(gunP); }
  /** flat-screen view model */
  update(dt, cam, st) {
    const w = this.cur, d = w.d; this.spring(dt); this.level.sampleAmb(t1.setFromMatrixPosition(cam.matrixWorld), this.amb.value); const wantAds = st.ads && this.rel < 0 && this.sw < 0 && this.nade < 0 && this.lower < .3; this.ads = clamp(this.ads + dt * (wantAds ? 1 / d.adsT : -1 / .16), 0, 1); const a = sm(0, 1, this.ads);
    this.lower += ((st.sprint || st.blocked ? 1 : 0) - this.lower) * (1 - Math.exp(-dt * 11)); const lo = this.lower * (1 - a); this.bobT += dt * st.speed * 1.72; const mv = clamp(st.speed / 3, 0, 1.4), bs = (1 - a * .86) * mv; const bx = Math.sin(this.bobT * 2.1) * .0085 * bs, by = -Math.abs(Math.cos(this.bobT * 2.1)) * .0095 * bs; const t = st.time; const br = 1 - a * .55; const ix = Math.sin(t * .9) * .0016 * br, iy = Math.sin(t * 1.55 + 1) * .0022 * br;
    this.lag.x += (clamp(st.dx * .9, -.06, .06) - this.lag.x) * (1 - Math.exp(-dt * 13)); this.lag.y += (clamp(st.dy * .9, -.05, .05) - this.lag.y) * (1 - Math.exp(-dt * 13)); const lg = 1 - a * .78;
    const p = t2.copy(d.hip).lerp(d.ads, a).clone(); p.x += bx + ix + this.lag.x * .35 * lg; p.y += by + iy + this.lag.y * .35 * lg - st.fall * .02; p.addScaledVector(this.pos, 1 - a * .35); let rx = lerp(d.hipR[0], 0, a) + this.rot.x * (1 - a * .62) + this.lag.y * .7 * lg + by * .6, ry = lerp(d.hipR[1], 0, a) + this.rot.y * (1 - a * .6) + this.lag.x * .9 * lg, rz = lerp(d.hipR[2], 0, a) + this.rot.z * (1 - a * .7) + bx * 1.8 - st.lean * .06 * (1 - a) + this.lag.x * .6 * lg;
    p.x += lo * .03; p.y -= lo * .055; p.z += lo * .05; rx -= lo * .38; ry += lo * .62; rz += lo * .22; if (st.sprint) { p.x += Math.sin(this.bobT * 2.1) * .016 * lo; p.y += Math.cos(this.bobT * 4.2) * .010 * lo; }
    // switching
    if (this.sw >= 0) { this.sw += dt / .62; const k = this.sw < .5 ? sm(0, .5, this.sw) : 1 - sm(.5, 1, this.sw); p.y -= k * .26; rx -= k * .7; if (this.sw >= .5 && this.next) { this.cur.g.visible = false; this.cur = this.next; this.cur.g.visible = true; this.next = null; } if (this.sw >= 1) this.sw = -1; }
    // reload choreography
    let Lp = null, Lf = d.L, magOff = null; if (this.rel >= 0) {
      const emp = w.locked, T = d.reload + (emp ? .45 : 0), at = (x, k, f) => { if (this.ev < k && this.rel >= x) { this.ev = k; f(); } }; this.rel += dt; const s = this.rel, D = d.reload, k = sm(0, .28, s) * (1 - sm(T - .32, T, s)); p.x -= (w.k === 'rifle' ? .045 : .03) * k; p.y += (w.k === 'rifle' ? .075 : .055) * k; p.z -= (w.k === 'rifle' ? .06 : 0) * k; rz += (w.k === 'rifle' ? -.62 : -.45) * k; rx += .30 * k; ry += .38 * k; const jolt = x => Math.exp(-(((s - x) / .045) ** 2)); p.y += .010 * jolt(D * .74); rx += .03 * jolt(D * .74) - .03 * jolt(D * .30);
      at(D * .27, 1, () => { this.audio.play('magout', { gain: .8 }); w.magIn = false; }); at(D * .67, 2, () => this.audio.play('magin', { gain: .95 })); at(D * .74, 3, () => this.fillMag()); if (emp) at(D * .98, 4, () => { w.locked = false; w.cyc = .5; this.audio.play(w.k === 'rifle' ? 'boltrel' : 'slide', { gain: .95 }); });
      const go = sm(0, D * .22, s), out = sm(D * .27, D * .42, s), inn = sm(D * .50, D * .72, s), bk = sm(emp ? D * 1.02 : D * .80, T - .06, s); const dn = t3.set(-.05, -.34, .16).multiplyScalar(out * (1 - inn)).clone(); magOff = dn; const g = V().copy(d.L.p).lerp(d.mag.p, go * (1 - bk)).add(t4.copy(dn).multiplyScalar(1 - bk)); if (emp) g.lerp(t4.set(-.035, -.02, -.02), sm(D * .84, D * .95, s) * (1 - bk)); Lp = g; q2.copy(d.L.q).slerp(d.mag.q, go * (1 - bk)); Lf = { p: g, q: q2 }; if (s >= T) { this.rel = -1; this.restoreMag(); magOff = null; }
    }
    if (this.nade >= 0) { this.nade += dt; const k = this.nade; p.y -= .10 * sm(0, .2, k) * (1 - sm(.75, 1, k)); rx -= .2 * sm(0, .2, k) * (1 - sm(.75, 1, k)); const up = sm(.02, .24, k), th = sm(.36, .52, k), bk = sm(.56, .85, k); Lp = V(-.22 + .04 * up + .13 * th - .1 * bk, -.42 + .33 * up + .06 * th - .42 * bk, -.34 + .05 * up - .26 * th + .2 * bk); this.nadeM.visible = k < .5; this.nadeM.position.copy(Lp); if (k > 1) { this.nade = -1; this.nadeM.visible = false; } }
    this.root.position.setFromMatrixPosition(cam.matrixWorld); this.root.quaternion.setFromRotationMatrix(m4.extractRotation(cam.matrixWorld)); const gq = q1.setFromEuler(eu.set(rx, ry, rz, 'YXZ')).clone(); w.g.position.copy(p); w.g.quaternion.copy(gq); if (magOff) { w.mag.position.copy(magOff); w.mag.visible = true; } this.place('R', d.R, p, gq); if (this.nade >= 0) { this.hand.L.position.copy(Lp); this.hand.L.quaternion.copy(NADE[0]).slerp(NADE[1], sm(.36, .52, this.nade)); this.nadeM.quaternion.copy(this.hand.L.quaternion); } else this.place('L', Lf, p, gq, Lp); this.hand.L.visible = this.hand.R.visible = true;
    const fv = lerp(d.vmFov[0], d.vmFov[1], a), asp = cam.aspect; m4.makePerspective(-Math.tan(fv * Math.PI / 360) * .01 * asp, Math.tan(fv * Math.PI / 360) * .01 * asp, Math.tan(fv * Math.PI / 360) * .01, -Math.tan(fv * Math.PI / 360) * .01, .01, 12); G.uVMProj.value.copy(m4); w.anim(dt, st.trig); this.finish(cam, a);
    // world-space gun matrix used by effects: rescale xy so the muzzle lines up with the narrower view-model projection
    const c = Math.tan(cam.fov * Math.PI / 360) / Math.tan(fv * Math.PI / 360); this.gunM.copy(cam.matrixWorld).multiply(m4.makeScale(c, c, 1)).multiply(t5.compose(p, gq, ONE));
  }
  finish(cam, a) {
    this.hideOther(); this.root.updateMatrixWorld(true); const S = this.gfx.scope, see = this.cur.lens.look(t1.setFromMatrixPosition(cam.matrixWorld), 0); S.on = see && a > .3; this.cur.lens.m.uniforms.live.value = S.on ? sm(.45, .9, a) : 0;
    if (S.on) { S.cam.position.setFromMatrixPosition(cam.matrixWorld); S.cam.quaternion.setFromRotationMatrix(m4.extractRotation(cam.matrixWorld)); S.set(this.cur.d.lens.fov); const L = this.cur.d.lens, e = G.uVMProj.value.elements; this.cur.lens.q.localToWorld(t1.set(0, L.y, L.z)).applyMatrix4(cam.matrixWorldInverse); S.at.set(.5 - .5 * e[0] * t1.x / t1.z, .5 - .5 * e[5] * t1.y / t1.z, -.5 * e[5] * L.r[1] / t1.z); }
  }
}
const armQ = (e, n) => { const z = V(...e).normalize(), x = V(...n); x.addScaledVector(z, -x.dot(z)).normalize(); return Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, V().crossVectors(z, x), z)); }, NADE = [armQ([-.30, -.86, .40], [.75, -.05, -.65]), armQ([-.38, -.42, .82], [.55, -.75, -.35])]; // forearm direction, palm normal
const ONE = V(1, 1, 1), t5 = new THREE.Matrix4();

// ---------------------------------------------------------------- grenades
export class Grenades {
  constructor(gfx, level, fx, audio, geo, gunMat) { Object.assign(this, { gfx, level, fx, audio, geo }); this.amb = ambUniform(); this.mat = gunMat(this.amb); this.list = []; }
  throw(p, v) { const m = new THREE.Mesh(this.geo, this.mat); m.castShadow = true; m.position.copy(p); this.gfx.scene.add(m); this.list.push({ m, p: p.clone(), v: v.clone(), t: 0, w: V(rnd(-9, 9), rnd(-9, 9), rnd(-9, 9)) }); }
  update(dt, game) { for (let i = this.list.length - 1; i >= 0; i--) { const g = this.list[i]; g.t += dt; let h = dt; for (let k = 0; k < 2; k++, h = dt / 2) { g.v.y -= 9.8 * dt / 2; const l = g.v.length() * dt / 2; if (l < 1e-5) continue; const hit = this.level.ray(g.p, t1.copy(g.v).normalize(), l + .035); if (hit) { const im = -g.v.dot(hit.normal); g.v.addScaledVector(hit.normal, im * 1.36).multiplyScalar(.66); g.p.copy(hit.point).addScaledVector(hit.normal, .037); g.w.multiplyScalar(.6); if (im > .8) this.audio.play(hit.surf === 'dirt' ? 'dirt*' : 'shell*', { pos: g.p, gain: Math.min(1, im * .2), rate: .55 }); } else g.p.addScaledVector(g.v, dt / 2); } const s = g.w.length(); g.m.quaternion.premultiply(q1.setFromAxisAngle(t1.copy(g.w).normalize(), s * dt)); g.m.position.copy(g.p); this.level.sampleAmb(g.p, this.amb.value); if (g.t > 3.4) { this.fx.explode(g.p); game.explosion(g.p); g.m.removeFromParent(); this.list.splice(i, 1); } } }
  clear() { this.list.forEach(g => g.m.removeFromParent()); this.list = []; }
}
