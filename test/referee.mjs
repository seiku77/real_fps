// The match rules on their own: node test/referee.mjs
import assert from 'node:assert/strict';
import { Referee, RULES } from '../src/referee.js';
const limits = { rifle: { dmg: 36, rpm: 780, pel: 1 }, m870: { dmg: 19, rpm: 70, pel: 9 } };
const make = (rules = RULES) => { const log = [], r = new Referee(limits, (to, e, except) => log.push({ to, e, except }), rules); r.add(1, 'a'); r.add(2, 'b'); r.add(3, 'c'); r.start(0); for (const id of [1, 2, 3]) assert(r.msg(id, { k: 'spawn' }, 0)); return { r, log, last: k => log.filter(x => x.e.k === k).at(-1) }; };
const shot = { k: 'shot', w: 'rifle', o: [0, 1, 0], d: [0, 0, 1] }, hit = (to, n = 36, part = 'torso') => ({ k: 'hit', to, n, part });
const kill = (r, a, b, now) => { for (let i = 0; i < 3; i++) { assert(r.msg(a, shot, now + i * .1)); assert(r.msg(a, hit(b), now + i * .1)); } };

let { r, last } = make();
assert(r.msg(1, shot, 2)); assert(r.msg(1, hit(2), 2), 'a hit after a shot'); assert.equal(last('hp').to, 2); assert.equal(last('hp').e.hp, 64);
assert(!r.msg(1, hit(2), 2.01), 'no second hit from one bullet');
r.msg(1, shot, 2.1); assert(!r.msg(1, hit(2, 500), 2.1), 'more damage than the gun can do'); assert(!r.msg(1, hit(2, NaN), 2.1)); assert(!r.msg(1, hit(1), 2.1), 'not oneself');
assert(Math.abs(r.health(r.players.get(2), 2 + RULES.wait + 1) - 78) < 1e-9, 'wounds close after a while');
assert(!r.msg(1, { ...shot, w: 'cannon' }, 2.2), 'unknown gun'); assert(!r.msg(1, { ...shot, w: '__proto__' }, 2.2));
let n = 0; for (let i = 0; i < 200; i++) if (r.msg(3, shot, 3)) n++; assert(n >= 4 && n <= 25, 'no faster than the gun fires: ' + n);

({ r, last } = make()); r.msg(1, shot, .5); assert(!r.msg(1, hit(2), .5), 'just come in: cannot be hurt'); r.msg(2, shot, .6); r.msg(1, shot, .7); assert(r.msg(1, hit(2), .7), 'firing gives the protection up');
({ r, last } = make()); kill(r, 1, 2, 2); assert.deepEqual([last('kill').e.a, last('kill').e.b], [1, 2]); assert.equal(r.players.get(1).kills, 1); assert.equal(r.players.get(2).deaths, 1);
assert(!r.msg(2, shot, 2.5), 'the dead do not shoot'); r.msg(3, shot, 2.5); assert(!r.msg(3, hit(2), 2.5), 'the dead are not hit');
assert(!r.msg(2, { k: 'spawn' }, 3), 'too soon'); assert(r.msg(2, { k: 'spawn' }, 5.4)); r.msg(3, shot, 5.5); assert(!r.msg(3, hit(2), 5.5), 'protected again');

({ r, last } = make()); assert(!r.msg(1, hit(2, 100, 'blast'), 2), 'no blast without a grenade'); assert(r.msg(1, { k: 'nade', o: [0, 1, 0], v: [1, 1, 1] }, 2)); assert(r.msg(1, hit(2, 40, 'blast'), 5)); assert(!r.msg(1, hit(2, 40, 'blast'), 5), 'one grenade hurts a man once'); assert(r.msg(1, hit(3, 200, 'blast'), 5)); assert.equal(r.players.get(1).kills, 1);
assert(r.msg(1, { k: 'self', n: 150 }, 5.1)); assert.deepEqual([r.players.get(1).deaths, r.players.get(1).kills], [1, 1], 'own grenade costs no point');

({ r, last } = make({ ...RULES, goal: 2 })); kill(r, 1, 2, 2); kill(r, 1, 3, 3); assert.equal(r.phase, 'end'); assert.equal(last('phase').e.list[0].id, 1);
({ r, last } = make({ ...RULES, time: 10 })); kill(r, 3, 2, 2); r.tick(9.9); assert.equal(r.phase, 'play'); r.tick(10); assert.equal(r.phase, 'end'); assert.deepEqual(last('phase').e.list.map(p => p.id), [3, 1, 2], 'fewer deaths ranks higher among equals');
assert(!r.msg(1, shot, 11)); r.start(20); assert(!r.msg(1, shot, 20), 'not before coming in'); assert.equal(r.players.get(3).kills, 0, 'a new match starts from nothing');
r.add(4, 'late'); assert.equal(r.players.get(4).alive, false); assert(r.msg(4, { k: 'spawn' }, 20.1), 'a late comer may come in at once');
console.log('referee ok');
