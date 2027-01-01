/*
 * practice.js -- the practice runs. Practice: a prompt, the keyed answer, the verdict, and on to the next.
 * Listening, further down: one item after the other to copy in the head, on paper or by typing.
 *
 * Knows neither the page nor the sound. It follows the firmware's Echo Trainer and Koch "Learn New Chr"
 * (echoTrainerEval() in m32_v6.ino): a missed item is asked again up to `repeats` times, then shown.
 *
 * io: pick() -> {text, ...}           the next item, one word
 *     play(tokens)                    sound it; call played() at its end
 *     listen()                        paddles on, without a sound first
 *     signal(ok)                      sound right or wrong; the paddles are off
 *     stop()                          silence; the paddles are free
 *     settings() -> {prompt: 'sound' | 'show' | 'both', repeats, thinkSeconds (0: no limit), dit (seconds), max (items, 0: no end)}
 *     record({item, answer, ok, first, latency})   once per answer; first: the first try at this item
 *     changed()                       state or answer changed
 *     timers {set(fn, seconds) -> id, clear(id)}, now() in seconds
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.M32Practice = factory();
}(typeof self !== 'undefined' ? self : this, function () {
'use strict';

const UNANSWERED_LIMIT = 3;       // so many items without any keying: nobody is there, so pause

class Practice {
  // learn: one new character over and over; keying it is optional
  constructor(io, { learn = false } = {}) {
    this.io = io;
    this.learn = learn;
    this.state = 'idle';          // idle -> prompt -> answer -> verdict -> prompt ...
    this.item = null;
    this.answer = [];
    this.ok = null;               // the last verdict: true, false, or null for none
    this.revealed = false;        // show the text of the item now?
    this.unanswered = 0;
    this.finished = false;        // stopped because `max` items are done
  }

  start() {
    if (this.state !== 'idle') return;
    this.unanswered = 0;
    this.count = 0;
    this.finished = false;
    this._new();
  }

  pause() {
    if (this.state === 'idle') return;
    this._timer(null);
    this.io.stop();
    this._set('idle');
  }

  // Hear it again before answering
  again() {
    if (this.state !== 'answer') return;
    this._timer(null);
    this._prompt(true);
  }

  _new() {
    const { max } = this.io.settings();
    if (max && !this.learn && this.count >= max) { this.finished = true; this.pause(); return; }
    this.count++;
    const item = this.io.pick();
    if (!item) { this.io.stop(); this._set('idle'); return; }
    this.item = item;
    this.tries = 0;
    this._prompt();
  }

  _prompt(sound = false) {
    const mode = this.learn ? 'both' : this.io.settings().prompt;
    this.answer = [];
    this.ok = null;
    this.revealed = mode !== 'sound';
    this.firstAt = null;
    if (mode === 'show' && !sound) {
      this.io.listen();
      this._ready();
    } else {
      this._set('prompt');
      this.io.play(this.item.tokens);
    }
  }

  played() { if (this.state === 'prompt') this._ready(); }

  _ready() {
    this.readyAt = this.io.now();
    const { thinkSeconds } = this.io.settings();
    const wait = this.learn ? 2 : thinkSeconds;
    this._timer(wait ? () => this._evaluate() : null, wait);
    this._set('answer');
  }

  // A dit or dah begins
  element() {
    if (this.state !== 'answer') return;
    this._timer(null);
    if (this.firstAt === null) this.firstAt = this.io.now();
  }

  // A character is complete
  character(token) {
    if (this.state !== 'answer') return;
    if (token === '<err>') this.answer = [];
    else this.answer.push(token);
    // As long as the target: only a character gap more, then it counts. Else wait as long as the firmware does.
    const { dit } = this.io.settings();
    this._timer(() => this._evaluate(), dit * (this.answer.length >= this.item.tokens.length ? 2.5 : 8));
    this.io.changed();
  }

  _evaluate() {
    const { repeats, dit } = this.io.settings();
    const answered = this.firstAt !== null;
    if (this.learn && !answered) { this._prompt(); return; }
    this.unanswered = answered ? 0 : this.unanswered + 1;
    this.ok = this.answer.join('') === this.item.tokens.join('');
    if (this.unanswered >= UNANSWERED_LIMIT) { this.pause(); return; }
    if (!this.learn)
      this.io.record({ item: this.item, answer: this.answer.join(''), ok: this.ok, first: this.tries === 0,
                       latency: answered ? this.firstAt - this.readyAt : null });
    this.tries++;
    const over = !this.learn && (this.ok || this.tries > repeats);
    this.revealed = this.revealed || over;
    this.io.signal(this.ok);
    this._timer(() => (over ? this._new() : this._prompt()), 0.6 + 4 * dit + (over && !this.ok ? 1.2 : 0));
    this._set('verdict');
  }

  _set(state) { this.state = state; this.io.changed(); }

  _timer(fn, seconds) {
    if (this.timer != null) this.io.timers.clear(this.timer);
    this.timer = fn ? this.io.timers.set(() => { this.timer = null; fn(); }, seconds) : null;
  }
}

/*
 * io, where it differs from the above:
 *     play(tokens)                    sound it; call mark(n) when n characters have sounded, and played() at the end
 *     settings() -> {after: 'go' | 'wait' | 'type', twice, show: 'sounding' | 'after' | 'end', gapSeconds, max}
 *     score(item, text) -> ok, record({item, answer, ok, latency, helped})
 *
 * States: idle -> playing -> (gap | thinking -> marking -> verdict | typing -> verdict) -> playing ...
 */
