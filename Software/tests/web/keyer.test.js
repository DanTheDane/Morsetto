// node --test Software/tests/web/
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { DIT, DAH, Keyer, Sidetone, workletSource } = require('../../Web/keyer.js');

const RATE = 48000, MS = RATE / 1000;

// presses: [ms, paddle, hold ms]. Returns the text of dots and dashes ('/' ends a character, ' ' a word) and the
// tones as [start ms, length ms].
function key(mode, presses, options = {}) {
  const k = new Keyer(RATE);
  k.setWpm(options.wpm || 15);                     // 15 wpm: a dit is 80 ms
  k.setMode(mode);
  const steps = presses.flatMap(([at, which, hold], id) => [[at, which, true, id], [at + hold, which, false, id]])
    .sort((a, b) => a[0] - b[0]);
  const tones = [];
  let text = '', on = false, startAt = 0, heard = [];
  for (let i = 0; i < (options.until || 4000) * MS; i++) {
    while (steps.length && steps[0][0] * MS <= i) { const [, which, down, id] = steps.shift(); k.paddle(which, down, id); }
    const down = k.next();
    if (down && !on) startAt = i;
    if (!down && on) tones.push([startAt / MS, (i - startAt) / MS]);
    on = down;
    for (const e of k.events.splice(0)) {
      if (e.type === 'char') text += e.code + '/';
      if (e.type === 'word') text += ' ';
      if (e.type === 'sound') heard.push([e.id, e.at / MS]);
    }
  }
  return { text, tones, heard };
}

test('a tap sends one element of exact length, at once', () => {
  const { tones, text } = key('A', [[100, DIT, 20], [1500, DAH, 1]]);
  assert.deepEqual(tones, [[100, 80], [1500, 240]]);
  assert.equal(text, './ -/ ');
});

test('holding a paddle repeats with exact gaps', () => {
  const { tones } = key('A', [[0, DIT, 400]]);
  assert.deepEqual(tones, [[0, 80], [160, 80], [320, 80]]);
});

test('a squeeze alternates and starts with the paddle closed first', () => {
  assert.equal(key('A', [[0, DAH, 780], [20, DIT, 760]]).text.slice(0, 4), '-.-.');
  assert.equal(key('A', [[0, DIT, 780], [20, DAH, 760]]).text.slice(0, 4), '.-.-');
});

test('releasing a squeeze during an element: A stops, B adds the opposite one', () => {
  const squeeze = [[0, DAH, 200], [10, DIT, 190]];              // released 200 ms into the first dah (240 ms)
  assert.equal(key('A', squeeze).text, '-/ ');
  assert.equal(key('B', squeeze).text, '-./ ');
});

test('B looks at the other paddle only after its percentage of the element', () => {
  assert.equal(key('B', [[0, DAH, 90], [10, DIT, 80]]).text, '-/ ');       // 45 % of 240 ms is 108 ms
  assert.equal(key('B', [[0, DAH, 130], [10, DIT, 120]]).text, '-./ ');
});

test('Ultimatic: the paddle closed last keeps control, a tap is remembered', () => {
  assert.equal(key('ultimatic', [[0, DAH, 780], [20, DIT, 760]]).text, '-.../ ');
  assert.equal(key('ultimatic', [[0, DAH, 60], [100, DIT, 5]]).text, '-./ ');       // iambic A would lose this dit
});

test('non-squeeze: the first paddle keeps control until it is released', () => {
  assert.match(key('single', [[0, DAH, 780], [20, DIT, 760]]).text, /^-+\/ $/);
});

test('straight key: presses become characters and words by the speed setting', () => {
  const { text } = key('straight', [[0, DIT, 80], [160, DIT, 240], [640, DIT, 240], [960, DIT, 80]]);
  assert.equal(text, '.-/-./ ');
});

test('character pause: the next character waits', () => {
  const k = new Keyer(RATE);
  k.charPause = 3;
  k.paddle(DIT, true, 0); k.paddle(DIT, false, 0);
  const starts = [];
  for (let i = 0, on = false; i < 600 * MS; i++) {
    if (i === 170 * MS) { k.paddle(DAH, true, 1); k.paddle(DAH, false, 1); }
    const down = k.next();
    if (down && !on) starts.push(i / MS);
    on = down;
  }
  assert.deepEqual(starts, [0, 320]);              // 80 ms dit, 3 dits of silence
});

