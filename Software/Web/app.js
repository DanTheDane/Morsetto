// The page: settings, sound, keys, and what is shown. The practice itself is in practice.js.
'use strict';
const $ = (id) => document.getElementById(id);
const { DIT, DAH } = M32Keyer;
const E = M32Engine;

///////////////////////////// settings

const DEFAULTS = {
  view: 'learn', sequence: 'm32', lesson: 2,
  wpm: 15, charGap: 3, wordGap: 7, adaptSpeed: false,
  set: 'lesson', own: [], echoContent: 'groups', listenContent: 'groups', size: '1', wordLength: 'any', region: 0, ownText: '', max: 0,
  prompting: 'sound', repeats: 3, thinkSeconds: 5, after: 'go', show: 'after', twice: false,
  qsoKind: 'sota', qsoLevel: 'beginner', qsoShow: 'sounding', qsoCrib: true, myCall: '', myName: '', myQth: '', myRig: '', myAnt: '',
  startLevel: 1,
  volume: 6, pitch: 620, ownPitch: 1, signals: true, mode: 'A', ditPercent: 75, dahPercent: 45, latency: 50, charPause: 0,
  dit: { code: 'BracketLeft', label: 'å  or  [' }, dah: { code: 'BracketRight', label: '¨  or  ]' },
};
const SETTINGS_KEY = 'm32.settings';
let settings = { ...DEFAULTS };
try { Object.assign(settings, JSON.parse(localStorage.getItem(SETTINGS_KEY))); } catch { /* damaged: the defaults */ }
if (!M32Morse.KOCH[settings.sequence]) settings.sequence = DEFAULTS.sequence;

function change(values) {
  Object.assign(settings, values);
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  sendSettings();
  render();
}

// The inputs whose id is the name of a setting
const INPUTS = ['wpm', 'charGap', 'wordGap', 'adaptSpeed', 'set', 'sequence', 'size', 'wordLength', 'region', 'ownText', 'max', 'prompting', 'repeats',
  'thinkSeconds', 'after', 'show', 'twice', 'volume', 'pitch', 'ownPitch', 'signals', 'mode', 'ditPercent', 'dahPercent', 'latency', 'charPause',
  'qsoKind', 'qsoLevel', 'qsoShow', 'qsoCrib', 'myCall', 'myName', 'myQth', 'myRig', 'myAnt', 'startLevel'];
const UNITS = { wpm: ' wpm', charGap: ' dits', wordGap: ' dits', volume: '', pitch: ' Hz', ditPercent: '%', dahPercent: '%', latency: '%', startLevel: '' };
for (const [key, { name }] of Object.entries(M32Morse.KOCH)) $('sequence').add(new Option(name, key));
for (const [key, { name }] of Object.entries(M32QsoBot.KINDS)) $('qsoKind').add(new Option(name, key));
for (const id of INPUTS) {
  const input = $(id), isNumber = typeof DEFAULTS[id] === 'number';
  input.addEventListener(input.type === 'range' || input.type === 'text' || id === 'ownText' ? 'input' : 'change', () => {
    change({ [id]: input.type === 'checkbox' ? input.checked : isNumber ? +input.value : input.value });
    if (['set', 'sequence', 'size', 'wordLength', 'region', 'ownText'].includes(id)) newContent();
  });
}
const contentKey = () => (settings.view === 'listen' ? 'listenContent' : 'echoContent');
$('content').addEventListener('change', () => { change({ [contentKey()]: $('content').value }); newContent(); });

///////////////////////////// what to practise

let store = new E.MemoryStore(), log = [], mastery = new E.Mastery(), corpus = null, content = null;
let tally = { right: 0, all: 0 };

const allCharacters = () => M32Morse.kochChars(settings.sequence);
const lessonCharacters = () => allCharacters().slice(0, settings.lesson);
const usesOwnSet = () => settings.set === 'own' && settings.view !== 'learn';
const practised = () => (usesOwnSet() ? allCharacters().filter((t) => settings.own.includes(t)) : lessonCharacters());

function newContent() {
  content = new M32Content.Content({ kind: settings.view === 'games' ? 'groups' : settings[contentKey()], chars: practised(), ordered: !usesOwnSet(), size: settings.size,
    wordLength: settings.wordLength, region: settings.region, ownText: settings.ownText, corpus, mastery });
}

