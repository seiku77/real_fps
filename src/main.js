// Game glue: loading, modes, waves, scoring, frame loop.
import * as THREE from 'three';
import { belts } from './belt.js';
import { foley } from './reload.js';
import { Gfx, G, patchDyn } from './gfx.js';
import { Assets, Level } from './level.js';
import { SoldierFactory } from './rig.js';
import { Moves } from './motion.js';
import { Audio } from './audio.js';
import { FX } from './fx.js';
import { Ballistics, Arms, Grenades } from './weapons.js';
import { Player } from './player.js';
import { Range } from './range.js';
import { Input } from './input.js';
import { Hud, fmt } from './hud.js';
import { VR } from './vr.js';
import { Look } from './look.js';
import { Custom } from './custom.js';
import { Field } from './field.js';
import { Front } from './front.js';
import { Snipe, AWAY, POST } from './snipe.js';
import { MODES, PLACES, modeOf, bestKey, isNight, rules } from './modes.js';
import { clean } from './loadout.js';
import { Gas } from './gas.js';
import { Support } from './support.js';
import { Career } from './career.js';
import { MODS } from './perks.js';
import { Rate } from './rate.js';
import { Lobby } from './lobby.js';
import { tidy } from './versus.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), $ = s => document.querySelector(s), rnd = (a, b) => a + Math.random() * (b - a), { clamp, lerp } = THREE.MathUtils;
const t1 = V(), t2 = V(), t3 = V(), DOWN = V(0, 1, 0);
const store = { get() { try { return JSON.parse(localStorage.getItem('real_fps') || '{}'); } catch { return {}; } }, put(o) { try { localStorage.setItem('real_fps', JSON.stringify(o)); } catch { /* storage blocked */ } } };

