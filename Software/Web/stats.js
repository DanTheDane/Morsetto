/*
 * stats.js -- the numbers behind the Progress page, from the log of answers (see record() in app.js).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('../Utilities/m32_trainer_engine.js'));
  else root.M32Stats = factory(root.M32Engine);
}(typeof self !== 'undefined' ? self : this, function (E) {
'use strict';

const ENOUGH = 5;                 // answers a character needs before it is ranked

const startOfDay = (t) => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); };
const startOfWeek = (t) => { const d = startOfDay(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate() - (d.getDay() + 6) % 7); };

// Seconds from the prompt to the first key; not for unanswered prompts. Who types along is at 0.
const times = (list) => list.filter((a) => a.latency != null).map((a) => Math.max(0, a.latency) / 1000);

function figures(list) {
  const right = list.filter((a) => a.perfect).length;
  return {
    answers: list.length, right: list.length ? right / list.length : null,
    time: E.median(times(list)), wpm: E.median(list.map((a) => a.wpm).filter((x) => x != null)),
  };
}

// since: ms, or null for all; source: 'keyed', 'typed' or null for both
function select(attempts, { since = null, source = null } = {}) {
  return attempts.filter((a) => (since === null || a.t >= since) && (source === null || a.source === source));
}

// -> [{at: Date, answers, right, time, wpm}], one per day with answers, or per week if the list spans over 120 days
function overTime(attempts) {
  if (!attempts.length) return { unit: 'day', points: [] };
  const ts = attempts.map((a) => a.t), first = Math.min(...ts), last = Math.max(...ts);
  const unit = last - first > 120 * 864e5 ? 'week' : 'day', start = unit === 'week' ? startOfWeek : startOfDay;
  const groups = new Map();
  for (const a of attempts) {
    const key = +start(a.t);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(a);
  }
  return { unit, points: [...groups].sort((a, b) => a[0] - b[0]).map(([at, list]) => ({ at: new Date(at), ...figures(list) })) };
}

// -> one row per character met, the weakest first; those with few answers last
function byCharacter(attempts) {
  const rows = new Map();
  for (const a of attempts)
    for (const c of a.perChar || []) {
      let row = rows.get(c.expected);
      if (!row) rows.set(c.expected, row = { token: c.expected, answers: 0, hits: 0, latencies: [], wrong: new Map() });
      row.answers++;
      if (c.ok) row.hits++;
      else if (c.got != null) row.wrong.set(c.got, (row.wrong.get(c.got) || 0) + 1);
      if (a.perChar.length === 1 && a.latency != null) row.latencies.push(Math.max(0, a.latency) / 1000);
    }
  return [...rows.values()].map(({ token, answers, hits, latencies, wrong }) => ({
    token, answers, right: hits / answers, time: E.median(latencies), enough: answers >= ENOUGH,
    takenFor: [...wrong].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([got, count]) => ({ got, count })),
  })).sort((a, b) => b.enough - a.enough || a.right - b.right || (b.time || 0) - (a.time || 0) || b.answers - a.answers);
}

// The characters worth extra practice: ranked, below 90 %, the weakest first, at most `limit`
const weakest = (rows, limit = 8) => rows.filter((r) => r.enough && r.right < 0.9).slice(0, limit).map((r) => r.token);

return { ENOUGH, select, figures, overTime, byCharacter, weakest };
}));