const PROBLEMS = {
  corpus: 'The word list could not be loaded. Practise characters, or reload the page.',
  characters: 'Your own set is empty. Click the characters you want to practise.',
  own: 'There is no text yet. Paste or type one under What to practise.',
  none: 'Nothing of this kind can be made from the characters you practise. Choose more characters or other content.',
};

function pick() {
  if (settings.view === 'learn') {
    const token = lessonCharacters().at(-1);
    return { text: token, tokens: [token] };
  }
  const item = content.next();
  if (!item.problem) return item;
  say(PROBLEMS[item.problem]);
  return null;
}

function record({ item, answer, ok, first = true, latency, helped = false }) {
  if (!first) return;                       // the answer to a repeated question says little
  const s = E.score(item.tokens.join(''), answer), typed = settings.view === 'listen';
  const attempt = {
    schema: E.SCHEMA, id: E.newId(), t: Date.now(), kind: item.kind, source: typed ? 'typed' : 'keyed', prompt: typed ? 'sound' : settings.prompting,
    sequence: settings.sequence, lesson: settings.lesson, wpm: settings.wpm, retry: item.retry, helped,
    expected: s.expected, answer: s.answer, perfect: ok, perChar: s.chars, extra: s.extra,
    latency: latency === null ? null : Math.round(latency * 1000),
  };
  log.push(attempt);
  learnFrom(attempt);
  store.add(attempt).catch(() => say('Your results cannot be saved in this browser.'));
  tally.all++;
  if (ok) tally.right++;
  else content.missed(item);
  if (settings.adaptSpeed && !typed) change({ wpm: Math.min(50, Math.max(5, settings.wpm + (ok ? 1 : -1))) });
}

// The engine moves a character's level only for typed answers. Here keying is the exercise, so it counts.
function learnFrom(attempt) { mastery.apply({ ...attempt, source: 'typed' }); }

///////////////////////////// sound

let context, node, starting, playId = 0;

function startSound() {
  return starting ||= (async () => {
    context = new AudioContext({ latencyHint: 0 });                 // the shortest delay the system offers
    await context.audioWorklet.addModule('data:text/javascript,' + encodeURIComponent(M32Keyer.workletSource()));
    node = new AudioWorkletNode(context, 'm32-keyer', { numberOfInputs: 0, outputChannelCount: [1] });
    node.port.onmessage = ({ data }) => fromKeyer(data);
    node.connect(context.destination);
    sendSettings();
    sendMode();
    await context.resume();
  })().catch((e) => { starting = null; say('No sound: ' + e.message); throw e; });
}

// A computer that slept, or a changed output, can leave the sound suspended
async function wakeSound() {
  await startSound();
  if (context.state !== 'running') await context.resume();
}

function sendSettings() {
  const own = ['echo', 'learn', 'qso'].includes(settings.view) ? settings.ownPitch : 0;
  node?.port.postMessage({ wpm: settings.wpm, volume: 0.6 * (settings.volume / 10) ** 2, pitch: settings.pitch * (18 / 17) ** own,
    ditPercent: settings.ditPercent, dahPercent: settings.dahPercent, latency: settings.latency / 100, charPause: settings.charPause,
    wordGap: settings.view === 'qso' ? 6 : 7 });       // a contact should survive slightly tight word spacing
}
function sendMode() { node?.port.postMessage({ mode: settings.mode }); }      // apart, because it interrupts the keyer

function play(notes, listen) {
  node.port.postMessage({ type: 'play', id: ++playId, notes, listen });
}

const SIGNALS = { true: [[440, 0.1], [587, 0.197]], false: [[366, 0.1], [330, 0.197]] };    // the Pocket's OK and ERR

