// Keyboard + mouse (pointer lock with a fallback) and on-screen touch controls.
const { min, max, hypot } = Math;
export class Input {
  constructor(game, canvas, root) {
    this.g = game; this.k = new Set(); this.dx = this.dy = 0; this.fire = false; this.ads = false; this.edge = new Set(); this.locked = false; this.free = false; this.crouchT = false; this.touch = false; this.tx = this.ty = 0; this.mx = this.my = -1; this.canvas = canvas;
    addEventListener('keydown', e => { if (e.repeat) return; if (game.state === 'play') { if (['Space', 'Tab', 'ControlLeft', 'KeyC'].includes(e.code) || e.ctrlKey) e.preventDefault(); } this.k.add(e.code); this.edge.add(e.code); if (e.code === 'Escape' && game.state === 'play' && this.free) game.pause(); });
    addEventListener('keyup', e => this.k.delete(e.code)); addEventListener('blur', () => { this.k.clear(); this.fire = this.ads = false; if (game.state === 'play' && !game.vr?.on && !this.touch) game.pause(); });
    addEventListener('contextmenu', e => e.preventDefault());
    addEventListener('mousedown', e => { if (game.state !== 'play' || this.touch) return; if (!this.locked && !this.free) { this.lock(); return; } if (e.button === 0) { this.fire = true; this.edge.add('fire'); } if (e.button === 2) { if (game.set.adsToggle) this.ads = !this.ads; else this.ads = true; } });
    addEventListener('mouseup', e => { if (e.button === 0) this.fire = false; if (e.button === 2 && !game.set.adsToggle) this.ads = false; });
    addEventListener('mousemove', e => { this.mx = e.clientX / innerWidth; this.my = e.clientY / innerHeight; if (game.state !== 'play' || this.touch || !(this.locked || this.free)) return; if (Math.abs(e.movementX) > 400 || Math.abs(e.movementY) > 400) return; this.dx += e.movementX; this.dy += e.movementY; });
    this.wheel = 0; addEventListener('wheel', e => { if (game.state !== 'play') return; if (game.zooming()) this.wheel -= Math.sign(e.deltaY); else this.edge.add('swap'); }, { passive: true });
    document.addEventListener('pointerlockchange', () => { const was = this.locked; this.locked = document.pointerLockElement === canvas; if (was && !this.locked && game.state === 'play') game.pause(); });
    document.addEventListener('pointerlockerror', () => this.noLock()); this.buildTouch(root);
  }
  noLock() { if (!this.locked) this.free = true; }
  lock() { if (this.touch) return; this.free = false; this.mx = this.my = .5; try { const p = this.canvas.requestPointerLock?.({ unadjustedMovement: false }); if (p?.catch) p.catch(() => this.noLock()); else if (!this.canvas.requestPointerLock) this.noLock(); } catch { this.noLock(); } }
  unlock() { this.fire = false; this.ads = false; this.free = false; this.k.clear(); if (document.pointerLockElement) document.exitPointerLock(); }
  /** radians of view rotation + movement for this frame */
  read(dt) {
    const k = this.k, G = this.g, s = G.set.sens * .0022 * (this.ads && !G.m?.pilot ? G.arms.cur.d.sens : 1), a = c => +k.has(c); let dx = this.dx * s, dy = this.dy * s * (G.set.invert ? -1 : 1); this.dx = this.dy = 0;
    if (this.free && !this.touch) { const e = (v) => v < .06 ? (v - .06) / .06 : v > .94 ? (v - .94) / .06 : 0; dx += e(this.mx) * dt * 2.6; dy += e(this.my) * dt * 1.6; }
    let mx = a('KeyD') + a('ArrowRight') - a('KeyA') - a('ArrowLeft'), mz = a('KeyW') + a('ArrowUp') - a('KeyS') - a('ArrowDown'); if (this.touch) { mx = this.tx; mz = this.ty; }
    if (this.edge.has('KeyC')) this.crouchT = !this.crouchT; if (this.edge.has('ShiftLeft') || this.tSprint) this.crouchT = false;
    const r = { mx, mz, dx, dy, sprint: k.has('ShiftLeft') || k.has('ShiftRight') || this.tSprint, crouch: this.crouchT || k.has('ControlLeft'), jump: this.edge.has('Space'), lean: a('KeyE') - a('KeyQ'), ads: this.ads, fire: this.fire, press: this.edge.has('fire'), reload: this.edge.has('KeyR'), one: this.edge.has('Digit1'), two: this.edge.has('Digit2'), three: this.edge.has('Digit3'), call: this.edge.has('KeyV'), swap: this.edge.has('swap'), mode: this.edge.has('KeyB'), torch: this.edge.has('KeyF'), nade: this.edge.has('KeyG'), wheel: this.wheel, far: a('KeyX') - a('KeyZ'), farP: this.edge.has('KeyX') - this.edge.has('KeyZ'), range: this.edge.has('KeyT'), hold: k.has('ShiftLeft') || k.has('ShiftRight') }; this.wheel = 0;
    if (r.jump && this.crouchT) { this.crouchT = false; r.jump = false; } this.edge.clear(); return r;
  }
  buildTouch(root) {
    const el = this.el = document.createElement('div'); el.className = 'touch'; el.hidden = true; el.innerHTML = `<div class="stick"><i></i></div>` + [['fire', '射撃'], ['ads', '狙う'], ['reload', '装填'], ['swap', '武器'], ['nade', '手榴弾'], ['crouch', '屈む'], ['jump', '跳ぶ'], ['torch', 'ライト'], ['call', '支援'], ['pause', '一時停止']].map(([k, t]) => `<button class="tb tb-${k}" data-k="${k}">${t}</button>`).join(''); root.append(el);
    const st = el.querySelector('.stick'), nub = st.firstChild; let mv = null, lk = null, lx, ly, ox, oy;
    const on = () => { if (!this.touch) { this.touch = true; document.body.classList.add('is-touch'); } }; addEventListener('touchstart', on, { passive: true, once: true });
    el.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse') return; e.preventDefault(); const b = e.target.closest?.('.tb'); if (b) { const k = b.dataset.k; b.classList.add('down'); if (k === 'fire') { this.fire = true; this.edge.add('fire'); lk = e.pointerId; lx = e.clientX; ly = e.clientY; } else if (k === 'ads') { this.ads = !this.ads; } else if (k === 'pause') this.g.pause(); else if (k === 'crouch') this.edge.add('KeyC'); else this.edge.add({ reload: 'KeyR', swap: 'swap', nade: 'KeyG', call: 'KeyV', jump: 'Space', torch: this.g.away && this.g.arms.ads > .4 ? 'KeyT' : 'KeyF' }[k]); b.setPointerCapture?.(e.pointerId); return; }
      if (e.clientX < innerWidth * .42) { mv = e.pointerId; ox = e.clientX; oy = e.clientY; st.style.cssText = `left:${ox}px;top:${oy}px;opacity:1`; } else { lk = e.pointerId; lx = e.clientX; ly = e.clientY; } });
    addEventListener('pointermove', e => { if (e.pointerId === mv) { let x = (e.clientX - ox) / 52, y = (e.clientY - oy) / 52; const l = hypot(x, y); this.tSprint = l > 1.45 && -y > .9; if (l > 1) { x /= l; y /= l; } this.tx = x; this.ty = -y; nub.style.transform = `translate(${x * 40}px,${y * 40}px)`; } else if (e.pointerId === lk) { this.dx += (e.clientX - lx) * 2.4; this.dy += (e.clientY - ly) * 2.4; lx = e.clientX; ly = e.clientY; } });
    const up = e => { if (e.pointerId === mv) { mv = null; this.tx = this.ty = 0; this.tSprint = false; st.style.cssText = ''; nub.style.transform = ''; } if (e.pointerId === lk) { lk = null; } const b = e.target.closest?.('.tb'); if (b) { b.classList.remove('down'); if (b.dataset.k === 'fire') this.fire = false; } }; addEventListener('pointerup', up); addEventListener('pointercancel', up);
  }
}
