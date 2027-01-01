/*
 * grid.js -- the maze of Trailblazer (and Fox Hunt): 12 x 4 characters with a hidden path from the left edge to the right one,
 * walked one cell at a time. Follows MorseGridEngine.cpp and MorseGridScore.cpp, and MorseTrailblazer.cpp played alone. Times are in seconds.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.M32Grid = factory();
}(typeof self !== 'undefined' ? self : this, function () {
'use strict';

const COLS = 12, ROWS = 4, WRONG_PENALTY = 5, MOST = 7, FLASH = 1;
const PROSIGN = /^<.+>$/;

// A self-avoiding path from a random row of the first column to the last column, by a randomised depth-first search: [[col, row], ...]
function makePath(rng) {
  const visited = new Set(), path = [];
  const walk = (c, r) => {
    visited.add(r * COLS + c);
    path.push([c, r]);
    if (c === COLS - 1) return true;
    const order = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    for (let i = 3; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
    for (const [dc, dr] of order) {
      const nc = c + dc, nr = r + dr;
      if (nc < 0 || nc >= COLS || nr < 0 || nr >= ROWS || visited.has(nr * COLS + nc)) continue;
      if (walk(nc, nr)) return true;
    }
    path.pop();
    visited.delete(r * COLS + c);
    return false;
  };
  walk(0, Math.floor(rng() * ROWS));
  return path;
}

// The neighbours of a path cell never share a character (where the characters allow it), so that Fox Hunt's direction is always clear
function fixNeighbours(grid, path, pool, rng) {
  for (let pass = 0; pass < 3; pass++) {
    for (const [c, r] of path) {
      const near = [[c, r - 1], [c, r + 1], [c - 1, r], [c + 1, r]].filter(([x, y]) => x >= 0 && x < COLS && y >= 0 && y < ROWS).map(([x, y]) => y * COLS + x);
      for (let i = 1; i < near.length; i++) {
        for (let j = 0; j < i; j++) {
          if (grid[near[i]] !== grid[near[j]]) continue;
          const victim = PROSIGN.test(grid[near[i]]) ? j : i;          // a prosign stays, the plainer twin changes
          for (let tries = 0; tries < 40; tries++) {
            const other = pool[Math.floor(rng() * pool.length)];
            if (!near.some((cell, k) => k !== victim && grid[cell] === other)) { grid[near[victim]] = other; break; }
          }
        }
      }
    }
  }
}

// chars: the tokens to fill it with -> {grid: [token for row * COLS + col], path}
function generate(chars, rng = Math.random) {
  const pool = chars.length ? chars : ['m'], path = makePath(rng);
  const grid = Array.from({ length: COLS * ROWS }, () => pool[Math.floor(rng() * pool.length)]);
  fixNeighbours(grid, path, pool, rng);
  return { grid, path };
}

// Characters per minute over the time with 5 seconds more for each wrong entry: the score
const cpm = (seconds, steps, wrong) => Math.round(steps * 60 / Math.max(0.001, seconds + wrong * WRONG_PENALTY));

// states: idle, playing, paused
class Trailblazer {
  // io: sound(ok) for a right or wrong character, changed(), over(game) when the maze is walked
  constructor(io, rng = Math.random) { this.io = io; this.rng = rng; this.state = 'idle'; this.finished = false; }

  start(chars) {
    Object.assign(this, generate(chars, this.rng), { pos: 0, wrong: 0, time: 0, finished: false, flash: null, keyed: [] });
    this._set('playing');
  }

  _set(state) { this.state = state; this.io.changed(); }

  get steps() { return this.path.length - 1; }
  get cell() { const [c, r] = this.path[this.pos]; return this.grid[r * COLS + c]; }
  get next() { const [c, r] = this.path[this.pos + 1]; return this.grid[r * COLS + c]; }
  get score() { return cpm(this.time, this.pos, this.wrong); }

  pause() { if (this.state === 'playing') this._set('paused'); }
  resume() { if (this.state === 'paused') this._set('playing'); }
  end() { if (this.state !== 'idle') { this.finished = true; this.complete = false; this._set('idle'); } }

  tick(seconds) {
    if (this.state !== 'playing') return;
    this.time += seconds;
    if (this.flash && (this.flash.left -= seconds) <= 0) { this.flash = null; this.io.changed(); }
  }

  element() {}
  played() {}

  character(token) {
    if (this.state !== 'playing' || token === '<err>') return;
    if (token === this.next) {
      this.pos++;
      this.flash = null;
      this.io.sound(true);
      if (this.pos === this.steps) {
        this.finished = this.complete = true;
        this.state = 'idle';
        this.io.over(this);
      }
    } else {
      this.wrong++;
      this.flash = { token, left: FLASH };
      this.io.sound(false);
    }
    this.io.changed();
  }
}

return { COLS, ROWS, WRONG_PENALTY, MOST, generate, makePath, cpm, Trailblazer };
}));
