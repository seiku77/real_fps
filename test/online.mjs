// Matches between people, end to end: npm run test:online
// Needs the game on :8080 (npm start) and the room server on :8787 (cd server && npx wrangler dev --port 8787), and Playwright.
import { createRequire } from 'node:module'; import { readFileSync } from 'node:fs'; import assert from 'node:assert/strict';
import './referee.mjs';
const require = createRequire(import.meta.url), { chromium } = require('playwright'), URL_ = process.env.URL || 'http://localhost:8080/', ROOMS = process.env.ROOMS || 'http://localhost:8787', SHOTS = process.env.SHOTS;
const args = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-features=WebRtcHideLocalIpsWithMdns'];
const only = process.argv[2], tests = {}, sleep = ms => new Promise(r => setTimeout(r, ms));
assert.equal(await fetch(ROOMS + '/ping', { headers: { Origin: 'http://localhost:8080' } }).then(r => r.text()).catch(() => ''), 'pong', 'the room server is not running on ' + ROOMS);

tests.server = async () => {
  const O = 'http://localhost:8080', make = async () => (await (await fetch(ROOMS + '/new', { method: 'POST', headers: { Origin: O } })).json()).code;
  assert.equal((await fetch(ROOMS + '/new', { method: 'POST', headers: { Origin: 'https://example.com' } })).status, 403);
  const join = (code, key, v = 1) => new Promise(done => { const ws = new WebSocket(ROOMS.replace('http', 'ws') + '/room/' + code, { headers: { Origin: O } }); ws.onopen = () => ws.send(JSON.stringify({ t: 'hello', key, v, name: 'x'.repeat(40) })); ws.onmessage = e => { const m = JSON.parse(e.data); if (m.t === 'welcome' || m.t === 'no') done({ ws, m }); }; });
  assert.equal((await join('ZZZZZ', 'k')).m.why, 'none');
  const code = await make(), all = []; assert.match(code, /^[A-HJ-NP-Z2-9]{5}$/);
  for (let i = 0; i < 8; i++) all.push(await join(code, 'k' + i)); assert.deepEqual(all.map(a => a.m.t), Array(8).fill('welcome')); assert.equal(all[7].m.host, all[0].m.you); assert.equal(all[0].m.players[0].name.length, 12);
  assert.equal((await join(code, 'k9')).m.why, 'full'); assert.equal((await join(await make(), 'k', 1)).m.t, 'welcome');
  const other = await make(); await join(other, 'a', 1); assert.equal((await join(other, 'b', 2)).m.why, 'version');
  // a guest may speak to the host only
  const heard = []; all[2].ws.addEventListener('message', e => heard.push(e.data)); all[1].ws.send(JSON.stringify({ t: 'r', to: all[2].m.you, d: 'x' })); await sleep(300); assert.equal(heard.length, 0);
  // the host leaves: the next one takes over
  const next = new Promise(done => all[1].ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.t === 'host') done(m.id); })); all[0].ws.send(JSON.stringify({ t: 'leave' })); assert.equal(await next, all[1].m.you);
  for (const a of all) a.ws.close();
};

