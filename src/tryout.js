// The test range: a lane along the north wall where every weapon hangs ready. No clock, no enemies, no end of ammunition.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { patchDyn, ambUniform } from './gfx.js';
import { Mode, V, rnd } from './mode.js';
import { Target, plateGeometry } from './range.js';
import { Build, DEFS, segCapsule } from './weapons.js';
import { PRI, clean, resolve } from './loadout.js';
import { DIFF } from './enemy.js';
const PI = Math.PI, t1 = V(), t2 = V(), FONT = '"Hiragino Sans","Noto Sans JP","Yu Gothic UI",sans-serif';
/** the shooter stands at LINE and fires towards -x; the wall with the weapons is at his right, a little behind */
const LINE = 26, STAND = [27.6, -30.4], WALL = -33.94;
/** weapons on the board, column by column from the firing line, top to bottom: the tall ones where their neighbours leave room */
const RACK = [[.50, ['pistol', 'm19', 'colt', 'luger', 'nambu', 'sawn']], [.96, ['rifle', 'akm', 'type100', 'stg44', 'mp40', 'mp5']], [1.04, ['m249', 'ppsh', 'thompson', 'rpg7', 'm79', 'faust']], [1.22, ['kar98k', 'garand', 'type99', 'm870', 'svd', 'juteki']], [1.42, ['type99mg', 'mg42', 'pkm', 'bar', 'sniper', 'type11']]];
const LEFT = 28.36, ROWS = [2.05, 1.75, 1.45, 1.15, .85, .55], FACE = WALL + .17, WIDE = RACK.reduce((n, c) => n + c[0], 0);
const canvas = (w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f?.(c.getContext('2d'), w, h); return c; }, picture = c => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };

/** beams and planks: the picture of the wood runs along the longest side, in metres */
function plank(w, h, d, x, y, z, ry = 0, off = 0) {
  const g = new THREE.BoxGeometry(w, h, d), p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv, S = [w, h, d], long = S.indexOf(Math.max(...S)); for (let i = 0; i < p.count; i++) { const N = [n.getX(i), n.getY(i), n.getZ(i)].map(Math.abs), k = N.indexOf(1), a = [0, 1, 2].filter(q => q !== k), l = a.includes(long) ? long : a[0], s = a.find(q => q !== l), P = [p.getX(i), p.getY(i), p.getZ(i)]; u.setXY(i, P[l] * .55 + off * .61, P[s] * .55 + off * .37); } return g.rotateY(ry).translate(x, y, z);
}

