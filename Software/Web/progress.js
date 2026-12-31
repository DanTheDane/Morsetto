// The Progress page: figures, charts over time, and the characters, weakest first. Numbers come from stats.js.
'use strict';
const M32Progress = (() => {
const S = M32Stats, $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...children) => { const e = Object.assign(document.createElement(tag), props); e.append(...children); return e; };
const svg = (tag, attributes, ...children) => {
  const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attributes)) e.setAttribute(k, v);
  e.append(...children);
  return e;
};
const percent = (x) => (x === null ? '–' : Math.round(100 * x) + '%');
const seconds = (x) => (x === null ? '–' : x.toFixed(1) + ' s');
const date = (d) => d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

const CHARTS = [
  { key: 'right', title: 'Right at the first try', format: percent, low: () => 0, high: () => 1, steps: 2 },
  { key: 'time', title: 'Time before you start to answer', format: seconds },
  { key: 'wpm', title: 'Speed you practised at', format: (x) => Math.round(x) + ' wpm', tick: (x) => String(+x.toFixed(1)), low: (min) => Math.max(0, Math.floor((min - 3) / 5) * 5) },
  { key: 'answers', title: 'Answers', format: (x) => String(x), bars: true },
];

function niceCeil(x) {
  const unit = 10 ** Math.floor(Math.log10(x));
  return [1, 2, 4, 5, 10].map((m) => m * unit).find((v) => v >= x * 0.999);
}

function chart(box, { key, title, format, tick = format, low = () => 0, high, bars, steps = 2 }, { unit, points }) {
  const data = points.filter((p) => p[key] !== null);
  box.replaceChildren(el('h3', { textContent: title }));
  if (!data.length) { box.append(el('p', { className: 'soft', textContent: 'No data' })); return; }

  const W = Math.max(240, box.clientWidth - 32), H = 150, left = 46, right = 14, top = 18, bottom = 22;
  const values = data.map((p) => p[key]), y0 = low(Math.min(...values));
  const y1 = high ? high() : y0 + niceCeil(Math.max(...values) - y0 || 1);
  const step = unit === 'week' ? 7 * 864e5 : 864e5;
  const t0 = +points[0].at, t1 = +points.at(-1).at, slots = Math.round((t1 - t0) / step) + 1;
  const band = (W - left - right) / slots;
  const x = (p) => left + band * (Math.round((p.at - t0) / step) + 0.5);
  const y = (v) => H - bottom - (H - top - bottom) * (v - y0) / (y1 - y0);

  const root = svg('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, tabindex: 0, role: 'img',
    'aria-label': `${title}: ${data.length} points, latest ${format(values.at(-1))}. The numbers are in the table below.` });
  for (let i = 0; i <= steps; i++) {
    const v = y0 + (y1 - y0) * i / steps;
    root.append(svg('line', { class: 'grid', x1: left, x2: W - right, y1: y(v), y2: y(v) }),
      svg('text', { x: left - 8, y: y(v) + 4, 'text-anchor': 'end' }, tick(v)));
  }
  root.append(svg('text', { x: Math.max(left, x(points[0]) - 20), y: H - 5 }, date(points[0].at)));
  if (points.length > 1) root.append(svg('text', { x: W - right, y: H - 5, 'text-anchor': 'end' }, date(points.at(-1).at)));

  const cross = svg('line', { class: 'cross', y1: top, y2: H - bottom, visibility: 'hidden' });
  root.append(cross);
  if (bars) {
    const w = Math.max(1, Math.min(24, band - 2)), r = Math.min(4, w / 2);
    for (const p of data) {
      const h = Math.max(1, y(y0) - y(p[key])), rr = Math.min(r, h), X = x(p) - w / 2, Y = y(y0) - h;
      root.append(svg('path', { class: 'bar', d: `M${X},${Y + h}V${Y + rr}q0,${-rr} ${rr},${-rr}h${w - 2 * rr}q${rr},0 ${rr},${rr}V${Y + h}Z` }));
    }
  } else {
    root.append(svg('polyline', { class: 'line', points: data.map((p) => `${x(p)},${y(p[key])}`).join(' ') }));
    if (data.length <= 40) for (const p of data) root.append(svg('circle', { class: 'dot', cx: x(p), cy: y(p[key]), r: 4 }));
    const last = data.at(-1), above = y(last[key]) - 10 > 10;
    root.append(svg('text', { class: 'end', x: Math.min(W - 2, x(last) + 6), y: y(last[key]) + (above ? -10 : 18), 'text-anchor': 'end' }, format(last[key])));
  }

  const tip = el('div', { className: 'tip', hidden: true });
  let at = data.length - 1;
  const showPoint = (i) => {
    at = Math.max(0, Math.min(data.length - 1, i));
    const p = data[at], X = x(p);
    cross.setAttribute('x1', X); cross.setAttribute('x2', X); cross.setAttribute('visibility', 'visible');
    tip.replaceChildren(el('b', { textContent: format(p[key]) }), el('span', { textContent: (unit === 'week' ? 'Week of ' : '') + date(p.at) + (key === 'answers' ? '' : `, ${p.answers} answers`) }));
    tip.hidden = false;
    tip.style.left = Math.min(W - 60, Math.max(60, X)) + 16 + 'px';
  };
  const hide = () => { tip.hidden = true; cross.setAttribute('visibility', 'hidden'); };
  root.addEventListener('pointermove', (e) => {
    const px = e.clientX - root.getBoundingClientRect().left;
    showPoint(data.reduce((best, p, i) => (Math.abs(x(p) - px) < Math.abs(x(data[best]) - px) ? i : best), 0));
  });
  root.addEventListener('pointerleave', hide);
  root.addEventListener('focus', () => showPoint(at));
  root.addEventListener('blur', hide);
  root.addEventListener('keydown', (e) => {
    if (e.code !== 'ArrowLeft' && e.code !== 'ArrowRight') return;
    e.preventDefault();
    showPoint(at + (e.code === 'ArrowRight' ? 1 : -1));
  });
  box.append(root, tip);
}

