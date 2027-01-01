// node --test Software/tests/web/
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const I = require('../../Web/invaders.js');
const { mulberry32 } = require('../../Utilities/m32_trainer_engine.js');

const read = (name) => fs.readFileSync(path.join(__dirname, '../../src/Version 6 and newer', name), 'utf8');

function game({ level = 1, tokens = ['k'], wpm = 15, seed = 1 } = {}) {
  const sounds = [], ended = [], io = { n: 0, pick: () => tokens[io.n++ % tokens.length], wpm: () => wpm, sound: (s) => sounds.push(s), changed() {}, over: (g) => ended.push(g.score) };
  const g = new I.Invaders(io, mulberry32(seed));
  g.start(level);
  return Object.assign(g, { sounds, ended, run(seconds, until = () => false) { for (let t = 0; t < seconds && !until(); t += 1 / 60) g.tick(1 / 60); } });
}
const playing = (options) => { const g = game(options); g.run(5, () => g.state === 'playing'); return g; };
const put = (g, token, y, lane = 0) => g.invaders.push({ id: 1000 + lane, token, lane, y, speed: 0 });

test('the numbers are those of the firmware', () => {
  const source = read('MorseGame.cpp'), header = read('MorseGame.h');
  const define = (name) => +new RegExp(name + '\\s+(\\d+)').exec(header)[1];
  assert.deepEqual([I.TOP, I.BOTTOM, I.HEIGHT], ['GAME_FIELD_TOP', 'GAME_FIELD_BOTTOM', 'GAME_INVADER_H'].map(define));
  assert.equal(define('GAME_DESTROYS_PER_LEVEL'), 10);
  const [, base, step] = /baseSpeed = ([\d.]+)f \+ \(game\.subLevel - 1\) \* ([\d.]+)f/.exec(source);
  const [, least, first, less] = /spawnInterval = max\((\d+), (\d+) - \(game\.subLevel - 1\) \* (\d+)\)/.exec(source);
  assert.match(source, /maxInvaders = constrain\(2 \+ \(game\.subLevel - 1\) \/ 2, 2, GAME_MAX_INVADERS\)/);
  assert.match(source, /10 \* speedMult \* urgencyMult \* streakMult/);
  for (let level = 1; level <= 20; level++) {
    const p = I.levelParams(level);
    assert.ok(Math.abs(p.speed - (+base + (level - 1) * step)) < 1e-9);
    assert.equal(p.interval, Math.max(+least, first - (level - 1) * less));
    assert.equal(p.most, Math.min(define('GAME_MAX_INVADERS'), 2 + Math.floor((level - 1) / 2)));
  }
});

test('counts down before it begins, and keying does nothing until then', () => {
  const g = game();
  assert.equal(g.count, '3');
  g.character('k');
  assert.equal(g.misses, 0);
  g.run(1.3);
  assert.equal(g.count, '1');
  g.run(5, () => g.state === 'playing');
  assert.equal(g.state, 'playing');
});

test('hits the lowest match; a wrong character costs the streak but no life', () => {
  const g = playing();
  put(g, 'k', 50, 1); put(g, 'k', 90, 2); put(g, 'm', 100, 3);
  g.character('k');
  assert.deepEqual(g.invaders.map((v) => v.y), [50, 100]);
  assert.deepEqual([g.score, g.streak, g.hits], [15, 1, 1]);
  g.character('r');
  assert.deepEqual([g.misses, g.streak, g.lives], [1, 0, 3]);
  assert.deepEqual(g.sounds, ['hit', 'miss']);
});

test('points: speed, the lower part of the field, streak', () => {
  const g = playing({ wpm: 20 });
  const shoot = (y) => { const before = g.score; g.destroys = 0; put(g, 'k', y); g.character('k'); return g.score - before; };
  assert.equal(shoot(50), 20);
  assert.equal(shoot(200), 40);
  shoot(50); shoot(50);
  assert.equal(shoot(50), 30);
  g.streak = 9; assert.equal(shoot(50), 40);
  g.streak = 19; assert.equal(shoot(200), 120);
});

test('ten hits are a level; what is left then falls away for 5 points each', () => {
  const g = playing();
  for (let i = 0; i < 10; i++) { put(g, 'k', 50); if (i === 9) put(g, 'm', 60, 2); g.character('k'); }
  assert.deepEqual([g.state, g.level], ['levelUp', 2]);
  const { score } = g, left = g.invaders.length;
  assert.ok(left >= 1);
  g.run(5, () => g.state === 'playing');
  assert.equal(g.score, score + 5 * left);
  assert.equal(g.invaders.length, 0);
});

test('a life for every 1000 points, at most five, and again in the next game', () => {
  const g = playing();
  for (let round = 0; round < 2; round++) {
    g.score = 990; put(g, 'k', 50); g.character('k');
    assert.equal(g.lives, 4);
    put(g, 'k', 50); g.character('k');
    assert.equal(g.lives, 4);
    g.lives = 5; g.score = 1990; put(g, 'k', 50); g.character('k');
    assert.equal(g.lives, 5);
    g.start(); g.run(5, () => g.state === 'playing');
  }
});

test('three that land end the game', () => {
  const g = playing({ tokens: ['q', 'v', 'q', 'x'] });
  g.run(60, () => g.state === 'idle');
  assert.deepEqual([g.state, g.finished, g.lives, g.accuracy], ['idle', true, 0, 0]);
  assert.deepEqual([...g.dropped].sort(), ['q', 'q', 'v']);
  assert.deepEqual(g.sounds, ['lost', 'lost', 'over']);
  assert.equal(g.ended.length, 1);
});

test('the first level gives six to nine seconds for a character, whatever the frame rate', () => {
  for (const step of [1 / 30, 1 / 60, 1 / 120]) {
    const g = playing();
    let seconds = 0;
    while (!g.invaders.length) g.tick(step);
    while (!g.dropped.length) { g.tick(step); seconds += step; }
    assert.ok(seconds > 6 && seconds < 9, `${seconds}`);
  }
});

test('paused, nothing moves; the game can be ended from there', () => {
  const g = playing();
  g.run(3);
  const before = JSON.stringify(g.invaders);
  g.pause(); g.run(10); g.character('k');
  assert.equal(JSON.stringify(g.invaders), before);
  g.resume();
  assert.equal(g.state, 'playing');
  g.pause(); g.end();
  assert.deepEqual([g.state, g.ended.length], ['idle', 1]);
});

test('never more on the field than the level allows; a perfect player gets through 20 levels', () => {
  const tokens = [...'kmuresnaptl'];
  for (let seed = 0; seed < 10; seed++) {
    const g = playing({ tokens, seed });
    for (let t = 0; t < 1e5 && g.level < 21 && g.state !== 'idle'; t++) {
      g.tick(1 / 60);
      assert.ok(g.invaders.length <= g.most || g.state === 'levelUp');
      if (t % 20 === 0 && g.invaders.length && g.state === 'playing') g.character(g.invaders.reduce((a, b) => (b.y > a.y ? b : a)).token);
    }
    assert.equal(g.level, 21);
    assert.equal(g.dropped.length, 0);
  }
});

test('the best five scores', () => {
  let scores = [];
  const add = (score) => { const r = I.addScore(scores, { score }); scores = r.scores; return r.rank; };
  assert.deepEqual([10, 30, 20, 0, 20, 5, 1, 40].map(add), [0, 0, 1, -1, 2, 4, -1, 0]);
  assert.deepEqual(scores.map((s) => s.score), [40, 30, 20, 20, 10]);
});
