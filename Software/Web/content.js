/*
 * content.js -- what comes next: characters, words, abbreviations, call signs, sentences or the learner's own text.
 * The choosing itself (weak characters more often, missed items again) is the trainer engine's Scheduler.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports)
    module.exports = factory(require('../Utilities/m32_trainer_engine.js'), require('./morse.js'), require('./abbreviations.js'));
  else root.M32Content = factory(root.M32Engine, root.M32Morse, root.M32Abbreviations);
}(typeof self !== 'undefined' ? self : this, function (E, M32Morse, abbreviations) {
'use strict';

const { CODES } = M32Morse;

// key -> name, the engine's mode, and for sentences its tier. `single`: one word each, fit for the Echo Trainer
const CONTENT = {
  groups: { name: 'Characters', mode: 'groups', single: true },
  words: { name: 'English words', mode: 'words', single: true },
  abbreviations: { name: 'CW abbreviations', mode: 'words', single: true },
  calls: { name: 'Call signs', mode: 'calls', single: true },
  sentences: { name: 'Plain sentences', mode: 'phrases', tier: 'B' },
  qso: { name: 'Lines from QSOs', mode: 'phrases', tier: 'C' },
  own: { name: 'Your own text', single: true },
};

const fits = (word, length) => (length === '4+' ? word.length >= 4 : length === 'any' || word.length <= +length);

// Tokens of a text, without what has no Morse code
const playable = (text) => E.tokenize(text).filter((t) => t === ' ' || CODES[t]);

class Content {
  // chars: the characters to practise; ordered: is the last one the newest? size: '1'..'5' or 'mixed';
  // wordLength: 'any', '3'..'6' or '4+'; region: index as in the firmware's Calls Region; corpus: the JSON
  constructor({ kind, chars, ordered = true, size = '1', wordLength = 'any', region = 0, ownText = '', corpus, mastery, rng = Math.random }) {
    this.kind = CONTENT[kind] ? kind : 'groups';
    this.rng = rng;
    this.previous = null;
    if (this.kind === 'own') {
      this.words = ownText.split(/\s+/).map((w) => playable(w).filter((t) => t !== ' ')).filter((w) => w.length);
      this.at = 0;
      return;
    }
    const { mode, tier } = CONTENT[this.kind];
    this.needsCorpus = this.kind !== 'groups' && !corpus;
    if (this.needsCorpus) return;
    const words = (this.kind === 'abbreviations' ? abbreviations : corpus ? corpus.words : []).filter((w) => fits(w, wordLength));
    const phrases = mode === 'phrases';
    this.scheduler = new E.Scheduler({
      mastery, chars, newest: ordered, size: size === 'mixed' ? 'mixed' : +size, mode, tier, rng,
      corpus: corpus && new E.Corpus({ ...corpus, words, phrases: phrases ? corpus.phrases : [], templates: phrases ? corpus.templates : [] }),
      callOpts: { maxLength: 0, region, commonOnly: true },
    });
  }

  // -> {kind, text, tokens, retry, ...}, or {problem: 'corpus' | 'characters' | 'own' | 'none'}
  next() {
    if (this.kind === 'own') {
      if (!this.words.length) return { problem: 'own' };
      const tokens = this.words[this.at++ % this.words.length];
      return { kind: 'own', text: tokens.join(''), tokens, retry: false };
    }
    if (this.needsCorpus) return { problem: 'corpus' };
    const s = this.scheduler;
    if (!s.chars.length && this.kind !== 'calls') return { problem: 'characters' };
    try {
      let pick;
      for (let i = 0; i < 6; i++) {                          // not the same twice in a row, if it can be helped
        if (s.mode === 'phrases') {
          const lengths = [2, 3, 4, 5, 6].filter((n) => s.corpus.available(s.chars, n).items[s.tier].length);
          if (!lengths.length) return { problem: 'none' };
          s.length = lengths[Math.floor(this.rng() * lengths.length)];
        }
        pick = s.next();
        if (pick.text !== this.previous) break;
      }
      this.previous = pick.text;
      return { ...pick, kind: this.kind === 'abbreviations' ? 'abbreviation' : pick.kind, tokens: playable(pick.text), pick };
    } catch (e) {
      if (e instanceof E.NoItemsError) return { problem: 'none' };
      throw e;
    }
  }

  missed(item) { if (item.pick) this.scheduler.missed(item.pick); }
}

return { CONTENT, Content, playable };
}));