class Listening {
  constructor(io) {
    this.io = io;
    this.state = 'idle';
    this.item = null;
    this.sounded = 0;             // tokens of the item heard so far
    this.revealed = false;
    this.ok = null;
    this.answer = '';
    this.done = [];               // the texts of this run
    this.finished = false;
  }

  start() {
    if (this.state !== 'idle') return;
    this.done = [];
    this.count = 0;
    this.finished = false;
    this._new();
  }

  pause() {
    if (this.state === 'idle') return;
    this._timer(null);
    this.io.stop();
    if (this.item && this.done.at(-1) !== this.item && this.sounded) this.done.push(this.item);
    this._set('idle');
  }

  // Marking yourself: whether you got it, once the text is shown. A miss is played once more.
  grade(hit) {
    if (this.state !== 'marking') return;
    this._timer(null);
    this.ok = hit;
    this.io.marked?.(hit);
    this._set('verdict');
    if (hit) this._timer(() => this._new(), 0.3);
    else this._play(true);
  }

  again() {
    if (!['thinking', 'marking', 'typing'].includes(this.state)) return;
    if (this.state === 'typing') this.helped = true;
    this._play(this.state === 'marking');       // marking goes on while it plays again
  }

  _new() {
    this._timer(null);
    const { max } = this.io.settings();
    if (max && this.count >= max) { this.finished = true; this.pause(); return; }
    this.count++;
    const item = this.io.pick();
    if (!item) { this.io.stop(); this._set('idle'); return; }
    Object.assign(this, { item, sounded: 0, revealed: false, ok: null, answer: '', helped: false, times: 0, firstAt: null, readyAt: null });
    this._play();
  }

  _play(afterMiss = false) {
    this.playing = true;
    this.times++;
    this.io.play(this.item.tokens);
    if (!afterMiss) this._set('playing');
  }

  mark(n) {
    if (this.state === 'idle') return;
    this.sounded = Math.max(this.sounded, n);
    this.io.changed();
  }

  played() {
    if (this.state === 'idle') return;
    const { after, twice, show, gapSeconds, revealSeconds } = this.io.settings();
    this.playing = false;
    this.sounded = this.item.tokens.length;
    if (this.state === 'verdict') { this._timer(() => this._new(), 1.5); return; }        // a miss, heard once more
    if (this.state === 'marking') return;
    if (twice && this.times === 1) { this._timer(() => this._play(), gapSeconds); this._set('gap'); return; }
    if (after === 'type') {
      this.readyAt ??= this.io.now();
      this._set('typing');
      return;
    }
    if (after === 'mark') {
      this._timer(() => { this.done.push(this.item); this.revealed = true; this._set('marking'); }, revealSeconds);
      this._set('thinking');
      return;
    }
    this.done.push(this.item);
    this.revealed = show !== 'end';
    this._timer(() => this._new(), gapSeconds);
    this._set('gap');
  }

  typed() { this.firstAt ??= this.io.now(); }

  submit(text) {
    if (this.state !== 'typing') return;
    this.answer = text.trim();
    this.ok = this.io.score(this.item, this.answer);
    this.io.record({ item: this.item, answer: this.answer, ok: this.ok, helped: this.helped,
                     latency: this.answer && this.firstAt !== null ? this.firstAt - this.readyAt : null });
    this.done.push(this.item);
    this.revealed = true;
    this._set('verdict');
    if (this.ok) this._timer(() => this._new(), 0.9);
    else this._timer(() => this._play(true), 0.5);
    this.playing = !this.ok;
  }

  _set(state) { this.state = state; this.io.changed(); }

  _timer(fn, seconds) {
    if (this.timer != null) this.io.timers.clear(this.timer);
    this.timer = fn ? this.io.timers.set(() => { this.timer = null; fn(); }, seconds) : null;
  }
}

return { Practice, Listening, UNANSWERED_LIMIT };
}));