function row(...cells) { return el('tr', {}, ...cells.map((c) => (c instanceof Node ? c : el('td', { textContent: c })))); }

// The change against the time before, once both have enough answers to mean something
function change(now, before, key, better) {
  if (now.answers < 20 || before.answers < 20 || now[key] === null || before[key] === null) return '';
  const d = now[key] - before[key], size = key === 'right' ? Math.round(100 * Math.abs(d)) : +Math.abs(d).toFixed(1);
  if (!size) return 'as in the period before';
  return `${size} ${key === 'right' ? 'points' : 's'} ${d * better > 0 ? 'better' : 'worse'} than the period before`;
}

function render(log, { known, total }) {
  const days = +$('period').value, source = $('source').value || null, now = Date.now();
  const since = days ? now - days * 864e5 : null;
  const list = S.select(log, { since, source });
  $('noResults').hidden = log.length > 0;
  $('results').hidden = !log.length;
  if (!log.length) return;

  const f = S.figures(list), before = S.figures(days ? S.select(log, { since: now - 2 * days * 864e5, source }).filter((a) => a.t < since) : []);
  const series = S.overTime(list);
  const daysPractised = new Set(list.map((a) => new Date(a.t).toDateString())).size;
  $('tiles').replaceChildren(...[
    ['Right at the first try', percent(f.right), change(f, before, 'right', 1)],
    ['Time before you answer', seconds(f.time), change(f, before, 'time', -1)],
    ['Answers', String(f.answers), daysPractised ? `on ${daysPractised} day${daysPractised === 1 ? '' : 's'}` : ''],
    ['Characters known well', `${known} of ${total}`, 'today, whatever the period'],
  ].map(([label, value, note]) => el('div', {}, el('span', { textContent: label }), el('b', { textContent: value }), el('small', { textContent: note }))));

  $('charts').replaceChildren(...CHARTS.map(() => el('div', { className: 'chart' })));
  CHARTS.forEach((c, i) => chart($('charts').children[i], c, series));
  $('timeRows').replaceChildren(...series.points.slice().reverse().map((p) =>
    row(p.at.toLocaleDateString(), percent(p.right), seconds(p.time), p.wpm === null ? '–' : String(Math.round(p.wpm)), String(p.answers))));
  $('timeUnit').textContent = series.unit === 'week' ? 'Week of' : 'Day';

  const rows = S.byCharacter(list), ranked = rows.filter((r) => r.enough), few = rows.filter((r) => !r.enough);
  $('characterRows').replaceChildren(...ranked.map((r) => {
    const meter = el('span', { className: 'meter' }, el('i'));
    meter.firstChild.style.width = 100 * r.right + '%';
    return row(el('th', { scope: 'row', textContent: r.token.replace(/[<>]/g, '') }), el('td', { className: 'share' }, meter, percent(r.right)),
      String(r.answers), seconds(r.time), r.takenFor.map((x) => `${x.got.replace(/[<>]/g, '')} (${x.count})`).join(', '));
  }));
  $('characterTable').hidden = !ranked.length;
  $('few').textContent = few.length ? `Fewer than ${S.ENOUGH} answers so far: ${few.map((r) => r.token.replace(/[<>]/g, '')).join('  ')}` : '';
  const weak = S.weakest(rows);
  $('practiseWeak').hidden = !weak.length;
  $('practiseWeak').textContent = `Practise the weakest: ${weak.map((t) => t.replace(/[<>]/g, '')).join('  ')}`;
  $('practiseWeak').dataset.tokens = JSON.stringify(weak);
}

return { render };
})();
