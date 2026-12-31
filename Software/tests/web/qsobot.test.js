// node --test Software/tests/web/
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const E = require('../../Utilities/m32_trainer_engine.js');
const Q = require('../../Web/qsobot.js');
const { CODES } = require('../../Web/morse.js');

const read = (name) => fs.readFileSync(path.join(__dirname, '../../src/Version 6 and newer', name), 'utf8');
const corpus = new E.Corpus(JSON.parse(fs.readFileSync(path.join(__dirname, '../../Utilities/m32_trainer_corpus.json'), 'utf8')));

///////////////////////////// the same as the firmware

test('the steps are those of the firmware', () => {
  const source = read('MorseQsoBot.cpp');
  const KIND = { STEP_WAIT_USER_CQ: 'cq', STEP_WAIT_CQ_LOOP: 'cqLoop', STEP_BOT_TX: 'send', STEP_EXPECT: 'expect', STEP_EXPECT_OPT: 'optional', STEP_LOOP: 'loop', STEP_END: 'end' };
  const SLOT = { SLOT_CALLSIGN: 'call', SLOT_RST: 'rst', SLOT_EXCHANGE: 'exchange', SLOT_INFO: 'info' };
  for (const [name, table] of [['sota', 'kSotaPotaSteps'], ['contest', 'kContestSteps'], ['standard', 'kStandardSteps']]) {
    const body = new RegExp(table + '\\[\\] = \\{(.*?)\\n\\};', 's').exec(source)[1];
    const steps = [...body.matchAll(/\{ (STEP_\w+),\s*(nullptr|"([^"]*)"),\s*(\w+),\s*(\d+) \}/g)].map(([, kind, , text, slot, arg]) => {
      kind = KIND[kind];
      if (kind === 'send') return [kind, text.replace(/K$/, '<sk>')];
      if (kind === 'expect') return [kind, SLOT[slot], +arg];
      if (kind === 'optional') return [kind, SLOT[slot] || text];
      return kind === 'end' ? [kind] : [kind, +arg];
    });
    const LENGTH = { expect: 3, end: 1 };
    assert.deepEqual(Q.STEPS[name].map((s) => s.slice(0, LENGTH[s[0]] || 2)), steps);
  }
});

test('noise words and prompts are those of the firmware', () => {
  const words = (source, name) => [...new RegExp(name + '\\[\\]\\s*= \\{([^}]*)\\}').exec(source)[1].matchAll(/"([^"]*)"/g)].map((m) => m[1]);
  const match = read('MorseQsoBotMatch.h'), bot = read('MorseQsoBot.cpp');
  assert.deepEqual([...Q.NOISE], words(match, 'kCommonNoise'));
  assert.deepEqual([...Q.SLOT_NOISE.call], words(match, 'kCallsignNoise'));
  assert.deepEqual([...Q.SLOT_NOISE.rst], words(match, 'kRstNoise'));
  for (const [kind, name] of [['call', 'kCallRecovery'], ['rst', 'kRstRecovery'], ['other', 'kGenRecovery']])
    for (const [level, end] of [['beginner', 'Beg'], ['intermediate', ''], ['advanced', 'Adv']]) assert.deepEqual(Q.PROMPTS[kind][level], words(bot, name + end));
});

