// node --test Software/tests/web/
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const C = require('../../Web/chain.js');
const { kochChars } = require('../../Web/morse.js');
const { mulberry32 } = require('../../Utilities/m32_trainer_engine.js');

const src = fs.readFileSync(path.join(__dirname, '../../src/Version 6 and newer/MorseMemoryChain.cpp'), 'utf8');
const define = (name) => +src.match(new RegExp(`#define ${name}\\s+(\\d+)`))[1];

// A game with recorded calls to io; calls: the call signs to hand out in turn
function game({ calls = ['dl1abc'], seed = 1 } = {}) {
  const log = { played: [], over: [], stopped: 0 };
  let n = 0;
  const g = new C.Chain({ call: () => calls[n++ % calls.length], play: (t) => log.played.push(t), stop: () => log.stopped++,
    changed() {}, over: (x) => log.over.push(x.score) }, mulberry32(seed));
  return { g, log };
}
const keyAll = (g, upTo = g.length) => { for (const t of g.chain.slice(0, upTo)) g.character(t); };
const wrongFor = (g) => (g.chain[g.pos] === 'e' ? 't' : 'e');
const finishRound = (g) => g.tick(C.ROUND_PAUSE + 0.01);

test('the numbers are those of the firmware', () => {
  assert.strictEqual(C.PER_ROW, define('MC_PERROW'));
  assert.strictEqual(C.MAX, define('MC_PERROW') * define('MC_ROWS'));
  assert.strictEqual(C.MOST, define('MC_HI_N'));
  assert.strictEqual(C.ROUND_PAUSE * 1000, +src.match(/MC_ROUND_PAUSE_MS\s+(\d+)UL/)[1]);
  assert.strictEqual(C.CALL_PAUSE * 1000, +src.match(/MC_CALL_PAUSE_MS\s+(\d+)UL/)[1]);
});

test('characters leave out prosigns and never repeat the one before', () => {
  const chars = kochChars('m32').slice(0, 20);
  assert.ok(C.pool(chars).every((t) => t.length === 1));
  const { g } = game({ seed: 7 });
  g.start({ chars: ['k', 'm'] });
  for (let i = 0; i < 30; i++) { keyAll(g); finishRound(g); }
  assert.strictEqual(g.length, 31);
  for (let i = 1; i < g.length; i++) assert.notStrictEqual(g.chain[i], g.chain[i - 1]);
  assert.ok(g.chain.every((c) => c === 'k' || c === 'm'));
});

test('characters: a round grows the chain, one mistake is forgiven, a second ends it', () => {
  const { g, log } = game();
  g.start({ chars: kochChars('m32').slice(0, 10) });
  assert.strictEqual(g.length, 1);
  assert.ok(g.showing);
  keyAll(g);
  assert.ok(g.holding);
  g.character(g.chain[0]);                      // ignored while the full row stays
  finishRound(g);
  keyAll(g); finishRound(g);
  assert.strictEqual(g.length, 3);
  g.character(wrongFor(g));                     // forgiven
  assert.strictEqual(g.errPos, 0);
  assert.strictEqual(g.errors, 1);
  assert.deepStrictEqual(g.boxes().map((b) => b.state), ['wrong', 'next', 'waiting']);
  assert.strictEqual(g.boxes()[0].letter, g.chain[0]);        // the red box shows the right character
  g.character(g.chain[1]);
  g.character(wrongFor(g));
  assert.strictEqual(g.state, 'idle');
  assert.ok(g.finished && g.complete && !g.perfect);
  assert.strictEqual(g.primary, 2);             // the last completed chain
  assert.strictEqual(g.secondary, 2);           // boxes reached in the round it ended in
  assert.deepStrictEqual(log.over, [C.rankOf(2, 2)]);
  assert.deepStrictEqual(g.boxes().map((b) => b.state), ['wrong', 'right', 'wrong']);
  assert.ok(g.boxes().every((b) => b.letter));  // everything is revealed
});

