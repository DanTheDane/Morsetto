/*
 * chain.js -- Memory Chain: a chain of characters grows by one each round, and each round you key all of it from memory.
 * Follows MorseMemoryChain.cpp. Times are in seconds.
 *   Characters: random characters of the lesson, prosigns left out. One error a round is forgiven; a second ends the game.
 *   Call signs: one call revealed a character a round; when it is complete a new one begins. Any error ends the game.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.M32Chain = factory();
}(typeof self !== 'undefined' ? self : this, function () {
'use strict';

// PER_ROW: boxes in a row (a call always fits one); MAX: the longest chain, a perfect game; ROUND_PAUSE: the full row stays,
// CALL_PAUSE: then a completed call is shown; MOST: rows in a table of best scores
const PER_ROW = 12, MAX = PER_ROW * 4, ROUND_PAUSE = 0.6, CALL_PAUSE = 0.9, MOST = 7;
const MODES = { chars: 'Characters', calls: 'Call signs' }, PROMPTS = { show: 'Shown', sound: 'Sounded' };

// The characters of a chain: single characters only, as a prosign has no one letter for its box
const pool = (chars) => chars.filter((t) => !/^<.+>$/.test(t));

// One score to rank by: the first number, then the second -- chain length and boxes reached, or calls and characters banked
const rankOf = (primary, secondary) => primary * 1000 + secondary;

// states: idle, playing, paused
class Chain {
  // io: call() -> a call sign, play(token) which ends in played(), stop(), changed(), over(game) when it ends with a score
  constructor(io, rng = Math.random) { this.io = io; this.rng = rng; this.state = 'idle'; this.finished = false; }

  // mode: 'chars' or 'calls'; prompt: 'show' or 'sound'; chars: those of the lesson
  start({ mode = 'chars', prompt = 'show', chars = [] } = {}) {
    Object.assign(this, { mode, prompt, letters: pool(chars), chain: [], pos: 0, errPos: -1, errors: 0, calls: 0, call: [], death: -1,
      hold: 0, holding: null, showing: false, sounding: false, replay: false, finished: false, complete: false });
    if (mode === 'chars' && !this.letters.length) this.letters = [...'eish5'];
    if (mode === 'calls') this._newCall();
    this.state = 'playing';
    this._round();
  }

  get length() { return this.chain.length; }
  get newest() { return this.chain[this.chain.length - 1]; }
  get perfect() { return this.finished && this.complete && this.death < 0; }

  // The numbers of the score: chain length (or calls) and, of the round it ended in, boxes reached (or characters banked)
  get primary() { return this.mode === 'calls' ? this.calls : this.death < 0 ? this.length : this.length - 1; }
  get secondary() { return this.mode === 'calls' ? Math.max(0, this.length - 1) : this.death < 0 ? 0 : this.pos; }
  get score() { return rankOf(this.primary, this.secondary); }

  _newCall() {
    this.call = [...String(this.io.call()).toLowerCase()].slice(0, 15);
    this.chain = [];
  }

  // Grow the chain by one and give its newest character
  _round() {
    if (this.mode === 'calls') this.chain.push(this.call[this.chain.length]);
    else {
      if (this.length >= MAX) { this._over(-1); return; }
      const last = this.newest;
      let c;
      do c = this.letters[Math.floor(this.rng() * this.letters.length)];
      while (this.letters.length > 1 && c === last);        // a doubled character would sound like an echo
      this.chain.push(c);
    }
    Object.assign(this, { pos: 0, errPos: -1, showing: this.prompt === 'show' });
    if (this.prompt === 'sound') this._sound();
    this.io.changed();
  }

  _sound() { this.sounding = true; this.replay = false; this.io.play(this.newest); }
  _silence() { if (this.sounding) { this.sounding = false; this.io.stop(); } }

  played() { this.sounding = false; }

  // The row is done: it stays a moment, then a completed call is shown, then the chain grows
  _done() {
    this.hold = ROUND_PAUSE;
    this.holding = 'round';
    this.io.changed();
  }

  tick(seconds) {
    if (this.state !== 'playing' || !this.holding || (this.hold -= seconds) > 0) return;
    if (this.holding === 'round' && this.mode === 'calls' && this.length === this.call.length) {
      this.calls++;
      this.hold = CALL_PAUSE;
      this.holding = 'call';
      this.io.changed();
      return;
    }
    if (this.holding === 'call') this._newCall();
    this.holding = null;
    this._round();
  }

  // Keying begins: the shown character goes, and a sounded one is cut off
  element() {
    if (this.state !== 'playing' || this.holding) return;
    this._silence();
    if (this.showing) { this.showing = false; this.io.changed(); }
  }

  character(token) {
    if (this.state !== 'playing' || this.holding || token === '<err>') return;
    this._silence();
    this.showing = false;
    if (token === this.chain[this.pos]) this.pos++;
    else if (this.mode === 'chars' && this.errPos < 0) { this.errPos = this.pos++; this.errors++; }     // the one forgiven a round
    else { this._over(this.pos); return; }
    if (this.pos === this.length) this._done();
    else this.io.changed();
  }

  _over(death) {
    this._silence();
    Object.assign(this, { death, holding: null, finished: true, complete: true, state: 'idle' });
    if (this.score) this.io.over(this);          // dying on the very first character is not a score
    this.io.changed();
  }

  pause() {
    if (this.state !== 'playing') return;
    if (this.sounding) { this._silence(); this.replay = true; }
    this.state = 'paused';
    this.io.changed();
  }

  resume() {
    if (this.state !== 'paused') return;
    this.state = 'playing';
    if (this.replay) this._sound();           // it was not heard to the end
    this.io.changed();
  }

  end() {
    if (this.state === 'idle') return;
    this._silence();
    Object.assign(this, { finished: true, complete: false, holding: null, state: 'idle' });
    this.io.changed();
  }

  // What each box shows: {state: right, wrong, next, waiting or hidden (not reached yet), letter: '' or the character}
  // At the end everything is shown; in call signs also the rest of the call, as 'rest'
  boxes() {
    const over = this.state === 'idle' && this.finished;
    if (this.holding === 'call') return this.call.map((c) => ({ state: 'right', letter: c }));
    const all = over && this.mode === 'calls' ? this.call : this.chain;
    return all.map((c, i) => {
      if (i === this.errPos || over && i === this.death) return { state: 'wrong', letter: c };
      if (i < this.pos) return { state: 'right', letter: over ? c : '' };
      if (over) return { state: i < this.length ? 'waiting' : 'rest', letter: c };
      return { state: i === this.pos ? 'next' : 'waiting', letter: '' };
    });
  }
}

return { PER_ROW, MAX, ROUND_PAUSE, CALL_PAUSE, MOST, MODES, PROMPTS, pool, rankOf, Chain };
}));