// The checks of tests/qso_bot_matcher/, taken from its source
test('words are understood as by the firmware', () => {
  const source = fs.readFileSync(path.join(__dirname, '../qso_bot_matcher/test_qso_bot_matcher.cpp'), 'utf8');
  const same = { looksLikeCallsign: Q.isCall, matchRST: Q.isRst, matchZone: Q.isZone, matchSerial: Q.isSerial };
  let n = 0;
  for (const [, not, name, word] of source.matchAll(/CHECK\((!?)(\w+)\("([^"]*)"\)\)/g)) {
    if (!same[name]) continue;
    assert.equal(same[name](word.toLowerCase()), !not, `${name} ${word}`);
    n++;
  }
  assert.ok(n > 35, String(n));
});

///////////////////////////// contacts

function bench(settings = {}, seed = 1) {
  const sent = [];
  const set = { kind: 'sota', level: 'intermediate', wpm: 20, call: 'oz1abc', name: 'danny', qth: 'aarhus', rig: 'k3', ant: 'dipole', ...settings };
  const bot = new Q.Bot({ corpus, rng: E.mulberry32(seed), stop() {}, changed() {}, settings: () => set,
    play: (tokens, wpm) => { assert.ok(tokens.every((t) => t === ' ' || CODES[t]), tokens.join('')); sent.push(tokens.join('')); bot.playedWpm = wpm; } });
  const b = {
    bot, sent, set, last: () => sent.at(-1),
    wait(seconds) { for (let t = 0; t < seconds; t += 0.05) bot.tick(0.05); },
    hear() { while (bot.state === 'sending') bot.played(); },
    key(text) {
      for (const word of text.split(' ')) {
        for (const token of E.tokenize(word)) { b.wait(0.2); bot.element(); b.wait(0.2); bot.character(token); }
        b.wait(0.4);
        bot.endWord();
      }
    },
  };
  bot.start();
  return b;
}

test('sending what is suggested completes every kind of contact', () => {
  for (const kind of Object.keys(Q.KINDS)) for (const level of Object.keys(Q.LEVELS)) for (const calling of [true, false]) for (let seed = 1; seed <= 25; seed++) {
    const { bot, sent, wait, hear, key } = bench({ kind, level }, seed), what = `${kind} ${level} ${calling} ${seed}`;
    if (!calling) wait(5.2);
    for (let i = 0; i < 40 && bot.state !== 'idle' && bot.contacts < 3; i++) {
      hear();
      if (bot.state === 'idle') break;
      const text = bot.suggestion();
      assert.ok(text && !/[[\]]|undefined/.test(text), text);
      if (calling && i === 0) assert.match(text, /^cq/);
      key(text);
      wait(4);
      assert.ok(!bot.recovery, `${what}: "${text}" got "${sent.at(-1)}"`);
    }
    assert.ok(!/undefined|null|\[/.test(sent.join()), sent.join('\n'));
    if (bot.kind.contest) assert.equal(bot.contacts, 3, what); else assert.equal(bot.result, 'Contact complete.', what);
  }
});

test('answering an activator', () => {
  const b = bench();
  b.wait(4.9);
  assert.equal(b.sent.length, 0);
  b.wait(0.3);
  assert.match(b.last(), /^cq (sota|pota) cq \1 de (\S+) \2 k$/);
  b.hear();
  b.key('o z1 abc');                         // keyed with gaps
  b.wait(2.6);
  assert.equal(b.last(), `oz1abc de ${b.bot.bot.call} ur 5nn 5nn bk`);
  b.hear();
  b.key('ur 599 = 579 bk');
  assert.equal(b.last(), `r qth ${b.bot.bot.ref} ${b.bot.bot.ref} bk`);
  b.hear();
  b.wait(4.1);                               // no "r": it goes on
  assert.match(b.last(), /^tu 73 e e de/);
  b.hear();
  assert.equal(b.bot.result, 'Contact complete.');
});

test('repeats, one item, and another speed', () => {
  const b = bench({ level: 'beginner' });
  b.wait(5.2); b.hear(); b.key('oz1abc k');
  const over = b.last();
  assert.match(over, /ur 599 599 bk$/);      // spelled out for a beginner
  b.hear(); b.key('?'); b.wait(3.4);
  assert.equal(b.last(), over);
  b.hear(); b.key('rpt call k');
  assert.equal(b.last(), `${b.bot.bot.call} ${b.bot.bot.call}`);
  b.hear(); b.key('ref? k');
  assert.equal(b.last(), `qth ${b.bot.bot.ref} ${b.bot.bot.ref}`);
  b.hear(); b.key('pse qrs'); b.wait(3.4);
  assert.equal(b.last(), over);
  assert.equal(b.bot.playedWpm, 17);
  b.set.wpm = 25;                            // it keeps its distance to your speed
  assert.equal(b.bot.wpm, 22);
});

test('corrections', () => {
  const b = bench();
  b.wait(5.2); b.hear();
  b.key('oz1abd eeee oz1abc k');
  assert.match(b.last(), /^oz1abc de/);
  b.hear(); b.key('579<err> 559 k');
  assert.match(b.last(), /^r qth/);
});

test('silence and nonsense', () => {
  const b = bench();
  b.wait(5.2); b.hear();
  const cq = b.sent.length;
  b.key('hello there'); b.wait(2.6);
  assert.equal(b.sent.length, cq + 1);
  assert.ok(Q.PROMPTS.call.intermediate.includes(b.last()));
  for (let i = 0; i < 3; i++) { b.hear(); b.wait(12.1); }
  assert.equal(b.bot.state, 'sending');
  b.hear(); b.wait(12.1);
  assert.equal(b.bot.result, 'The other station gave up.');
});

test('a stray touch does not count as calling CQ', () => {
  const b = bench();
  b.wait(1); b.key('e'); b.wait(3);
  assert.equal(b.bot.state, 'opening');
  b.wait(5);
  assert.match(b.last(), /^cq/);
});

test('a slow dah does not end the over', () => {
  const b = bench();
  b.wait(5.2); b.hear();
  b.bot.element(); b.wait(2.4); b.bot.element(); b.wait(2.4); b.bot.character('m');
  assert.equal(b.bot.state, 'expect');
});

test('a Standard QSO: report asked for, name used, formality mirrored', () => {
  const b = bench({ kind: 'standard' });
  b.key('cq cq de oz1abc oz1abc k');
  assert.match(b.last(), /^oz1abc de (\S+) \1 k$/);
  b.hear(); b.key('name danny danny = qth aarhus k');
  assert.ok(Q.PROMPTS.rst.intermediate.includes(b.last()));
  b.hear(); b.key('rst 599 name danny k');
  assert.match(b.last(), /^fb dr danny = ur rst 599 599/);
  b.hear(); b.key('rpt qth k');
  assert.equal(b.last(), `qth ${b.bot.bot.qth} ${b.bot.bot.qth}`);
  b.hear(); b.key('rig k3 k');
  assert.match(b.last(), /^= all copy fb = rig/);
  b.hear(); b.key('tnx fb qso 73 73');
  assert.equal(b.bot.state, 'expect');       // not cut short at the first 73
  b.wait(1.1);
  assert.match(b.last(), /<sk>$/);
});

test('a contest: new stations, right zone, and an end', () => {
  const b = bench({ kind: 'cqww' });
  const calls = new Set();
  b.key('cq test de oz1abc oz1abc test'); b.wait(2);
  for (let i = 0; i < 3; i++) {
    calls.add(b.last());
    b.hear();
    assert.match(b.bot.suggestion(), /5nn 14$/);
    b.key('5nn 1 4'); b.wait(2.6);
    assert.equal(b.last(), `5nn ${b.bot.bot.zone}`);
    b.hear(); b.key('tu oz1abc test'); b.wait(2);
  }
  assert.equal(calls.size, 3);
  assert.equal(b.bot.contacts, 3);
  b.hear(); b.key('5nn 14'); b.wait(2.6); b.hear(); b.wait(15.1);
  assert.equal(b.bot.result, 'The contest is over.');
});

test('a hidden call sign is not given away', () => {
  const b = bench({ kind: 'standard' });
  b.wait(5.2); b.hear();
  assert.match(b.bot.suggestion(true), /^\(their call\) de oz1abc/);
});
