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
// phase(game); hud(game): [label, ...nodes] each, beside the lives; render(game), draw(game): on a change, and for every picture; over(game): the end screen.
// A story (Radio Cave) has no scores and no lives: it keeps itself, and its buttons say something else (go, restart)
// What Trailblazer and Fox Hunt share
const mazeSound = (ok) => play(settings.signals ? SIGNALS[ok] : [], true, true);
const MAZE = {
  lives: false, most: M32Grid.MOST,
  score: (s) => `${s.score} cpm`,
  entry: (game) => ({ lesson: usesOwnSet() ? null : settings.lesson, steps: game.steps, wrong: game.wrong, time: game.time }),
  stats: (s) => [s.lesson ? `Lesson ${s.lesson}` : 'Own set', `${s.steps} steps`, `${s.wrong} wrong`, M32Morsel.clock(s.time)],
  start() {
    if (!practised().length) return PROBLEMS.characters;
    practice.start(practised());
  },
  hud(game) {
    return [['Steps', `${game.pos} of ${game.steps}`], ['Wrong', game.wrong], ['Time', element('span', 'clock', M32Morsel.clock(game.time))],
      ['Speed', element('span', 'cpm', `${game.score} cpm`)]];
  },
  draw(game) {
    const clock = $('hud').querySelector('.clock'), speed = $('hud').querySelector('.cpm');
    if (clock) clock.textContent = M32Morsel.clock(game.time);
    if (speed) speed.textContent = `${game.score} cpm`;
  },
  board: () => [],
  over(game) {
    if (!game.complete) return [element('p', '', 'Stopped before the end, so there is no score.')];
    return [element('p', 'title', `${game.score} characters a minute`),
      element('p', '', `${game.steps} steps in ${M32Morsel.clock(game.time)}, ${game.wrong} wrong (+${M32Grid.WRONG_PENALTY} s each).`)];
  },
};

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

  morsel: {
    name: 'Morsel',
    intro: 'A word is played fast, with one of its letters shown. Key the whole word. Each miss plays it slower. Ten words; the least time wins.',
    lives: false, lower: true, most: M32Morsel.MOST,
    score: (s) => M32Morsel.clock(s.score / 1000),
    entry: (game) => ({ difficulty: game.difficulty, length: settings.morselLength, lesson: usesOwnSet() ? null : settings.lesson, solved: game.solved, words: game.done.length }),
    stats: (s) => [M32Morsel.DIFFICULTIES[s.difficulty || 'normal'].name, M32Morsel.LENGTHS[s.length].name.replace(/^\d$/, (n) => `${n} letters`), s.lesson ? `Lesson ${s.lesson}` : 'Own set', `${s.solved} of ${s.words} solved`],
    make: (io) => new M32Morsel.Morsel({ ...io, play: (word, wpm) => play([[0, 0.05], ...M32Morse.notes([...word], { wpm, hz: settings.pitch * 17 / 18 })], true, true) }),
    start() {
      const chars = practised(), words = M32Morsel.pool(chars, settings.morselLength), length = M32Morsel.LENGTHS[settings.morselLength].name;
      if (words.length < M32Morsel.MIN_POOL) {
        const lesson = M32Morsel.lessonFor(allCharacters(), settings.morselLength);
        return `Only ${words.length} word${words.length === 1 ? '' : 's'} of length ${length} can be made from your characters; at least ${M32Morsel.MIN_POOL} are needed. `
          + (usesOwnSet() ? 'Add characters to your set, or choose another word length.'
            : lesson ? `Choose lesson ${lesson} or later, or another word length.` : 'Choose another word length.');
      }
      practice.start(words, settings.morselDifficulty);
    },
    skip: (game) => (game.state === 'playing' ? 'Skip this word (S)' : null),
    phase: (game) => (game.state === 'result' ? (game.outcome === 'wrong' ? 'Green letters are right; red ones are not.' : '') : game.sounding ? 'Listen. Keying cuts it off.'
      : game.guess.length ? 'Key the whole word, the shown letter too. A pause sends it.' : 'Key the word. R plays it again, S skips it.'),
    hud(game) {
      return [['Word', `${Math.min(game.index + 1, game.words.length)} of ${game.words.length}`], ['Try', game.round], ['Played at', `${game.wpm} wpm`],
        ['Time', element('span', 'clock', this.time(game))]];
    },
    time: (game) => M32Morsel.clock(game.total + (game.state === 'idle' || game.state === 'result' && !game.counts ? 0 : game.time)),
    render(game) {
      const playing = game.state === 'playing' || game.state === 'result';
      if (!playing || !game.target) { $('morsel').replaceChildren(); return; }
      const { target, guess, reveal, cells } = game;
      $('morsel').replaceChildren(
        element('div', 'boxes', ...[...target].map((c, i) => {
          const state = cells ? cells[i] : '', letter = cells && cells[i] !== 'right' && cells[i] !== 'wrong' ? c : guess[i] ?? (i === reveal ? c : '');
          const box = element('span', [state, i === reveal ? 'reveal' : '', !cells && guess[i] === undefined && i === reveal ? 'hint' : ''].join(' '), letter.toUpperCase() || ' ');
          box.append(element('small', '', i === reveal ? String(i + 1) : ''));
          return box;
        })),
        element('p', game.state === 'result' ? game.outcome : 'soft', game.state === 'result' ? game.status : guess.length === target.length ? 'Pause to send' : ' '));
    },
    draw(game) { const el = $('hud').querySelector('.clock'); if (el) el.textContent = this.time(game); },
    board: () => [],
    over(game) {
      if (!game.complete) return [element('p', '', 'Stopped before the end, so there is no score.')];
      return [
        element('p', '', `${M32Morsel.clock(game.total)}: ${game.solved} of ${game.done.length} solved, ${game.guesses} guesses (+${M32Morsel.GUESS_PENALTY} s each).`),
        element('ul', 'words', ...game.done.map((w) => element('li', w.skipped ? 'wrong' : '', element('b', '', w.word.toUpperCase()), element('span', '', ...codeOf([...w.word])),
          element('small', '', w.skipped ? 'skipped' : `${w.tries} ${w.tries === 1 ? 'try' : 'tries'}, ${w.time.toFixed(1)} s`)))),
      ];
    },
  },

  trail: {
    ...MAZE,
    name: 'Trailblazer',
    intro: 'A hidden path leads through a field of characters. Key the highlighted one to step into it, all the way to the right edge.',
    make: (io) => new M32Grid.Trailblazer({ ...io, sound: mazeSound }),
    phase: () => 'Key the highlighted character to step into it.',
    render(game) {
      if (!drawMaze(game, { showNext: true })) return;
      $('maze').append(element('p', 'wrong', game.flash ? `Not ${signOf(game.flash.token).toUpperCase()}` : ' '));
    },
  },

  fox: {
    ...MAZE,
    name: 'Fox Hunt',
    intro: 'A hidden path leads through a field of characters. You only hear the next one: find it beside you and key the direction it lies in.',
    make: (io) => new M32Grid.FoxHunt({ ...io, sound: mazeSound,
      play: (token) => play([[0, 0.05], ...M32Morse.notes([token], { wpm: settings.wpm, hz: heardPitch() })], true, true) }),
    phase: (game) => (game.sounding ? 'Listen. Keying cuts it off.' : 'Key the direction of the character you heard. R plays it again.'),
    render(game) {
      if (!drawMaze(game, { showNext: false })) return;
      const arrows = { n: '↑', e: '→', s: '↓', w: '←' }, names = { n: 'Up', e: 'Right', s: 'Down', w: 'Left' };
      const flash = game.flash && (game.direction(game.flash.token) ? 'Not that way' : `${signOf(game.flash.token).toUpperCase()} is not a direction`);
      $('maze').append(
        element('div', 'legend', ...Object.entries(game.legend).map(([d, { letter, substituted }]) => {
          const key = element('span', substituted ? 'substituted' : '', arrows[d], ' ', element('b', '', letter.toUpperCase()), ...codeOf(letter === '?' ? [] : [letter]));
          key.title = `${names[d]}: key ${letter.toUpperCase()}` + (substituted ? ` (in place of ${d.toUpperCase()}, not learned yet)` : '');
          return key;
        })),
        element('p', 'wrong', flash || ' '));
    },
  },

  chain: {
    name: 'Memory Chain',
    intro: 'A chain of characters grows by one each round. Key the whole chain from memory, every round.',
    lives: false, most: M32Chain.MOST,
    table: (game) => (game?.mode && game.state !== 'idle' ? game.mode : settings.chainMode),
    score: (s) => (s.mode === 'calls' ? `${s.calls} call${s.calls === 1 ? '' : 's'}` + (s.letters ? ` +${s.letters}` : '') : `${s.chain} long`),
    entry: (game) => ({ mode: game.mode, prompt: game.prompt, ...(game.mode === 'calls' ? { calls: game.primary, letters: game.secondary }
      : { chain: game.primary, boxes: game.secondary, errors: game.errors, lesson: usesOwnSet() ? null : settings.lesson }) }),
    stats: (s) => [...(s.mode === 'calls' ? [] : [`${s.errors} forgiven`, s.lesson ? `Lesson ${s.lesson}` : 'Own set']), M32Chain.PROMPTS[s.prompt]],
    make: (io) => new M32Chain.Chain({ ...io, call: () => E.randomCall(corpus.prefixes, { maxLength: 0, region: settings.region, commonOnly: true }).call,
      play: (token) => play([[0, 0.05], ...M32Morse.notes([token], { wpm: settings.wpm, hz: heardPitch() })], true, true) }),
    start() {
      if (settings.chainMode === 'calls' && !corpus) return 'The list of call signs could not be loaded. Reload the page.';
      if (settings.chainMode === 'chars' && !M32Chain.pool(practised()).length) return PROBLEMS.characters;
      practice.start({ mode: settings.chainMode, prompt: settings.chainPrompt, chars: practised() });
    },
    phase(game) {
      if (game.holding === 'call') return 'Call complete. A new one begins.';
      if (game.holding) return 'Right. One more comes.';
      if (game.sounding) return 'Listen to the new character. Keying cuts it off.';
      if (game.showing) return 'The new character. Now key the whole chain from the start.';
      return game.mode === 'calls' ? 'Key the call so far, from the start. No mistake is forgiven.'
        : game.errPos < 0 ? 'Key the whole chain from the start. One mistake a round is forgiven.' : 'Key the rest of the chain. One more mistake ends the game.';
    },
    hud: (game) => [...(game.mode === 'calls' ? [['Calls', game.calls], ['Call', `${game.length} of ${game.call.length}`]]
      : [['Chain', game.length], ['Forgiven', game.errors]]), ['Keyed', `${game.pos} of ${game.length}`]],
    render(game) {
      if (game.state === 'idle') { $('chain').replaceChildren(); return; }
      const shown = game.showing ? game.newest : game.holding === 'call' ? '' : null;
      $('chain').replaceChildren(element('p', 'prompt', shown ? element('b', kindOf(shown), signOf(shown).toUpperCase()) : game.sounding ? '♪' : ' '), chainBoxes(game));
    },
    draw() {},
    board: () => [],
    over(game) {
      if (!game.complete) return [element('p', '', 'Stopped before the end, so there is no score.')];
      const text = game.mode === 'calls' ? `${game.calls} call${game.calls === 1 ? '' : 's'} completed, and ${game.secondary} character${game.secondary === 1 ? '' : 's'} of the last one.`
        : game.perfect ? `Perfect! A chain of ${game.length}, with ${game.errors} mistake${game.errors === 1 ? '' : 's'} forgiven.`
          : `A chain of ${game.primary}, then ${game.secondary} of ${game.length} in the last round. ${game.errors} mistake${game.errors === 1 ? '' : 's'} forgiven.`;
      return [element('p', '', text), element('div', 'chain', chainBoxes(game))];
    },
  },

  cave: {
    name: 'Radio Cave',
    intro: 'An abandoned radio station in a mountain. Explore it, repair it, and answer a call that has gone unheard for 50 years. You key every command.',
    story: true,
    make(io) {
      let saved = null;
      try { saved = JSON.parse(localStorage.getItem(scoresKey())); } catch { /* damaged: from the beginning */ }
      return new M32RadioCave.RadioCave({ ...io,
        play: (text, wpm) => play([[0, 0.4], ...M32Morse.notes(E.tokenize(text), { wpm, hz: 696 })], true, true),
        save: (data) => localStorage.setItem(scoresKey(), JSON.stringify(data)) }, saved);
    },
    start: () => practice.start(),
    go: (game) => (game.state !== 'idle' ? 'Stop' : game.begun ? 'Continue' : game.finished ? 'Play again' : 'Start'),
    restart: (game) => (game.state === 'idle' && game.begun ? 'Start over' : null),
    phase: (game) => (game.sounding ? 'Listen. Keying cuts it off.' : 'Key a command'),
    render(game) {
      $('cave').hidden = !game.s;
      if (!game.s) return;
      const { s } = game, { ROOMS, ITEMS } = M32RadioCave;
      $('story').replaceChildren(...game.log.map(({ kind, text }) => element('p', kind, text)));
      $('story').scrollTop = 1e6;
      $('command').textContent = game.keyed.toUpperCase() || ' ';
      $('caveMap').replaceChildren(...ROOMS.slice(1).map(({ name, map: [x, y, width, height] }, i) => {
        const el = document.createElementNS('http://www.w3.org/2000/svg', 'rect'), title = document.createElementNS('http://www.w3.org/2000/svg', 'title');
        for (const [key, value] of Object.entries({ x, y, width, height, rx: 0.4 })) el.setAttribute(key, value);
        el.setAttribute('class', i + 1 === s.room ? 'here' : s.visited.includes(i + 1) ? 'seen' : '');
        title.textContent = s.visited.includes(i + 1) ? name : 'Not seen yet';
        el.append(title);
        return el;
      }));
      $('facts').replaceChildren(...[['You are in', ROOMS[s.room].name], ['Ways out', game.exits.join('  ') || 'None'],
        ['You carry', game.carried.map((it) => ITEMS[it].name).join(', ') || 'Nothing'], ['Steps', String(s.steps)]]
        .flatMap(([label, text]) => [element('dt', '', label), element('dd', '', text)]));
    },
    draw() {},
    board: () => [],
  },
};
const CAVE_COMMANDS = [['l', 'Look (at a thing)'], ['i', 'What you carry'], ['t', 'Take an item'], ['d', 'Drop an item'], ['u', 'Use a thing'], ['f', 'Fix an item'],
  ['r', 'Read a thing'], ['k', 'Key a word'], ['h', 'Help']];
