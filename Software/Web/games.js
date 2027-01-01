// The games' part of the page: what each game shows, and its best scores. Uses the settings and helpers of app.js.
'use strict';

const element = (tag, className, ...children) => {
  const el = Object.assign(document.createElement(tag), { className });
  el.append(...children);
  return el;
};
const signOf = (token) => token.replace(/[<>]/g, '');
const kindOf = (token) => (token.length > 1 ? 'prosign' : /[0-9]/.test(token) ? 'number' : /[a-z]/.test(token) ? 'letter' : 'sign');
const colored = (token) => element('b', kindOf(token), signOf(token));

// Each game: name; intro; stats: what the best scores say besides the points; make(io); start(): the problem, if it cannot begin;
// phase(game); hud(game): [label, ...nodes] each; render(game), draw(game): on a change, and for every picture; over(game): the end screen
const GAMES = {
  invaders: {
    name: 'Morse Invaders',
    intro: 'Characters fall. Key one to destroy it before it lands.',
    entry: (game) => ({ level: game.level, lesson: usesOwnSet() ? null : settings.lesson }),
    stats: (s) => [s.lesson ? `Lesson ${s.lesson}` : 'Own set', `Level ${s.level}`],
    make: (io) => new M32Invaders.Invaders({ ...io, pick: () => content.scheduler.pickChar() }),
    start() {
      if (!practised().length) return PROBLEMS.characters;
      practice.start(settings.startLevel);
    },
    phase: () => 'Key the characters before they land. Low ones, in the red zone, count double.',
    hud(game) {
      const factor = M32Invaders.streakFactor(game.streak + 1);
      return [['Level', game.level], ['You keyed', element('span', kindOf(game.last), signOf(game.last))],
        ['Score', game.score, ...(factor > 1 ? [' ', element('small', '', `×${factor}`)] : [])]];
    },
    render(game) {
      $('invaders').style.visibility = game.state === 'playing' ? '' : 'hidden';      // nothing to study while it is paused
      this.draw(game);
    },
    draw(game) {
      const box = $('invaders'), there = new Map([...box.children].filter((el) => !el.classList.contains('hit')).map((el) => [+el.dataset.id, el]));
      const { TOP, BOTTOM, LANES } = M32Invaders;
      for (const v of game.invaders) {
        let el = there.get(v.id);
        if (!el) {
          el = colored(v.token);
          el.dataset.id = v.id;
          el.style.left = `${(v.lane + 0.5) * 100 / LANES - 6.5}%`;
          box.append(el);
        }
        there.delete(v.id);
        el.style.transform = `translateY(${(v.y - TOP) * 100 / (BOTTOM - TOP)}cqh)`;
      }
      for (const el of there.values()) { el.classList.add('hit'); setTimeout(() => el.remove(), 200); }
    },
    board: (game) => (game.state === 'countdown' ? [element('p', 'count', game.count), element('p', 'soft', `Level ${game.level}`)]
      : game.state === 'levelUp' ? [element('p', 'title', `Level ${game.level}`)] : []),
    over(game) {
      const missed = [...new Set(game.dropped)];
      return [
        element('p', '', `${game.score} points at level ${game.level}` + (game.accuracy === null ? '' : `. ${game.accuracy}% right: ${game.hits} hit, ${game.misses} miskeyed, ${game.dropped.length} landed.`)),
        ...(missed.length ? [element('p', 'soft', 'These got past you'), element('ul', '', ...missed.map((token) => element('li', '', colored(token), ...codeOf([token]))))] : []),
      ];
    },
  },

  pileup: {
    name: 'Fight the Pileup',
    intro: 'Stations call you. Key each call sign back before the station gives up.',
    entry: (game) => ({ difficulty: game.difficulty }),
    stats: (s) => [M32Pileup.DIFFICULTIES[s.difficulty].name],
    make: (io) => new M32Pileup.Pileup({ ...io, call: (maxLength) => E.randomCall(corpus.prefixes, { maxLength }).call,
      play: (tokens) => play([[0, 0.05], ...M32Morse.notes(tokens, { wpm: settings.wpm, hz: settings.pitch * 15 / 18, charGap: settings.charGap })], true, true) }),
    start() {
      if (!corpus) return 'The list of call signs could not be loaded. Reload the page.';
      practice.start(settings.pileupDifficulty);
    },
    phase: (game) => ({ code: 'Key this code to get in', attack: 'Your turn: key this call for extra points. The others wait.',
      defend: game.active ? 'Key back the call you hear' : 'Waiting for callers' })[game.state] || '',
    hud: (game) => [['Streak', game.streak], ['Drops left', game.dropsLeft], ['Score', game.score]],
    render(game) {
      const { state, active } = game, call = (text, kind = '') => element('p', `call ${kind}`, text);
      const bar = (c) => { const el = element('div', 'time', element('i', '')); el.dataset.id = c.id; return el; };
      const parts = [];
      if (state === 'code') parts.push(element('p', 'call', ...game.code.map((c, i) => element('span', i < game.matched ? 'done' : '', c))));
      if (state === 'attack') parts.push(call(game.prompt, 'mine'));
      if (state === 'defend' && active) parts.push(bar(active), game.revealed ? call(active.call)
        : call(`Listen: ${game.plays + 1} of ${game.rules.plays}`, 'unknown'));
      if (state === 'defend' || state === 'attack') {
        parts.push(element('p', 'keyed', game.keyed.join('') || ' '),
          element('p', game.flash ? game.flash.good ? 'right' : 'wrong' : '', game.flash ? game.flash.text : ' '));
        const waiting = game.callers.filter((c) => c !== active);
        parts.push(element('div', 'waiting', ...(waiting.length ? [element('span', 'soft', `${waiting.length} more waiting`), ...waiting.map(bar)] : [])));
      }
      $('pileup').replaceChildren(...parts);
      this.draw(game);
    },
    draw(game) {
      for (const el of $('pileup').querySelectorAll('[data-id]')) {
        const caller = game.callers.find((c) => c.id === +el.dataset.id), left = caller ? Math.max(0, 1 - caller.waited / game.rules.patience) : 0;
        el.firstChild.style.width = `${left * 100}%`;
        el.dataset.left = left > 0.5 ? 'much' : left > 0.25 ? 'some' : 'little';
      }
    },
    board: (game) => (game.state === 'entering' ? [element('p', 'title', 'Into the pileup')] : []),
    over(game) {
      const calls = [...new Set(game.dropped)];
      return [
        element('p', '', `${game.score} points on ${game.rules.name}` + (game.accuracy === null ? '' : `. ${game.accuracy}% worked: ${game.defended} answered, ${game.dropped.length} gave up. Best streak ${game.bestStreak}.`)),
        ...(calls.length ? [element('p', 'soft', 'These gave up'), element('ul', '', ...calls.slice(-15).map((call) => element('li', '', call)))] : []),
      ];
    },
  },
};
const gameNow = () => GAMES[settings.game];

