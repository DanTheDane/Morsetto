/*
 * pileup.js -- Fight the Pileup: stations call, and keying a call back works it before the station gives up.
 * Follows MorsePileup.cpp, played alone. Times are in seconds.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.M32Pileup = factory();
}(typeof self !== 'undefined' ? self : this, function () {
'use strict';

// patience: how long a caller waits; slowest, fastest: time between callers, by streak; first: callers at the start;
// drops: lost callers that cost a life; plays: times a call is heard before it is shown;
// callLength: as the firmware's Length Calls, 1 = three characters, 0 = any; chars: only calls this long, where one is found
const DIFFICULTIES = {
  easy: { name: 'Easy', patience: 45, slowest: 12, fastest: 5, first: 1, drops: 5, plays: 3, callLength: 1 },
  normal: { name: 'Normal', patience: 30, slowest: 8, fastest: 3, first: 1, drops: 4, plays: 3, callLength: 0, chars: 4 },
  hard: { name: 'Hard', patience: 20, slowest: 5, fastest: 2, first: 2, drops: 3, plays: 2, callLength: 0 },
  expert: { name: 'Expert', patience: 12, slowest: 3.5, fastest: 1.5, first: 3, drops: 2, plays: 1, callLength: 0 },
};
const MAX_CALLERS = 6, MAX_KEYED = 12, LIVES = 3, CODE_LENGTH = 4, CODE_CHARS = 'abcdefghijklmnopqrstuvwxyz0123456789';
const CORRECT = 100, STREAK_BONUS = 10, TIMEOUT = -25, SENT = 50;
const HUSH = 2, ENTERING = 1.5, FLASH = 1.5;      // HUSH: silence after an answer

// states: idle, code (the way in), entering, defend, attack (the others wait), paused
class Pileup {
  // io: call(length) -> a call sign, wpm(), play(tokens) which ends in played(), stop(), sound(name), changed(),
  // over(game) when the lives are used up or the player ends it
  constructor(io, rng = Math.random) { this.io = io; this.rng = rng; this.state = 'idle'; this.finished = false; this.callers = []; }

  start(difficulty = 'easy') {
    Object.assign(this, { difficulty, rules: DIFFICULTIES[difficulty], score: 0, lives: LIVES, streak: 0, bestStreak: 0, defended: 0, sent: 0, dropped: [],
      callers: [], active: null, ids: 0, flash: null, finished: false, clock: 0, matched: 0 });
    this.interval = this.rules.slowest;
    this.code = Array.from({ length: CODE_LENGTH }, () => CODE_CHARS[Math.floor(this.rng() * CODE_CHARS.length)]);
    this._clear();
    this._set('code');
  }

  _set(state) { this.state = state; this.io.changed(); }
  _clear() { this.keyed = []; this.keying = false; this.quiet = null; }
  _say(text, good) { this.flash = { text, good, left: FLASH }; }

  get accuracy() {
    const all = this.defended + this.dropped.length;
    return all ? Math.floor(this.defended * 100 / all) : null;
  }
  get revealed() { return this.plays >= this.rules.plays; }
  get dropsLeft() { return this.rules.drops - this.dropped.length % this.rules.drops; }

  pause() {
    if (this.state === 'idle' || this.state === 'paused') return;
    this.before = this.state;
    this._silence();
    this._clear();
    this._set('paused');
  }
  resume() {
    if (this.state !== 'paused') return;
    this.hush = 0.5;
    this._set(this.before);
  }
  end() { if (this.state !== 'idle') this._over(); }

  _silence() { this.sounding = false; this.io.stop(); }

  _over() {
    this._silence();
    this.finished = true;
    this.state = 'idle';
    this.io.over(this);
    this.io.changed();
  }

  _enter() {
    this.sinceSpawn = 0;
    this.hush = 0;
    for (let i = 0; i < this.rules.first; i++) this._spawn();
    this._set('defend');
  }

  _newCall() {
    const { callLength, chars } = this.rules, draw = () => {
      let call = this.io.call(callLength);
      for (let i = 0; chars && call.length !== chars && i < 100; i++) call = this.io.call(callLength);
      return call;
    };
    let call = draw();
    for (let i = 0; i < 5 && this.callers.some((c) => c.call === call); i++) call = draw();
    return call;
  }

  _spawn() {
    this.callers.push({ id: ++this.ids, call: this._newCall(), waited: 0 });
    this.sinceSpawn = 0;
  }

  // Time goes on; called for every picture
  tick(seconds) {
    if (this.state === 'entering') {
      if ((this.clock += seconds) >= ENTERING) this._enter();
      return;
    }
    if (this.state !== 'defend' && this.state !== 'attack') return;
    this.hush -= seconds;
    if (this.flash && (this.flash.left -= seconds) <= 0) { this.flash = null; this.io.changed(); }
    if (this.quiet !== null && !this.keying) {
      this.quiet += seconds;
      const dit = 1.2 / this.io.wpm(), right = this.keyed.join('') === this._wanted;
      if (this.quiet > (right ? 3 * dit : Math.max(1.2, 8 * dit))) this._submit(right);
    }
    if (this.state === 'defend') this._defend(seconds);
  }

  get _wanted() { return this.state === 'attack' ? this.prompt : this.active?.call; }

  _defend(seconds) {
    this.sinceSpawn += seconds;
    if (this.callers.length < MAX_CALLERS && this.sinceSpawn > this.interval) { this._spawn(); this.io.changed(); }
    for (const c of this.callers) c.waited += seconds;
    if (!this.active && this.callers.length) {         // the time of a caller begins when it is its turn
      this.active = this.callers[0];
      this.active.waited = 0;
      this.plays = 0;
      this.keyed = [];
      this.quiet = null;
      this.io.changed();
    }
    const busy = this.keying || this.keyed.length > 0, late = (c) => c.waited > this.rules.patience;
    if (this.active && !busy && late(this.active)) {
      this.score = Math.max(0, this.score + TIMEOUT);
      this.streak = 0;
      this.hush = HUSH;
      this._silence();
      this._drop(this.active);
      this.active = null;
    }
    const waiting = this.callers.find((c) => c !== this.active && late(c));
    if (waiting) this._drop(waiting);
    if (!this.lives) { this.io.sound('over'); this._over(); return; }
    if (this.active && !busy && !this.sounding && this.hush <= 0) {
      this.sounding = true;
      this.io.play([...this.active.call]);
    }
  }

  _drop(caller) {
    this.callers = this.callers.filter((c) => c !== caller);
    this.dropped.push(caller.call);
    const life = this.dropped.length % this.rules.drops === 0;
    if (life) this.lives = Math.max(0, this.lives - 1);
    this._say(life ? `${caller.call} gave up. You lost a life` : `${caller.call} gave up`, false);
    this.io.changed();
  }

  // The call has sounded to its end
  played() {
    if (this.state !== 'defend' || !this.sounding) return;
    this.sounding = false;
    this.keying = false;                               // a paddle closed just as the call began: its character is lost
    this.plays++;
    this.hush = 10 * 1.2 / this.io.wpm();
    this.io.changed();
  }

  // The player has begun to key; a paddle also cuts off the call
  element() {
    if (!['code', 'defend', 'attack'].includes(this.state)) return;
    this.keying = true;
    this.sounding = false;
  }

  character(token) {
    this.keying = false;
    if (this.state === 'code') {
      this.matched = token === this.code[this.matched] ? this.matched + 1 : 0;
      if (this.matched === this.code.length) { this.io.sound('level'); this._set('entering'); } else this.io.changed();
    } else if (this.state === 'defend' || this.state === 'attack') {
      if (token === '<err>') { this._clear(); this.hush = HUSH / 2; }
      else if (this._wanted !== undefined) {
        if (this.keyed.length < MAX_KEYED) this.keyed.push(token);
        this.quiet = 0;
      }
      this.io.changed();
    }
  }

  _submit(right) {
    const keyed = this.keyed.join('');
    this._clear();
    this.hush = HUSH;
    if (right) this.io.sound('hit');                   // mistakes and losses are only shown: a sound would disturb the keying
    if (!right) {
      if (this.state === 'defend') this.streak = 0;
      this._say(`Not ${keyed}. Try again`, false);
    } else if (this.state === 'attack') {
      this.sent++;
      this.score += SENT;
      this._say(`+${SENT}`, true);
      this.sinceSpawn = 0;
      this.state = 'defend';
    } else {
      const { slowest, fastest } = this.rules;
      this.streak++;
      this.bestStreak = Math.max(this.bestStreak, this.streak);
      const points = CORRECT + this.streak * STREAK_BONUS;
      this.score += points;
      this.defended++;
      this.interval = slowest - Math.min(20, this.streak) * (slowest - fastest) / 20;
      this._say(`${keyed} is right. +${points}`, true);
      this.callers = this.callers.filter((c) => c !== this.active);
      this.active = null;
      this.prompt = this._newCall();
      this.state = 'attack';
    }
    this.io.changed();
  }
}

return { Pileup, DIFFICULTIES, MAX_CALLERS, MAX_KEYED, LIVES, CODE_LENGTH, CORRECT, STREAK_BONUS, TIMEOUT, SENT };
}));