const gameNow = () => GAMES[settings.game];

// The boxes of Memory Chain, in rows of 12
function chainBoxes(game) {
  const boxes = game.boxes(), el = element('div', 'boxes', ...boxes.map(({ state, letter }) => element('span', `${state} ${letter ? kindOf(letter) : ''}`, letter ? signOf(letter).toUpperCase() : '')));
  el.style.gridTemplateColumns = `repeat(${Math.min(M32Chain.PER_ROW, boxes.length)}, auto)`;
  return el;
}

// The maze of Trailblazer and Fox Hunt: the walked trail, the player, and in Trailblazer the next cell. False when there is none
function drawMaze(game, { showNext }) {
  if (game.state === 'idle' || !game.grid) { $('maze').replaceChildren(); return false; }
  const { COLS, ROWS } = M32Grid, { grid, path, pos } = game, svg = 'http://www.w3.org/2000/svg';
  const trail = document.createElementNS(svg, 'svg'), line = document.createElementNS(svg, 'polyline');
  trail.setAttribute('viewBox', `0 0 ${COLS} ${ROWS}`);
  trail.setAttribute('preserveAspectRatio', 'none');
  line.setAttribute('points', path.slice(0, pos + 1).map(([c, r]) => `${c + 0.5},${r + 0.5}`).join(' '));
  trail.append(line);
  const at = (i) => path[i][1] * COLS + path[i][0], here = at(pos), next = showNext && pos + 1 < path.length ? at(pos + 1) : -1;
  const cells = grid.map((token, i) => element('span', [i === here ? 'here' : i === next ? 'next' : '', i === at(0) ? 'start' : '', i === at(path.length - 1) ? 'end' : '', kindOf(token)].join(' '),
    signOf(token).toUpperCase()));
  $('maze').replaceChildren(element('div', 'board', trail, element('div', 'cells', ...cells)));
  return true;
}

