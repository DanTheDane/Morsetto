// node --test Software/tests/web/
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const P = require('../../Web/pileup.js');
const { mulberry32, randomCall } = require('../../Utilities/m32_trainer_engine.js');

const read = (name) => fs.readFileSync(path.join(__dirname, '../../src/Version 6 and newer', name), 'utf8');
const CALLS = ['oe1wkl', 'dl1abc', 'k3xyz', 'g4fon', 'oz1thc', 'f5abc', 'sm0aa', 'i1xx', 'w1aw', 'ja1nut'];

// wpm 20: a dit is 60 ms, a call sounds for 2 s
function game(difficulty = 'easy', calls = CALLS) {
  const log = [], io = { n: 0, call: () => calls[io.n++ % calls.length], wpm: () => 20, play: (tokens) => { log.push('play ' + tokens.join('')); g.endsIn = 2; },
    stop: () => { g.endsIn = null; }, sound: (s) => log.push(s), changed() {}, over: () => log.push('end') };
  const g = new P.Pileup(io, mulberry32(1));
  g.start(difficulty);
  return Object.assign(g, {
    log, endsIn: null,
    run(seconds, until = () => false) {
      for (let t = 0; t < seconds && !until(); t += 0.02) {
        g.tick(0.02);
        if (g.endsIn !== null && (g.endsIn -= 0.02) <= 0) { g.endsIn = null; g.played(); }
      }
    },
    key(text) { for (const c of text) { g.element(); g.character(c); } },
  });
}
function inside(...args) {
  const g = game(...args);
  g.key(g.code);
  g.run(3, () => g.state === 'defend');
  g.run(0.1);
  return g;
}
const answer = (g) => { g.key(g.active.call); g.run(0.5); };
const attack = (g) => { g.key(g.prompt); g.run(0.5); };

test('the numbers are those of the firmware', () => {
  const source = read('MorsePileup.cpp'), header = read('MorsePileup.h');
  const define = (name) => +new RegExp(`define ${name}\\s+(-?\\d+)`).exec(header)[1];
  const rows = [...source.matchAll(/\{ "(\w+)",\s+(\d+),\s+(\d+),\s+(\d+),\s+(\d+),\s+(\d+),\s+(\d+) \}/g)].map((m) => [m[1], ...m.slice(2).map(Number)]);
  assert.deepEqual(Object.values(P.DIFFICULTIES).map((d) => [d.name.toUpperCase(), d.patience * 1000, d.slowest * 1000, d.fastest * 1000, d.first, d.drops, d.plays]), rows);
  assert.deepEqual([P.MAX_CALLERS, P.MAX_KEYED, P.CODE_LENGTH, P.CORRECT, P.STREAK_BONUS, P.TIMEOUT],
    ['FTP_MAX_CALLERS', 'FTP_MAX_CALL_LEN', 'FTP_CODE_LEN_ENTRY', 'FTP_SCORE_CORRECT', 'FTP_SCORE_STREAK_BONUS', 'FTP_SCORE_TIMEOUT'].map(define));
  assert.equal(P.SENT, +/addScore\((\d+)\)/.exec(source)[1]);
  assert.equal(P.LIVES, +/ftp\.lives = (\d+);/.exec(source)[1]);
  assert.doesNotMatch(source, /FTP_SCORE_WRONG/);          // defined, never used: the README says so
});

test('the code opens the pileup; a mistake starts it again', () => {
  const g = game();
  g.key(g.code.slice(0, 2));
  assert.equal(g.matched, 2);
  g.key('?');
  assert.equal(g.matched, 0);
  g.key(g.code);
  assert.equal(g.state, 'entering');
  g.run(2);
  assert.equal(g.state, 'defend');
  assert.equal(g.active.call, CALLS[0]);
});

test('a call repeats, and is shown after three plays', () => {
  const g = inside();
  g.run(5);
  assert.deepEqual([g.plays, g.revealed], [2, false]);
  g.run(3);
  assert.equal(g.revealed, true);
  assert.ok(g.log.filter((l) => l === 'play oe1wkl').length >= 3);
});

test('a right call earns points and an attack, during which the others wait', () => {
  const g = inside('hard');
  answer(g);
  assert.deepEqual([g.state, g.score, g.streak, g.defended, g.callers.length], ['attack', 110, 1, 1, 1]);
  const { waited } = g.callers[0];
  g.run(60);
  assert.deepEqual([g.callers.length, g.callers[0].waited, g.dropped.length], [1, waited, 0]);
  g.key('zz');
  g.run(2);
  assert.deepEqual([g.state, g.streak], ['attack', 1]);
  attack(g);
  assert.deepEqual([g.state, g.score, g.sent], ['defend', 160, 1]);
  answer(g);
  assert.equal(g.score, 160 + 120);
});

