// node --test Software/tests/web/
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const E = require('../../Utilities/m32_trainer_engine.js');
const corpus = require('../../Utilities/m32_trainer_corpus.json');
const { CODES, kochChars } = require('../../Web/morse.js');
const { CONTENT, Content } = require('../../Web/content.js');

const make = (options) => new Content({ corpus, mastery: new E.Mastery(), rng: E.mulberry32(3), chars: kochChars('m32'), ...options });
const draw = (content, n = 60) => Array.from({ length: n }, () => content.next());

test('every kind gives items that can be played', () => {
  for (const kind of Object.keys(CONTENT)) {
    const items = draw(make({ kind, ownText: 'vvv <ka> hello, world! # ' }));
    for (const item of items) {
      assert.ok(item.tokens.length && item.tokens.every((t) => t === ' ' || CODES[t]), kind + ' ' + item.text);
      if (CONTENT[kind].single) assert.ok(!item.tokens.includes(' '), kind);
    }
    if (kind !== 'own') assert.ok(items.every((item, i) => !i || item.text !== items[i - 1].text), kind);
  }
});

test('only the characters practised come up, except in call signs', () => {
  const chars = kochChars('m32').slice(0, 20);
  for (const kind of ['groups', 'words', 'abbreviations', 'sentences', 'qso'])
    for (const { tokens } of draw(make({ kind, chars }))) assert.ok(tokens.every((t) => t === ' ' || chars.includes(t)), kind + tokens);
});

test('length of words and groups', () => {
  assert.ok(draw(make({ kind: 'words', wordLength: '3' })).every((x) => x.text.length <= 3));
  assert.ok(draw(make({ kind: 'words', wordLength: '4+' })).every((x) => x.text.length >= 4));
  assert.ok(draw(make({ kind: 'groups', size: '4' })).every((x) => x.tokens.length === 4));
});

test('your own text comes in order and starts over; what has no code is left out', () => {
  assert.deepEqual(draw(make({ kind: 'own', ownText: 'Test! \n <SK> %' }), 3).map((x) => x.tokens), [['t', 'e', 's', 't'], ['<sk>'], ['t', 'e', 's', 't']]);
});

test('says why there is nothing to practise', () => {
  assert.deepEqual(make({ kind: 'own' }).next(), { problem: 'own' });
  assert.deepEqual(make({ kind: 'words', corpus: null }).next(), { problem: 'corpus' });
  assert.deepEqual(make({ kind: 'words', chars: ['m'] }).next(), { problem: 'none' });
  assert.deepEqual(make({ kind: 'qso', chars: ['m'] }).next(), { problem: 'none' });
  assert.deepEqual(make({ kind: 'groups', chars: [] }).next(), { problem: 'characters' });
});

test('a missed item comes back', () => {
  for (const kind of ['groups', 'abbreviations', 'calls']) {
    const content = make({ kind, size: '3' }), first = content.next();
    content.missed(first);
    assert.ok(draw(content, 8).some((x) => x.retry && x.text === first.text), kind);
  }
});