// ---------------------------------------------------------------- paper that keeps its holes
const SHEET = [.50, .80], PX = 760, RINGS = [[.035, 10], [.070, 9], [.110, 8], [.155, 7]], HEART = .37, HEAD = [.665, .078, .098];
const inside = (x, y) => { const a = Math.abs(x); return (x / HEAD[1]) ** 2 + ((y - HEAD[0]) / HEAD[2]) ** 2 < 1 ? 'head' : y > .025 && y < .60 && a < (y > .50 ? .205 - (y - .50) ** 1.6 * 5.4 : .205 - (.50 - y) * .06) ? 'torso' : null; };
const points = (x, y, part) => part === 'head' ? ((x / .045) ** 2 + ((y - HEAD[0]) / .060) ** 2 < 1 ? 10 : 9) : part ? RINGS.find(([r]) => Math.hypot(x, y - HEART) < r)?.[1] ?? 6 : 0;
let blank;
function print() {
  return blank ??= canvas(SHEET[0] * PX, SHEET[1] * PX, (x, W, H) => {
    x.fillStyle = '#d9d3c2'; x.fillRect(0, 0, W, H); const d = x.getImageData(0, 0, W, H), Y = y => H - y * PX; for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const k = (j * W + i) * 4, n = Math.random() * 9 - 4, b = inside((i - W / 2) / PX, (H - j) / PX); for (let c = 0; c < 3; c++) d.data[k + c] = (b ? [38, 40, 42][c] : d.data[k + c]) + n; } x.putImageData(d, 0, 0);
    x.strokeStyle = 'rgba(226,222,208,.85)'; x.fillStyle = 'rgba(226,222,208,.9)'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineWidth = 1.6; for (const [r, n] of RINGS) { x.beginPath(); x.arc(W / 2, Y(HEART), r * PX, 0, 7); x.stroke(); x.font = `600 13px ${FONT}`; if (n < 10) for (const s of [-1, 1]) { x.fillText(n, W / 2 + s * (r - .017) * PX, Y(HEART)); x.fillText(n, W / 2, Y(HEART) + s * (r - .017) * PX); } } x.fillText('×', W / 2, Y(HEART));
    x.beginPath(); x.ellipse(W / 2, Y(HEAD[0]), .045 * PX, .060 * PX, 0, 0, 7); x.stroke(); x.strokeStyle = 'rgba(60,55,45,.5)'; x.strokeRect(9, 9, W - 18, H - 18);
  });
}
class Paper {
  thin = true; up = true;
  constructor(m, x, z, dist, wood) {
    this.m = m; this.g = m.g; this.dist = dist; this.pos = V(x, 0, z); this.holes = []; this.c = canvas(...SHEET.map(v => v * PX)); this.x = this.c.getContext('2d'); this.t = m.pic(this.c); this.amb = ambUniform(); m.g.level.sampleAmb(V(x, 1.3, z), this.amb.value); const mat = o => patchDyn(new THREE.MeshStandardMaterial(o), { amb: this.amb }), card = mat({ color: 0x8d6f49, roughness: .95 }); this.o = new THREE.Group(); this.o.position.copy(this.pos); this.o.rotation.y = PI / 2;
    this.low = .90; const s = new THREE.Mesh(new THREE.BoxGeometry(...SHEET, .007), [card, card, card, card, mat({ map: this.t, roughness: .93 }), card]); s.position.set(0, this.low + SHEET[1] / 2, .024); this.sheet = s; const f = new THREE.Mesh(mergeGeometries([plank(.045, 1.78, .035, -.20, .89, 0, 0, dist), plank(.045, 1.78, .035, .20, .89, 0, 0, dist + 1), plank(.45, .045, .03, 0, .62, -.03, 0, 3), plank(.05, .05, .62, -.20, .025, 0, 0, 2), plank(.05, .05, .62, .20, .025, 0, 0, 5)]), wood(this.amb)); this.o.add(s, f); s.castShadow = f.castShadow = s.receiveShadow = f.receiveShadow = true; m.add(this.o); this.o.updateMatrixWorld(true); this.inv = this.o.matrixWorld.clone().invert(); this.wipe();
  }
  wipe() { this.holes = []; this.gun = ''; this.x.drawImage(print(), 0, 0); this.t.needsUpdate = true; }
  hitTest(o, d, max) { const a = t1.copy(o).applyMatrix4(this.inv), b = t2.copy(d).transformDirection(this.inv); if (Math.abs(b.z) < 1e-4) return null; const t = (.028 - a.z) / b.z; if (t < 0 || t > max) return null; const x = a.x + b.x * t, y = a.y + b.y * t - this.low; if (Math.abs(x) > SHEET[0] / 2 || y < 0 || y > SHEET[1]) return null; return { t, part: inside(x, y) || 'miss' }; }
  hit(p, d, g, b) {
    if (b.dmg >= 900) { for (let i = 0; i < 22; i++) this.pierce(rnd(-.24, .24), rnd(.02, .78), rnd(.003, .012)); this.t.needsUpdate = true; return; } // splinters of a blast: holes, but no score
    const q = p.clone().applyMatrix4(this.inv), x = q.x, y = q.y - this.low, part = inside(x, y), gun = this.m.gunKey(); if (this.gun !== gun || this.holes.length > 120) { this.wipe(); this.gun = gun; } this.holes.push({ x, y, part, n: points(x, y, part) }); this.pierce(x, y, .0042); this.t.needsUpdate = true; g.audio.play('wood*', { pos: p, ref: 2.5, gain: .28, rate: 1.7 }); this.m.scored(this, b, part);
  }
  pierce(x, y, r) { const c = this.x, X = this.c.width / 2 + x * PX, Y = this.c.height - y * PX, R = r * PX; c.fillStyle = 'rgba(196,186,162,.95)'; c.beginPath(); for (let i = 0; i < 9; i++) { const a = i * .7, k = R * rnd(1.25, 1.9); c.lineTo(X + Math.cos(a) * k, Y + Math.sin(a) * k); } c.fill(); c.fillStyle = '#0b0a09'; c.beginPath(); c.arc(X, Y, R, 0, 7); c.fill(); }
  /** widest distance between two holes in centimetres */
  get group() { let s = 0; const H = this.holes; for (let i = 0; i < H.length; i++) for (let j = 0; j < i; j++) s = Math.max(s, Math.hypot(H[i].x - H[j].x, H[i].y - H[j].y)); return s * 100; }
  get mean() { return this.holes.reduce((s, h) => s + h.n, 0) / (this.holes.length || 1); }
}

