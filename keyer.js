/*
 * keyer.js -- the paddle keyer and the sidetone of the web app.
 *
 * Runs inside the browser's audio thread (an AudioWorklet), one step per sample, so element lengths are exact and
 * do not depend on how busy the page is. The rules are those of doPaddleIambic() in m32_v6.ino.
 *
 * Everything sits in one function without outside references: the page turns its source text into the worklet module
 * (M32Keyer.workletSource()), which also works when the page is opened as a file. Under Node the tests require() it.
 */
(function (root) {
'use strict';

function parts() {
  const DIT = 1, DAH = 2;

  class Keyer {
    constructor(sampleRate) {
      this.rate = sampleRate;
      this.now = 0;                          // samples
      this.held = 0;                         // paddles down, DIT | DAH
      this.closedUntil = [0, 0, 0];          // by paddle: even the shortest tap counts for 8 ms, as in the Mac app
      this.last = 0;                         // the element sent last
      this.events = [];
      this.mode = 'A';                       // 'A', 'B' (iambic), 'ultimatic', 'single' (non-squeeze) or 'straight'
      this.ditPercent = 75;                  // iambic B: the other paddle counts from this part of the element on
      this.dahPercent = 45;
      this.latency = 0.5;                    // part of the gap in which the paddle of the last element does not count
      this.wordGap = 7;                      // dits
      this.charPause = 0;                    // automatic character spacing: at least so many dits, 0 for off
      this.single = 0;                       // non-squeeze: the paddle that counts while both are down
      this.setWpm(15);
      this.reset();
    }

    setWpm(wpm) { this.dit = Math.round(this.rate * 1.2 / wpm); }

    setMode(mode) {
      this.mode = mode;
      this.reset();
    }

    reset() {                                // forgets the character being keyed; a held paddle stays held
      this.state = 'idle';
      this.latch = 0;
      this.code = '';                        // the character so far, as dots and dashes
      this.wordAt = Infinity;
      this.pressId = null;                   // the press that has not made a sound yet
      this.memory = 0;                       // Ultimatic: closed paddles whose element is still due
      this.pauseUntil = 0;
      this.pressedAt = null;                 // straight key
    }

    paddle(which, down, id) {
      if (down) {
        this.held |= which;
        this.closedUntil[which] = this.now + 0.008 * this.rate;
        this.pressId = id;
        this.lastClosed = which;
        if (this.state === 'idle' || this.last !== which) this.memory |= which;
      } else {
        this.held &= ~which;
      }
    }

    closed() {
      const paddles = this.held | (this.now < this.closedUntil[DIT] ? DIT : 0) | (this.now < this.closedUntil[DAH] ? DAH : 0);
      if (this.mode !== 'single') return paddles;
      if (paddles !== (DIT | DAH)) this.single = paddles;
      return this.single;
    }

    // At the end of a gap: the next element, or 0
    choose(paddles) {
      const both = DIT | DAH;
      if (this.mode === 'ultimatic') {       // memories first, then what is held; the paddle closed last wins
        const wanted = this.memory || paddles;
        return wanted === both ? this.lastClosed : wanted;
      }
      if (this.latch !== both) return this.latch;
      return this.mode === 'single' ? this.first : this.last ^ both;
    }

    start(element) {
      const length = element === DIT ? this.dit : 3 * this.dit;
      this.latch = 0;
      this.memory &= ~element;
      if (!this.code) this.first = element;
      this.last = element;
      this.code += element === DIT ? '.' : '-';
      this.endAt = this.now + length;
      this.checkAt = this.mode === 'single' ? this.now : this.mode === 'B'
        ? this.now + length * (element === DIT ? this.ditPercent : this.dahPercent) / 100 : Infinity;
      this.state = 'mark';
      this.events.push({ type: 'element' });
      this.report();
    }

    report() {                               // the press that caused this sound, for the delay measurement
      if (this.pressId !== null) this.events.push({ type: 'sound', id: this.pressId, at: this.now });
      this.pressId = null;
    }

    endCharacter(wordGap) {
      this.events.push({ type: 'char', code: this.code });
      this.code = '';
      this.memory = 0;
      this.state = 'idle';
      this.pressId = null;
      this.wordAt = this.now + wordGap * this.dit;
      this.pauseUntil = this.charPause ? this.now + (this.charPause - 1) * this.dit : 0;
    }

    endWord() {
      this.wordAt = Infinity;
      this.events.push({ type: 'word' });
    }

    // The speed setting tells dits from dahs: a press of two dits or more is a dah, a gap that long ends the character
    straight(down) {
      if (down && this.pressedAt === null) {
        this.pressedAt = this.now;
        this.wordAt = Infinity;
        this.events.push({ type: 'element' });
        this.report();
      } else if (!down && this.pressedAt !== null) {
        this.code += this.now - this.pressedAt < 2 * this.dit ? '.' : '-';
        this.pressedAt = null;
        this.endAt = this.now + 2 * this.dit;
      } else if (!down && this.code && this.now >= this.endAt) {
        this.endCharacter(this.wordGap - 3);
      } else if (this.now >= this.wordAt) {
        this.endWord();
      }
    }

    // One sample further; returns whether the key is down in it
    next() {
      const paddles = this.closed();
      let down = false;
      if (this.mode === 'straight') {
        down = paddles !== 0;
        this.straight(down);
      } else {
        if (this.state === 'mark') {
          if (this.now >= this.endAt) {
            this.state = 'gap';
            this.muteUntil = this.now + this.latency * this.dit;
            this.endAt = this.now + this.dit;
          } else if (this.now >= this.checkAt) {
            this.latch |= paddles & ~this.last;
          }
        }
        if (this.state === 'gap') {
          this.latch |= this.now < this.muteUntil ? paddles & ~this.last : paddles;
          if (this.now >= this.endAt) {
            const next = this.choose(paddles);
            if (next) {
              this.pressId = null;           // a press during a character has to wait: not a delay to measure
              this.start(next);
            } else {
              this.endCharacter(this.wordGap - 1);
            }
          }
        } else if (this.state === 'idle') {
          if (paddles) {
            this.wordAt = Infinity;
            this.state = 'wait';
            this.chosen = paddles & DIT ? DIT : DAH;
          } else if (this.now >= this.wordAt) {
            this.endWord();
          }
          if (!paddles) this.memory = 0;     // closed while the paddles were off
        }
        if (this.state === 'wait' && this.now >= this.pauseUntil) this.start(this.chosen);
        down = this.state === 'mark';
      }
      this.now++;
      return down;
    }
  }

  // Sine with the firmware's Blackman-Harris rise and fall, so that keying makes no clicks
  class Sidetone {
    constructor(sampleRate, riseSeconds) {
      this.rate = sampleRate;
      const n = Math.round(riseSeconds * sampleRate);
      this.shape = Float32Array.from({ length: n + 1 }, (_, i) => {
        const a = Math.PI * i / n;
        return 0.35875 - 0.48829 * Math.cos(a) + 0.14128 * Math.cos(2 * a) - 0.01168 * Math.cos(3 * a);
      });
      this.shape[0] = 0;
      this.at = 0;
      this.phase = 0;
      this.pitch = 622;
      this.volume = 0.3;
    }

    next(down) {
      if (down) { if (this.at < this.shape.length - 1) this.at++; }
      else if (this.at > 0) this.at--;
      if (this.at === 0) { this.phase = 0; return 0; }
      this.phase = (this.phase + this.pitch / this.rate) % 1;
      return this.volume * this.shape[this.at] * Math.sin(2 * Math.PI * this.phase);
    }
  }

  // Plays a list of notes, [Hz, seconds, mark] each, 0 Hz for silence. When a note with a mark begins, `mark` is set.
  class Player {
    constructor(sampleRate) { this.rate = sampleRate; this.notes = []; this.left = 0; this.hz = 0; this.mark = null; }

    play(notes) { this.notes = notes.slice(); this.left = 0; this.due = 0; this.mark = null; }

    get playing() { return this.left > 0 || this.notes.length > 0; }

    // One sample further; returns the pitch in it, 0 for silence. `due` carries the rounding over to the next note.
    next() {
      while (this.left <= 0 && this.notes.length) {
        const [hz, seconds, mark] = this.notes.shift();
        if (mark !== undefined) this.mark = mark;
        this.hz = hz;
        this.due += seconds * this.rate;
        this.left = Math.round(this.due);
        this.due -= this.left;
      }
      if (this.left <= 0) return 0;
      this.left--;
      return this.hz;
    }
  }

  return { DIT, DAH, Keyer, Sidetone, Player };
}

// The body of the worklet module; `parts`, sampleRate and currentFrame are there when it runs
function worklet(parts) {
  const { Keyer, Sidetone, Player } = parts();
  registerProcessor('m32-keyer', class extends AudioWorkletProcessor {
    constructor() {
      super();
      this.keyer = new Keyer(sampleRate);
      this.tone = new Sidetone(sampleRate, 0.005);
      this.player = new Player(sampleRate);
      this.playId = null;                    // set while something plays; the paddles are silent until it ends
      this.listening = true;                 // false: the paddles do nothing
      this.pitch = 622;                      // of the paddles
      this.extraDelay = 0;
      this.waiting = [];
      this.port.onmessage = ({ data }) => {
        if (data.type === 'paddle') {
          this.waiting.push({ ...data, due: currentFrame + this.extraDelay });
        } else if (data.type === 'play') {      // {notes, id, listen: do the paddles work afterwards? cut: does a paddle end it?}
          this.player.play(data.notes);
          this.playId = data.id;
          this.listening = data.listen;
          this.cut = data.cut;
          this.keyer.reset();
        } else if (data.type === 'stop') {      // {listen}
          this.player.play([]);
          this.playId = null;
          this.listening = data.listen;
          this.keyer.reset();
        } else {
          if (data.wpm) this.keyer.setWpm(data.wpm);
          if (data.mode) this.keyer.setMode(data.mode);
          if (data.pitch) this.pitch = data.pitch;
          if (data.ditPercent !== undefined) this.keyer.ditPercent = data.ditPercent;
          if (data.dahPercent !== undefined) this.keyer.dahPercent = data.dahPercent;
          if (data.latency !== undefined) this.keyer.latency = data.latency;
          if (data.charPause !== undefined) this.keyer.charPause = data.charPause;
          if (data.wordGap) this.keyer.wordGap = data.wordGap;
          if (data.volume !== undefined) this.tone.volume = data.volume;
          if (data.extraDelay !== undefined) this.extraDelay = data.extraDelay * sampleRate;
        }
      };
    }

    process(inputs, [[out]]) {
      while (this.waiting.length && this.waiting[0].due <= currentFrame) {
        const p = this.waiting.shift();
        if (p.down && this.cut) { this.player.play([]); this.playId = null; }
        this.keyer.paddle(p.which, p.down, p.id);
      }
      const offset = currentFrame - this.keyer.now;
      for (let i = 0; i < out.length; i++) {
        let hz = 0;
        if (this.playId !== null) {
          hz = this.player.next();
          if (this.player.mark !== null) {
            this.port.postMessage({ type: 'mark', id: this.playId, mark: this.player.mark });
            this.player.mark = null;
          }
          if (!this.player.playing) {
            this.port.postMessage({ type: 'played', id: this.playId });
            this.playId = null;
          }
          this.keyer.now++;
        } else if (this.listening) {
          hz = this.keyer.next() ? this.pitch : 0;
        } else {
          this.keyer.now++;
        }
        if (hz) this.tone.pitch = hz;        // while a tone fades out it keeps its pitch
        out[i] = this.tone.next(hz > 0);
      }
      for (const e of this.keyer.events.splice(0)) {
        if (e.type === 'sound') e.time = (e.at + offset) / sampleRate;      // on the AudioContext's clock
        this.port.postMessage(e);
      }
      return true;
    }
  });
}

const api = { ...parts(), workletSource: () => `'use strict';(${worklet})(${parts});` };
if (typeof module === 'object' && module.exports) module.exports = api;
else root.M32Keyer = api;
}(typeof self !== 'undefined' ? self : this));