///////////////////////////// scores and time

const scoresKey = () => 'm32.' + settings.game;
let scores = [], rank = -1;

function newGame() {
  rank = -1;
  scores = [];
  try { scores = JSON.parse(localStorage.getItem(scoresKey())) || []; } catch { /* damaged: none */ }
  return gameNow().make({
    wpm: () => settings.wpm, sound: gameSound, stop: io.stop, changed: () => { render(); animate(); },
    over: (game) => {
      ({ scores, rank } = M32Invaders.addScore(scores, { score: game.score, wpm: settings.wpm, t: Date.now(), ...gameNow().entry(game) }));
      localStorage.setItem(scoresKey(), JSON.stringify(scores));
    },
  });
}

let lastFrame = null;                 // time of the last picture while a game runs
function animate() {
  if (lastFrame !== null) return;
  lastFrame = performance.now();
  const picture = (now) => {
    if (settings.view !== 'games' || ['idle', 'paused'].includes(practice.state)) { lastFrame = null; return; }
    practice.tick(Math.min(0.1, Math.max(0, now - lastFrame) / 1000));      // never negative: the first picture can be older than its request
    lastFrame = now;
    gameNow().draw(practice);
    requestAnimationFrame(picture);
  };
  requestAnimationFrame(picture);
}

// Returns what keeps the game from beginning
function toggleGame() {
  if (practice.state === 'paused') practice.resume();
  else if (practice.state !== 'idle') practice.pause();
  else { rank = -1; return gameNow().start(); }
}

///////////////////////////// what is shown

function scoreTable() {
  return element('table', '', element('tbody', '', ...scores.map((s, i) => element('tr', i === rank ? 'new' : '',
    ...[`${i + 1}.`, s.score, ...gameNow().stats(s), `${s.wpm} wpm`].map((text) => element('td', '', String(text)))))));
}

function board(game) {
  if (game.state === 'paused') return [element('p', 'title', 'Paused')];
  if (game.state !== 'idle') return gameNow().board(game);
  const best = scores.length ? [element('p', 'soft', 'Best scores'), scoreTable()] : [];
  if (!game.finished) return [element('p', 'title', gameNow().name), ...best];
  return [element('p', 'title', rank === 0 ? 'Your best score yet' : rank > 0 ? 'One of your best scores' : 'Game over'), ...gameNow().over(game), ...best];
}

function renderGame() {
  const game = practice, { state } = game, running = state !== 'idle', { name } = gameNow();
  $('games').hidden = running;
  for (const b of $('games').children) b.toggleAttribute('aria-current', b.dataset.game === settings.game);
  $('phase').textContent = running ? gameNow().phase(game) : gameNow().intro;
  $('hud').style.visibility = running || game.finished ? '' : 'hidden';
  if (running || game.finished) {
    const lives = element('dd', 'lives', ...Array.from({ length: game.lives }, () => element('i', '')));
    lives.role = 'img';
    lives.setAttribute('aria-label', String(game.lives));
    $('hud').replaceChildren(element('div', '', element('dt', '', 'Lives'), lives),
      ...gameNow().hud(game).map(([label, ...nodes]) => element('div', '', element('dt', '', label), element('dd', '', ...nodes.map((n) => (n instanceof Node ? n : String(n)))))));
  }
  $('field').dataset.game = settings.game;
  gameNow().render(game);
  $('board').replaceChildren(...board(game));
  $('go').hidden = false;
  $('go').textContent = state === 'paused' ? 'Continue' : running ? 'Pause' : game.finished ? 'Play again' : 'Start';
  $('endGame').hidden = state !== 'paused';
  $('tally').textContent = '';
  $('field').setAttribute('aria-label', name);
}