const HALL = [[-28, -1, -28], [-4, 7.6, -4]], FAR = [1e6, 1e6, 1e6]; // the air inside the hall, see haze()
export class Game {
  constructor() {
    const mobile = matchMedia('(pointer: coarse)').matches; this.set = { sens: 1, vol: .8, quality: 'auto', fps: 'auto', vrFps: 'auto', diff: 'normal', invert: false, adsToggle: false, vrAuto: false, vrTurn: 'snap', vrVignette: true, vrBody: true, slowmo: true, real: true, body: true, best: {}, ...store.get() }; this.set.loadout = clean(this.set.loadout); this.laserOn = true;
    this.state = 'load'; this.mode = 'ops'; this.time = 0; this.frame = 0; this.enemies = []; this.waves = 6; this.wave = 0; this.queue = 0; this.m = null; this.house(); this.ev = 1.7; this.indoor = 0; this.torch = false; this.mobile = mobile; this.stats = {}; this.slow = 1; this.lingerT = 0; this.booms = [];
    this.gfx = new Gfx($('#view')); this.audio = new Audio(); this.audio.vol = this.set.vol; this.audio.lite = mobile; this.rate = new Rate($('#fps-note')); this.rate.set(this.set.fps); this.applyQuality();
  }
  /** what a mode may change, back to normal */
  /** no markers for hits and kills */
  get plain() { return this.bare || !!this.m?.real; }
  house() { this.bare = false; this.regen = 14; this.hurtK = this.woundK = 1; this.mod = MODS(); }
  /** the yard is seen through a camera worn on the chest */
  get bodycam() { return !!this.set.body && this.level === this.yard && !this.vr.on && !this.m?.pilot && this.state !== 'menu' && this.state !== 'custom' && this.state !== 'load'; }
  get night() { return !!this.gfx.night; }
  /** how far a man can make out the player in the dark */
  seen(e) { const P = this.player, m = this.m; if (this.torch) return 48; let r = P.crouched ? 7 : P.sprint ? 16 : 11; const lit = m?.fires.some(f => f.p.distanceToSquared(P.pos) < 40); if (lit) r = 27; if (e.lamp && !(m?.exit && m.exit.distanceToSquared(P.pos) < 16)) { /* the lamps do not reach the corner where he starts */ const a = Math.atan2(P.pos.x - e.pos.x, P.pos.z - e.pos.z) - e.yaw; if (Math.cos(a) > .90) r = Math.max(r, P.crouched ? 14 : 19); } return e.alert ? r * 1.7 + 6 : r; }
  applyQuality() { const q = this.set.quality; this.auto = q === 'auto'; this.gfx.scale = 1; this.gfx.setQuality(q === 'auto' ? (this.mobile ? 0 : 2) : { low: 0, mid: 1, high: 2 }[q] ?? 1); this.perf = { t: 0, n: 0, c: 0, cool: 3 }; }
  save() { store.put(this.set); }
  async load() {
    const g = this.gfx, bar = $('#bar i'), A = new Assets(g.renderer, k => { bar.style.transform = `scaleX(${k})`; }); this.level = new Level();
    const T = (n, o) => A.tex('tex/' + n, o), c = { srgb: true };
    const [, , sg, sj, wg, hg, clothC, clothN, bootC, fab, gc, gn, go, smoke, decC, decN, glove, slC, slN, ac, an, ao, w2, wc, wn, wo, jg, jc, jn, jo, bootN, ng, nc, nn, no, dg, dc, dn, dO, xg, xc, xn, xo, eg, ec, en, eo, smokeA, smokeB, ysg, yc, yn, yag, ysc, ysn, mob, moj] = await Promise.all([this.level.load(A, g, this.mobile), this.audio.load(A), A.glb('soldier.glb'), A.json('soldier.json'), A.glb('weapons.glb'), A.glb('hands.glb'), T('cloth_c.jpg', c), T('cloth_n.jpg'), T('boot_c.jpg', c), A.set('fabric'), T('gun_c.jpg', c), T('gun_n.jpg'), T('gun_o.jpg'), T('smoke.png', { rep: false }), T('decal_c.png', { srgb: true, rep: false }), T('decal_n.jpg', { rep: false }), A.set('glove'), T('sleeve_c.jpg', c), T('sleeve_n.jpg'), T('att_c.jpg', c), T('att_n.jpg'), T('att_o.jpg'), A.glb('ww2.glb'), T('ww2_c.jpg', c), T('ww2_n.jpg'), T('ww2_o.jpg'), A.glb('jp.glb'), T('jp_c.jpg', c), T('jp_n.jpg'), T('jp_o.jpg'), T('boot_n.jpg'), A.glb('sn.glb'), T('sn_c.jpg', c), T('sn_n.jpg'), T('sn_o.jpg'), A.glb('md.glb'), T('md_c.jpg', c), T('md_n.jpg'), T('md_o.jpg'), A.glb('mo.glb'), T('mo_c.jpg', c), T('mo_n.jpg'), T('mo_o.jpg'), A.glb('ex.glb'), T('ex_c.jpg', c), T('ex_n.jpg'), T('ex_o.jpg'), A.tex('yard/smoke_a.jpg', { rep: false }), A.tex('yard/smoke_b.jpg', { rep: false }), A.glb('yard/soldier.glb'), A.tex('yard/cloth_c.jpg', c), A.tex('yard/cloth_n.jpg'), A.glb('yard/arms.glb'), A.tex('yard/sleeve_c.jpg', c), A.tex('yard/sleeve_n.jpg'), A.bin('motion.bin'), A.json('motion.json')]);
    this.level.nodes = g.scene.children.filter(o => !o.isLight); this.level.sun = g.bakeSunDepth(this.level.geos, this.mobile ? 2048 : 4096); g.setSun(this.level.sun); this.yard = this.level; this.air(); const geo = {}; for (const f of [wg, w2, jg, ng, dg, xg, eg]) f.scene.traverse(o => { if (o.isMesh) { geo[o.name] = o.geometry; o.geometry.userData.set = o.material.name; } }); belts(geo); const tex = { clothC, clothN, bootC, bootN, fab, glove, slC, slN, fine: { glb: yag, slC: ysc, slN: ysn } }; this.fineSleeve = ysc;
    const maps = { gun: { map: gc, normalMap: gn, roughnessMap: go, metalnessMap: go }, att: { map: ac, normalMap: an, roughnessMap: ao, metalnessMap: ao }, ww2: { map: wc, normalMap: wn, roughnessMap: wo, metalnessMap: wo }, jp: { map: jc, normalMap: jn, roughnessMap: jo, metalnessMap: jo }, sn: { map: nc, normalMap: nn, roughnessMap: no, metalnessMap: no }, md: { map: dc, normalMap: dn, roughnessMap: dO, metalnessMap: dO }, mo: { map: xc, normalMap: xn, roughnessMap: xo, metalnessMap: xo }, ex: { map: ec, normalMap: en, roughnessMap: eo, metalnessMap: eo } }, gunMat = (amb, view = false, set = 'gun', paint = null) => patchDyn(new THREE.MeshStandardMaterial({ ...maps[set], metalness: 1, roughness: 1, normalScale: new THREE.Vector2(.55, .55) }), { amb, view, paint: !!paint, uniforms: paint || {} });
    this.factory = new SoldierFactory(sg, sj, tex, geo.rifle_lod, gunMat); this.factory.moves = new Moves(mob, moj); this.factory.yard = { glb: ysg, tex: { clothC: yc, clothN: yn, web: Object.fromEntries(['map', 'normalMap'].map(k => { const t = fab[k].clone(); t.repeat.setScalar(3.5); t.needsUpdate = true; return [k, t]; })) } }; this.fx = new FX(g, this.level, this.audio, { smoke, smokeA, smokeB, decC, decN }, geo, gunMat); this.ball = new Ballistics(this.level, this.fx, this.audio);
    this.arms = new Arms(g, this.level, this.fx, this.audio, this.ball, geo, hg, tex, gunMat, this.set.loadout); this.arms.say = t => { if (this.vr?.on) this.vr.toast(t, '', 2); else this.hud.feed(t); }; g.scope.hide = [this.arms.root]; this.nades = new Grenades(g, this.level, this.fx, this.audio, geo.grenade, gunMat);
    this.player = new Player(this); this.range = new Range(this); this.input = new Input(this, $('#view'), document.body); this.hud = new Hud(this); this.look = new Look(this); this.vr = new VR(this); this.custom = new Custom(this); this.gas = new Gas(this); this.support = new Support(this); this.career = new Career(this); this.menuSetup(); this.lobby = new Lobby(this);
    // two sentries give the title screen some life and keep every shader variant compiled
    this.extras = [[-.9, 24.6, -.35, 0], [2.3, 22.4, .5, .0]].map(([x, z, y, a]) => { const s = this.factory.make(new THREE.Color(1, 1, 1)); s.root.position.set(x, 0, z); s.root.rotation.y = y; s.aim = a; this.level.sampleAmb(V(x, 1.1, z), s.amb.value); g.scene.add(s.root); return s; });
    addEventListener('resize', () => g.resize()); this.fx.muzzle(V(0, -5, 0), DOWN); this.menuCam(0); this.sunFollow(); try { await g.renderer.compileAsync(g.scene, g.camera); } catch { /* falls back to lazy compile */ }
    this.go('menu'); this.last = performance.now(); g.renderer.setAnimationLoop((t, f) => this.tick(t, f)); this.lobby.invite();
  }
  /** the long-range valley is fetched only when it is first needed */
  valley() { return this.valleyP ??= (async () => { const f = new Field(); await f.load(new Assets(this.gfx.renderer, () => {}), this.gfx, this.yard, this.mobile); return this.field = f; })().catch(e => { this.valleyP = null; throw e; }); }
  /** the beaches are built, not fetched; each one stays for the next time */
  fronts = {};
  async front(k) { if (!this.fronts[k]) { const f = new Front(k); await f.load(this.gfx, this.yard, this.mobile); this.fronts[k] = f; } return this.fronts[k]; }
  air() { const y = this.level === this.yard; G.uHall.value[0].set(...(y ? HALL[0] : FAR)); G.uHall.value[1].set(...(y ? HALL[1] : FAR)); }
  /** the place where everything happens: the yard or the valley */
  stage(level) { if (this.level === level) return; this.level = level; this.factory.fine = level === this.yard; this.air(); this.arms.dress(level === this.yard); this.audio.place(level !== this.yard); for (const o of [this.fx, this.ball, this.arms, this.nades, this.look]) o.level = level; this.look.away = level !== this.yard; this.look.shafts.visible = this.vr.on && level === this.yard && this.look.tier > 1; this.look.glare?.show(this.vr.on && level === this.yard && this.look.tier > 0); for (const o of [this.field, ...Object.values(this.fronts)]) if (o?.ready && o !== level) o.show(false); level.show?.(true); this.extras.forEach(e => { e.root.visible = level === this.yard && this.state === 'menu'; }); }
  // ---------------------------------------------------------------- state
  go(s) {
    this.state = s; if (s !== 'custom') this.custom?.hide(); document.body.dataset.state = s; for (const id of ['load', 'menu', 'pause', 'over', 'custom', 'lobby']) $('#' + id).hidden = id !== s; const play = s === 'play'; this.hud?.show((play || s === 'pause') && !this.vr?.on); this.audio.hush(!play); if (this.input) { this.input.el.hidden = !(play && this.input.touch); if (!play) this.input.unlock(); } this.arms && (this.arms.root.visible = !this.m?.pilot && (play || s === 'pause' || (s === 'over' && !this.player.dead))); this.extras?.forEach(e => { e.root.visible = s === 'menu' || s === 'lobby'; }); this.vr?.menu(s);
  }
  get away() { return AWAY.has(this.mode) && this.level !== this.yard; }
  /** first visit to the valley, or to a mode with models of its own: fetch and build everything behind the loading screen */
  async prepare(mode, vale) {
    const K = rules(mode), what = vale && !this.field?.ready ? '谷を準備しています' : K.wait; this.go('load'); $('#load p').textContent = what; this.vr.toast(what, '少しお待ちください', 30); await new Promise(r => setTimeout(r, 60));
    try { const [, , f] = await Promise.all([vale && this.valley(), K?.need?.(this), K?.front && this.front(K.front)]); if (vale || f) this.stage(f || this.field); try { await this.gfx.renderer.compileAsync(this.gfx.scene, this.gfx.camera); } catch { /* compiled on first use */ } this.vr.toastT = 0; this.start(mode); } catch (e) { console.error(e); this.stage(this.yard); this.go('menu'); $('#vr-note').textContent = 'モードを読み込めませんでした。通信を確かめて、もう一度押してください。'; this.vr.toast('モードを読み込めませんでした', 'もう一度選んでください', 5); }
  }
  /** a magnified scope is needed out here; the saved choice stays as it is */
  arm() { const A = this.arms; if (this.mode !== 'defend' && !(A.pri.d.lens?.kind >= 2)) A.setLoadout({ ...A.lo, pri: 'sniper' }); for (const w of Object.values(A.w)) w.setZoom(w.zoom, this.vr.on ? 26 : 47); }
  zooming() { const A = this.arms; return A.ads > .4 && !!A.cur.d.lens?.zoom; }
  start(mode) {
    const far = AWAY.has(mode), K = rules(mode), vale = far || !!K?.valley; this.again = this.state === 'over' || (this.state === 'load' && this.again); if ((vale && !this.field?.ready) || (K?.need && !this.hangar) || (K?.front && !this.fronts[K.front])) { this.audio.start(); this.prepare(mode, vale); return; } if (far) this.snipe ??= new Snipe(this); document.querySelectorAll('.sheet').forEach(s => { s.hidden = true; });
    this.audio.start(); foley(this.audio); this.mode = mode; this.clear(); this.stage(K?.front ? this.fronts[K.front] : vale ? this.field : this.yard); this.house(); this.gfx.setNight(isNight(mode)); this.level.light?.(); this.torch = false; this.player.reset(); this.equip(K?.kit?.(this.set.loadout) || this.set.loadout); this.arms.reset(); this.wave = 0; this.queue = 0; this.next = 4; this.stats = { shots: 0, hits: 0, heads: 0, kills: 0, time: 0 }; this.go('play'); if (!this.vr.on) this.input.lock(); this.gfx.fx.dead = 0; this.slow = 1; this.arm0();
    if (far) { const P = this.player; P.pos.copy(POST); P.yaw = 0; P.head.copy(POST).setY(POST.y + 1.66); this.arm(); if (this.vr.on) this.vr.turned(); this.range.show(false); this.snipe.start(mode); } else if (mode === 'range') { this.range.start(); for (const w of Object.values(this.arms.w)) w.reserve = w.d.long ? 600 : 200; this.hud.msg('射撃訓練', '90秒間、立ち上がる鋼板を撃ち倒してください'); } else { this.range.show(false); this.m = new K(this); this.career.begin(); this.m.begin(); if (this.m.gas && !vale) this.gas.scatter(); if (this.m.pilot) this.arms.root.visible = false; } this.hud.el.classList.toggle('bare', this.bare);
  }
  equip(lo) { if (JSON.stringify(this.arms.lo) !== JSON.stringify(clean(lo))) this.arms.setLoadout(lo); }
  clear() { this.m?.clear(); this.m = null; this.enemies.forEach(e => e.remove()); this.enemies = []; this.gas?.clear(); this.support?.clear(); this.booms = []; this.lingerT = 0; this.ball.clear(); this.arms.sweep(); this.nades.clear(); this.fx.clear(); this.look.clear(); this.hud.clear(); this.snipe?.clear(); this.throwT = -1; this.input.crouchT = false; }
  pause() { if (this.state === 'play') this.go('pause'); }
  resume() { if (this.state !== 'pause') return; this.audio.start(); this.go('play'); if (this.away) this.arm(); else this.arm0(); if (!this.vr.on) this.input.lock(); }
  /** scopes in the yard: the zoom belongs to the way the picture is shown */
  arm0() { for (const w of Object.values(this.arms.w)) w.setZoom(w.zoom, this.vr.on ? 26 : 47); }
  /** a match between people; the others come and go with the session */
  versus(m) {
    this.audio.start(); foley(this.audio); document.querySelectorAll('.sheet').forEach(s => { s.hidden = true; }); this.mode = 'versus'; this.clear(); this.stage(this.yard); this.house(); this.gfx.setNight(false); this.torch = false; this.player.reset(); this.equip(tidy(this.set.loadout)); this.arms.reset(); this.stats = { shots: 0, hits: 0, heads: 0, kills: 0, time: 0 }; this.range.show(false); this.m = m; this.go('play'); if (!this.vr.on) this.input.lock(); this.gfx.fx.dead = 0; this.slow = 1; this.arm0(); this.hud.el.classList.remove('bare'); m.begin();
    if (tidy(this.set.loadout).pri !== this.set.loadout.pri) this.hud.feed('対戦では使えない武器のため、標準の小銃に持ち替えました');
  }
  versusEnd(r) { this.result = { ...r, best: r.score }; $('#over h2').textContent = r.title; this.rows(r.rows); $('#over p').textContent = r.note; this.slow = 1; this.go('over'); }
  rows(list) { $('#over dl').replaceChildren(...list.flatMap(([a, b]) => { const x = document.createElement('dt'), y = document.createElement('dd'); x.textContent = a; y.textContent = b; return [x, y]; })); }
  /** out of the field, still in the room */
  toRoom() { this.home(); this.go('lobby'); }
  home() { this.clear(); this.stage(this.yard); this.gfx.setNight(false); this.house(); this.torch = false; this.equip(this.set.loadout); this.range.show(false); this.gfx.fx.dead = 0; }
  toMenu() { this.lobby?.leave(); if (this.state === 'pause') this.career.save(); this.clear(); this.stage(this.yard); this.gfx.setNight(false); this.house(); this.torch = false; this.equip(this.set.loadout); this.range.show(false); this.gfx.fx.dead = 0; this.go('menu'); }
  onDeath() { this.arms.root.visible = false; this.audio.ringing(.8); this.slow = .35; this.endT = 2.6; }
  /** the end of a wave: a moment in slow motion */
  linger(t = .85) { if (this.set.slowmo && this.state === 'play' && !this.player.dead) this.lingerT = t; }
  /** how fast time runs, 1 = real */
  get pace() { const a = this.lingerT > 0 ? .30 + .70 * Math.max(0, 1 - this.lingerT / .3) : 1; return this.m?.versus ? 1 : this.slow * a * (this.mod.focus && this.player.hp < 35 && !this.player.dead ? .55 : 1); }
  /** a danger that must be seen at once */
  warn(t, p) { if (this.bare) return; this.hud.pop(t, '', true); this.hud.hurtFrom(p, true); this.audio.play('beep', { gain: .5, rate: 1.5, vary: 0 }); this.vr.toast(t, '', .8); this.vr.pulse('left', .8, 120); }
  finish(win) {
    const s = this.stats, acc = s.shots ? Math.round(s.hits / s.shots * 100) : 0, r = this.mode === 'range', far = this.away; const own = this.m?.result(win, acc); if (own && s.bonus) { own.score += s.bonus; own.rows.push(['ボーナス', s.bonus]); } const rows = own ? own.rows : far ? this.snipe.rows(acc) : [['得点', this.range.points], ['命中', this.range.hits + '枚'], ['命中率', acc + '%'], ['頭部命中', s.heads]];
    const key = bestKey(this.mode, this.set.diff), score = own ? own.score : far ? this.snipe.points + s.heads * 100 * (this.mode !== 'long') : this.range.points, old = this.set.best[key] || 0; if (score > old) { this.set.best = { ...this.set.best, [key]: score }; this.save(); } if (r || this.mode === 'long') this.audio.play('beep', { gain: .8, rate: .8, vary: 0 });
    rows.push(...this.career.finish(this.mode, score, win)); this.result = { title: own ? own.title : r || this.mode === 'long' ? '訓練終了' : far && win ? '任務完了' : far && !this.player.dead ? this.mode === 'defend' ? '防衛線を突破された' : '時間切れ' : win ? '制圧完了' : '戦死', rows, best: Math.max(score, old), score }; $('#over h2').textContent = this.result.title; this.rows([...rows, ['スコア', score], ['自己ベスト', this.result.best]]); this.result.note = own?.note || ''; $('#over p').textContent = this.result.note; this.slow = 1; this.go('over');
  }
  menuSetup() {
    const on = (id, f) => $(id).addEventListener('click', () => { this.audio.start(); f(); }); this.modeList(on); on('#b-ops', () => this.start('ops')); on('#b-resume', () => this.resume()); on('#b-quit', () => this.toMenu()); on('#b-again', () => this.lobby.ses ? this.lobby.back() : this.start(this.mode)); on('#b-menu', () => this.toMenu()); on('#b-vr', () => this.vr.enter()); for (const b of ['#b-custom', '#b-custom2', '#b-custom3']) on(b, () => this.custom.show());
    document.querySelectorAll('[data-open]').forEach(b => b.addEventListener('click', () => { const d = $('#' + b.dataset.open); d.hidden = false; (d.querySelector('#b-m-ops') || d.querySelector('button')).focus({ preventScroll: true }); })); document.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => { b.closest('.sheet').hidden = true; }));
    document.querySelectorAll('[data-set]').forEach(e => { const k = e.dataset.set, chk = e.type === 'checkbox'; if (chk) e.checked = this.set[k]; else e.value = this.set[k]; e.addEventListener('input', () => { this.set[k] = chk ? e.checked : e.type === 'range' ? +e.value : e.value; if (k === 'vol') this.audio.setVolume(this.set.vol); if (k === 'fps') this.rate.set(this.set.fps); if (k === 'quality' || k === 'fps') this.applyQuality(); this.save(); }); });
    document.addEventListener('visibilitychange', () => { if (document.hidden && !this.vr.on) this.pause(); });
  }
  /** the list of modes with the best score at the chosen difficulty */
  modeList(on) {
    const L = $('#m-list'), el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x) e.textContent = x; return e; }; this.bests = {}; for (const [at, name] of Object.entries(PLACES)) { const s = el('section'), g = el('div', 'grid'); s.append(el('h3', '', name), g); for (const m of MODES.filter(m => m.at === at)) { const b = el('button'); b.id = 'b-m-' + m.key; b.append(el('b', '', m.name), this.bests[m.key] = el('em'), el('span', '', m.text)); g.append(b); } L.append(s); }
    for (const m of MODES) on('#b-m-' + m.key, () => this.start(m.key)); const pick = document.querySelectorAll('#m-diff button'), show = () => { pick.forEach(b => b.setAttribute('aria-pressed', b.dataset.d === this.set.diff)); for (const m of MODES) { const v = this.set.best[bestKey(m.key, this.set.diff)]; this.bests[m.key].textContent = v ? `最高 ${v}` : ''; } }; pick.forEach(b => b.addEventListener('click', () => { this.set.diff = b.dataset.d; $('[data-set=diff]').value = b.dataset.d; this.save(); show(); })); on('#b-modes', show);
  }
  // ---------------------------------------------------------------- combat events
  remaining() { return this.queue + this.enemies.filter(e => !e.dead).length; }
  spread() { const a = this.arms, d = a.cur.d, P = this.player; return lerp(d.spread * (P.crouched ? .7 : 1) * (1 + P.speed * .22 + (P.ground ? 0 : 1.5)), .0007 + P.speed * .0006, a.ads) * (this.away && a.ads > .9 ? .12 : 1); }
  fired(vr) { this.stats.shots++; const P = this.player; if (this.away) { this.snipe.fired(this.arms.cur); if (!vr) { this.arms.kick(); P.recoil(this.arms.cur.d, this.arms.ads); } return; } for (const e of this.enemies) { const d = e.pos.distanceTo(P.pos); if (d < 70 * this.arms.cur.d.loud) e.hear(P.pos, 1.5 + d * .13); } if (!vr) { this.arms.kick(); P.recoil(this.arms.cur.d, this.arms.ads); } }
  nearMiss(p, b) { if (this.away) { this.snipe.near(p); if (b) this.snipe.landed(b, p); return; } for (const e of this.enemies) if (!e.dead && e.eye(t3).distanceToSquared(p) < 6) { e.supp = Math.min(1, e.supp + .45); e.hear(this.player.pos, 3); } }
  hitEnemy(s, part, b, d) {
    const head = part === 'head', n = b.dmg * b.e * (head ? 3.6 * this.mod.head : part === 'limb' ? .55 : 1) * rnd(.93, 1.08) * this.woundK * this.mod.dmg; if (s.guard?.(part, b, d)) return; const first = !b.vol || !b.vol.n++; if (first) { this.stats.hits++; if (head) this.stats.heads++; this.audio.play(s.metal ? 'shell*' : 'flesh*', { pos: b.p, ref: 5, gain: 1 }); } const kill = s.damage(n, part, d, b.p); if (!this.m?.real) { this.hud.hit(kill, head); this.vr.hit?.(kill); } if (!this.plain && (first || kill)) this.audio.play('hit', { gain: head ? .5 : .32, rate: head ? 1.25 : 1, vary: 0, wet: 0 });
    if (this.away) { b.told = true; this.snipe.near(b.p); if (kill) this.snipe.down(s); } if (kill) this.killed(s, head ? '頭部' : '', Math.round(s.pos.distanceTo(this.player.pos)));
  }
  killed(s, how, dist) { const M = this.mod, w = this.arms.cur; if (M.leech) this.player.hp = Math.min(100, this.player.hp + M.leech); if (M.give && w.d.cap > 1 && !this.player.dead) w.ammo = Math.min(w.d.cap + w.d.plus, w.ammo + Math.min(M.give, w.d.cap >> 1)); if (M.boom && s.pos && Math.random() < M.boom) this.booms.push({ p: s.pos.clone().setY(.9), t: .22 }); this.support.kill(s, how, dist); this.stats.kills++; if (!this.plain) this.audio.play('kill', { gain: .35, vary: 0, wet: 0 }); if (!this.m?.real) this.hud.feed(`${s.name || '敵'}を${s.metal ? '撃墜' : '排除'} ${how} ${dist}m`.replace('  ', ' ')); this.m?.killed(s); }
  onPlate(t, b) { if (this.away || this.m) { (this.m || this.snipe).plate(t, b); return; } const d = b.dist, q = this.time - t.born; this.range.hits++; this.stats.hits++; const head = b.p.y > .62 + .70; if (head) this.stats.heads++; const pt = Math.round((60 + d * 3) * clamp(1.5 - q * .16, .5, 1.5) * (head ? 1.5 : 1)); this.range.points += pt; this.hud.hit(true, head); this.vr.hit?.(true); this.hud.feed(`+${pt}　${Math.round(d)}m${head ? ' 頭部' : ''}`); }
  onHurt(n, v, owner) { this.m?.real?.hurt(n); this.stats.hurt = (this.stats.hurt || 0) + n; if (owner) this.hud.hurtFrom(owner.pos); this.vr.struck(v, n); this.gfx.fx.hurt = Math.min(1, this.gfx.fx.hurt + n * .022); this.vr.hurt?.(n); }
  /** k: how much of it reaches the player */
  explosion(p, k = 1, { by = '', size = 1, show = false } = {}) { // show: another player's grenade, whose wounds he reports himself
    const foe = by === 'foe', mine = this.stats.kills; this.gas.shake(p); this.m?.jolt?.(p); const at = t1.copy(p).setY(p.y + .3).clone(), P = this.player, d = P.head.distanceTo(p); for (const e of foe || show ? [] : [...this.enemies]) { if (e.dead) continue; const c = e.metal ? e.pos.clone() : e.pos.clone().setY(e.pos.y + 1), q = c.distanceTo(p); if (q > 10) { e.hear(p, 5); continue; } const cov = this.level.blocked(at, c) && this.level.blocked(at, e.eye(V())) ? .12 : 1; const n = 230 * size * this.mod.blast * Math.max(0, 1 - q / 9.5) ** 1.4 * cov; if (n > 3) { const dir = c.clone().sub(p).setY(.7).normalize(); this.stats.hits += 0; if (e.damage(n, 'blast', dir, c)) { this.hud.hit(true); this.killed(e, '爆発', Math.round(e.pos.distanceTo(P.pos))); } else this.hud.hit(false); } } if (this.stats.kills > mine) this.career.blast(by, this.stats.kills - mine);
    if (d < 9.5 && !P.dead && !show) { const cov = this.level.blocked(at, P.head) && this.level.blocked(at, P.chest(V())) ? .12 : 1; const n = 190 * (1 - d / 9.5) ** 1.5 * cov * k; if (n > 2) P.damage(n, t2.subVectors(P.head, p), { pos: p.clone() }); } P.shake = Math.min(1.6, P.shake + 7 / (d + 2)); this.m?.real?.shock(d); if (d < 12) this.audio.ringing(clamp(1 - d / 13, 0, .9));
  }
  // ---------------------------------------------------------------- waves
  /** a free place out of the player's sight */
  spawnPoint(near = 24) { const L = this.level, P = this.player; for (let k = 0; k < 60; k++) { const p = L.cellPos(L.freeCells[Math.random() * L.freeCells.length | 0], V()), d = p.distanceTo(P.pos); if (d < near || d > 62 || this.enemies.some(e => !e.dead && e.pos.distanceTo(p) < 2.5)) continue; if (!L.blocked(t1.copy(p).setY(1.6), P.head) || !L.blocked(t1.copy(p).setY(.6), P.head)) continue; return p; } return null; }
  resupply() { for (const w of Object.values(this.arms.w)) w.reserve = Math.max(w.reserve, w.d.reserve); this.arms.nades = Math.max(3, this.arms.nades); }
  // ---------------------------------------------------------------- frame
  /** the camera whose picture counts: with goggles on it is not the one in the headset */
  get eyeCam() { return this.m?.pilot && this.vr.on && this.state === 'play' ? this.gfx.scope.cam : this.gfx.camera; }
  /** keyboard, mouse or touch to stick positions */
  pilot(dt) { const i = this.input.read(dt), k = this.input.k, a = (...c) => +c.some(q => k.has(q)); this.m.fly(dt, { yaw: -i.dx, pitch: -i.dy, fwd: i.mz, side: i.mx, up: a('Space', 'KeyE') - a('ControlLeft', 'KeyQ', 'KeyC'), boost: i.sprint || i.ads, boom: i.press, go: i.press }); }
  camDir(o) { return this.eyeCam.getWorldDirection(o); }
  menuCam(t) { const c = this.gfx.camera, a = Math.sin(t * .07) * .35; c.position.set(1.0 + a * 2.2, 1.42 + Math.sin(t * .11) * .06, 28.3); c.lookAt(-.2 + a * .3, 1.42, 20); c.fov = 42; c.updateProjectionMatrix(); c.updateMatrixWorld(); }
  flat(dt) {
    const g = this.gfx, P = this.player, A = this.arms, cam = g.camera, i = this.input.read(dt); if (P.dead) { P.update(dt, i); return; } if (this.m?.real?.floored) { Object.assign(i, { mx: 0, mz: 0, jump: false, sprint: false, fire: false, press: false, ads: false, nade: false, reload: false }); i.dx *= .2; i.dy *= .2; }
    const adsW = i.ads && !P.sprint; if (this.away) { i.sprint = false; } const set = A.cur.d.plant && i.ads; if (set) Object.assign(i, { mx: 0, mz: 0, sprint: false, jump: false, crouch: true }); P.update(dt, { ...i, ads: adsW, jump: i.jump && !this.away }); A.plant(P, this.away, set && A.ads > .9 && P.ground && A.sw < 0); const dir = this.camDir(t1).clone(), far = this.away, sn = this.snipe; if (far) { sn.breath = (i.hold && !i.mz) || sn.tapT > 0; if (i.jump) sn.tapT = 4; sn.tapT = (sn.tapT || 0) - dt; if (i.range) sn.measure(P.head.clone(), dir); if (i.farP) { sn.dial(sn.zero + i.farP * 10); this.farT = .35; } else if (i.far && (this.farT -= dt) < 0) { this.farT = .05; sn.dial(sn.zero + i.far * 10); } } if (this.zooming()) { let z = A.cur.zoom; if (i.wheel) z *= 1.18 ** i.wheel; else if (i.swap) { i.swap = false; z = z >= 24.9 ? 5 : z < 9.9 ? 10 : z < 15.9 ? 16 : 25; } if (A.cur.setZoom(z, 47)) this.audio.play('sel', { gain: .25, rate: 1.9, vary: .1 }); } const aimed = far && A.ads > .6 && (sn.scoped(A.cur) || this.mode === 'defend') ? sn.bore(dir, A.cur) : dir; const wall = this.level.ray(P.head, dir, .62);
    if (i.call) this.support.call(P.head, dir); if (this.m?.cards) { const q = i.one ? 0 : i.two ? 1 : i.three ? 2 : -1; if (q >= 0) this.m.choose(q); i.one = i.two = false; } if (i.reload) { A.startReload(); if (A.rel < 0) this.m?.real?.check(); } if (i.range && !far) this.m?.real?.check(); if (i.one) A.select(A.pri); if (i.two) A.select(A.sec); if (i.swap) A.select(A.other); if (i.mode && A.cur.d.sel) { A.cur.auto = !A.cur.auto; this.audio.play('sel', { vary: 0 }); } if (i.torch && !this.m?.use?.()) this.rail();
    if (i.nade && A.nades > 0 && A.nade < 0 && A.rel < 0 && A.sw < 0) { A.nade = 0; A.nades--; this.throwT = .50; this.audio.play('pin'); } if (this.throwT > 0 && (this.throwT -= dt) <= 0) { this.audio.play('throw', { gain: .8 }); const o = P.head.clone().addScaledVector(dir, .45); if (this.level.blocked(P.head, o)) o.copy(P.head); this.nades.throw(o, dir.clone().multiplyScalar(15.5).add(V(0, 3.2, 0)).addScaledVector(P.vel, .7)); }
    if (i.press || i.fire) { if (P.sprint) P.sprint = false; if (i.press) A.interrupt(); if (A.tryFire(i.press, i.fire, P.head, aimed, this.spread())) this.fired(); else if (i.press && (A.cur.ammo === 0 || A.cur.idle) && (A.cur.reserve > 0 || A.cur.idle) && A.rel < 0) setTimeout(() => this.state === 'play' && A.startReload(), 180); }
    A.update(dt, cam, { ads: adsW, sprint: P.sprint && P.speed > 3.4 && !i.fire, blocked: (!!wall && !this.level.legacy) || !!this.m?.real?.busy, speed: P.ground ? P.speed : 0, time: this.time, dx: P.dx, dy: P.dy, lean: P.lean, fall: P.landK * 2 + (P.ground ? 0 : .4), trig: i.fire ? 1 : 0, vel: P.vel, stress: clamp(P.supp * .85 + (P.hp < 45 ? .25 : 0) + (P.stamina < .3 ? .15 : 0), 0, 1), loose: this.bodycam ? 1 : 0 });
    const a = A.ads * A.ads * (3 - 2 * A.ads), B = this.bodycam, f = lerp((B ? 79 : 72) + (P.sprint ? 4 : 0), A.cur.d.fov, a); this.fov = lerp(this.fov || 72, f, 1 - Math.exp(-dt * 18)); g.fx.body = B ? 1 - .5 * a : 0; const Z = g.lensZ = 1 - .20 * g.fx.body, vf = B ? Math.atan(Math.tan(this.fov * Math.PI / 360) / Z) * 360 / Math.PI : this.fov; /* the lens enlarges the middle, so the view behind it is wider */ const asp = cam.aspect < 1 ? 1.18 : 1; if (Math.abs(cam.fov - vf * asp) > .01) { cam.fov = vf * asp; cam.updateProjectionMatrix(); } g.fx.ads = a;
    A.laser(A.cur.d.laser && this.laserOn && A.lower < .4 && A.rel < 0 && A.sw < 0 && A.nade < 0, P.head, dir, this.enemies); t2.set(1, 0, 0).applyQuaternion(cam.quaternion); this.aimTorch(t1.copy(P.head).addScaledVector(dir, this.night && !wall ? .92 : .3).addScaledVector(t2, .07), dir);
  }
  /** the light / laser switch acts on whatever is mounted */
  rail() { const d = this.arms.cur.d; if (d.light || this.night) this.torch = !this.torch; else if (d.laser) this.laserOn = !this.laserOn; else { this.hud.feed('この銃にはライトもレーザーもありません'); return; } this.audio.play('sel', { gain: .6, rate: 1.3 }); }
  aimTorch(p, d) { const T = this.gfx.torch; T.intensity = this.torch && (this.night || this.arms.cur.d.light) ? this.night ? 24 : 95 : 0; T.decay = this.night ? 1.05 : 1.6; T.angle = this.night ? .56 : .42; T.position.copy(p); T.target.position.copy(p).addScaledVector(d, 5); T.updateMatrixWorld(); T.target.updateMatrixWorld(); }
  sunFollow() { const s = this.gfx.sun, c = this.eyeCam; t1.setFromMatrixPosition(c.matrixWorld); this.camDir(t2); const S = this.gfx.scope; if (this.away && S.on && !this.vr.on && this.arms.ads > .8) { if (this.frame % 6 === 0 || !this.spotAt) { const h = this.level.ray(t1, t2, 900); this.spotAt = (this.spotAt || V()).copy(h ? h.point : t1); } t1.copy(this.spotAt); } else { this.spotAt = null; t1.addScaledVector(t2.setY(0).normalize(), this.away ? 6 : 15); } t1.set(Math.round(t1.x * 2) / 2, this.level.floorY(t1.x, t1.z), Math.round(t1.z * 2) / 2); s.target.position.copy(t1); s.position.copy(t1).addScaledVector(G.uSunDir.value, 60); s.updateMatrixWorld(); s.target.updateMatrixWorld(); }
  /** eye adaptation from what the camera is looking at + whether there is a roof above */
  adapt(dt, now) {
    const L = this.level, cam = this.eyeCam, a = this._a ??= Array.from({ length: 6 }, () => V()), h = t3.setFromMatrixPosition(cam.matrixWorld); let sum = 0, w = 0; const q = cam.quaternion, wq = cam.getWorldQuaternion(this._q ??= new THREE.Quaternion());
    for (const [x, y, k] of [[0, 0, 2], [.45, .05, 1], [-.45, .05, 1], [0, -.3, 1], [0, .3, 1]]) { const d = t1.set(x, y, -1).normalize().applyQuaternion(wq), r = L.ray(h, d, 60); let l = 1.25; if (r) { const p = t2.copy(r.point).addScaledVector(r.normal, .15); L.sampleAmb(p, a); l = a.reduce((s, c) => s + c.x * .25 + c.y * .65 + c.z * .1, 0) / 6; const nl = r.normal.dot(G.uSunDir.value); if (nl > 0 && !L.blocked(p, d.copy(p).addScaledVector(G.uSunDir.value, 70))) l += nl * 1.5 * (L.plan?.day ?? 1); } sum += Math.log(l + .02) * k; w += k; }
    this.lum = Math.exp(sum / w); const target = clamp(1.75 * Math.pow(1.0 / this.lum, .80), 1.15, 9.5) * (1 + (this.level === this.yard ? .42 : .5) * (this.indoor || 0)) * (this.night ? 1.45 : 1); this.gfx.lift = this.level !== this.yard ? .22 + .95 * (this.indoor || 0) : this.night ? .55 : .16 + .58 * (this.indoor || 0); if (now || !this.bodycam) { this.evV = 0; this.ev = now ? target : this.ev + (target - this.ev) * (1 - Math.exp(-dt * (target < this.ev ? 2.6 : 1.3))); } else { let e = Math.log(this.ev), v = this.evV || 0; const T = Math.log(target), w = target < this.ev ? 5.2 : 3.4, n = Math.ceil(Math.min(dt, .4) / .02), s = Math.min(dt, .4) / n; for (let i = 0; i < n; i++) { v += (w * w * (T - e) - 1.15 * w * v) * s; e += v * s; } this.evV = v; this.ev = Math.exp(e); } /* the camera hunts for the exposure: late, then a little too far */ this.gfx.exposure = this.ev;
    let roof = 0; for (const [x, z] of [[0, 0], [2, 1], [-1.5, 2], [1, -2]]) if (L.ray(h, t1.set(x, 6, z).normalize(), 14)) roof++; this.indoor += (roof / 4 * (L.roofK ?? 1) - this.indoor) * .35; this.audio.setIndoor(this.indoor);
  }
  /** the picture gets coarser until the chosen frame rate is held; not when the processor is what is slow, a coarser picture would not help it */
  perfTick(dt, cpu) { const p = this.perf, T = 1000 / (this.rate.goal || 40), by = this.rate.goal ? 1.1 : 1; if (!this.auto || document.hidden || this.vr.on) return; if ((p.cool -= dt) > 0) return; p.t += by > 1 ? Math.min(dt, T * .003) : dt; p.c += cpu; if (++p.n < 90) return; const ms = p.t / p.n * 1000, c = p.c / p.n; p.t = p.n = p.c = 0; const g = this.gfx; if (ms > T * by && (by === 1 || c < T)) { if (g.scale > .7) { g.scale = Math.max(.65, g.scale - (ms > T * 1.6 ? .3 : .15)); g.resize(); } else if (g.quality > 0) { g.scale = .85; g.setQuality(g.quality - 1); } p.cool = 1; } }
  tick(ms, frame) { if (!this.vr.on && !this.rate.open(ms)) return; const t0 = performance.now(), dt = clamp((ms - this.last) / 1000, .0005, .1); this.last = ms; this.step(Math.min(dt, .05), frame); this.perfTick(dt, performance.now() - t0); }
  step(real, frame) {
    const g = this.gfx; this.frame++; const play = this.state === 'play', dt = real * (play ? this.pace : 1), held = !!this.m?.versus && this.state === 'pause', live = play || held; /* a match between people does not stop for one player */ if (play) this.m?.early?.(dt); if (play) this.lingerT -= real; this.clock = (this.clock || 0) + real; this.vr.begin(real, frame);
    if (live) { this.time += dt; if (!this.player.dead) this.stats.time += dt; if (held) { if (!this.vr.on) this.player.update(dt, { mx: 0, mz: 0, dx: 0, dy: 0, crouch: this.player.crouched, lean: 0 }); } else if (this.m?.pilot) { if (this.vr.on) this.vr.pilot(dt); else this.pilot(dt); } else if (this.vr.on) this.vr.play(dt); else this.flat(dt); this.m?.frame(dt); if (this.away) this.snipe.update(dt); this.level && this.enemies.forEach(e => e.update(dt)); this.ball.update(dt, this); this.nades.update(dt, this); if (this.m) { this.gas.update(dt); this.support.update(dt); for (let i = this.booms.length - 1; i >= 0; i--) { const b = this.booms[i]; if ((b.t -= dt) < 0) { this.booms.splice(i, 1); this.fx.burst(b.p); this.explosion(b.p, 0, { by: 'perk', size: .55 }); } } } }
    else if (this.state === 'custom') this.custom.update(real);
    else if (this.state === 'menu' || this.state === 'lobby') { if (!this.vr.on) this.menuCam(this.clock); this.extras.forEach((s, i) => { s.update(real); s.turn = 0; }); }
    if (this.state !== 'play') { this.gfx.scope.on = false; if (this.arms.spot) this.arms.spot.visible = false; }
    if (play && this.state === 'play' && this.player.dead && (this.endT -= real) < 0 && !this.m?.versus && !this.m?.real?.next()) this.finish(false);
    if (held || (this.state !== 'pause' && this.state !== 'custom')) { this.range.update(dt); this.fx.update(dt, this.eyeCam); this.look.update(dt, this.state === 'menu' || this.state === 'lobby' ? this.extras : [...this.enemies, ...(this.m?.mates || [])].filter(e => e.s).map(e => e.s)); }
    const F = g.fx, low = play && !this.player.dead ? clamp((45 - this.player.hp) / 45, 0, 1) * .5 : 0; F.hurt += (low - F.hurt) * (1 - Math.exp(-real * 2.2)); F.dead += ((this.player.dead && (play || this.state === 'over') ? 1 : 0) - F.dead) * (1 - Math.exp(-real * 2)); if (!play) F.ads = 0; if (!this.bodycam) { F.body = 0; g.lensZ = 1; }
    this.sunFollow(); if (this.frame % 10 === 1) this.level.cull(this.eyeCam.getWorldPosition(t1), this.vr.on || g.quality < 1); if (this.vr.on && this.frame % 30 === 2) this.look.near(g.camera.getWorldPosition(t1)); if (this.frame % 4 === 1 || this.frame < 4) this.adapt(real * 4, this.frame < 4 || this.lastState !== this.state); this.lastState = this.state; this.audio.listener(this.eyeCam); if (play && !this.vr.on) this.hud.update(real); this.vr.end(real); g.render(real, this.clock);
  }
}
const game = window.game = new Game();
game.load().catch(e => { console.error(e); $('#load p').textContent = '読み込みに失敗しました。ページを再読み込みしてください。（' + (e.message || e) + '）'; });