test('the forgiven mistake is one a round, and a new round forgives again', () => {
  const { g } = game();
  g.start({ chars: ['k', 'm', 'r', 's'] });
  g.character(wrongFor(g));                      // chain of 1: forgiven, the round is done
  assert.ok(g.holding);
  finishRound(g);
  assert.strictEqual(g.errPos, -1);
  g.character(wrongFor(g));
  g.character(g.chain[1]);
  finishRound(g);
  assert.strictEqual(g.errors, 2);
  assert.strictEqual(g.state, 'playing');
});

test('dying on the first character is no score', () => {
  const { g, log } = game();
  g.start({ mode: 'calls', chars: [] });
  g.character('e' === g.chain[0] ? 't' : 'e');
  assert.strictEqual(g.state, 'idle');
  assert.deepStrictEqual(log.over, []);
});

test('characters: a chain of 48 is a perfect game', () => {
  const { g, log } = game();
  g.start({ chars: ['k', 'm', 'r'] });
  for (let i = 0; i < C.MAX; i++) { keyAll(g); finishRound(g); }
  assert.ok(g.perfect);
  assert.strictEqual(g.primary, C.MAX);
  assert.strictEqual(g.secondary, 0);
  assert.deepStrictEqual(log.over, [C.rankOf(C.MAX, 0)]);
});

test('call signs: revealed a character a round, banked when complete, no mistake forgiven', () => {
  const { g, log } = game({ calls: ['DL1AB', 'K7X'] });
  g.start({ mode: 'calls', prompt: 'sound' });
  assert.deepStrictEqual(g.call, [...'dl1ab']);
  assert.deepStrictEqual(log.played, ['d']);
  for (let i = 0; i < 5; i++) { keyAll(g); finishRound(g); }
  assert.strictEqual(g.holding, 'call');        // the call is shown
  assert.ok(g.boxes().every((b) => b.state === 'right' && b.letter));
  assert.strictEqual(g.calls, 1);
  g.tick(C.CALL_PAUSE + 0.01);
  assert.deepStrictEqual(g.call, [...'k7x']);
  assert.deepStrictEqual(g.chain, ['k']);
  keyAll(g); finishRound(g);
  g.character('k');
  g.character('e');                              // wrong: the end
  assert.strictEqual(g.state, 'idle');
  assert.strictEqual(g.primary, 1);
  assert.strictEqual(g.secondary, 1);            // characters banked in the failed call
  assert.deepStrictEqual(g.boxes().map((b) => b.state), ['right', 'wrong', 'rest']);
  assert.deepStrictEqual(log.over, [C.rankOf(1, 1)]);
});

test('a sounded character: keying cuts it off; a pause plays it again on resuming', () => {
  const { g, log } = game();
  g.start({ chars: ['k', 'm'], prompt: 'sound' });
  assert.ok(g.sounding && !g.showing);
  g.pause();
  assert.strictEqual(log.stopped, 1);
  g.resume();
  assert.strictEqual(log.played.length, 2);
  g.element();
  assert.ok(!g.sounding);
  assert.strictEqual(log.stopped, 2);
  g.played();
  g.pause(); g.resume();
  assert.strictEqual(log.played.length, 2);      // it was heard: not again
});

test('a shown character goes when keying begins; ending early is no score', () => {
  const { g, log } = game();
  g.start({ chars: ['k', 'm'] });
  assert.ok(g.showing);
  g.element();
  assert.ok(!g.showing);
  g.end();
  assert.ok(g.finished && !g.complete);
  assert.deepStrictEqual(log.over, []);
});

test('the ranking is the firmware\'s: first number, then the second', () => {
  assert.ok(C.rankOf(3, 0) > C.rankOf(2, 47));
  assert.ok(C.rankOf(2, 5) > C.rankOf(2, 4));
  assert.strictEqual(C.rankOf(0, 0), 0);
  assert.match(src, /s\.primary > t\.primary \|\| \(s\.primary == t\.primary && s\.secondary > t\.secondary\)/);
});
