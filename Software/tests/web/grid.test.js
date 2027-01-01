// node --test Software/tests/web/
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const G = require('../../Web/grid.js');
const { kochChars } = require('../../Web/morse.js');
const { mulberry32 } = require('../../Utilities/m32_trainer_engine.js');

const read = (name) => fs.readFileSync(path.join(__dirname, '../../src/Version 6 and newer', name), 'utf8');
const define = (src, name) => +src.match(new RegExp(`#define ${name}\\s+(\\d+)`))[1];

test('the numbers are those of the firmware', () => {
  const engine = read('MorseGridEngine.h'), score = read('MorseGridScore.cpp');
  assert.strictEqual(G.COLS, define(engine, 'GRIDENG_COLS'));
  assert.strictEqual(G.ROWS, define(engine, 'GRIDENG_ROWS'));
  assert.strictEqual(G.MOST, define(score, 'GRIDSCORE_HI_N'));
  assert.strictEqual(G.WRONG_PENALTY * 1000, +score.match(/GRIDSCORE_WRONG_PENALTY_MS\s+(\d+)/)[1]);
  assert.strictEqual(G.cpm(60, 30, 0), 30);
  assert.strictEqual(G.cpm(50, 30, 2), 30);
});

test('a path runs from the left edge to the right one, a step at a time, never twice through a cell', () => {
  for (let seed = 1; seed <= 200; seed++) {
    const p = G.makePath(mulberry32(seed));
    assert.strictEqual(p[0][0], 0);
    assert.strictEqual(p.at(-1)[0], G.COLS - 1);
    assert.strictEqual(p.filter(([c]) => c === G.COLS - 1).length, 1);
    assert.strictEqual(new Set(p.map(([c, r]) => r * G.COLS + c)).size, p.length);
    for (let i = 1; i < p.length; i++) assert.strictEqual(Math.abs(p[i][0] - p[i - 1][0]) + Math.abs(p[i][1] - p[i - 1][1]), 1);
    assert.ok(p.every(([c, r]) => c >= 0 && c < G.COLS && r >= 0 && r < G.ROWS));
  }
});

test('the grid holds only the characters given, and the neighbours of the path differ', () => {
  const chars = kochChars('m32').slice(0, 10);
  for (let seed = 1; seed <= 100; seed++) {
    const { grid, path: p } = G.generate(chars, mulberry32(seed));
    assert.strictEqual(grid.length, G.COLS * G.ROWS);
    assert.ok(grid.every((t) => chars.includes(t)));
    for (const [c, r] of p) {
      const near = [[c, r - 1], [c, r + 1], [c - 1, r], [c + 1, r]].filter(([x, y]) => x >= 0 && x < G.COLS && y >= 0 && y < G.ROWS).map(([x, y]) => grid[y * G.COLS + x]);
      assert.strictEqual(new Set(near).size, near.length, `seed ${seed}`);
    }
  }
});

function game() {
  const log = [], io = { sound: (ok) => log.push(ok ? 'ok' : 'err'), changed() {}, over: () => log.push('over') };
  const g = new G.Trailblazer(io, mulberry32(7));
  g.start(kochChars('m32').slice(0, 12));
  return Object.assign(g, { log });
}

test('keying the next character steps into it; another costs a wrong entry', () => {
  const g = game(), first = g.next;
  g.tick(1);
  g.character(first === 'k' ? 'm' : 'k');
  assert.deepStrictEqual([g.pos, g.wrong, g.log], [0, 1, ['err']]);
  assert.ok(g.flash);
  g.character('<err>');
  assert.strictEqual(g.wrong, 1);
  g.character(first);
  assert.deepStrictEqual([g.pos, g.log.at(-1), g.flash], [1, 'ok', null]);
});

test('the end of the path ends the game, scored in characters a minute', () => {
  const g = game();
  g.character(g.next === 'k' ? 'm' : 'k');
  while (g.state === 'playing') { g.tick(1); g.character(g.next); }
  assert.ok(g.complete && g.finished);
  assert.strictEqual(g.pos, g.steps);
  assert.strictEqual(g.log.at(-1), 'over');
  assert.strictEqual(g.score, Math.round(g.steps * 60 / (g.steps + 5)));
});

