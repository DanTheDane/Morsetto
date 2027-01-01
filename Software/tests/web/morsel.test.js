// node --test Software/tests/web/
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const M = require('../../Web/morsel.js');
const { kochChars } = require('../../Web/morse.js');
const { mulberry32 } = require('../../Utilities/m32_trainer_engine.js');

const read = (name) => fs.readFileSync(path.join(__dirname, '../../src/Version 6 and newer', name), 'utf8');
const define = (src, name) => +src.match(new RegExp(`#define ${name}\\s+(\\d+)`))[1];

// The player keys at 20 wpm: a pause of 1.2 s sends. A clue sounds for 2 s
function game(words = ['house', 'water', 'radio'], difficulty) {
  const log = [], io = { wpm: () => 20, play: (word, wpm) => { log.push(`play ${word} ${wpm}`); g.endsIn = 2; }, stop: () => { g.endsIn = null; },
    sound: (s) => log.push(s), changed() {}, over: () => log.push('over') };
  const g = new M.Morsel(io, mulberry32(3));
  g.start(words, difficulty);
  return Object.assign(g, {
    log, endsIn: null,
    run(seconds, until = () => false) {
      for (let t = 0; t < seconds && !until(); t += 0.02) {
        g.tick(0.02);
        if (g.endsIn !== null && (g.endsIn -= 0.02) <= 0) { g.endsIn = null; g.played(); }
      }
    },
    key(text) { for (const c of text) { g.element(); g.character(c); } },
    solve() { g.run(3, () => !g.sounding && g.cue === null); g.key(g.target); g.run(4, () => g.state !== 'playing'); g.run(2, () => g.state !== 'result'); },
  });
}