// ---------------------------------------------------------------- bottles and cans
const LABELS = [0xa3261c, 0x24548f, 0xc9b13a, 0x2c6b3b];
class Toy {
  up = true;
  constructor(m, p, i, glass) {
    this.g = m.g; this.home = p.clone(); this.pos = p.clone(); this.glass = glass; this.h = glass ? .235 : .118; this.r = glass ? .034 : .033; this.v = V(); this.w = V(); this.t = -1; const mat = o => patchDyn(new THREE.MeshStandardMaterial(o), { amb: m.shelfAmb }), L = pts => new THREE.LatheGeometry(pts.map(q => new THREE.Vector2(...q)), 20), o = this.o = new THREE.Group();
    if (glass) o.add(new THREE.Mesh(L([[0, .004], [.030, 0], [.034, .006], [.034, .135], [.029, .160], [.014, .185], [.0125, .225], [.0145, .228], [.0145, .235], [.010, .235]]), mat({ color: i % 2 ? 0x2a4a1c : 0x4a2a10, roughness: .08, transparent: true, opacity: .80 })), new THREE.Mesh(new THREE.CylinderGeometry(.0346, .0346, .062, 20, 1, true).translate(0, .078, 0), mat({ color: 0xcfc6ac, roughness: .8 })));
    else o.add(new THREE.Mesh(L([[0, .004], [.024, 0], [.033, .009], [.033, .108], [.0265, .117], [.0255, .113], [0, .112]]), mat({ color: 0xa8a8a4, roughness: .35, metalness: .8 })), new THREE.Mesh(new THREE.CylinderGeometry(.0333, .0333, .094, 20, 1, true).translate(0, .058, 0), mat({ color: LABELS[i % 4], roughness: .45, metalness: .3 })));
    o.children.forEach(q => { q.castShadow = true; }); o.position.copy(p); m.add(o);
  }
  hitTest(o, d, max) { const a = t1.set(0, this.r, 0).applyQuaternion(this.o.quaternion).add(this.o.position), b = t2.set(0, this.h - this.r, 0).applyQuaternion(this.o.quaternion).add(this.o.position), t = this.up ? segCapsule(o, d, max, a, b, this.r) : null; return t === null ? null : { t, part: 'toy' }; }
  hit(p, d, g, b) { if (b?.mine && !b.vol?.n) { if (b.vol) b.vol.n = 1; g.stats.hits++; g.hud.hit(true); g.vr.hit?.(true); } this.kick(d, 1, p); }
  kick(d, k, p = this.pos) {
    this.t = 6; if (this.glass) { if (!this.up) return; this.up = false; this.o.visible = false; const c = this.o.children[0].material.color; this.g.fx.chip(p, d, 26, [c.r * 1.6, c.g * 1.6, c.b * 1.6], .016, 1.1); this.g.fx.chip(p, d, 10, [.5, .52, .5], .007, 1.5); this.g.audio.play('glass', { pos: p, ref: 5, gain: .9, vary: .14 }); return; }
    this.v.copy(d).multiplyScalar(rnd(2.5, 5) * k).add(V(rnd(-.7, .7), rnd(1.6, 3.6), rnd(-.7, .7))); this.w.set(rnd(-16, 16), rnd(-9, 9), rnd(-16, 16)); this.g.audio.play('metal*', { pos: p, ref: 4, gain: .7, rate: 1.7 });
  }
  update(dt) {
    if (this.t < 0) return; if ((this.t -= dt) < 0) { this.up = this.o.visible = true; this.pos.copy(this.home); this.o.position.copy(this.home); this.o.quaternion.identity(); this.v.set(0, 0, 0); this.w.set(0, 0, 0); return; } if (this.glass) return;
    const l = this.v.length(); if (l > .05) { const h = this.g.level.ray(this.pos, t1.copy(this.v).divideScalar(l), l * dt + .04); if (h) { const n = this.v.dot(h.normal); if (n < 0) this.v.addScaledVector(h.normal, -1.35 * n).multiplyScalar(.6); this.w.multiplyScalar(.6); if (n < -1) this.g.audio.play('metal*', { pos: this.pos, ref: 2, gain: .25, rate: 2.2 }); } } this.v.y -= 9.81 * dt; this.pos.addScaledVector(this.v, dt); if (this.pos.y < .034) { this.pos.y = .034; if (this.v.y < 0) this.v.y *= -.32; const f = Math.exp(-dt * 3); this.v.x *= f; this.v.z *= f; this.w.multiplyScalar(f); }
    const s = this.w.length(); if (s > .01) this.o.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(t1.copy(this.w).divideScalar(s), s * dt)); this.o.position.copy(this.pos);
  }
}
/** a breaking bottle: a crack, then splinters that ring at many pitches */
function glass(A) {
  const c = A.ctx; if (!c || A.own?.glass) return; const R = c.sampleRate, n = R * .75 | 0, b = c.createBuffer(1, n, R), d = b.getChannelData(0); let hp = 0, l = 0; for (let i = 0; i < n; i++) { const t = i / R, w = Math.random() * 2 - 1; hp = w - l; l = w; d[i] = hp * (.42 * Math.exp(-t * 60) + .06 * Math.exp(-t * 11)); }
  for (let k = 0; k < 46; k++) { const t0 = k < 9 ? Math.random() * .012 : .02 + Math.random() ** 1.7 * .42, f = 2300 + Math.random() ** 1.4 * 7800, a = (k < 9 ? .13 : .075) * (.4 + Math.random()), q = 18 + Math.random() * 55, s = t0 * R | 0; for (let i = 0; i < n - s; i++) { const t = i / R, e = Math.exp(-t * q); if (e < .002) break; d[s + i] += Math.sin(6.2832 * f * t) * a * e; } } for (let i = n - 800; i < n; i++) d[i] *= (n - i) / 800; (A.own ??= {}).glass = b;
}