///////////////////////////// scores and time

// A game with more than one table of best scores names the one it plays for (Memory Chain: one for each mode)
const scoresKey = (game) => 'm32.' + settings.game + (gameNow().table ? '.' + gameNow().table(game) : '');
let scores = [], rank = -1;

function newGame() {
  rank = -1;
  scores = [];
  if (!gameNow().story) try { scores = JSON.parse(localStorage.getItem(scoresKey())) || []; } catch { /* damaged: none */ }
  return gameNow().make({
    wpm: () => settings.wpm, sound: gameSound, stop: io.stop, changed: () => { render(); animate(); },
    over: (game) => {
      const { most = 5, lower = false } = gameNow();
      ({ scores, rank } = M32Invaders.addScore(scores, { score: game.score, wpm: settings.wpm, t: Date.now(), ...gameNow().entry(game) }, most, lower));
      localStorage.setItem(scoresKey(game), JSON.stringify(scores));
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
    ...[`${i + 1}.`, gameNow().score ? gameNow().score(s) : s.score, ...gameNow().stats(s), `${s.wpm} wpm`].map((text) => element('td', '', String(text)))))));
}

function board(game) {
  if (gameNow().story && game.s) return [];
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
  const { story, lives = true } = gameNow();
  $('hud').hidden = !!story;
  $('hud').style.visibility = running || game.finished ? '' : 'hidden';
  if (!story && (running || game.finished)) {
    const livesEl = element('dd', 'lives', ...Array.from({ length: game.lives || 0 }, () => element('i', '')));
    livesEl.role = 'img';
    livesEl.setAttribute('aria-label', String(game.lives));
    $('hud').replaceChildren(...(game.lives === undefined || !lives ? [] : [element('div', '', element('dt', '', 'Lives'), livesEl)]),
      ...gameNow().hud(game).map(([label, ...nodes]) => element('div', '', element('dt', '', label), element('dd', '', ...nodes.map((n) => (n instanceof Node ? n : String(n)))))));
  }
  $('field').dataset.game = settings.game;
  gameNow().render(game);
  $('board').replaceChildren(...board(game));
  $('go').hidden = false;
  $('go').textContent = story ? gameNow().go(game) : state === 'paused' ? 'Continue' : running ? 'Pause' : game.finished ? 'Play again' : 'Start';
  const end = story ? gameNow().restart(game) : state === 'paused' ? 'End this game' : running && gameNow().skip ? gameNow().skip(game) : null;
  $('endGame').hidden = !end;
  $('endGame').textContent = end;
  $('tally').textContent = '';
  $('field').setAttribute('aria-label', name);
}

async function endGame() {
  if (gameNow().skip && ['playing', 'result'].includes(practice.state)) practice.skip();
  else if (!gameNow().story) practice.end();
  else if (confirm('Start the story over from the beginning?')) { await wakeSound(); practice.restart(); }
}