// Sounds of a game: beside the keyer, so that they never disturb the keying. [Hz, seconds] each, from MorseGame.cpp
const GAME_SOUNDS = {
  hit: [[880, 0.04], [1320, 0.04]], miss: [[330, 0.06]], lost: [[660, 0.08], [440, 0.08], [330, 0.12]], life: [[1047, 0.05], [1319, 0.05]],
  level: [[523, 0.06], [659, 0.06], [784, 0.06], [1047, 0.1]], over: [[440, 0.2], [349, 0.2], [294, 0.2], [262, 0.4]],
};
function gameSound(name) {
  if (!settings.signals || !context) return;
  const tone = new OscillatorNode(context), loud = new GainNode(context, { gain: 0 });
  const volume = 0.35 * (settings.volume / 10) ** 2;
  let at = context.currentTime + 0.01;
  loud.gain.setTargetAtTime(volume, at, 0.002);
  tone.start(at);
  for (const [hz, seconds] of GAME_SOUNDS[name]) { tone.frequency.setValueAtTime(hz, at); at += seconds; }
  loud.gain.setTargetAtTime(0, at, 0.005);
  tone.stop(at + 0.05);
  tone.connect(loud).connect(context.destination);
}

function fromKeyer(e) {
  if (e.type === 'element') practice?.element?.();
  else if (e.type === 'char') {
    const token = M32Morse.TOKENS[e.code] || (settings.view === 'qso' && /^\.{6,}$/.test(e.code) ? '<err>' : '*');     // a long run of dits: a correction
    if (settings.view === 'keyer') { free = (free + token).slice(-300); render(); }
    else practice?.character?.(token);
  } else if (e.type === 'word') {
    if (settings.view === 'keyer') { free += ' '; render(); }
    else practice?.endWord?.();
  }
  else if (e.type === 'mark' && e.id === playId) practice?.mark?.(e.mark);
  else if (e.type === 'played' && e.id === playId) practice?.played();
}

///////////////////////////// practice

let practice = null, free = '';

const io = {
  pick, record,
  score: (item, text) => E.score(item.tokens.join(''), text).perfect,
  play: (tokens) => play([[0, 0.05], ...M32Morse.notes(tokens, { wpm: settings.wpm, hz: settings.pitch, wordGap: settings.wordGap,
    charGap: settings.view === 'learn' ? 3 : settings.charGap })], settings.view !== 'listen'),
  listen: () => node.port.postMessage({ type: 'stop', listen: true }),
  stop: () => node?.port.postMessage({ type: 'stop', listen: true }),
  signal: (ok) => play(settings.signals ? SIGNALS[ok] : [], false),
  settings: () => ({ prompt: settings.prompting, repeats: settings.repeats, thinkSeconds: settings.thinkSeconds, dit: 1.2 / settings.wpm,
    max: settings.max, after: settings.after, twice: settings.twice, show: settings.show, gapSeconds: Math.max(settings.wordGap, settings.charGap + 4) * 1.2 / settings.wpm }),
  changed: () => render(),
  now: () => performance.now() / 1000,
  timers: { set: (fn, seconds) => setTimeout(fn, seconds * 1000), clear: (id) => clearTimeout(id) },
};

// The contact stands still while the page is not in front
const TICK = 0.05;
setInterval(() => { if (settings.view === 'qso' && document.hasFocus()) practice.tick(TICK); }, TICK * 1000);

function newBot() {
  let whole = null;
  return new M32QsoBot.Bot({
    get corpus() { return whole ||= new E.Corpus(corpus); },
    rng: Math.random, stop: io.stop, changed: io.changed,
    play: (tokens, wpm) => play([[0, 0.3], ...M32Morse.notes(tokens, { wpm, hz: settings.pitch, charGap: settings.charGap, wordGap: settings.wordGap })], true),
    settings: () => ({ kind: settings.qsoKind, level: settings.qsoLevel, wpm: settings.wpm, call: settings.myCall.trim(), name: settings.myName.trim(),
      qth: settings.myQth.trim(), rig: settings.myRig.trim(), ant: settings.myAnt.trim() }),
  });
}

///////////////////////////// games

const SCORES_KEY = 'm32.invaders';
let scores = [], rank = -1;
try { scores = JSON.parse(localStorage.getItem(SCORES_KEY)) || []; } catch { /* damaged: none */ }