// ---------------------------------------------------------------- the mode
export class Tryout extends Mode {
  endless = true; get aid() { return false; } get gas() { return false; }
  begin() {
    const g = this.g, L = g.level, P = g.player; this.posts = []; this.pics = []; this.rack = new THREE.Group(); g.gfx.scene.add(this.rack); this.last = null; this.hot = null; this.warm = 0; glass(g.audio); const w = L.mats.wood; this.wood = amb => patchDyn(new THREE.MeshStandardMaterial({ map: w.map, normalMap: w.normalMap, roughnessMap: w.roughnessMap, roughness: 1, color: 0xb3b0aa }), { amb });
    P.pos.set(STAND[0], 0, STAND[1]); P.vel.set(0, 0, 0); P.yaw = PI / 2; P.pitch = 0; P.head.copy(P.pos).setY(1.66); P.safe = Infinity; if (g.vr.on) { g.vr.turned(); g.vr.turn(PI / 2); }
    this.board(); this.furniture(); this.lane(); g.ball.targets = [...this.papers, ...this.steel, ...this.toys]; this.say('試し撃ち場', '弾も時間も無制限。壁の銃はどれでも手に取れます', 5);
  }
  pic(c) { const t = picture(c); this.pics.push(t); return t; }
  still(list, amb, mat = this.wood(amb)) { const m = new THREE.Mesh(mergeGeometries(list), mat); m.castShadow = m.receiveShadow = true; return this.add(m); }
  amb(x, y, z) { const a = ambUniform(); this.g.level.sampleAmb(V(x, y, z), a.value); return a; }
  post(x, z, r, h) { const q = { x, z, r, h }; this.posts.push(q); this.g.level.posts.push(q); }

