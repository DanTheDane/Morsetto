// node --test tests/web/
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { CODES, TOKENS, KOCH, kochChars, notes } = require('../../morse.js');
const { Practice, Listening } = require('../../practice.js');
const { ALL_CHARS } = require('../../lib/m32_trainer_engine.js');

test('the Koch sequences are those of the firmware', () => {
  const header = fs.readFileSync(path.join(__dirname, '../reference/firmware/MorsePreferences.h'), 'utf8');
  for (const [key, name] of [['m32', 'morserino'], ['lcwo', 'lcwo'], ['cwa', 'cwac']])
    assert.equal(KOCH[key].chars, new RegExp(name + 'KochChars =\\s*"([^"]+)"').exec(header)[1]);
  for (const key of Object.keys(KOCH)) {
    assert.deepEqual([...new Set(kochChars(key))].sort(), [...ALL_CHARS].sort());
    assert.ok(kochChars(key).every((c) => CODES[c]));
  }
});

test('the abbreviations are those of the firmware', () => {
  const header = fs.readFileSync(path.join(__dirname, '../reference/firmware/abbrev.h'), 'utf8');
  assert.deepEqual(require('../../abbreviations.js'), [...header.matchAll(/^\s*"([^"]+)"/gm)].map((m) => m[1]));
});

test('every code belongs to one character', () => {
  assert.equal(Object.keys(TOKENS).length, Object.keys(CODES).length);
});

test('the notes of a word have standard timing', () => {
  const dits = notes(['a', '<sk>'], { wpm: 12, hz: 600, charGap: 7 }).map(([hz, s]) => (hz ? 1 : -1) * Math.round(s / 0.1));
  assert.deepEqual(dits, [1, -1, 3, -7, 1, -1, 1, -1, 1, -1, 3, -1, 1, -1, 3]);
  const text = notes([...'a b'], { wpm: 12, hz: 600 });
  assert.deepEqual(text.filter(([, , mark]) => mark !== undefined).map(([, s, mark]) => [Math.round(s / 0.1), mark]), [[7, 1]]);
  const paris = notes([...'paris'], { wpm: 20, hz: 600 }).reduce((sum, [, s]) => sum + s, 0);
  assert.ok(Math.abs(paris - 43 * 0.06) < 1e-9);          // 50 dits less the word gap
});

// A run with a hand-turned clock
function bench(items, settings = {}, options, Run = Practice) {
  const log = [], records = [];
  let now = 0, timers = [], id = 0;
  const p = new Run({
    pick: () => { const text = items.shift(); return text && { text, tokens: [...text] }; },
    play: (tokens) => log.push('play ' + tokens.join('')), listen: () => log.push('listen'),
    signal: (ok) => log.push(ok ? 'OK' : 'ERR'), stop: () => log.push('stop'),
    settings: () => ({ prompt: 'sound', repeats: 1, thinkSeconds: 5, dit: 0.08, ...settings }),
    record: (r) => records.push(r), score: (item, text) => item.text === text, changed: () => {}, now: () => now,
    timers: { set: (fn, s) => { timers.push({ id: ++id, fn, at: now + s }); return id; }, clear: (x) => { timers = timers.filter((t) => t.id !== x); } },
  }, options);
  const wait = (s) => {
    const end = now + s;
    for (let t; (t = timers.filter((x) => x.at <= end).sort((a, b) => a.at - b.at)[0]);) {
      timers = timers.filter((x) => x !== t);
      now = t.at;
      t.fn();
    }
    now = end;
  };
  const key = (text) => { for (const c of text) { p.element(); wait(0.1); p.character(c); wait(0.1); } };
  return { p, log, records, wait, key };
}

test('a right answer: OK, and the next item', () => {
  const { p, log, records, wait, key } = bench(['k', 'm']);
  p.start(); assert.equal(p.state, 'prompt'); assert.equal(p.revealed, false);
  p.played(); wait(0.5); key('k'); wait(0.2);
  assert.equal(p.state, 'verdict'); assert.equal(p.ok, true); assert.equal(p.revealed, true);
  wait(2);
  assert.deepEqual(log, ['play k', 'OK', 'play m']);
  assert.equal(records.length, 1);
  assert.ok(records[0].ok && records[0].first && Math.abs(records[0].latency - 0.5) < 1e-9);
});

test('a wrong answer: asked again, then shown, then the next item', () => {
  const { p, log, records, wait, key } = bench(['k', 'm']);
  p.start(); p.played(); key('r'); wait(0.2);
  assert.equal(p.ok, false); assert.equal(p.revealed, false);
  wait(1); p.played(); key('r'); wait(0.2); assert.equal(p.revealed, true);
  wait(3);
  assert.deepEqual(log, ['play k', 'ERR', 'play k', 'ERR', 'play m']);
  assert.deepEqual(records.map((r) => r.first), [true, false]);
});

test('a slow answer to a group is not cut off, a short one is wrong after 8 dits', () => {
  const { p, wait, key } = bench(['km', 'rs']);
  p.start(); p.played(); key('k'); wait(0.4); key('m'); wait(0.2); assert.equal(p.ok, true);
  wait(2); p.played(); key('r'); wait(0.7); assert.equal(p.ok, false);
});

test('the error sign starts the answer over', () => {
  const { p, wait, key } = bench(['k']);
  p.start(); p.played(); key('r'); p.element(); p.character('<err>'); key('k'); wait(0.2);
  assert.equal(p.ok, true);
});

test('shown only: no sound, answer at once', () => {
  const { p, log } = bench(['k'], { prompt: 'show' });
  p.start();
  assert.equal(p.state, 'answer'); assert.equal(p.revealed, true); assert.deepEqual(log, ['listen']);
  p.again(); assert.deepEqual(log, ['listen', 'play k']);
});

test('nobody answers: a miss each time, then a pause', () => {
  const { p, records, wait } = bench(['k', 'm', 'r'], { repeats: 0 });
  p.start(); for (let i = 0; i < 3; i++) { p.played(); wait(5.1); if (i < 2) wait(3); }
  assert.equal(p.state, 'idle'); assert.equal(records.length, 2);
  assert.equal(records[0].latency, null);
});

test('no time limit waits for ever; pausing stops everything', () => {
  const { p, log, wait } = bench(['k'], { thinkSeconds: 0 });
  p.start(); p.played(); wait(1000); assert.equal(p.state, 'answer');
  p.pause(); wait(10); p.played(); p.element(); p.character('k');
  assert.equal(p.state, 'idle'); assert.deepEqual(log, ['play k', 'stop']);
});

test('learning a character: shown and repeated, an answer is optional and not recorded', () => {
  const { p, log, records, wait, key } = bench(['k'], {}, { learn: true });
  p.start(); assert.equal(p.revealed, true);
  p.played(); wait(2.1); p.played(); key('k'); wait(0.2); wait(2); p.played(); key('r'); wait(0.2); wait(2);
  assert.deepEqual(log, ['play k', 'play k', 'OK', 'play k', 'ERR', 'play k']);
  assert.equal(records.length, 0);
});

test('a run of `max` items ends by itself', () => {
  const { p, wait, key } = bench(['k', 'm', 'r'], { max: 2 });
  p.start();
  for (const c of 'km') { p.played(); key(c); wait(2); }
  assert.equal(p.state, 'idle'); assert.equal(p.finished, true);
});

const listening = (items, settings) => bench(items, { after: 'go', show: 'after', gapSeconds: 1, ...settings }, undefined, Listening);

test('listening: goes on by itself, each one twice if wanted', () => {
  const { p, log, wait } = listening(['cq', 'de'], { twice: true });
  p.start(); p.mark(1); assert.equal(p.sounded, 1); assert.equal(p.revealed, false);
  p.played(); assert.equal(p.revealed, false); wait(1); p.played(); assert.equal(p.revealed, true); wait(1);
  assert.deepEqual(log, ['play cq', 'play cq', 'play de']);
  p.pause(); assert.deepEqual(p.done.map((x) => x.text), ['cq']);
});

test('listening, marking yourself: the text after the delay, then a hit goes on and a miss is heard once more', () => {
  const { p, log, wait } = listening(['cq', 'de', 'k'], { after: 'mark', revealSeconds: 1.2 });
  p.start(); p.grade(true); p.played(); assert.equal(p.state, 'thinking'); assert.equal(p.revealed, false);
  p.again(); p.played(); wait(1.1); assert.equal(p.revealed, false);
  wait(0.2); assert.equal(p.state, 'marking'); assert.equal(p.revealed, true);
  p.again(); assert.equal(p.state, 'marking'); p.played(); wait(60); assert.equal(p.state, 'marking');
  p.grade(true); wait(0.3);
  p.played(); wait(1.2); p.grade(false); assert.equal(p.state, 'verdict'); p.played(); wait(1.5);
  assert.deepEqual(log, ['play cq', 'play cq', 'play cq', 'play de', 'play de', 'play k']);
  assert.deepEqual(p.done.map((x) => x.text), ['cq', 'de']);
});

test('listening and typing: right goes on, a miss is shown and heard once more', () => {
  const { p, log, records, wait } = listening(['cq', 'de', 'k'], { after: 'type' });
  p.start(); p.submit('cq'); assert.equal(p.state, 'playing');               // too early
  p.played(); wait(0.5); p.typed(); wait(1); p.typed(); p.submit(' cq '); assert.equal(p.ok, true); wait(1);
  p.played(); p.again(); p.played(); p.submit(''); assert.equal(p.ok, false); assert.equal(p.revealed, true); wait(0.6); p.played(); wait(1.6);
  assert.deepEqual(log, ['play cq', 'play de', 'play de', 'play de', 'play k']);
  assert.equal(records[0].latency, 0.5); assert.equal(records[1].latency, null);
  assert.deepEqual(records.map((r) => r.helped), [false, true]);
});