test('the numbers are those of the firmware', () => {
  const src = read('MorseMorsel.cpp');
  assert.strictEqual(M.START_WPM, define(src, 'MSL_START_WPM'));
  assert.strictEqual(M.WPM_STEP, define(src, 'MSL_WPM_STEP'));
  assert.strictEqual(M.MIN_WPM, define(src, 'MSL_MIN_WPM'));
  assert.strictEqual(M.MIN_POOL, define(src, 'MSL_MIN_POOL'));
  assert.strictEqual(M.MOST, define(src, 'MSL_HI_N'));
  assert.strictEqual(M.GAME_WORDS, define(src, 'MSL_GAME_WORDS'));
  assert.strictEqual(M.GUESS_PENALTY, define(src, 'MSL_GUESS_PENALTY_S'));
  assert.strictEqual(M.SKIP_PENALTY, define(src, 'MSL_SKIP_PENALTY_S'));
  assert.strictEqual(M.DEVICE_REPLAY * 1000, define(src, 'MSL_IDLE_REPLAY_MS'));
  assert.ok(M.REPLAY < M.DEVICE_REPLAY);
  const list = (name) => src.match(new RegExp(`${name}\\[MSL_WLEN_OPTS\\][^{]*\\{([^}]*)\\}`))[1].split(',').map((x) => x.trim().replace(/"/g, ''));
  assert.deepStrictEqual(M.LENGTHS.map((l) => l.name), list('wlenLabel'));
  assert.deepStrictEqual(M.LENGTHS.map((l) => String(l.min)), list('wlenMin'));
  assert.deepStrictEqual(M.LENGTHS.map((l) => String(l.max)), list('wlenMax'));
  assert.deepStrictEqual([1, 2, 7, 8].map((r) => M.clueWpm(r)), [48, 43, 18, 18]);
  assert.deepStrictEqual([1, 2, 6, 7].map((r) => M.clueWpm(r, M.DIFFICULTIES.easy)), [40, 35, 15, 15]);
});

test('the words are the firmware\'s of 3 to 6 letters', () => {
  const src = read('english_words.h'), start = src.indexOf('words[]');
  const words = [...src.slice(start, src.indexOf('};', start)).matchAll(/"([^"]*)"/g)].map((m) => m[1]).filter((w) => w.length >= 3 && w.length <= 6);
  assert.deepStrictEqual(M.WORDS, words);
});

test('the pool takes only words made of the characters, each once', () => {
  const words = M.pool([...'etaonsh'], 2);
  assert.ok(words.length > 6);
  assert.ok(words.every((w) => /^[etaonsh]{3,4}$/.test(w)));
  assert.strictEqual(new Set(words).size, words.length);
  assert.ok(M.pool([...'abcdefghijklmnopqrstuvwxyz'], 1).includes('call'));      // a word and an abbreviation: once
});

test('the lessons needed are near those of the manual', () => {
  // The manual: 3 letters need lesson 8, 4 letters 10, 5 letters 14, 6 letters 16, with the Morserino order
  const m32 = kochChars('m32');
  assert.deepStrictEqual([0, 1, 3, 5].map((length) => M.lessonFor(m32, length)).map((l, i) => l <= [8, 10, 14, 16][i]), [true, true, true, true]);
  assert.strictEqual(M.pool(m32.slice(0, 7), 0).length < M.MIN_POOL, true);
});

test('a word is played fast, then slower after each miss', () => {
  const g = game();
  g.run(3);
  assert.deepStrictEqual(g.log, [`play ${g.target} 48`]);
  g.key('xxxxx');
  g.run(1.3);
  assert.strictEqual(g.state, 'result');
  assert.strictEqual(g.cells.filter((c) => c === 'shown').length, 1);
  assert.strictEqual(g.cells[g.reveal], 'shown');
  g.run(3);
  assert.deepStrictEqual(g.log.slice(1), [`play ${g.target} 43`]);
  assert.strictEqual(g.round, 2);
});

test('easy begins at 40 wpm', () => {
  const g = game(undefined, 'easy');
  g.run(1);
  assert.deepStrictEqual(g.log, [`play ${g.target} 40`]);
});

test('a short entry is never sent, and <err> takes back a character', () => {
  const g = game();
  g.run(3);
  const word = g.target;
  g.key(word.slice(0, 4));
  g.run(5);
  assert.strictEqual(g.state, 'playing');
  g.key('q');
  g.character('<err>');
  g.run(5);
  assert.strictEqual(g.state, 'playing');
  g.key(word.at(-1) + 'zz');                           // what goes past the end is not taken
  assert.strictEqual(g.guess.join(''), word);
  g.run(2);
  assert.strictEqual(g.outcome, 'right');
});

test('keying cuts off the clue, and a quiet player hears it again', () => {
  const g = game();
  g.run(0.8);
  assert.ok(g.sounding);
  g.element();
  assert.ok(!g.sounding);
  g.character('<err>');
  g.run(M.REPLAY - 0.5);
  assert.strictEqual(g.log.length, 1);
  g.run(1);
  assert.deepStrictEqual(g.log, [`play ${g.target} 48`, `play ${g.target} 48`]);
});

test('ten words, scored by time and guesses; a skip costs 60 seconds', () => {
  const words = ['one', 'two', 'six', 'ten', 'red', 'sun', 'sea', 'car', 'eat', 'cut', 'boy'];
  const g = game(words);
  assert.strictEqual(g.words.length, 10);
  g.solve();
  assert.strictEqual(g.done.length, 1);
  const [first] = g.done;
  assert.strictEqual(first.tries, 1);
  assert.ok(Math.abs(first.adjusted - first.time - 5) < 1e-9);
  g.run(1);
  g.skip();
  g.run(3);
  assert.deepStrictEqual(g.done[1], { ...g.done[1], skipped: true, tries: 0 });
  assert.ok(Math.abs(g.done[1].adjusted - g.done[1].time - 60) < 1e-9);
  for (let i = 0; i < 8; i++) g.solve();
  assert.strictEqual(g.state, 'idle');
  assert.ok(g.complete && g.finished);
  assert.deepStrictEqual([g.solved, g.skipped, g.guesses], [9, 1, 9]);
  assert.strictEqual(g.score, Math.round(g.total * 1000));
  assert.deepStrictEqual(g.log.slice(-2), ['level', 'over']);
});

test('a pause stops the clock; ending early gives no score', () => {
  const g = game();
  g.run(1);
  g.pause();
  const time = g.time;
  g.run(5);
  assert.strictEqual(g.time, time);
  g.resume();
  g.run(0.5);
  assert.ok(g.time > time);
  g.end();
  assert.ok(g.finished && !g.complete);
  assert.ok(!g.log.includes('over'));
});

test('lower times are better in the table', () => {
  const { addScore } = require('../../Web/invaders.js');
  let scores = [];
  for (const score of [90000, 60000, 120000]) ({ scores } = addScore(scores, { score }, 7, true));
  assert.deepStrictEqual(scores.map((s) => s.score), [60000, 90000, 120000]);
  assert.strictEqual(M.clock(125.4), '2:05');
});
