// Headless end-to-end check: npm test  (needs a server on :8080, Playwright and iwer)
import { createRequire } from 'node:module'; import { readFileSync } from 'node:fs'; import assert from 'node:assert/strict';
const require = createRequire(import.meta.url), { chromium } = require('playwright'), URL_ = process.env.URL || 'http://localhost:8080/';
const args = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const only = process.argv[2], tests = {};
const open = async (opts = {}, init) => {
  const b = await chromium.launch({ args }), p = await (await b.newContext({ viewport: { width: 640, height: 360 }, ...opts })).newPage(), errors = []; p.on('pageerror', e => errors.push(e.message)); p.on('console', m => m.type() === 'error' && errors.push(m.text())); if (init) await p.addInitScript(init);
  await p.goto(URL_); await p.waitForFunction('window.game?.state === "menu"', null, { timeout: 60000 }); return { b, p, errors };
};
const manual = `game.gfx.renderer.setAnimationLoop(null); game.input.lock = () => {}; game.gfx.render = () => {}; window.adv = (n, f) => { for (let i = 0; i < n; i++) { f?.(i); game.step(1 / 60); } };`;

tests.combat = async () => {
  const { b, p, errors } = await open(); await p.evaluate(manual);
  const r = await p.evaluate(async () => {
    const { Enemy, DIFF } = await import('./src/enemy.js'), P = game.player, o = {}; game.start('ops'); game.next = 1e9; adv(5);
    const e = new Enemy(game, P.pos.clone().set(-.5, 0, 21), DIFF.normal); e.yaw = 0; game.enemies.push(e);
    const aim = h => { const d = e.pos.clone().setY(h).sub(P.head); P.yaw = Math.atan2(-d.x, -d.z); P.pitch = Math.atan2(d.y, Math.hypot(d.x, d.z)); P.recP = P.recY = P.recVP = P.recVY = 0; };
    let fired = 0; const f = game.ball.fire; game.ball.fire = function (...a) { if (!a[4]) fired++; return f.apply(this, a); }; adv(360, () => aim(1.2)); o.enemyFired = fired; o.hurt = P.hp < 100 || P.lastHit > 0; P.hp = 100;
    game.input.ads = true; adv(30, () => aim(1.2)); game.input.fire = true; game.input.edge.add('fire'); adv(90, () => { P.hp = 100; if (!e.dead) aim(1.2 - e.s.crouch * .4); }); game.input.fire = false; o.dead = e.dead; o.kills = game.stats.kills; o.ammo = game.arms.cur.ammo;
    adv(120); o.fell = e.s.P.hd.y < .8; game.input.edge.add('KeyR'); adv(200); o.reloaded = game.arms.cur.ammo; game.input.edge.add('KeyG'); adv(40); o.nade = game.nades.list.length; adv(260); o.nadeGone = game.nades.list.length === 0;
    game.input.edge.add('Digit2'); adv(60); o.weapon = game.arms.cur.k; P.damage(500, P.vel, null); o.playerDead = P.dead; adv(30); return o;
  }); console.log('combat', r); assert(r.enemyFired > 0 && r.hurt, 'enemy shoots and can hit'); assert(r.dead && r.kills === 1 && r.fell, 'enemy is killed and falls'); assert(r.ammo < 30 && r.reloaded >= 30, 'reload'); assert(r.nade === 1 && r.nadeGone, 'grenade'); assert.equal(r.weapon, 'pistol'); assert(r.playerDead); assert.deepEqual(errors, []); await b.close();
};
tests.waves = async () => { // walk through all six waves by killing whatever spawns
  const { b, p, errors } = await open(); await p.evaluate(manual); const r = await p.evaluate(() => { game.start('ops'); game.player.damage = () => {}; let w = 0; for (let i = 0; i < 60 * 200 && game.state === 'play'; i++) { game.step(1 / 60); w = Math.max(w, game.wave); if (i % 90 === 0) for (const e of game.enemies) if (!e.dead) { e.damage(999, 'torso', e.pos.clone().set(0, 0, -1), e.eye()); game.stats.kills++; break; } } return { w, state: game.state, kills: game.stats.kills, title: document.querySelector('#over h2').textContent }; });
  console.log('waves', r); assert.equal(r.w, 6); assert.equal(r.state, 'over'); assert.equal(r.kills, 36); assert.equal(r.title, '制圧完了'); assert.deepEqual(errors, []); await b.close();
};
tests.vr = async () => {
  const init = readFileSync(new URL('../node_modules/iwer/build/iwer.min.js', import.meta.url), 'utf8') + ';{const d=new IWER.XRDevice(IWER.metaQuest3,{stereoEnabled:false});d.installRuntime({forceInstall:true});window.xr=d;d.position.set(0,1.62,0);d.controllers.left.position.set(.1,1.42,-.62);d.controllers.right.position.set(.13,1.36,-.3);}';
  const { b, p, errors } = await open({}, init); await p.click('#b-vr'); await p.waitForFunction('game.vr.on && game.vr.hp && game.vr.btns'); await p.evaluate(() => { game.vr.btns[0].f(); game.next = 1e9; }); await p.waitForFunction('game.arms.root.visible && game.state === "play"'); await p.waitForTimeout(500);
  await p.evaluate(() => xr.controllers.left.updateButtonValue('squeeze', 1)); await p.waitForFunction('game.vr.two'); await p.evaluate(() => xr.controllers.right.updateButtonValue('trigger', 1)); await p.waitForFunction('game.stats.shots > 1'); await p.evaluate(() => xr.controllers.right.updateButtonValue('trigger', 0)); await p.waitForTimeout(400);
  await p.evaluate(() => { xr.controllers.right.updateButtonValue('b-button', 1); }); await p.waitForFunction('!game.arms.cur.magIn'); await p.waitForFunction('game.arms.cur.magIn && game.arms.cur.ammo >= 30', null, { timeout: 60000 });
  const cam = await p.evaluate(() => { const c = game.gfx.camera.matrixWorld.elements, h = game.vr.head.p; return Math.hypot(c[12] - h.x, c[13] - h.y, c[14] - h.z); }); assert(cam < .05, 'eye follows the rig'); await p.evaluate(() => game.gfx.renderer.xr.getSession().end()); await p.waitForFunction('!game.vr.on && game.state === "pause"'); console.log('vr ok'); assert.deepEqual(errors, []); await b.close();
};
tests.touch = async () => {
  const { b, p, errors } = await open({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true }); await p.tap('#b-ops'); await p.waitForFunction('game.state === "play" && game.input.touch'); await p.waitForTimeout(600); await p.evaluate('game.next = 1e9'); if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT }); await p.tap('.tb-fire'); await p.waitForFunction('game.stats.shots > 0'); await p.tap('.tb-pause'); await p.waitForFunction('game.state === "pause"'); console.log('touch ok'); assert.deepEqual(errors, []); await b.close();
};
for (const [k, f] of Object.entries(tests)) if (!only || only === k) await f();
console.log('ok');
