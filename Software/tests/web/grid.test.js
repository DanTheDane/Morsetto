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
