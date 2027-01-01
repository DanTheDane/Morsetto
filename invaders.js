/*
 * invaders.js -- Morse Invaders: characters fall, and keying one destroys it.
 * Follows MorseGame.cpp; heights and speeds are in its pixels, times in its frames of 33 ms.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.M32Invaders = factory();
}(typeof self !== 'undefined' ? self : this, function () {
'use strict';

const FRAME = 0.033, LANES = 6, TOP = 24, BOTTOM = 262, HEIGHT = 32, MOST = 6, DESTROYS_PER_LEVEL = 10, MAX_LIVES = 5, LIFE_EVERY = 1000;
const URGENT = BOTTOM * 0.7;                 // below this a character earns double points
const COUNTDOWN = [['3', 0.6], ['2', 0.6], ['1', 0.6], ['Go!', 0.4]], LEVEL_PAUSE = 1.5;

const levelParams = (level) => ({
  speed: 0.8 + (level - 1) * 0.15,
  interval: Math.max(20, 120 - (level - 1) * 8),
  most: Math.min(MOST, 2 + Math.floor((level - 1) / 2)),
});
const streakFactor = (streak) => (streak >= 20 ? 3 : streak >= 10 ? 2 : streak >= 5 ? 1.5 : 1);

// states: idle, countdown, playing, levelUp, paused
class Invaders {
  // io: pick() -> token, wpm(), sound(name), changed(), over(game) when the lives are used up or the player ends it
  constructor(io, rng = Math.random) { this.io = io; this.rng = rng; this.state = 'idle'; this.invaders = []; this.finished = false; }

  start(level = 1) {
    Object.assign(this, { level, score: 0, lives: 3, streak: 0, hits: 0, misses: 0, dropped: [], destroys: 0, nextLife: LIFE_EVERY,
      invaders: [], ids: 0, last: '', finished: false, clock: 0 });
    this._params();
    this._set('countdown');
  }

  _set(state) { this.state = state; this.io.changed(); }
  _params() { Object.assign(this, levelParams(this.level)); this.spawnIn = this.interval / 2; }

  get accuracy() {
    const all = this.hits + this.misses + this.dropped.length;
    return all ? Math.floor(this.hits * 100 / all) : null;
  }

  get count() {
    let t = this.clock;
    for (const [text, seconds] of COUNTDOWN) if ((t -= seconds) < 0) return text;
    return '';
  }

  pause() {
    if (this.state === 'idle' || this.state === 'paused') return;
    this.before = this.state;
    this._set('paused');
  }
  resume() { if (this.state === 'paused') this._set(this.before); }
  end() { if (this.state !== 'idle') this._over(); }

  _over() {
    this.finished = true;
    this.state = 'idle';
    this.io.over(this);
    this.io.changed();
  }

  // Time goes on; called for every picture
  tick(seconds) {
    if (this.state === 'countdown') {
      const count = this.count;
      this.clock += seconds;
      if (!this.count) this._set('playing');
      else if (this.count !== count) this.io.changed();
    } else if (this.state === 'levelUp') {
      this.clock += seconds;
      if (this.clock >= LEVEL_PAUSE) {
        this.score += 5 * this.invaders.length;
        this.invaders = [];
        this._set('playing');
      }
    } else if (this.state === 'playing') {
      const frames = seconds / FRAME;
      this.spawnIn -= frames;
      if (this.spawnIn <= 0) { this._spawn(); this.spawnIn = this.interval; }
      this._move(frames);
    }
  }

  _spawn() {
    if (this.invaders.length >= this.most) return;
    let lane;
    for (let i = 0; i < 10; i++) {
      lane = Math.floor(this.rng() * LANES);
      if (!this.invaders.some((v) => v.lane === lane && v.y < TOP + 60)) break;
    }
    this.invaders.push({ id: ++this.ids, token: this.io.pick(), lane, y: TOP, speed: this.speed + this.rng() * 0.3 });
  }

  _move(frames) {
    for (const v of this.invaders) v.y += v.speed * frames;
    const landed = this.invaders.filter((v) => v.y >= BOTTOM - HEIGHT);
    if (!landed.length) return;
    this.invaders = this.invaders.filter((v) => !landed.includes(v));
    this.dropped.push(...landed.map((v) => v.token));
    this.lives = Math.max(0, this.lives - landed.length);
    this.streak = 0;
    this.io.sound(this.lives ? 'lost' : 'over');
    if (this.lives) this.io.changed(); else this._over();
  }

  // A character is complete: it hits the lowest one that matches
  character(token) {
    if (this.state !== 'playing') return;
    this.last = token;
    const hit = this.invaders.reduce((low, v) => (v.token === token && !(low && low.y >= v.y) ? v : low), null);
    if (hit) this._destroy(hit);
    else {
      this.misses++;
      this.streak = 0;
      this.io.sound('miss');
    }
    this.io.changed();
  }

  _destroy(hit) {
    this.invaders = this.invaders.filter((v) => v !== hit);
    this.hits++;
    this.streak++;
    this.score += Math.floor(this.io.wpm() * (hit.y > URGENT ? 2 : 1) * streakFactor(this.streak));
    let sound = 'hit';
    if (this.score >= this.nextLife && this.lives < MAX_LIVES) {
      this.lives++;
      this.nextLife += LIFE_EVERY;
      sound = 'life';
    }
    if (++this.destroys >= DESTROYS_PER_LEVEL) {
      this.level++;
      this.destroys = 0;
      this.clock = 0;
      this._params();
      this.state = 'levelUp';
      sound = 'level';
    }
    this.io.sound(sound);
  }
}

// The best five, best first. Returns {scores, rank}; rank is -1 when the entry is not among them
// lower: fewer points are better (a time)
function addScore(scores, entry, most = 5, lower = false) {
  let rank = scores.findIndex((s) => (lower ? entry.score < s.score : entry.score > s.score));
  if (rank < 0) rank = scores.length;
  if (!entry.score || rank >= most) return { scores, rank: -1 };
  return { scores: [...scores.slice(0, rank), entry, ...scores.slice(rank)].slice(0, most), rank };
}

return { Invaders, addScore, levelParams, streakFactor, FRAME, LANES, TOP, BOTTOM, HEIGHT, URGENT };
}));