function newGame() {
  rank = -1;
  return new M32Invaders.Invaders({
    pick: () => content.scheduler.pickChar(), wpm: () => settings.wpm, sound: gameSound, changed: () => { render(); animate(); },
    over: (game) => {
      const entry = { score: game.score, level: game.level, wpm: settings.wpm, lesson: usesOwnSet() ? null : settings.lesson, t: Date.now() };
      ({ scores, rank } = M32Invaders.addScore(scores, entry));
      localStorage.setItem(SCORES_KEY, JSON.stringify(scores));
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
    drawInvaders();
    requestAnimationFrame(picture);
  };
  requestAnimationFrame(picture);
}

function show(view) {
  practice?.pause();
  settings.view = view;
  practice = view === 'listen' ? new M32Practice.Listening(io)
    : view === 'learn' || view === 'echo' ? new M32Practice.Practice(io, { learn: view === 'learn' }) : view === 'qso' ? newBot() : view === 'games' ? newGame() : null;
  tally = { right: 0, all: 0 };
  say('');
  newContent();
  change({});
}

async function toggle() {
  say('');
  const asleep = context?.state !== 'running', before = practice?.state;
  await wakeSound();
  if (asleep) await new Promise((done) => setTimeout(done, 500));    // its clock is uneven at first, which garbles keying
  if (!practice || practice.state !== before) return;     // a second click came first
  if (settings.view === 'qso' && !corpus) return say('The list of stations could not be loaded. Reload the page.');
  if (settings.view === 'games') {
    if (practice.state === 'paused') practice.resume();
    else if (practice.state !== 'idle') practice.pause();
    else if (!practised().length) say(PROBLEMS.characters);
    else { rank = -1; practice.start(settings.startLevel); }
  } else if (practice.state === 'waiting') practice.next();
  else if (practice.state === 'idle') { tally = { right: 0, all: 0 }; $('typed').value = ''; practice.start(); }
  else practice.pause();
}

function setLesson(lesson) {
  practice?.pause();
  change({ lesson });
  newContent();
  $('go').focus();
}

///////////////////////////// keys

let capturing = null;             // 'dit' or 'dah' while the next key becomes that paddle
const held = new Set();

function paddle(name, down) {
  if (down) held.add(name); else held.delete(name);
  node?.port.postMessage({ type: 'paddle', which: name === 'dit' ? DIT : DAH, down, id: 0 });
}

const RESERVED = ['Enter', 'Escape', 'ArrowUp', 'ArrowDown', 'Tab', 'CapsLock'];

function capture(e) {
  e.preventDefault();
  const other = capturing === 'dit' ? 'dah' : 'dit';
  if (e.code !== 'Escape') {
    if (e.metaKey || RESERVED.includes(e.code)) return say('That key is taken. Choose another one.');
    if (settings[other].code === e.code) return say('That key already sends ' + other + 's. Choose another one.');
    const name = capturing;
    capturing = null;
    say('');
    change({ [name]: { code: e.code, label: e.key.length === 1 && e.key !== ' ' ? e.key : e.key === 'Dead' && e.code === 'BracketRight' ? '¨' : e.code } });
  }
  capturing = null;
  render();
}

document.addEventListener('keydown', (e) => {
  if (capturing) return capture(e);
  const writing = /^(TEXTAREA)$/.test(e.target.tagName) || e.target.type === 'text';
  const name = ['dit', 'dah'].find((n) => settings[n].code === e.code);
  if (name && !e.metaKey && !writing) {
    e.preventDefault();
    if (e.repeat) return;
    if (context?.state !== 'running') wakeSound().then(() => { for (const n of held) paddle(n, true); });
    paddle(name, true);
    return;
  }
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.code === 'Escape') { practice?.pause(); return; }
  if (writing || /^(SELECT|INPUT|SUMMARY|svg)$/.test(e.target.tagName) || settings.view === 'progress') return;
  if (e.code === 'ArrowUp' || e.code === 'ArrowDown') {
    e.preventDefault();
    change({ wpm: Math.min(50, Math.max(5, settings.wpm + (e.code === 'ArrowUp' ? 1 : -1))) });
  } else if (e.code === 'Enter' && e.target.tagName !== 'BUTTON' && e.target.tagName !== 'A' && !e.repeat) toggle();
  else if (e.key === 'r' && !e.repeat) practice?.again();
});
document.addEventListener('keyup', (e) => {
  const name = ['dit', 'dah'].find((n) => settings[n].code === e.code);
  if (name && held.has(name)) { e.preventDefault(); paddle(name, false); }
});
addEventListener('blur', () => { for (const name of [...held]) paddle(name, false); if (!['listen', 'qso'].includes(settings.view)) practice?.pause(); });

for (const b of document.querySelectorAll('[data-key]'))
  b.onclick = () => { capturing = b.dataset.key; say(''); render(); };

///////////////////////////// what is shown

function say(text) { $('message').textContent = text; $('message').hidden = !text; }

function codeOf(tokens) {
  return tokens.map((token) => {
    const span = document.createElement('span');
    for (const c of M32Morse.CODES[token]) span.append(Object.assign(document.createElement('i'), { className: c === '-' ? 'dah' : 'dit' }));
    return span;
  });
}

const PHASES = { prompt: 'Listen', answer: 'Key it', playing: 'Listen', waiting: 'Press Enter for the next one', typing: 'What was it?' };

const QSO_PHASES = { opening: 'Call CQ, or wait to be the one who answers', sending: 'Listen', expect: 'Your turn' };

function renderQso() {
  const bot = practice, running = bot.state !== 'idle', done = bot.contacts ? ` ${bot.contacts} contact${bot.contacts === 1 ? '' : 's'}.` : '';
  $('phase').textContent = bot.state === 'opening' && bot.step[0] === 'cqLoop' ? 'Call CQ for the next contact' : QSO_PHASES[bot.state]
    || (bot.result ? bot.result + done : 'Make contact with a station that answers what you key. Nothing goes on the air.');
  $('qso').replaceChildren(...bot.log.map((over) => {
    const mine = over.from === 'you', hidden = !mine && running && (settings.qsoShow === 'end' || (settings.qsoShow === 'after' && !over.done));
    const line = Object.assign(document.createElement('p'), { className: over.from });
    line.append(Object.assign(document.createElement('span'), { textContent: mine ? 'You' : 'They' }),
      mine ? over.text : hidden ? '…' : (running && !over.done ? over.tokens.slice(0, over.sounded) : over.tokens).join('') || '…');
    return line;
  }));
  $('qso').scrollTop = 1e6;
  const crib = settings.qsoCrib ? bot.suggestion(settings.qsoShow === 'end') : '';
  $('crib').hidden = !settings.qsoCrib;
  $('crib').replaceChildren(...(crib ? ['For example: ', Object.assign(document.createElement('b'), { textContent: crib })] : []));
  $('go').hidden = false;
  $('go').textContent = running ? 'Stop' : bot.result ? 'New contact' : 'Start';
  $('tally').textContent = running ? `They send at ${bot.wpm} wpm.${done}` : '';
}

const element = (tag, className, ...children) => {
  const el = Object.assign(document.createElement(tag), { className });
  el.append(...children);
  return el;
};
const signOf = (token) => token.replace(/[<>]/g, '');
const kindOf = (token) => (token.length > 1 ? 'prosign' : /[0-9]/.test(token) ? 'number' : /[a-z]/.test(token) ? 'letter' : 'sign');

function drawInvaders() {
  const box = $('invaders'), there = new Map([...box.children].filter((el) => !el.classList.contains('hit')).map((el) => [+el.dataset.id, el]));
  const { TOP, BOTTOM, LANES } = M32Invaders;
  for (const v of practice.invaders) {
    let el = there.get(v.id);
    if (!el) {
      el = element('b', kindOf(v.token), signOf(v.token));
      el.dataset.id = v.id;
      el.style.left = `${(v.lane + 0.5) * 100 / LANES - 6.5}%`;
      box.append(el);
    }
    there.delete(v.id);
    el.style.transform = `translateY(${(v.y - TOP) * 100 / (BOTTOM - TOP)}cqh)`;
  }
  for (const el of there.values()) { el.classList.add('hit'); setTimeout(() => el.remove(), 200); }
}

function scoreTable() {
  return element('table', '', element('tbody', '', ...scores.map((s, i) => element('tr', i === rank ? 'new' : '',
    ...[`${i + 1}.`, s.score, s.lesson ? `Lesson ${s.lesson}` : 'Own set', `Level ${s.level}`, `${s.wpm} wpm`].map((text) => element('td', '', String(text)))))));
}

function board(game) {
  if (game.state === 'countdown') return [element('p', 'count', game.count), element('p', 'soft', `Level ${game.level}`)];
  if (game.state === 'levelUp') return [element('p', 'title', `Level ${game.level}`)];
  if (game.state === 'paused') return [element('p', 'title', 'Paused')];
  if (game.state === 'playing') return [];
  const best = scores.length ? [element('p', 'soft', 'Best scores'), scoreTable()] : [];
  if (!game.finished) return [element('p', 'title', 'Morse Invaders'), ...best];
  const missed = [...new Set(game.dropped)];
  return [
    element('p', 'title', rank === 0 ? 'Your best score yet' : rank > 0 ? 'One of your best scores' : 'Game over'),
    element('p', '', `${game.score} points at level ${game.level}` + (game.accuracy === null ? '' : `. ${game.accuracy}% right: ${game.hits} hit, ${game.misses} miskeyed, ${game.dropped.length} landed.`)),
    ...(missed.length ? [element('p', 'soft', 'These got past you'), element('ul', '', ...missed.map((token) => element('li', '', element('b', kindOf(token), signOf(token)), ...codeOf([token]))))] : []),
    ...best,
  ];
}

function renderGame() {
  const game = practice, { state } = game, running = state !== 'idle';
  $('phase').textContent = running ? 'Key the characters before they land. Low ones, in the red zone, count double.' : 'Characters fall. Key one to destroy it before it lands.';
  $('hud').style.visibility = running || game.finished ? '' : 'hidden';
  if (game.level) {
    $('lives').replaceChildren(...Array.from({ length: game.lives }, () => element('i', '')));
    $('lives').setAttribute('aria-label', String(game.lives));
    $('level').textContent = game.level;
    $('lastKeyed').replaceChildren(element('span', kindOf(game.last), signOf(game.last)));
    const factor = M32Invaders.streakFactor(game.streak + 1);
    $('score').replaceChildren(String(game.score), ...(factor > 1 ? [' ', element('small', '', `×${factor}`)] : []));
  }
  $('invaders').style.visibility = state === 'playing' ? '' : 'hidden';      // nothing to study while it is paused
  drawInvaders();
  $('board').replaceChildren(...board(game));
  $('go').hidden = false;
  $('go').textContent = state === 'paused' ? 'Continue' : running ? 'Pause' : game.finished ? 'Play again' : 'Start';
  $('endGame').hidden = state !== 'paused';
  $('tally').textContent = '';
}

function renderStage() {
  const qso = settings.view === 'qso', game = settings.view === 'games';
  for (const id of ['prompt', 'code', 'answer', 'transcript']) $(id).hidden = qso || game;
  $('game').hidden = !game;
  $('endGame').hidden = true;
  $('qso').hidden = $('crib').hidden = !qso;
  if (qso || game) { $('typing').hidden = $('again').hidden = $('clear').hidden = true; if (qso) renderQso(); else renderGame(); return; }
  const { view } = settings, p = practice, state = p?.state, running = p && state !== 'idle', listen = view === 'listen';
  const typing = listen && settings.after === 'type';
  let shown = null;
  if (running && p.revealed) shown = p.item.tokens;
  else if (running && listen && !typing && settings.show === 'sounding') shown = p.item.tokens.slice(0, p.sounded);
  else if (!running && view === 'learn') shown = [lessonCharacters().at(-1)];

  $('phase').textContent = !p ? 'What you key appears here.'
    : state === 'idle' ? (p.finished ? 'Done.' : view === 'learn' ? `Hear and key the new character of lesson ${settings.lesson}.`
      : listen ? (typing ? 'Type what you hear.' : 'Listen, and copy in your head or on paper.')
      : settings.prompting === 'show' ? 'Key what you see.' : 'Repeat what you hear on the paddle.')
    : state === 'verdict' ? (p.ok ? 'Right' : p.revealed && view !== 'learn' ? 'This is what it was' : 'Not quite. Again')
    : PHASES[state] || '';
  const text = shown ? shown.join('') : '';
  $('prompt').textContent = !p ? free : shown ? text : running ? '?' : '';
  $('prompt').className = !p ? 'free' : [shown ? '' : 'hidden', text.length > 14 ? 'longer' : text.length > 4 ? 'long' : ''].join(' ');
  $('code').replaceChildren(...(shown && !listen && (view === 'learn' || state === 'verdict') ? codeOf(shown) : []));

  const keyed = running ? (listen ? (state === 'verdict' ? p.answer : '') : p.answer.join('')) : '';
  $('answer').className = state === 'verdict' ? (p.ok ? 'right' : 'wrong') : '';
  $('answer').replaceChildren(...(keyed ? [listen ? 'You typed ' : 'You keyed ', Object.assign(document.createElement('b'), { textContent: keyed })]
    : state === 'verdict' ? ['No answer'] : []));

  $('typing').hidden = !typing;
  if (typing && running && lastState !== state) {
    if (state === 'playing' && p.times === 1) $('typed').value = '';
    $('typed').focus();
  }
  lastState = state;
  $('go').hidden = !p;
  $('go').textContent = state === 'waiting' ? 'Next' : running ? 'Pause' : 'Start';
  $('again').hidden = !running;
  $('again').querySelector('kbd').textContent = typing ? 'Ctrl+Enter' : 'R';
  $('again').disabled = !['answer', 'waiting', 'typing'].includes(state);
  $('clear').hidden = !!p;
  $('tally').textContent = tally.all ? `${tally.right} of ${tally.all} right${listen ? '' : ' at the first try'}` : '';
  const texts = listen && (!running || (settings.show !== 'end' && !typing)) ? p.done.map((item) => item.tokens.join('')) : [];
  $('transcript').textContent = texts.slice(-200).join(settings.listenContent === 'sentences' || settings.listenContent === 'qso' ? '  ·  ' : ' ');
  $('transcript').scrollTop = 1e6;
}
let lastState = null;

function renderKoch() {
  const all = allCharacters(), current = practised(), own = usesOwnSet();
  $('koch').hidden = !['learn', 'echo', 'listen', 'games'].includes(settings.view) || (settings.view === 'games' && practice.state !== 'idle')
    || (['echo', 'listen'].includes(settings.view) && ['calls', 'own'].includes(settings[contentKey()]));
  $('setRow').hidden = settings.view === 'learn';
  $('kochTitle').textContent = own ? `Your own set: ${current.length} character${current.length === 1 ? '' : 's'}` : `Lesson ${settings.lesson} of ${all.length}`;
  $('legendText').textContent = own ? 'Click characters to add or remove them.' : 'Click a character to make it your lesson: you then practise it and everything before it.';
  const focused = document.activeElement?.closest?.('#characters') ? document.activeElement.dataset.lesson : null;
  $('characters').replaceChildren(...all.map((token, i) => {
    const row = mastery.row(token), b = document.createElement('button'), active = current.includes(token);
    b.textContent = token.replace(/[<>]/g, '');
    b.dataset.lesson = i + 1;
    if (active) b.dataset.level = row.box; else b.className = 'later';
    if (own) b.setAttribute('aria-pressed', active);
    else if (i === current.length - 1) b.setAttribute('aria-current', 'true');
    b.title = (own ? '' : `Lesson ${i + 1}: `) + token + (row.attempts ? `. ${row.correct} of ${row.attempts} right` : '');
    b.onclick = own ? () => { change({ own: active ? settings.own.filter((t) => t !== token) : [...settings.own, token] }); newContent(); say(''); } : () => setLesson(i + 1);
    return b;
  }));
  if (focused) $('characters').querySelector(`[data-lesson="${focused}"]`)?.focus();
  const ready = settings.view === 'echo' && !own && settings.lesson < all.length && mastery.readyToAdvance(current);
  $('advance').hidden = !ready;
  if (ready) $('advance').firstChild.textContent = `You know these characters well. Next comes ${all[settings.lesson]}.`;
}

function renderSettings() {
  for (const el of document.querySelectorAll('[data-in]')) el.hidden = !el.dataset.in.split(' ').includes(settings.view);
  for (const el of document.querySelectorAll('[data-mode-only]')) el.hidden = !el.dataset.modeOnly.split(' ').includes(settings.mode);
  for (const id of INPUTS) {
    if ($(id).type === 'checkbox') $(id).checked = settings[id];
    else if ($(id).value !== String(settings[id])) $(id).value = settings[id];
  }
  const kind = settings[contentKey()];
  if ($('content').dataset.view !== settings.view) {
    $('content').dataset.view = settings.view;
    $('content').replaceChildren(...Object.entries(M32Content.CONTENT).filter(([, c]) => c.single || settings.view === 'listen').map(([key, { name }]) => new Option(name, key)));
  }
  $('content').value = kind;
  $('sizeRow').hidden = kind !== 'groups';
  $('wordLengthRow').hidden = kind !== 'words' && kind !== 'abbreviations';
  $('regionRow').hidden = kind !== 'calls';
  $('ownTextRow').hidden = kind !== 'own';
  $('showRow').hidden = settings.after === 'type';
  $('straightNote').hidden = settings.mode !== 'straight';
  $('fine').hidden = settings.mode === 'straight';
  for (const out of document.querySelectorAll('[data-for]')) out.textContent = settings[out.dataset.for] + UNITS[out.dataset.for];
  for (const b of document.querySelectorAll('[data-key]')) b.textContent = capturing === b.dataset.key ? 'Press a key' : settings[b.dataset.key].label;
}

function renderProgress() {
  const all = allCharacters();
  M32Progress.render(log, { known: all.filter((t) => mastery.box(t) >= 4).length, total: all.length });
}

function render() {
  const progress = settings.view === 'progress';
  document.body.dataset.view = settings.view;
  for (const b of $('modes').children) b.toggleAttribute('aria-current', b.dataset.mode === settings.view);
  $('stage').hidden = $('settings').hidden = progress;
  $('progress').hidden = !progress;
  renderSettings();
  renderStage();
  renderKoch();
  if (progress) renderProgress();
}

///////////////////////////// results: export, import, delete

function readLog(list) {
  log = list;
  mastery = new E.Mastery();
  for (const a of log) learnFrom(a);
  newContent();
}

$('period').onchange = $('source').onchange = renderProgress;
addEventListener('resize', () => { if (settings.view === 'progress') renderProgress(); });
$('practiseWeak').onclick = () => {
  settings.own = JSON.parse($('practiseWeak').dataset.tokens);
  settings.set = 'own';
  settings.echoContent = 'groups';
  show('echo');
};
$('export').onclick = () => {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([JSON.stringify(E.exportFile(log, Date.now()))], { type: 'application/json' }));
  link.download = `morserino-results-${new Date().toISOString().slice(0, 10)}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
};
$('import').onclick = () => $('importFile').click();
$('importFile').onchange = async () => {
  const [file] = $('importFile').files;
  $('importFile').value = '';
  if (!file) return;
  try {
    const { attempts } = E.parseExport(await file.text());
    const { added, skipped } = await store.importMany(attempts);
    readLog(await store.all());
    render();
    say(`${added} answers added${skipped ? `, ${skipped} were here already` : ''}.`);
  } catch (e) { say(e.message); }
};
$('erase').onclick = async () => {
  if (!log.length || !confirm(`Delete all ${log.length} answers? This cannot be undone. Export them first if you may want them back.`)) return;
  await store.clear();
  readLog([]);
  render();
};

$('modes').onclick = (e) => { if (e.target.dataset.mode) show(e.target.dataset.mode); };
$('go').onclick = toggle;
$('again').onclick = () => practice?.again();
$('endGame').onclick = () => practice.end();
$('clear').onclick = () => { free = ''; render(); };
$('advance').querySelector('button').onclick = () => { setLesson(settings.lesson + 1); show('learn'); };
$('mode').addEventListener('change', sendMode);
$('typed').addEventListener('input', () => practice?.typed?.());
$('typed').addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.ctrlKey) { e.preventDefault(); practice?.again(); } });
$('typing').onsubmit = (e) => {
  e.preventDefault();
  if (practice.state === 'typing') practice.submit($('typed').value);
  else if (practice.state === 'idle') toggle();
};

(async () => {
  if (!$('modes').querySelector(`[data-mode="${settings.view}"]`)) settings.view = DEFAULTS.view;
  show(settings.view);
  try {
    store = await E.IdbStore.open('m32app');
    readLog(await store.all());
  } catch { say('Your results cannot be saved in this browser.'); }
  try { corpus = await (await fetch('../Utilities/m32_trainer_corpus.json')).json(); } catch { /* pick() says so when it matters */ }
  newContent();
  render();
  document.body.dataset.ready = 'true';
})();
