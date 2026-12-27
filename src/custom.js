// Weapon customisation: a turntable in the real scene plus the part list. Shared by the flat menu and the VR panel.
import * as THREE from 'three';
import { ambUniform, G } from './gfx.js';
import { Build, DEFS } from './weapons.js';
import { SLOTS, STANDARD, PRI, SEC, clean, pick, resolve, stats } from './loadout.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), $ = s => document.querySelector(s), { clamp } = THREE.MathUtils, el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x !== undefined) e.textContent = x; return e; };
const VIEW = { // pivot on the weapon (gun space) and distance for each group of parts
  rifle: { all: [0, .0, -.075, 1.22], optic: [0, .055, -.03, .62], muzzle: [0, 0, -.48, .66], grip: [0, -.03, -.24, .62], mag: [0, -.09, -.08, .74], rail: [0, .02, -.29, .60], stock: [0, -.02, .20, .72], finish: [0, .0, -.075, 1.12] },
  akm: { all: [0, -.05, -.1, 1.22], optic: [0, .03, -.05, .70], mag: [0, -.10, -.09, .84], finish: [0, -.04, -.1, 1.22] },
  mp5: { all: [0, -.04, -.0, 1.1], optic: [0, .03, -.05, .64], muzzle: [0, 0, -.32, .74], mag: [0, -.10, -.09, .78], finish: [0, -.04, 0, 1.05] },
  m870: { all: [0, -.03, -.15, 1.22], shell: [0, -.02, -.08, .74], choke: [0, 0, -.58, .72], finish: [0, -.03, -.15, 1.22] },
  svd: { all: [0, -.02, -.25, 1.3], optic: [0, .04, -.05, .72], finish: [0, -.02, -.25, 1.3] },
  m249: { all: [0, -.05, -.18, 1.24], mag: [-.03, -.08, -.10, .90], bipod: [0, -.10, -.42, 1.0], finish: [0, -.05, -.18, 1.24] },
  pkm: { all: [0, -.05, -.22, 1.34], mag: [.02, -.09, -.12, .92], bipod: [0, -.10, -.42, 1.05], finish: [0, -.05, .06, 1.05] },
  m79: { all: [0, -.05, -.03, .96], shell: [0, -.01, -.10, .74], range: [0, .02, -.20, .62], finish: [0, -.05, -.02, .94] },
  mg42: { all: [0, -.04, -.24, 1.34], bipod: [0, -.10, -.56, 1.05], finish: [0, -.03, .10, 1.0] },
  stg44: { all: [0, -.05, -.12, 1.22], finish: [0, -.05, .02, 1.05] },
  ppsh: { all: [0, -.05, -.06, 1.12], mag: [0, -.10, -.09, .80], finish: [0, -.05, .06, 1.0] },
  bar: { all: [0, -.03, -.22, 1.34], bipod: [0, -.08, -.62, 1.05], finish: [0, -.03, -.05, 1.12] },
  luger: { all: [0, -.045, -.02, .56], finish: [0, -.05, .02, .50] },
  juteki: { all: [0, -.02, -.02, 1.15], finish: [0, -.02, -.02, 1.15] },
  type11: { all: [0, -.02, -.15, 1.34], bipod: [0, -.10, -.55, 1.05], finish: [0, -.03, .10, 1.0] },
  faust: { all: [0, 0, -.03, 1.3], model: [0, .03, -.10, 1.0], hole: [0, .08, -.10, .50], finish: [0, 0, -.03, 1.3] },
  rpg7: { all: [0, -.02, 0, 1.3], finish: [0, -.03, 0, 1.3] },
  m19: { all: [0, -.045, -.02, .56], finish: [0, -.05, .02, .50] },
  sawn: { all: [0, -.045, -.10, .72], shell: [0, -.01, -.03, .56], finish: [0, -.05, -.06, .70] },
  garand: { all: [0, 0, -.2, 1.22], muzzle: [0, 0, -.70, .66], sling: [0, -.05, -.05, 1.2], finish: [0, 0, -.2, 1.22] },
  sniper: { all: [0, 0, -.3, 1.45], optic: [0, .05, -.06, .70], muzzle: [0, 0, -.88, .80], bipod: [0, -.05, -.42, .95], finish: [0, 0, -.3, 1.45] },
  kar98k: { all: [0, 0, -.2, 1.22], optic: [0, .03, -.08, .72], sling: [0, -.04, -.05, 1.2], finish: [0, 0, -.2, 1.22] },
  thompson: { all: [0, -.03, -.06, 1.22], mag: [0, -.10, -.08, .80], finish: [0, -.03, -.06, 1.16] },
  mp40: { all: [0, -.05, -.06, 1.22], stock: [0, -.05, .14, .90], finish: [0, -.05, -.02, .84] },
  type99: { all: [0, 0, -.2, 1.22], optic: [0, .02, -.05, .66], cover: [0, 0, -.06, .60], muzzle: [0, 0, -.72, .90], sling: [0, -.05, -.05, 1.2], finish: [0, 0, -.2, 1.22] },
  type100: { all: [0, -.03, -.1, 1.22], sling: [0, -.04, -.05, 1.1], finish: [0, -.03, -.1, 1.16] },
  type99mg: { all: [0, .02, -.25, 1.28], bipod: [0, -.08, -.48, 1.05], finish: [0, .02, -.2, 1.22] },
  nambu: { all: [0, -.045, -.02, .56], finish: [0, -.045, .0, .52] },
  colt: { all: [0, -.045, .0, .56], finish: [0, -.045, .02, .48] },
  pistol: { all: [0, -.045, .0, .56], optic: [0, .01, .02, .40], muzzle: [0, 0, -.11, .52], mag: [0, -.08, .05, .48], rail: [0, -.03, -.06, .42], finish: [0, -.045, 0, .52] },
};
export class Custom {
  constructor(game) {
    this.g = game; this.k = 'rifle'; this.slot = 'all'; this.open = false; this.yaw = this.ty = Math.PI / 2; this.pitch = this.tp = .10; this.zoom = 1; this.t = 0; this.idle = 9; this.at = V(); this.dist = 1.2; this.amb = ambUniform(); this.pivot = new THREE.Group(); this.pivot.visible = false; game.gfx.scene.add(this.pivot); this.b = {}; this.spot = V(1.0, 1.5, 27.0); this.ptr = new Map();
    for (const [id, list] of [['#c-pri', PRI], ['#c-sec', SEC]]) $(id).replaceChildren(...list.map(k => { const b = el('button', '', DEFS[k].short); b.dataset.k = k; return b; })); $('#c-tabs').addEventListener('click', e => { const k = e.target.dataset?.k; if (k) this.equip(k); }); $('#c-done').addEventListener('click', () => this.close()); $('#c-std').addEventListener('click', () => { game.set.loadout = { ...this.lo, [this.k]: STANDARD()[this.k] }; this.apply(); this.focus('all'); });
    $('#c-list').addEventListener('click', e => { const b = e.target.closest('button'); if (b) this.choose(b.dataset.s, b.dataset.o); });
    const view = $('#view'); addEventListener('keydown', e => { if (this.open && e.code === 'Escape') { e.preventDefault(); this.close(); } });
    view.addEventListener('pointerdown', e => { if (!this.open) return; this.ptr.set(e.pointerId, [e.clientX, e.clientY]); view.setPointerCapture?.(e.pointerId); });
    view.addEventListener('pointermove', e => { const p = this.ptr.get(e.pointerId); if (!this.open || !p) return; const q = [e.clientX, e.clientY]; if (this.ptr.size > 1) { const o = [...this.ptr].find(([i]) => i !== e.pointerId)[1], l = a => Math.hypot(a[0] - o[0], a[1] - o[1]); this.zoom = clamp(this.zoom * l(p) / Math.max(20, l(q)), .5, 1.5); } else { this.ty += (q[0] - p[0]) * .0085; this.tp = clamp(this.tp + (q[1] - p[1]) * .006, -1.1, 1.3); } this.idle = 0; this.ptr.set(e.pointerId, q); });
    const up = e => this.ptr.delete(e.pointerId); view.addEventListener('pointerup', up); view.addEventListener('pointercancel', up); view.addEventListener('wheel', e => { if (this.open) this.zoom = clamp(this.zoom * Math.exp(e.deltaY * .001), .5, 1.5); }, { passive: true });
  }
  get lo() { return this.g.set.loadout; }
  click() { this.g.audio.play('sel', { gain: .5, vary: .08 }); }
  show() { // from the title, a pause or the result screen
    if (this.open) return; this.from = this.g.state; this.open = true; const c0 = this.g.gfx.camera; this.cam0 = { p: c0.position.clone(), q: c0.quaternion.clone(), f: c0.fov }; this.k = this.lo[SEC.includes(this.k) ? 'sec' : 'pri']; this.slot = 'all'; this.zoom = 1; this.ty = this.yaw = Math.PI / 2; this.tp = this.pitch = .10; this.idle = 9; const L = this.g.level; this.hid = this.g.enemies.filter(e => e.s.root.visible).map(e => e.s.root); this.hid.forEach(r => { r.visible = false; });
    for (const p of [[1.0, 27], [0, 25], [-2, 28], [1.6, 30]]) { this.spot.set(p[0], 1.5, p[1]); if (!L.blocked(this.spot, V().copy(this.spot).addScaledVector(G.uSunDir.value, 60))) break; } L.sampleAmb(this.spot, this.amb.value); this.refresh(); this.at.set(...VIEW[this.k].all); this.dist = VIEW[this.k].all[3]; this.g.go('custom'); if (!this.g.vr.on) $('#c-done').focus({ preventScroll: true });
  }
  close() { if (this.open) this.g.go(this.from); }
  /** called on every state change */
  hide() { if (!this.open) return; this.open = false; this.pivot.visible = false; this.g.gfx.dof = 0; this.hid.forEach(r => { r.visible = true; }); const c = this.g.gfx.camera, k = this.cam0; if (!this.g.vr.on && k) { c.position.copy(k.p); c.quaternion.copy(k.q); c.fov = k.f; c.updateProjectionMatrix(); c.updateMatrixWorld(); } }
  focus(s) { this.slot = VIEW[this.k][s] ? s : 'all'; this.idle = 0; }
  /** carry this weapon and show its parts */
  equip(k) { const L = clean(this.lo); L[PRI.includes(k) ? 'pri' : 'sec'] = k; this.g.set.loadout = L; this.k = k; this.focus('all'); this.apply(); this.click(); }
  choose(s, o) { const L = clean(this.lo); L[this.k][s] = o; this.g.set.loadout = L; this.focus(s); this.apply(); this.g.audio.play({ mag: 'magin', finish: 'cloth*', shell: 'shellin' }[s] || 'boltrel', { gain: .45 }); }
  /** VR: step to the next option */
  next(s) { const S = SLOTS[this.k].find(x => x.id === s), i = S.o.findIndex(o => o.id === this.lo[this.k][s]); this.choose(s, S.o[(i + 1) % S.o.length].id); }
  apply() { this.g.save(); this.g.arms.setLoadout(this.lo); this.refresh(); }
  refresh() {
    const k = this.k, d = resolve(DEFS[k], k, this.lo[k]); let b = this.b[k]; if (!b) { const A = this.g.arms; b = this.b[k] = new Build(k, A.geo, A.gunMat, this.amb, false); b.g.traverse(o => { o.castShadow = false; }); } b.fit(d); this.pivot.clear(); this.pivot.add(b.g); this.build = b; if (this.g.vr.on) return;
    for (const t of document.querySelectorAll('#c-tabs button')) { const on = t.dataset.k === this.lo.pri || t.dataset.k === this.lo.sec; t.setAttribute('aria-pressed', on); t.classList.toggle('cur', t.dataset.k === k); if (t.dataset.k === k) { const r = t.parentNode; if (r.scrollWidth > r.clientWidth) r.scrollLeft = t.offsetLeft - r.offsetLeft - (r.clientWidth - t.offsetWidth) / 2; } } $('#c-note').textContent = `${DEFS[k].name}：${DEFS[k].note}`; const act = document.activeElement?.dataset, keep = act?.s && [act.s, act.o];
    $('#c-list').replaceChildren(...SLOTS[k].map(s => { const c = pick(s, this.lo[k][s.id]), f = el('section'), r = el('div', 'opts'), h = el('header'); h.append(el('h3', '', s.name), el('p', '', c.note)); f.append(h); r.setAttribute('role', 'group'); r.setAttribute('aria-label', s.name); r.append(...s.o.map(o => { const x = el('button', s.id === 'finish' ? 'sw' : '', o.name); x.dataset.s = s.id; x.dataset.o = o.id; x.setAttribute('aria-pressed', o === c); if (o.sw) { const i = el('i'); i.style.background = o.sw; x.prepend(i); } return x; })); f.append(r); return f; }));
    if (keep) $(`#c-list [data-s="${keep[0]}"][data-o="${keep[1]}"]`)?.focus({ preventScroll: true }); const base = stats(DEFS[k], k, STANDARD()[k]); $('#c-stats').setAttribute('aria-label', DEFS[k].name + 'の性能');
    $('#c-stats').replaceChildren(...stats(DEFS[k], k, this.lo[k]).map(([n, v, t], i) => { const r = el('div'), bar = el('i'), a = el('b'), m = el('u'), D = v - base[i][1]; a.style.width = v * 100 + '%'; a.className = D > .01 ? 'up' : D < -.01 ? 'down' : ''; m.style.left = base[i][1] * 100 + '%'; bar.append(a, m); r.append(el('span', '', n), bar, el('em', '', t || (D > .01 ? '↑' : D < -.01 ? '↓' : ''))); return r; }));
  }
  /** pivot and distance; whole-weapon views follow the real length (silencer, stock) */
  frame() { const P = VIEW[this.k][this.slot]; if (this.slot !== 'all' && this.slot !== 'finish') return P; const d = resolve(DEFS[this.k], this.k, this.lo[this.k]), a = d.tip ?? d.bore.z, b = d.butt + d.stockZ; return [P[0], P[1], (a + b) / 2, P[3] * Math.max(1, (b - a) / (d.long ? .72 : .24))]; }
  update(dt) {
    if (!this.open) return; this.t += dt; this.idle += dt; const e = 1 - Math.exp(-dt * 7), P = this.frame(), g = this.g.gfx, c = g.camera; this.at.lerp(V(P[0], P[1], P[2]), e); this.dist += (P[3] * this.zoom - this.dist) * e; const sway = this.idle > 1.5 ? Math.sin(this.t * .45) * .16 : 0; this.pivot.visible = true;
    if (this.g.vr.on) { const v = this.g.vr, a = v.h.right.ax[0]; this.ty += (Math.abs(a) > .16 ? a * 2.4 : .22) * dt; this.pivot.position.copy(v.gunSpot || this.spot); this.pivot.rotation.set(0, this.ty, 0); this.build.g.position.set(-VIEW[this.k].all[0], -VIEW[this.k].all[1], -VIEW[this.k].all[2]); this.pivot.updateMatrixWorld(true); this.g.level.sampleAmb(this.pivot.position, this.amb.value); return; }
    this.yaw += (this.ty + sway - this.yaw) * e; this.pitch += (this.tp - this.pitch) * e; this.pivot.position.copy(this.spot); this.pivot.rotation.set(0, 0, 0); this.pivot.quaternion.setFromEuler(new THREE.Euler(this.pitch, this.yaw, 0, 'XYZ')); this.build.g.position.copy(this.at).negate();
    // keep the weapon centred in the part of the screen that the panel leaves free
    const r = $('#custom .panel').getBoundingClientRect(), wide = r.width < innerWidth * .8, fv = 34; let D = this.dist; const T = Math.tan(fv * Math.PI / 360), asp = c.aspect, free = wide ? (innerWidth - r.width) / innerWidth : 1; D *= Math.max(1, 1.12 / (asp * free)); const x = wide ? r.right / innerWidth : 0, y = wide ? 0 : 1 - r.top / innerHeight; c.fov = fv; c.updateProjectionMatrix(); c.position.set(this.spot.x - x * T * asp * D, this.spot.y - y * T * D, this.spot.z + D); c.rotation.set(0, 0, 0); c.updateMatrixWorld(); g.dof = D + .45; g.fx.ads = 0;
  }
}