  /** the wall of weapons, with the parts the player has chosen */
  board() {
    const g = this.g, A = g.arms, mid = LEFT + WIDE / 2, amb = this.gunAmb = this.amb(mid, 1.4, WALL + .6), l = []; for (let i = 0; i < 9; i++) l.push(plank(WIDE + .12, .205, .022, mid, .50 + i * .21, FACE - .011, 0, i * 1.7)); for (const x of [LEFT + .1, mid, LEFT + WIDE - .1]) l.push(plank(.07, 2.05, .07, x, 1.2, FACE - .06, 0, x)); this.slots = []; const pegs = []; let x = LEFT;
    const tags = canvas(1024, 1024 * 1.9 / WIDE | 0), T = tags.getContext('2d'), k = 1024 / WIDE; T.textAlign = 'center'; T.textBaseline = 'middle'; T.font = `700 ${.039 * k}px ${FONT}`;
    for (const [w, keys] of RACK) {
      keys.forEach((key, i) => { const d = resolve(DEFS[key], key, clean(g.set.loadout)[key]), b = new Build(key, A.geo, A.gunMat, amb, false); b.g.rotation.y = PI / 2; this.slots.push({ k: key, b, x: x + w / 2, y: ROWS[i], out: 0 }); this.rack.add(b.g); const r = d.long ? .20 : .035; for (const s of [-r, r]) pegs.push(new THREE.CylinderGeometry(.006, .006, .10, 8).rotateX(PI / 2).translate(x + w / 2 + s, ROWS[i] - .030, FACE + .05));
        const tw = T.measureText(DEFS[key].short).width + .03 * k, cx = d.long ? (x - LEFT + .06) * k + tw / 2 : (x + w / 2 - LEFT) * k, cy = tags.height - (ROWS[i] - (d.long ? .115 : .165) - .20) * k; /* under the barrel, where no magazine hangs */ T.fillStyle = '#d8d0ba'; T.fillRect(cx - tw / 2, cy - .028 * k, tw, .056 * k); T.fillStyle = '#1d1b17'; T.fillText(DEFS[key].short, cx, cy); }); x += w; }
    const back = this.wood(amb); back.color.setRGB(1.45, 1.52, 1.60); this.still(l, amb, back); this.still(pegs, amb, patchDyn(new THREE.MeshStandardMaterial({ color: 0x3b3a37, roughness: .5, metalness: .8 }), { amb }));
    const tag = this.add(new THREE.Mesh(new THREE.PlaneGeometry(WIDE, tags.height / k), patchDyn(new THREE.MeshStandardMaterial({ map: this.pic(tags), roughness: .85, alphaTest: .5 }), { amb }))); tag.position.set(mid, .20 + tags.height / k / 2, FACE + .002); tag.receiveShadow = true;
    // shadows of the hanging weapons come from a few plain boxes: the weapons themselves are far too fine for that
    this.ghost = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }); this.hang(); for (let q = LEFT; q <= LEFT + WIDE + .1; q += .4) this.post(q, FACE - .02, .30, 2.3);
  }
  /** fits the parts, and leaves the places of the carried weapons empty */
  hang() {
    const g = this.g, lo = clean(g.set.loadout); this.key = JSON.stringify(g.set.loadout); for (const s of this.slots) {
      const key = JSON.stringify(lo[s.k]); if (s.key !== key) { s.key = key; const d = s.d = resolve(DEFS[s.k], s.k, lo[s.k]); s.b.fit(d); const B = new THREE.Box3(); for (const m of Object.values(s.b.m)) { m.frustumCulled = true; if (!m.visible) continue; m.geometry.computeBoundingBox(); B.union(m.geometry.boundingBox.clone().translate(m.position)); } s.lo = B.min.clone(); s.hi = B.max.clone(); s.mid = (B.min.z + B.max.z) / 2; s.deep = FACE + .012 + Math.max(.02, B.max.x);
        s.shade?.geometry.dispose(); s.shade?.removeFromParent(); const bar = d.bore, z0 = B.min.z, z1 = B.max.z, L = z1 - z0, box = (h, a, b, y) => new THREE.BoxGeometry(.03, h, b - a).translate(0, y, (a + b) / 2); s.shade = new THREE.Mesh(mergeGeometries([box(.022, z0, z0 + L * .45, bar.y), box(d.long ? .06 : .035, z0 + L * .3, z0 + L * .72, bar.y - .01), box(d.long ? .075 : .04, z0 + L * .72, z1, bar.y - .045), new THREE.BoxGeometry(.025, .09, .035).translate(0, B.min.y + .055, d.R.p.z)]), this.ghost); s.shade.castShadow = true; s.b.g.add(s.shade); }
      s.free = s.k !== lo.pri && s.k !== lo.sec; s.b.g.visible = s.free; }
  }
  /** the player takes a weapon from the wall, and the one he had goes back to its place */
  take(k) {
    const g = this.g, A = g.arms; if (!g.vr.on && (A.sw >= 0 || A.nade >= 0)) return; const L = clean(g.set.loadout), w = A.w[k]; L[PRI.includes(k) ? 'pri' : 'sec'] = k; g.set.loadout = L; g.save(); A.setLoadout(L); A.cur.g.visible = false; A.cur = w; w.reset(); w.g.visible = true; A.restoreMag(); g.arm0(); if (g.vr.on) { g.vr.two = false; g.vr.autoT = -1; g.vr.hands.reset(); } else A.sw = .5;
    g.audio.play('cloth*', { gain: .8 }); g.audio.play('sel', { gain: .6, rate: .8 }); this.hang(); this.hot = null; g.hud.pop(DEFS[k].name, DEFS[k].note);
  }

  furniture() {
    const amb = this.amb(LINE, 1, -29), l = [], X = LINE + .15, Z = -28.0; for (let i = 0; i < 4; i++) l.push(plank(.17, .035, 1.7, X - .27 + i * .18, .86, Z, 0, i)); for (const [a, b] of [[-.27, -.75], [.27, -.75], [-.27, .75], [.27, .75]]) l.push(plank(.07, .845, .07, X + a, .4225, Z + b, 0, a + b)); for (const b of [-.75, .75]) l.push(plank(.50, .09, .03, X, .78, Z + b)); for (const [a, b] of [[-32.0, 2.6], [-29.75, 1.7]]) l.push(plank(.20, .11, b, LINE - .15, .055, a, 0, b)); this.still(l, amb); for (const d of [-.6, 0, .6]) this.post(X, Z + d, .38, 1);
    // spare magazines and grenades on the table
    const A = this.g.arms, set = {}; const lay = (n, x, z, ry, y = .884) => { const q = A.geo[n], m = this.add(new THREE.Mesh(q.clone(), set[q.userData.set] ??= A.gunMat(amb, false, q.userData.set))); q.computeBoundingBox(); const b = q.boundingBox, c = b.getCenter(V()); m.geometry.translate(-c.x, -c.y, -c.z).rotateZ(PI / 2).rotateY(ry); m.position.set(x, y + (b.max.x - b.min.x) / 2, z); m.castShadow = m.receiveShadow = true; }; lay('mag', X + .05, Z - .45, .3); lay('mag', X - .12, Z - .50, .5); lay('a_mag', X + .02, Z - .15, -.4); for (let i = 0; i < 3; i++) lay('grenade', X - .1 + (i % 2) * .09, Z + .30 + i * .10, i);
    // the screen that shows what the paper looks like from close by
    const c = this.sc = canvas(720, 520), o = this.screen = new THREE.Group(), dark = patchDyn(new THREE.MeshStandardMaterial({ color: 0x17191a, roughness: .5, metalness: .2 }), { amb }), B = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z); this.st = this.pic(c); const body = new THREE.Mesh(mergeGeometries([B(.70, .52, .035, 0, 1.27, 0), B(.05, 1.0, .04, 0, .52, -.02), B(.42, .03, .34, 0, .015, -.02)]), dark); body.castShadow = true; this.face = new THREE.Mesh(new THREE.PlaneGeometry(.665, .665 * 520 / 720), new THREE.MeshBasicMaterial({ map: this.st, toneMapped: false })); this.face.position.set(0, 1.27, .0185); o.add(body, this.face); o.position.set(LINE - .35, 0, -29.45); o.rotation.y = Math.atan2(STAND[0] - o.position.x, STAND[1] - o.position.z) + .06; this.add(o); this.post(o.position.x, o.position.z, .22, 1.5); this.draw();
  }
  lane() {
    const g = this.g, wood = this.wood; this.papers = [[16, -32.2, 10], [1, -30.6, 25], [-24, -31.7, 50]].map(q => new Paper(this, ...q, wood)); const geo = { plate: plateGeometry() }; this.steel = [[11, -28.3], [6, -31], [-9, -32.7], [-19, -29.2], [-31, -29.9]].map(([x, z], i) => { const t = new Target(g, V(x, 0, z), PI / 2, geo); t.up = true; t.a = 0; t.wait = 0; t.moves = i === 1; t.face.color.setHex(i === 1 ? 0xb8451c : 0xc9c3b4); this.things.push(t.g); t.anim(0); return t; });
    const rail = this.amb(6, .3, -31); this.still([[-.06, 0], [.10, 0]].map(([x]) => new THREE.BoxGeometry(.035, .03, 5.3).translate(6 + x, .015, -30.7)), rail, patchDyn(new THREE.MeshStandardMaterial({ color: 0x3a3632, roughness: .7, metalness: .6 }), { amb: rail }));
    // a shelf with things that break
    const a = this.shelfAmb = this.amb(18.5, 1.2, -28), l = [plank(.24, .035, 2.1, 18.5, .9325, -28.0)]; for (const z of [-28.85, -27.15]) l.push(plank(.06, .915, .06, 18.42, .4575, z), plank(.06, .915, .06, 18.58, .4575, z, 0, 2), plank(.34, .05, .05, 18.5, .45, z, 0, 3)); this.still(l, a); this.toys = Array.from({ length: 8 }, (_, i) => new Toy(this, V(18.5 + (i % 3 - 1) * .03, .95, -28.9 + i * .257), i, i % 2 === 1)); this.barrel();
    for (const [x, n, z] of [[16.6, 10, -33.3], [1.5, 25, -33.2], [-23.5, 50, -33.2]]) { const amb = this.amb(x, 1.8, z + .3), s = this.add(new THREE.Mesh(new THREE.PlaneGeometry(.80, .50), patchDyn(new THREE.MeshStandardMaterial({ roughness: .7, map: this.pic(canvas(320, 200, (c, W, H) => { c.fillStyle = '#d9d2bd'; c.fillRect(0, 0, W, H); c.strokeStyle = '#23211d'; c.lineWidth = 9; c.strokeRect(12, 12, W - 24, H - 24); c.fillStyle = '#23211d'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `800 124px ${FONT}`; c.fillText(n + 'm', W / 2, H / 2 + 6, W - 50); })) }), { amb }))); s.position.set(x + .026, 1.95, z); s.rotation.y = PI / 2; this.still([plank(.05, 2.2, .05, x - .012, 1.1, z), plank(.02, .52, .82, x + .013, 1.95, z)], amb); }
  }
  barrel() { this.gasT = 9; this.g.gas.put(-14, -28.9); }

  // ---------------------------------------------------------------- what the player sees of it
  gunKey() { const g = this.g, w = g.arms.cur; return w.k + JSON.stringify(g.arms.lo[w.k]); }
  /** how much a hit would take from a man, and how many of them he survives */
  power(b, head) { const n = b.dmg * b.e * (head ? 3.6 : 1); return { n: Math.round(n), k: Math.ceil(DIFF[this.g.set.diff].hp / n - .001) }; }
  scored(p, b, part) { const g = this.g, h = p.holes.at(-1); if (part) { if (!b.vol || !b.vol.n++) { g.stats.hits++; if (part === 'head') g.stats.heads++; } g.hud.hit(false, part === 'head'); g.vr.hit?.(false); } this.last = { p, h, name: `${p.dist}m　${part === 'head' ? '頭部 ' : ''}${h.n}点`, power: this.power(b, part === 'head'), pellets: !!b.vol }; this.stale = true; }
  plate(t, b) { const g = this.g, head = b.p.y > 1.32, d = Math.round(Math.hypot(b.p.x - g.player.pos.x, b.p.z - g.player.pos.z)); t.wait = 1.5; g.stats.hits++; if (head) g.stats.heads++; g.hud.hit(true, head); g.vr.hit?.(true); const q = this.power(b, head); g.hud.feed(b.dmg >= 900 ? `鋼板 ${d}m　爆風` : `鋼板 ${d}m${head ? ' 頭部' : ''}　威力${q.n}`); }
  /** grenades, rockets and the gas cylinder throw everything about */
  jolt(p) { const L = this.g.level; for (const t of this.steel) if (t.up && t.pos.distanceTo(p) < 6.5 && !L.blocked(t1.copy(p).setY(p.y + .4), t2.copy(t.pos).setY(1))) { t.up = false; t.v = 4; t.wait = 1.8; this.g.audio.play('steel', { pos: t.pos, ref: 8 }); } for (const o of this.toys) if (o.pos.distanceTo(p) < 5) o.kick(V().subVectors(o.pos, p).setY(.4).normalize(), 1.6); }
  draw() {
    const x = this.sc.getContext('2d'), W = 720, H = 520, l = this.last, T = (t, X, Y, s, c = '#e9ece4', w = 700) => { x.fillStyle = c; x.font = `${w} ${s}px ${FONT}`; x.fillText(t, X, Y, W - X - 20); }; x.textAlign = 'left'; x.textBaseline = 'alphabetic'; x.fillStyle = '#0d1110'; x.fillRect(0, 0, W, H); this.st.needsUpdate = true;
    const p = l?.p, hh = 480, ww = hh * SHEET[0] / SHEET[1], k = hh / SHEET[1]; x.drawImage(p ? p.c : print(), 20, 20, ww, hh); if (!p) { T('着弾モニター', 345, 92, 42); T('紙の的を撃つと、', 345, 170, 29, '#b9c2b4', 500); T('当たった所が映ります', 345, 212, 29, '#b9c2b4', 500); T('10m・25m・50m', 345, 284, 29, '#ffbf66', 600); T('銃を替えると', 345, 420, 25, '#8f9a8b', 500); T('新しい紙になります', 345, 456, 25, '#8f9a8b', 500); return; }
    for (const h of p.holes) { const X = 20 + ww / 2 + h.x * k, Y = 20 + hh - h.y * k, now = h === l.h; x.fillStyle = now ? '#ff4a2e' : '#ffb04a'; x.beginPath(); x.arc(X, Y, now ? 6.5 : 4.5, 0, 7); x.fill(); if (now) { x.strokeStyle = '#ff4a2e'; x.lineWidth = 3; x.beginPath(); x.arc(X, Y, 15, 0, 7); x.stroke(); } }
    const s = this.g.arms.cur.d, n = p.holes.length, row = (a, b, Y) => { T(a, 345, Y, 25, '#8f9a8b', 500); T(b, 480, Y, 31); }; T(DEFS[this.g.arms.cur.k].short, 345, 62, 34, '#b9c2b4', 600); T(`${p.dist}m`, 345, 142, 62, '#ffbf66', 800); T(`${l.h.n}点`, 510, 142, 62, '#ff7a5c', 800); row('弾痕', String(n), 212); row('平均', `${p.mean.toFixed(1)}点`, 262); row('集弾', n > 1 ? `${p.group.toFixed(1)}cm` : '―', 312); row(l.pellets ? '1粒の威力' : '威力', l.h.part ? String(l.power.n) : '―', 382); T(l.h.part ? l.power.k === 1 ? '敵を1発で倒せる当たり' : `敵を倒すまで${l.power.k}${l.pellets ? '粒' : '発'}` : '人型の外', 345, 432, 28, '#e9ece4', 600); T(this.g.vr.on ? '画面を握ると新しい紙' : '画面を見て F で新しい紙', 345, 492, 22, '#8f9a8b', 500);
  }
  renew() { for (const p of this.papers) p.wipe(); this.last = null; this.draw(); this.g.audio.play('cloth*', { gain: .6, rate: 1.4 }); this.g.hud.feed('新しい紙に替えました'); }

  /** which weapon the point p (on or near the board) belongs to; r: how far from it counts */
  slotAt(p, r) { let best = null, s = 1; for (const q of this.slots) { if (!q.free) continue; const dx = Math.max(0, q.lo.z - r - (p.x - q.x + q.mid), (p.x - q.x + q.mid) - q.hi.z - r), dy = Math.abs(p.y - q.y + (q.d.long ? .05 : .055)) / .165; if (!dx && dy < s) { s = dy; best = q; } } return best; }
  /** what the hand or the eye is on */
  look() {
    const g = this.g, F = this.face.getWorldPosition(t2); this.hand = null; if (g.vr.on) { let n = null; for (const s of ['left', 'right']) { const h = g.vr.h[s]; if (!h.ok) continue; const p = h.grip.p, near = p.distanceTo(F) < .36 ? 'screen' : Math.abs(p.z - FACE - .08) < .19 ? this.slotAt(p, .06) : null; if (near) { n = near; this.hand = s; if (g.vr.down(s, 1)) { this.hot = n; this.use(); return null; } } } return n; }
    const o = g.player.head, d = g.camDir(V()); if (g.arms.ads > .5) return null; const f = V().subVectors(F, o), l = f.length(); if (l < 2.6 && f.divideScalar(l).dot(d) > Math.cos(Math.atan(.30 / l))) return 'screen'; if (d.z > -.15) return null; const k = (FACE + .08 - o.z) / d.z; return k > 0 && k < 3.4 ? this.slotAt(V().copy(o).addScaledVector(d, k), .02) : null;
  }
  /** the key for lamps, or the grip of a hand: true if there was something to take */
  use() { const q = this.hot; if (!q) return false; if (this.hand) this.g.vr.pulse(this.hand, .6, 45); if (q === 'screen') this.renew(); else this.take(q.k); return true; }
  update(dt) {
    const g = this.g, A = g.arms; if (this.key !== JSON.stringify(g.set.loadout)) this.hang(); for (const w of Object.values(A.w)) w.reserve = Math.max(w.reserve, w.d.reserve); A.nades = 3; const was = this.hot; this.hot = this.look(); if (this.hot && this.hot !== was && this.hand) g.vr.pulse(this.hand, .2, 14);
    if (this.warm <= this.slots.length) this.slots.forEach((s, i) => { for (const m of Object.values(s.b.m)) m.frustumCulled = i !== this.warm; }), this.warm++; /* one weapon after the other goes to the graphics card before the wall is first looked at */
    const e = 1 - Math.exp(-dt * 14), P = g.player.head, near = P.x > 12; for (const s of this.slots) { s.out += ((s === this.hot ? 1 : 0) - s.out) * e; s.b.g.visible = s.free && near; s.b.g.position.set(s.x - s.mid, s.y, s.deep + s.out * .055); }
    for (const t of this.steel) { if (t.moves) { t.pos.z = -30.7 - 2.1 * Math.sin(this.t * .55); t.g.position.z = t.pos.z; } if (!t.up && (t.wait -= dt) < 0) { t.up = true; t.v = 0; } t.anim(dt); } for (const o of this.toys) o.update(dt); if (!g.gas.list.length && (this.gasT -= dt) < 0) this.barrel(); if (this.stale) { this.stale = false; this.draw(); }
    this.face.material.color.setScalar(g.vr.on ? .9 : .52);
  }
  hint() { const q = this.hot, k = this.g.input.touch ? '「ライト」' : 'F'; return !q ? '' : q === 'screen' ? `${k} で新しい紙に替える` : `${k} で ${DEFS[q.k].name} を手に取る`; }
  status() { const q = this.hot, l = this.last; if (this.g.vr.on && q) return q === 'screen' ? ['着弾モニター', '握ると新しい紙'] : [DEFS[q.k].short, '握って手に取る']; return l ? [l.name, `弾痕 ${l.p.holes.length}　平均 ${l.p.mean.toFixed(1)}点${l.p.holes.length > 1 ? `　集弾 ${l.p.group.toFixed(1)}cm` : ''}`] : ['試し撃ち場', '弾も時間も無制限']; }
  end() { const g = this.g, P = g.yard.posts; g.ball.targets = []; for (const q of this.posts || []) { const i = P.indexOf(q); if (i >= 0) P.splice(i, 1); } for (const t of this.pics || []) t.dispose(); this.rack?.removeFromParent(); }
}