test('straight key: the tone lasts as long as the press', () => {
  assert.deepEqual(key('straight', [[50, DIT, 130]]).tones, [[50, 130]]);
});

test('only a press that starts a sound at once is measured', () => {
  assert.deepEqual(key('A', [[0, DIT, 20], [130, DAH, 60], [2000, DIT, 20]]).heard, [[0, 0], [2, 2000]]);
});

test('the tone starts and ends without a jump', () => {
  const tone = new Sidetone(RATE, 0.005);
  let last = 0, worst = 0, peak = 0;
  for (let i = 0; i < 9600; i++) {
    const v = tone.next(i > 100 && i < 5000);
    worst = Math.max(worst, Math.abs(v - last));
    peak = Math.max(peak, Math.abs(v));
    last = v;
  }
  assert.ok(peak > 0.299 && peak <= 0.3, peak);
  assert.ok(worst <= 0.3 * 2 * Math.PI * 622 / RATE * 1.05, worst);      // no steeper than the sine itself
  assert.equal(last, 0);
});

test('the worklet source stands on its own', () => {
  let Processor;
  const port = { sent: [], postMessage(m) { this.sent.push(m); } };
  const run = new Function('registerProcessor', 'AudioWorkletProcessor', 'sampleRate', 'currentFrame', workletSource());
  run((name, c) => { Processor = c; }, class { constructor() { this.port = port; } }, RATE, 0);
  const p = new Processor();
  port.onmessage({ data: { wpm: 20, mode: 'A' } });
  port.onmessage({ data: { type: 'paddle', which: DIT, down: true, id: 7 } });
  const out = new Float32Array(128);
  assert.equal(p.process([], [[out]]), true);
  assert.deepEqual(port.sent, [{ type: 'element' }, { type: 'sound', id: 7, at: 0, time: 0 }]);
  assert.ok(out.some((v) => v !== 0));
});

test('playing: exact lengths, the paddles silent until the end, and then live', () => {
  let Processor;
  const port = { sent: [], postMessage(m) { this.sent.push(m); } };
  const run = new Function('registerProcessor', 'AudioWorkletProcessor', 'sampleRate', 'currentFrame', workletSource());
  run((name, c) => { Processor = c; }, class { constructor() { this.port = port; } }, RATE, 0);
  const p = new Processor();
  port.onmessage({ data: { type: 'play', id: 1, listen: true, notes: [[600, 0.05], [0, 0.05], [600, 0.0501]] } });
  port.onmessage({ data: { type: 'paddle', which: DAH, down: true, id: 0 } });
  let on = 0, at = null, element = null;
  for (let block = 0; block < 100; block++) {
    const out = new Float32Array(128);
    p.process([], [[out]]);
    on += out.filter((v) => v !== 0).length;
    if (at === null && port.sent.some((m) => m.type === 'played')) at = block;
    if (element === null && port.sent.some((m) => m.type === 'element')) element = block;
  }
  assert.equal(at, Math.floor(0.1501 * RATE / 128));
  assert.equal(element, at);
  port.onmessage({ data: { type: 'stop', listen: false } });
  port.sent.length = 0;
  for (let block = 0; block < 100; block++) p.process([], [[new Float32Array(128)]]);
  assert.deepEqual(port.sent, []);
});

test('playing with cut: a paddle ends it at once and keys', () => {
  let Processor;
  const port = { sent: [], postMessage(m) { this.sent.push(m); } };
  const run = new Function('registerProcessor', 'AudioWorkletProcessor', 'sampleRate', 'currentFrame', workletSource());
  run((name, c) => { Processor = c; }, class { constructor() { this.port = port; } }, RATE, 0);
  const p = new Processor();
  port.onmessage({ data: { type: 'play', id: 1, listen: true, cut: true, notes: [[500, 5]] } });
  for (let block = 0; block < 10; block++) p.process([], [[new Float32Array(128)]]);
  assert.deepEqual(port.sent, []);
  port.onmessage({ data: { type: 'paddle', which: DIT, down: true, id: 0 } });
  p.process([], [[new Float32Array(128)]]);
  assert.equal(port.sent[0].type, 'element');
  port.onmessage({ data: { type: 'paddle', which: DIT, down: false, id: 0 } });
  for (let block = 0; block < 400; block++) p.process([], [[new Float32Array(128)]]);
  assert.deepEqual(port.sent.filter((m) => m.type === 'char' || m.type === 'played'), [{ type: 'char', code: '.' }]);
});