/** a player in a browser of his own. The game runs without drawing, at its own pace, so that three fit on one machine */
const xr = () => readFileSync(new URL('../node_modules/iwer/build/iwer.min.js', import.meta.url), 'utf8') + ';{const d=new IWER.XRDevice(IWER.metaQuest3,{stereoEnabled:false});d.installRuntime({forceInstall:true});window.xrdev=d;d.position.set(0,1.62,0);}';
const open = async (name, code, { relay = false, phone = false, vr = false } = {}) => {
  const b = await chromium.launch({ args }), c = await b.newContext(phone ? { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true } : { viewport: { width: 800, height: 450 } }); if (vr) await c.addInitScript(xr()); const p = await c.newPage(), errors = [], sent = { n: 0, on: false };
  if (relay) await c.addInitScript(() => { delete window.RTCPeerConnection; window.RTCPeerConnection = undefined; });
  p.on('pageerror', e => errors.push(e.message)); p.on('console', m => m.type() === 'error' && !/favicon|stun|ERR_/i.test(m.text() + m.location().url) && errors.push(m.text()));
  p.on('websocket', ws => ws.on('framesent', f => { if (sent.on && f.payload !== 'ping') sent.n++; }));
  await p.goto(URL_ + (code ? '?room=' + code : '')); await p.waitForFunction(`window.game?.state === "${code ? 'lobby' : 'menu'}"`, null, { timeout: 90000 });
  await p.evaluate(() => { const g = game.gfx; g.renderer.setAnimationLoop(null); g.draw = g.render; g.render = () => {}; game.input.lock = () => {}; let last = performance.now(); setInterval(() => { const t = performance.now(), dt = Math.min(.05, (t - last) / 1000); last = t; game.step(dt); }, 33); });
  const press = s => phone ? p.tap(s) : p.click(s);
  if (!code) await press('#b-versus'); await p.fill('#l-name', name); await press(code ? '#l-enter' : '#l-create'); await p.waitForSelector('#l-room:not([hidden])', { timeout: 20000 });
  return { b, p, errors, sent, name, code: await p.textContent('#l-show') };
};
const shot = async (x, name) => { if (!SHOTS) return; await x.p.evaluate(() => { const g = game.gfx; g.render = g.draw; game.step(1 / 60); game.step(1 / 60); }); await x.p.screenshot({ path: `${SHOTS}/${name}.png` }); await x.p.evaluate(() => { game.gfx.render = () => {}; }); };
const until = (x, f, arg, timeout = 30000) => x.p.waitForFunction(f, arg, { timeout, polling: 100 });
const stand = (x, at) => x.p.evaluate(([x, z]) => { const P = game.player; P.pos.set(x, 0, z); P.vel.set(0, 0, 0); P.yaw = 0; P.pitch = 0; }, at);
/** what one player sees of another */
const seen = (x, name) => x.p.evaluate(n => { const r = [...game.m.others.values()].find(r => r.name === n); return r && { x: r.pos.x, z: r.pos.z, dead: r.dead, shown: r.shown, lag: r.lag }; }, name);
const score = x => x.p.evaluate(() => Object.fromEntries(game.lobby.ses.list().map(p => [p.name, [p.kills, p.deaths]])));
/** hold the trigger on the man of that name until he falls */
const kill = (x, name) => x.p.evaluate(async n => {
  const P = game.player, A = game.arms, I = game.input, r = () => [...game.m.others.values()].find(r => r.name === n);
  for (let i = 0; i < 200; i++) {
    const t = r(); if (!t || t.dead) return true; const d = t.pos.clone().setY(t.pos.y + 1.2).sub(P.head); P.yaw = Math.atan2(-d.x, -d.z); P.pitch = Math.atan2(d.y, Math.hypot(d.x, d.z)); P.recP = P.recY = P.recVP = P.recVY = 0;
    A.cur.ammo = 30; I.ads = true; I.fire = true; I.edge.add('fire'); await new Promise(q => setTimeout(q, 100)); I.fire = false; await new Promise(q => setTimeout(q, 60));
  }
  return false;
}, name);

