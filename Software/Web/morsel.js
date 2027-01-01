/*
 * morsel.js -- Morsel: a word is played fast, with one of its letters shown; key the whole word. Each miss plays it slower.
 * Follows MorseMorsel.cpp, played alone. Times are in seconds.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./abbreviations.js'));
  else root.M32Morsel = factory(root.M32Abbreviations);
}(typeof self !== 'undefined' ? self : this, function (abbreviations) {
'use strict';

// The words of 3 to 6 letters in the firmware's english_words.h (checked by the tests)
const WORDS = `
during school united states became before people second called series number family county system season played around public former career
little differ follow change animal mother father should answer always letter friend which first their after other there years would where
later these about under world known while state three being early since until south north music album group often those house began could
found major river named still place local party large small along based write thing sound water round every great think cause right spell
light again point build earth stand study learn plant cover never cross start might story press close night white begin paper carry watch
with that from were this also have they been when into more time most some only over many such used city then than made part year both them
name area well will high born work town film team each life same game four west line like very john home back band show york even much east
what your word said long make look come know call down side find take live came good give just form help turn mean move does tell want play
read hand port land here must went kind need near self head page grow food keep last door tree hard draw left late real stop open seem next
walk ease mark book mile feet care took rain room idea fish once base hear sure face wood main the and was for his are has had one not but
its new who her two she all can may out him war age now use any end day did own due won sum usa you hot how way see man our say low boy old
too set air put add big act why ask men off try sun let eye saw far sea run few got car eat cut`.trim().split(/\s+/);

// The firmware's Word length: the shortest and longest word of each choice
const LENGTHS = [['3', 3, 3], ['4', 4, 4], ['max 4', 3, 4], ['5', 5, 5], ['max 5', 3, 5], ['6', 6, 6], ['max 6', 3, 6]]
  .map(([name, min, max]) => ({ name, min, max }));

const START_WPM = 48, WPM_STEP = 5, MIN_WPM = 18, MIN_POOL = 6, GAME_WORDS = 10, MOST = 7;
const GUESS_PENALTY = 5, SKIP_PENALTY = 60;
const WRONG_SHOWN = 1.5, RIGHT_SHOWN = 1.1, SKIP_SHOWN = 2, CUE = 0.6;   // the word skipped is shown longer than on the device: it is worth seeing
// REPLAY: quiet seconds after the clue before it is played again (12 on the device)
const REPLAY = 5, DEVICE_REPLAY = 12;

// start: the clue speed of the first try, less by WPM_STEP each miss down to min. Normal is the device
const DIFFICULTIES = {
  easy: { name: 'Easy', start: 40, min: 15 },
  normal: { name: 'Normal', start: START_WPM, min: MIN_WPM },
};

const clueWpm = (round, { start, min } = DIFFICULTIES.normal) => Math.max(min, start - (round - 1) * WPM_STEP);

// The words of a length choice made only of these characters (tokens), each once: the firmware's words and its abbreviations
function pool(chars, length = 1) {
  const { min, max } = LENGTHS[length] || LENGTHS[1], set = new Set(chars);
  return [...new Set([...WORDS, ...abbreviations])].filter((w) => w.length >= min && w.length <= max && [...w].every((c) => set.has(c)));
}

// The first lesson of a Koch sequence (its characters, in order) with enough words, or null
function lessonFor(sequence, length = 1) {
  for (let lesson = 1; lesson <= sequence.length; lesson++) if (pool(sequence.slice(0, lesson), length).length >= MIN_POOL) return lesson;
  return null;
}

const clock = (seconds) => `${Math.floor(Math.round(seconds) / 60)}:${String(Math.round(seconds) % 60).padStart(2, '0')}`;

// states: idle, playing (hear and key), result (the colours are shown), paused
class Morsel {
  // io: wpm() of the player's keying, play(word, wpm) which ends in played(), stop(), sound(name), changed(), over(game) when all words are done
  constructor(io, rng = Math.random) { this.io = io; this.rng = rng; this.state = 'idle'; this.finished = false; this.done = []; }

  // words: those that may be asked; at most 10 are, each once
  start(words, difficulty = 'normal') {
    this.difficulty = DIFFICULTIES[difficulty] ? difficulty : 'normal';
    this.rules = DIFFICULTIES[this.difficulty];
    const left = [...words], chosen = [];
    while (chosen.length < GAME_WORDS && left.length) chosen.push(left.splice(Math.floor(this.rng() * left.length), 1)[0]);
    Object.assign(this, { words: chosen, index: -1, done: [], finished: false, complete: false });
    this._nextWord();
  }

  _set(state) { this.state = state; this.io.changed(); }

  get total() { return this.done.reduce((sum, w) => sum + w.adjusted, 0); }
  get solved() { return this.done.filter((w) => !w.skipped).length; }
  get skipped() { return this.done.length - this.solved; }
  get guesses() { return this.done.reduce((sum, w) => sum + w.tries, 0); }
  get score() { return Math.round(this.total * 1000); }              // for the best scores: milliseconds, fewer is better
  get wpm() { return clueWpm(this.round, this.rules); }

  _nextWord() {
    this.index++;
    this.target = this.words[this.index];
    this.reveal = Math.floor(this.rng() * this.target.length);
    this.round = 1;
    this.time = 0;
    this._newRound();
  }

  _newRound() {
    Object.assign(this, { guess: [], cells: null, quiet: null, keying: false, sounding: false, cue: CUE, sinceHeard: 0, status: 'Listen, then key the word' });
    this._set('playing');
  }

  pause() {
    if (this.state !== 'playing' && this.state !== 'result') return;
    this.before = this.state;
    this._silence();
    if (this.state === 'playing' && !this.guess.length) this.cue = CUE;       // the clue again when it goes on
    this.keying = false;
    this._set('paused');
  }
  resume() { if (this.state === 'paused') this._set(this.before); }

  // Stops the game; a game not played to its end has no score
  end() {
    if (this.state === 'idle') return;
    this._silence();
    this.finished = true;
    this._set('idle');
  }

  _silence() { this.sounding = false; this.io.stop(); }

  _clue() {
    this.cue = null;
    this.sounding = true;
    this.io.play(this.target, this.wpm);
  }

  // Time goes on; called for every picture
  tick(seconds) {
    if (this.state === 'result') {
      if (this.counts) this.time += seconds;
      if ((this.left -= seconds) <= 0) this._after();
      return;
    }
    if (this.state !== 'playing') return;
    this.time += seconds;
    if (this.cue !== null && (this.cue -= seconds) <= 0) this._clue();
    if (this.guess.length === this.target.length && this.quiet !== null && !this.keying) {
      this.quiet += seconds;
      if (this.quiet > Math.max(1.2, 8 * 1.2 / this.io.wpm())) this._submit();
    }
    if (!this.guess.length && !this.keying && !this.sounding && this.cue === null && (this.sinceHeard += seconds) >= REPLAY) this._clue();
  }

  // The clue has sounded to its end
  played() {
    if (!this.sounding) return;
    this.sounding = false;
    this.keying = false;                               // a paddle closed just as the clue began: its character is lost
    this.sinceHeard = 0;
    this.io.changed();
  }

  // The player has begun to key; a paddle also cuts off the clue
  element() {
    if (this.state !== 'playing') return;
    this.keying = true;
    this.cue = null;
    if (this.sounding) this._silence();
    this.sinceHeard = 0;
  }

  character(token) {
    this.keying = false;
    if (this.state !== 'playing') return;
    this.sinceHeard = 0;
    if (token === '<err>') this.guess.pop();
    else if (/^[a-z0-9]$/.test(token) && this.guess.length < this.target.length) this.guess.push(token);
    else return;
    this.quiet = 0;
    this.io.changed();
  }

  // Hear the clue again, at the same speed
  again() {
    if (this.state !== 'playing' || this.guess.length || this.sounding) return;
    this._clue();
    this.io.changed();
  }

  _submit() {
    const { target, guess } = this;
    this.cells = [...target].map((c, i) => (guess[i] === c ? 'right' : i === this.reveal ? 'shown' : 'wrong'));
    const right = guess.join('') === target;
    if (right) this.io.sound('hit');
    this.status = right ? `Right. ${this.time.toFixed(1)} s, ${this.round} ${this.round === 1 ? 'try' : 'tries'}` : 'Not quite. Again, slower';
    this._show(right ? 'right' : 'wrong', right ? RIGHT_SHOWN : WRONG_SHOWN);
  }

  // Gives up the word: 60 seconds more, and 5 for each guess
  skip() {
    if (this.state !== 'playing') return;
    this._silence();
    this.cells = [...this.target].map(() => 'skipped');
    this.status = `Skipped. +${SKIP_PENALTY} s`;
    this._show('skipped', SKIP_SHOWN);
  }

  _show(outcome, seconds) {
    this.outcome = outcome;
    this.counts = outcome === 'wrong';                 // the time of a word runs until it is solved
    this.left = seconds;
    this._set('result');
  }

  _after() {
    if (this.outcome === 'wrong') {
      this.round++;
      this._newRound();
      return;
    }
    const skipped = this.outcome === 'skipped', guesses = skipped ? this.round - 1 : this.round;
    this.done.push({ word: this.target, tries: guesses, skipped, time: this.time,
      adjusted: this.time + guesses * GUESS_PENALTY + (skipped ? SKIP_PENALTY : 0) });
    if (this.index + 1 < this.words.length) { this._nextWord(); return; }
    this.finished = this.complete = true;
    this.state = 'idle';
    this.io.sound('level');
    this.io.over(this);
    this.io.changed();
  }
}

return { Morsel, DIFFICULTIES, WORDS, LENGTHS, pool, lessonFor, clueWpm, clock, START_WPM, WPM_STEP, MIN_WPM, MIN_POOL, GAME_WORDS, MOST, GUESS_PENALTY, SKIP_PENALTY, REPLAY, DEVICE_REPLAY };
}));