test('a pause stops the clock; ending early gives no score', () => {
  const g = game();
  g.tick(2);
  g.pause();
  g.tick(5);
  assert.strictEqual(g.time, 2);
  g.character(g.next);
  assert.strictEqual(g.pos, 0);
  g.resume();
  g.end();
  assert.ok(g.finished && !g.complete && !g.log.includes('over'));
});

test('Fox Hunt\'s numbers are those of the firmware', () => {
  const src = read('MorseFoxHunt.cpp');
  assert.strictEqual(G.REPLAY * 1000, +src.match(/FH_IDLE_REPLAY_MS\s+(\d+)/)[1]);
  assert.strictEqual(G.OK_PAUSE * 1000, +src.match(/FH_OK_PAUSE_MS\s+(\d+)/)[1]);
});

test('a direction is its compass letter once learned, or else another learned letter', () => {
  const m32 = kochChars('m32');
  const letters = (chars) => Object.values(G.directions(chars)).map((d) => d.letter + (d.substituted ? '*' : '')).join(' ');
  assert.strictEqual(letters([...'nsewabc']), 'n e s w');
  assert.strictEqual(letters([...'kmr']), 'k* ?* m* r*');        // substituted in the firmware's order: n, s, w, e
  const lesson6 = G.directions(m32.slice(0, 6));
  assert.ok(Object.values(lesson6).every((d) => m32.slice(0, 6).includes(d.letter)));
  assert.strictEqual(new Set(Object.values(lesson6).map((d) => d.letter)).size, 4);
});

function hunt() {
  const log = [], io = { sound: (ok) => log.push(ok ? 'ok' : 'err'), play: (t) => { log.push('play ' + t); h.endsIn = 0.5; }, stop: () => { log.push('stop'); h.endsIn = null; },
    changed() {}, over: () => log.push('over') };
  const h = new G.FoxHunt(io, mulberry32(11));
  h.start(kochChars('m32').slice(0, 20));
  return Object.assign(h, {
    log, endsIn: null,
    run(seconds) {
      for (let t = 0; t < seconds; t += 0.02) { h.tick(0.02); if (h.endsIn !== null && (h.endsIn -= 0.02) <= 0) { h.endsIn = null; h.played(); } }
    },
    way() {
      const [c, r] = h.path[h.pos], [nc, nr] = h.path[h.pos + 1];
      return h.legend[Object.keys(G.DIRECTIONS).find((d) => G.DIRECTIONS[d][0] === nc - c && G.DIRECTIONS[d][1] === nr - r)].letter;
    },
  });
}

test('Fox Hunt plays the next character; the right direction steps, anything else is wrong', () => {
  const h = hunt();
  h.run(1);
  assert.deepStrictEqual(h.log, [`play ${h.next}`]);
  const right = h.way(), other = Object.values(h.legend).map((d) => d.letter).find((l) => l !== right);
  h.character(other);
  h.character('5');
  assert.deepStrictEqual([h.pos, h.wrong], [0, 2]);
  h.character(right);
  assert.strictEqual(h.pos, 1);
  h.run(0.2);
  assert.strictEqual(h.log.at(-1), 'ok');
  h.run(0.2);
  assert.strictEqual(h.log.at(-1), `play ${h.next}`);
});

test('Fox Hunt: keying cuts the character, a quiet player hears it again, R plays it at once', () => {
  const h = hunt();
  h.run(0.7);
  assert.ok(h.sounding);
  h.element();
  assert.deepStrictEqual([h.sounding, h.log.at(-1)], [false, 'stop']);
  h.character('<err>');
  const before = h.log.length;
  h.run(G.REPLAY - 0.2);
  assert.strictEqual(h.log.length, before);
  h.run(0.4);
  assert.strictEqual(h.log.at(-1), `play ${h.next}`);
  h.run(1);
  h.again();
  assert.strictEqual(h.log.filter((l) => l.startsWith('play')).length, 3);
});

test('Fox Hunt ends at the right edge, scored as Trailblazer', () => {
  const h = hunt();
  while (h.state === 'playing') { h.run(1); h.character(h.way()); }
  assert.ok(h.complete);
  assert.strictEqual(h.log.at(-1), 'over');
  assert.strictEqual(h.score, G.cpm(h.time, h.steps, 0));
});