const match = async (opts, tag) => {
  const A = await open('赤井', null, opts), B = await open('馬場', A.code, opts), C = await open('千田', A.code, opts), all = [A, B, C];
  for (const x of all) await until(x, () => game.lobby.ses.players.size === 3);
  const way = opts.relay ? ['relay'] : ['lan', 'direct']; await until(A, w => game.lobby.ses.list().filter(p => p.id !== game.lobby.ses.id).every(p => w.includes(p.route) && p.ping >= 0), way);
  console.log(tag, 'routes', await A.p.evaluate(() => game.lobby.ses.list().map(p => p.route)));
  await shot(B, tag + '-lobby');
  await A.p.click('#l-start'); for (const x of [B, C]) { await until(x, () => !document.querySelector('#l-field').hidden); await x.p.click('#l-field'); }
  for (const x of all) await until(x, () => game.state === 'play' && game.m.others.size === 2 && [...game.m.others.values()].every(r => r.shown));
  await sleep(2000); A.sent.on = B.sent.on = C.sent.on = true;
  await stand(A, [1.6, 30.5]); await stand(B, [-.5, 21]); await stand(C, [6, 30]); await sleep(1200);
  const at = await seen(A, '馬場'); assert(Math.hypot(at.x + .5, at.z - 21) < .3, 'position agrees: ' + JSON.stringify(at));
  // walking: the other sees him move evenly, a moment behind
  await B.p.evaluate(() => game.input.k.add('KeyD')); await sleep(700); const [me, he] = [await B.p.evaluate(() => game.player.pos.x), await seen(A, '馬場')]; await B.p.evaluate(() => game.input.k.delete('KeyD')); console.log(tag, 'moving: behind by', (me - he.x).toFixed(2), 'm, delay', he.lag.toFixed(0), 'ms'); assert(me - he.x > -.3 && me - he.x < 2);
  await stand(B, [-.5, 21]); await sleep(1500); await shot(A, tag + '-see');
  assert(await kill(A, '馬場'), 'the shots tell'); await until(B, () => game.player.dead && game.player.hp === 0);
  for (const x of all) await until(x, () => game.lobby.ses.list()[0].kills === 1);
  for (const x of all) assert.deepEqual(await score(x), { 赤井: [1, 0], 馬場: [0, 1], 千田: [0, 0] });
  await shot(A, tag + '-kill'); await A.p.evaluate(() => { game.m.boardOn = true; }); await sleep(200); await shot(A, tag + '-board'); await A.p.evaluate(() => { game.m.boardOn = false; });
  await until(B, () => !game.player.dead && game.player.hp === 100, null, 15000); for (const x of [A, C]) await until(x, () => [...game.m.others.values()].every(r => !r.dead));
  // a grenade: the thrower reports the wounds, the others only see it
  await stand(C, [6, 30]); await stand(B, [-10, 10]); await sleep(2000); await A.p.evaluate(async () => { const { Vector3 } = await import('three'), c = [...game.m.others.values()].find(r => r.name === '千田'); game.nades.throw(c.pos.clone().add(new Vector3(0, .5, .8)), new Vector3(0, 0, 0)); game.player.pos.set(-12, 0, 30); });
  await until(C, () => game.player.hp < 100 || game.player.dead, null, 15000); assert.equal(await B.p.evaluate(() => game.player.hp), 100);
  // nothing goes over the room server during a direct match
  if (!opts.relay) assert.equal(all.reduce((n, x) => n + x.sent.n, 0), 0, 'no traffic through the server'); else assert(A.sent.n > 20);
  // one player pauses: the match goes on
  await B.p.evaluate(() => game.pause()); await sleep(1000); await stand(A, [1.6, 30.5]); await stand(B, [-.5, 21]); await sleep(1500); assert(await kill(A, '馬場'), 'a paused player can be hit'); await until(B, () => game.player.dead); await until(B, () => !game.player.dead, null, 15000); await B.p.click('#b-resume');
  // time runs out, everyone sees the result, and again in the same room
  await A.p.evaluate(() => { game.lobby.ses.ref.endAt = 0; }); for (const x of all) await until(x, () => game.state === 'over');
  assert.equal(await A.p.textContent('#over h2'), '優勝'); await shot(A, tag + '-result');
  for (const x of all) await x.p.click('#b-again'); for (const x of all) await until(x, () => game.state === 'lobby' && !game.m);
  await A.p.click('#l-start'); for (const x of [B, C]) { await until(x, () => !document.querySelector('#l-field').hidden); await x.p.click('#l-field'); }
  for (const x of all) await until(x, () => game.state === 'play' && game.m.others.size === 2);
  for (const x of all) assert.deepEqual(Object.values(await score(x)), [[0, 0], [0, 0], [0, 0]]);
  // 150 ms there and back
  for (const x of all) await x.p.evaluate(() => { const n = game.lobby.ses.net; for (const f of ['send', 'pos']) { const o = n[f].bind(n); n[f] = (...a) => setTimeout(() => o(...a), 75); } });
  await stand(A, [1.6, 30.5]); await stand(B, [-.5, 21]); await stand(C, [6, 30]); await sleep(2500); assert(await kill(A, '馬場'), 'hits count with delay'); for (const x of all) await until(x, () => game.lobby.ses.list()[0].kills === 1);
  // the host leaves: the match ends for the others, one of them takes over, and they can play on
  await A.p.evaluate(() => game.toMenu()); for (const x of [B, C]) await until(x, () => game.state === 'over' && game.lobby.ses.players.size === 2);
  assert.equal(await B.p.textContent('#over h2'), '部屋主が抜けました'); for (const x of [B, C]) await x.p.click('#b-again');
  await until(B, () => game.lobby.ses.isHost && !document.querySelector('#l-start').disabled && !document.querySelector('#l-start').hidden); await B.p.click('#l-start'); await until(C, () => !document.querySelector('#l-field').hidden); await C.p.click('#l-field');
  for (const x of [B, C]) await until(x, () => game.state === 'play' && game.m.others.size === 1 && [...game.m.others.values()][0].shown);
  // the last guest closes his tab
  await C.p.close(); await until(B, () => game.lobby.ses.players.size === 1 && game.m.others.size === 0);
  for (const x of all) { assert.deepEqual(x.errors, [], x.name); await x.b.close(); }
};
tests.direct = () => match({}, 'direct');
tests.relay = () => match({ relay: true }, 'relay');

