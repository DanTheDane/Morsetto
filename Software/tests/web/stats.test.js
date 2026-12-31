// node --test Software/tests/web/
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { select, figures, overTime, byCharacter, weakest } = require('../../Web/stats.js');

const day = (n, hour = 12) => +new Date(2026, 9, 20 + n, hour);        // crosses the end of summer time
const answer = (t, expected, got, extra = {}) => ({
  t, source: 'keyed', perfect: expected === got, wpm: 15, latency: 1000,
  perChar: [...expected].map((c, i) => ({ expected: c, got: got[i] ?? null, ok: got[i] === c })), ...extra });

test('figures: share right, median time without the unanswered, median speed', () => {
  assert.deepEqual(figures([answer(0, 'a', 'a', { latency: -200 }), answer(0, 'b', 'd', { latency: 3000 }), answer(0, 'c', '', { latency: null, wpm: 21 })]),
    { answers: 3, right: 1 / 3, time: 1.5, wpm: 15 });
  assert.deepEqual(figures([]), { answers: 0, right: null, time: null, wpm: null });
});

test('over time: a point per day, by the local clock; per week over a long time', () => {
  const { unit, points } = overTime([answer(day(5, 23), 'a', 'a'), answer(day(5, 1), 'a', 'b'), answer(day(6, 0), 'a', 'a')]);
  assert.equal(unit, 'day');
  assert.deepEqual(points.map((p) => [p.at.getDate(), p.answers, p.right]), [[25, 2, 0.5], [26, 1, 1]]);
  const long = overTime([answer(day(0), 'a', 'a'), answer(day(1), 'a', 'a'), answer(day(200), 'a', 'a')]);
  assert.equal(long.unit, 'week');
  assert.deepEqual(long.points.map((p) => [p.at.getDay(), p.answers]), [[1, 2], [1, 1]]);
});

test('characters: the weakest first, those with few answers last, and what they were taken for', () => {
  const log = [];
  for (let i = 0; i < 10; i++) log.push(answer(day(0), 'ab', i < 4 ? 'ad' : 'ab'));
  log.push(answer(day(0), 'z', 'q'));
  const rows = byCharacter(log);
  assert.deepEqual(rows.map((r) => [r.token, r.answers, r.right, r.enough]), [['b', 10, 0.6, true], ['a', 10, 1, true], ['z', 1, 0, false]]);
  assert.deepEqual(rows[0].takenFor, [{ got: 'd', count: 4 }]);
  assert.equal(rows[0].time, null);                 // no single time for a character in a group
  assert.equal(rows[2].time, 1);
  assert.deepEqual(weakest(rows), ['b']);
});

test('selecting by time and by kind of answer', () => {
  const log = [answer(day(0), 'a', 'a'), answer(day(2), 'a', 'a', { source: 'typed' })];
  assert.equal(select(log).length, 2);
  assert.equal(select(log, { since: day(1) }).length, 1);
  assert.equal(select(log, { source: 'keyed' }).length, 1);
});