test('a wrong call costs the streak only, and it sounds again after two seconds without losing count', () => {
  const g = inside();
  g.run(2.2);
  assert.equal(g.plays, 1);
  g.streak = 4;
  g.key('oe1wk');
  g.run(1);
  assert.equal(g.keyed.length, 5);                         // could go on
  g.run(0.4);
  assert.deepEqual([g.keyed.length, g.streak, g.score, g.active.call, g.plays], [0, 0, 0, 'oe1wkl', 1]);
  const { length } = g.log;
  assert.doesNotMatch(g.flash.text, /oe1wkl/);
  g.run(1.5);
  assert.equal(g.log.length, length);                      // still silent
  g.run(0.6);
  assert.equal(g.log.at(-1), 'play oe1wkl');
});

test('eight dits delete what was keyed', () => {
  const g = inside();
  g.key(['x', '<err>']);
  assert.deepEqual(g.keyed, []);
  answer(g);
  assert.equal(g.score, 110);
});

test('callers give up, but not while the answer is being keyed', () => {
  const g = inside('expert');
  assert.equal(g.callers.length, 3);
  g.run(11.5);
  assert.equal(g.dropped.length, 0);
  g.element();
  g.run(3);
  assert.ok(g.callers.includes(g.active));
  assert.equal(g.active.call, CALLS[0]);
  assert.equal(g.dropped.length, 2);                       // the two others at the start
  assert.equal(g.lives, 2);
});

test('a caller whose turn comes gets its full time', () => {
  const g = inside('hard');
  g.run(15);
  answer(g);
  attack(g);
  g.run(0.1);
  assert.equal(g.active.call, CALLS[1]);
  assert.ok(g.active.waited < 1);
});

test('lost lives end the game, once', () => {
  const g = inside('expert');
  g.run(200);
  assert.deepEqual([g.state, g.finished, g.lives, g.dropped.length, g.score], ['idle', true, 0, 6, 0]);
  assert.equal(g.accuracy, 0);
  assert.deepEqual(g.log.filter((l) => !l.startsWith('play')), ['level', 'over', 'end']);      // no sound for what was lost on the way
  assert.equal(g.log.filter((l) => l === 'end').length, 1);
  assert.equal(g.endsIn, null);                            // silent
});

test('never more than six callers, and never the same twice', () => {
  const g = inside('expert', ['aa1a', 'aa1a', 'bb2b', 'cc3c', 'dd4d', 'ee5e', 'ff6f', 'gg7g']);
  g.rules = { ...g.rules, patience: 1000 };
  g.run(60);
  assert.equal(g.callers.length, 6);
  assert.equal(new Set(g.callers.map((c) => c.call)).size, 6);
});

test('callers come faster with the streak', () => {
  const g = inside();
  g.streak = 19;
  answer(g);
  assert.equal(g.interval, 5);
});

test('a pause stops the time and the sound', () => {
  const g = inside();
  g.key('o');
  g.pause();
  assert.deepEqual([g.state, g.keyed.length, g.endsIn], ['paused', 0, null]);
  const { waited } = g.active;
  g.run(60);
  g.key('e');
  assert.deepEqual([g.active.waited, g.keyed.length], [waited, 0]);
  g.resume();
  g.run(1);
  assert.equal(g.log.at(-1), 'play oe1wkl');
});

test('a character lost to the beginning of a call does not stop the game', () => {
  const g = inside();
  g.sounding = true; g.endsIn = 2;
  g.keying = true;
  g.run(5);
  assert.equal(g.keying, false);
});

test('calls have three characters on Easy, four on Normal, and any length otherwise', () => {
  const { prefixes } = JSON.parse(fs.readFileSync(path.join(__dirname, '../../Utilities/m32_trainer_corpus.json'), 'utf8')), rng = mulberry32(3);
  const lengths = (difficulty) => {
    const seen = new Set(), io = { call: (maxLength) => randomCall(prefixes, { maxLength, rng }).call, wpm: () => 20, play() {}, stop() {}, sound() {}, changed() {}, over() {} };
    const g = new P.Pileup(io, rng);
    g.start(difficulty);
    for (let i = 0; i < 500; i++) seen.add(g._newCall().length);
    return seen;
  };
  assert.deepEqual([...lengths('easy')], [3]);
  assert.deepEqual([...lengths('normal')], [4]);
  for (const difficulty of ['hard', 'expert']) assert.ok(Math.max(...lengths(difficulty)) > 6);
});