/** a phone and a headset in the same room as a desktop */
tests.devices = async () => {
  const A = await open('机'), B = await open('電話', A.code, { phone: true }), C = await open('頭', A.code, { vr: true });
  for (const x of [A, B, C]) await until(x, () => game.lobby.ses.players.size === 3);
  // the headset page draws for itself once it is in VR
  await C.p.click('#l-vr'); await until(C, () => game.vr.on && game.state === 'lobby'); const names = () => C.p.evaluate(() => game.vr.btns.map(b => b.t));
  assert.deepEqual(await names(), ['部屋を出る']);
  await A.p.click('#l-start'); await until(B, () => game.state === 'play' && game.m?.versus, null, 30000); await until(C, () => game.state === 'play' && game.m?.versus);
  for (const x of [A, B, C]) await until(x, () => game.m.others.size === 2 && [...game.m.others.values()].every(r => r.shown));
  await B.p.tap('#hud .obj'); await until(B, () => !document.querySelector('#h-board').hidden); await shot(B, 'phone-board'); await B.p.tap('#hud .obj'); await until(B, () => document.querySelector('#h-board').hidden); await shot(B, 'phone-play');
  await C.p.evaluate(() => game.pause()); await until(C, () => game.state === 'pause'); assert.deepEqual(await names(), ['再開', '部屋を出る']); await C.p.evaluate(() => game.resume());
  await A.p.evaluate(() => { game.lobby.ses.ref.endAt = 0; }); for (const x of [A, B, C]) await until(x, () => game.state === 'over');
  assert.deepEqual(await names(), ['待合室へ', '部屋を出る']); await shot(B, 'phone-result'); await B.p.tap('#b-again'); await until(B, () => game.state === 'lobby'); await shot(B, 'phone-lobby');
  await C.p.evaluate(() => game.vr.btns[1].f()); await until(C, () => game.state === 'menu' && !game.lobby.ses); await until(A, () => game.lobby.ses.players.size === 2);
  for (const x of [A, B, C]) { assert.deepEqual(x.errors, [], x.name); await x.b.close(); }
};

/** eight in a match: what the seven others cost each frame */
tests.crowd = async () => {
  const x = await open('一人'); const r = await x.p.evaluate(async () => {
    const { Versus, Remote } = await import('./src/versus.js'), P = game.player, id = game.lobby.ses.id; game.versus(new Versus(game, game.lobby.ses));
    const time = () => { const t = performance.now(); for (let i = 0; i < 120; i++) { for (const r of game.m.others.values()) r.push({ t: performance.now() >>> 0, x: r.id - 4, y: 0, z: 22, yaw: 0, pitch: 0, lean: 0, flags: 0, w: r.id % 3 }); game.step(1 / 60); } return (performance.now() - t) / 120; };
    const alone = time(); for (let i = 2; i <= 8; i++) { const r = new Remote(game, i + id * 0, 'p' + i, null); r.hold('rifle'); game.m.others.set(i, r); game.enemies.push(r); }
    const full = time(), g = game.gfx; g.render = g.draw; game.step(1 / 60); return { alone, full, calls: g.renderer.info.render.calls, shown: [...game.m.others.values()].filter(r => r.shown).length };
  }); console.log('crowd', r); assert.equal(r.shown, 7); assert(r.full - r.alone < 8, 'seven others cost less than 8 ms a frame'); await x.p.evaluate(async () => { const g = game.gfx, P = game.player, W = [0, 1, 2, 4, 5, 7, 9]; g.render = () => {}; P.pos.set(0, 0, 26.5); P.yaw = 0; P.pitch = -.06; for (let k = 0; k < 40; k++) { let i = 0; for (const r of game.m.others.values()) { r.push({ t: performance.now() >>> 0, x: (i - 3) * .95, y: 0, z: 22.5, yaw: Math.PI + (i - 3) * .12, pitch: 0, lean: 0, flags: i === 6 ? 1 : 0, w: W[i] }); i++; } game.step(1 / 60); await new Promise(q => setTimeout(q, 16)); } });
  await shot(x, 'crowd'); assert.deepEqual(x.errors, []); await x.b.close();
};

for (const [k, f] of Object.entries(tests)) if (!only || only === k) { await f(); console.log('ok', k); }
process.exit(0);
