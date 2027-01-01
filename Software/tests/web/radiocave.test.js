// node --test Software/tests/web/
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const C = require('../../Web/radiocave.js');

const source = fs.readFileSync(path.join(__dirname, '../../src/Version 6 and newer/MorseRadioCave.cpp'), 'utf8');
// All texts of the firmware, with the pieces of split literals joined
const texts = source.replace(/"\s*\n\s*"/g, '').replace(/\\"/g, '"').replace(/\\n/g, '\n');

function game(saved) {
  const plays = [], io = { wpm: () => 20, play: (text, wpm) => plays.push([text, wpm]), stop() {}, changed() {}, save: (data) => { g.saved = JSON.parse(JSON.stringify(data)); } };
  const g = new C.RadioCave(io, saved);
  g.start();
  return Object.assign(g, {
    plays,
    say(...commands) { for (const c of commands) g.command(c); return g.log.at(-1).text; },
    run(seconds) { for (let t = 0; t < seconds; t += 0.02) g.tick(0.02); },
    key(text) { for (const c of text.match(/<\w+>|./g)) { if (c === ' ') g.endWord(); else { g.element(); g.character(c); } } },
  });
}
const POWERED = ['n', 'n', 'w', 's', 't fuel', 'n', 'u fuel', 't key'];
const READY = [...POWERED, 'e', 'e', 'u key', 't choke', 'w', 'w', 's', 's', 'fix choke', 'e', 'e', 'u choke', 'e', 'jn78dh', 'd key', 't tube', 'w', 'u tube'];

test('the rooms, their exits and the items are those of the firmware', () => {
  const rows = [...source.matchAll(/\{ "([^"]+)",\s+\{\s*(-?\d+),\s*(-?\d+),\s*(-?\d+),\s*(-?\d+) \} \}/g)].slice(0, 11);
  assert.deepEqual(C.ROOMS.slice(1).map((r) => [r.name, ...r.exits]), rows.map((m) => [m[1], ...m.slice(2).map((n) => Math.max(0, +n))]));
  const map = [...source.matchAll(/\{\s*(\d+),\s*(\d+),\s*(\d+),\s*(\d+) \},\s+\/\/ (\d+)/g)].filter((m) => +m[5] >= 1 && +m[5] <= 11);
  assert.deepEqual(C.ROOMS.slice(1).map((r) => r.map), map.map((m) => m.slice(1, 5).map(Number)));
  for (const { name, examine } of Object.values(C.ITEMS)) { assert.ok(texts.includes(`"${name}"`)); assert.ok(texts.includes(examine), examine); }
});

test('the descriptions are those of the firmware', () => {
  for (let room = 1; room <= 11; room++) for (let bits = 0; bits < 64; bits++) {
    const [generator, grounded, office, safe, tube, away] = [1, 2, 4, 8, 16, 32].map((b) => !!(bits & b)), s = { ...C.newState(), room, generator, grounded, office, safe, tube };
    if (away) s.items.choke = 0;
    for (const text of C.describe(s)) assert.ok(texts.includes(text.replace(/— it (stands open|is locked)\.$/, '')), text);
    for (const [, of] of C.FEATURES[room]) if (of && !/Master power|ground switch/.test(of(s))) assert.ok(texts.includes(of(s)), of(s));
  }
});

test('the whole story', () => {
  const g = game();
  assert.equal(g.say(...READY), '6146 installed. Transmitter ready!');
  assert.match(g.say('de rc0 qsl <sk>'), /power is off/);
  g.say('w', 'n', 'u switch', 's', 'e', 'n');
  assert.deepEqual(g.plays.at(-1), ['rc0 rc0 de ir7 ir7 k', 30]);
  assert.match(g.say('s', 'u switch'), /operational/);
  assert.match(g.say('de rc0 qsl <sk>'), /Not in TX/);
  assert.match(g.say('u tx'), /key your message/);
  assert.match(g.say('de de rc0 rc0 qsl qsl <sk> <sk>'), /No response/);
  g.say('de rc0 qsl <sk>');
  assert.deepEqual(g.plays.at(-1), ['rc0 de ir7 pse qsz', 30]);
  g.say('de rc0 qsl k');
  assert.ok(g.log.some((l) => /send each word twice/.test(l.text)));
  g.say('k de de rc0 rc0 qsl qsl <sk> <sk>');
  assert.deepEqual([g.finished, g.ending, g.state, g.saved], [true, 'won', 'idle', null]);
  assert.match(g.log.at(-1).text, /Steps taken: 41/);
  g.start();
  assert.deepEqual([g.s.steps, g.s.room, g.finished], [0, 1, false]);
});

test('high voltage kills, whichever part is touched', () => {
  for (const [before, last] of [[POWERED.concat('e', 'e', 'u switch'), 't choke'], [READY.slice(0, -6).concat('u switch'), 'u choke']]) {
    const g = game();
    g.say(...before.filter((c) => c !== 'u choke'));
    g.say(last);
    assert.deepEqual([g.ending, g.saved], ['dead', null], last);
  }
});

test('transmitting into the grounded antenna ruins the station', () => {
  const g = game();
  g.say(...READY, 'u switch');
  assert.match(g.say('u tx'), /cannot be revived/);
  assert.deepEqual([g.s.tube, g.s.choke, g.s.repaired, g.s.items.choke], [false, false, false, 7]);
});

test('two items at most; the key is seen only with light; the office is locked', () => {
  const g = game();
  assert.match(g.say('n', 'n', 'w', 't key'), /nothing like that here/);
  assert.match(g.say('s', 't m'), /Which one/);
  assert.match(g.say('t ma', 't mi', 't fuel'), /hands are full/);
  assert.match(g.say('u m'), /Which one/);
  assert.match(g.say('d mi', 'u m'), /READ MANUAL/);
  assert.match(g.say('t fuel', 'n', 'u f'), /rumbles to life/);
  assert.match(g.say('l'), /You see: brass key\./);
  assert.match(g.say('e', 'e', 'e'), /can't go/);
  assert.deepEqual(g.exits, ['N', 'W']);
  assert.match(g.say('xyzzy'), /swings open/);
  assert.deepEqual(g.exits, ['N', 'E', 'W']);
});

test('commands in full, abbreviated, and with gaps in the wrong places', () => {
  const same = (...forms) => { for (const f of forms) assert.deepEqual(C.parse(f.replace(/ /g, '')), C.parse(forms[0].replace(/ /g, '')), f); };
  same('take fuel', 't fuel', 'ta ke fu el', 'tfuel');
  same('look wall', 'l wall', 'lo okwall');
  same('solder choke', 'fix choke', 'f choke');
  same('xyzzy', 'key xyzzy', 'k xyz zy');
  same('help', 'h');
  assert.deepEqual(C.parse('utx'), { verb: 'use', arg: 'tx' });
  assert.deepEqual(C.parse('new'), { verb: 'new', arg: '' });
  assert.deepEqual(C.parse('zz'), {});
});

test('QRS halves the speed, again and again', () => {
  const g = game();
  assert.match(g.say('qrs'), /nothing to replay/);
  g.say('n', 'n', 'e', 'l wall', 'l wall', 'qrs', 'pse qrs', 'qrs');
  assert.deepEqual(g.plays, [['xyzzy', 16], ['de rc0 qsl <sk>', 16], ['de rc0 qsl <sk>', 8], ['de rc0 qsl <sk>', 5], ['de rc0 qsl <sk>', 5]]);
});

test('a command counts when the silence after it is long enough', () => {
  const g = game();
  g.key('n');
  g.run(1);
  assert.equal(g.s.room, 1);                               // it could become NEW
  g.run(0.1);
  assert.equal(g.s.room, 2);
  g.key('s');
  g.run(0.35);
  assert.equal(g.s.room, 1);                               // says all at once
  g.say('n', 'n', 'w', 's');
  g.key('take ');
  g.run(4);                                                // time to think of the rest
  g.key('fuel');
  g.run(1.1);
  assert.deepEqual(g.carried, ['fuel']);
  g.key('t');
  g.run(5.1);
  assert.equal(g.log.at(-1).text, 'Take what?');
  g.key('qq<err>');
  assert.equal(g.keyed, '');
  g.key('teeee');
  assert.equal(g.keyed, '');
  g.key('n');
  g.element();
  g.run(10);
  assert.equal(g.s.room, 5);                               // still keying
});

test('NEW asks first; any other answer cancels', () => {
  const g = game();
  g.say('n', 'new');
  assert.equal(g.say('n'), 'Cancelled.');
  assert.equal(g.s.room, 2);
  g.say('new', 'y');
  assert.deepEqual([g.s.room, g.s.steps], [1, 0]);
});

test('the story goes on where it was left', () => {
  const first = game();
  first.say(...POWERED);
  const g = game(first.saved);
  assert.deepEqual([g.s, g.log], [first.s, first.log]);
  g.key('e');
  g.pause();
  assert.deepEqual([g.state, g.keyed, g.begun], ['idle', '', true]);
});
