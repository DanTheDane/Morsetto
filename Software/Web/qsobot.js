/*
 * qsobot.js -- the station you make contact with: MorseQsoBot.cpp and MorseQsoBotMatch.h of the firmware.
 *
 * Bot runs one contact, or a contest of many. The page passes in what is keyed (element, character, word), tells when
 * the bot's sending has sounded (played) and turns the clock (tick), which stands still while the page is not in use.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('../Utilities/m32_trainer_engine.js'));
  else root.M32QsoBot = factory(root.M32Engine);
}(typeof self !== 'undefined' ? self : this, function (E) {
'use strict';

///////////////////////////// what a word means (MorseQsoBotMatch.h; words arrive in lower case)

const isCall = (word) => word.length <= 10 && /^(?=.?[a-z])[a-z0-9]{1,2}[0-9][a-z]{1,4}(\/[a-z0-9]+)?$/.test(word);
const digits = (word) => word.replace(/t/g, '0').replace(/a/g, '1').replace(/n/g, '9');
const isRst = (word) => /^[345]\d\d$/.test(digits(word));
const isZone = (word) => /^\d{1,2}$/.test(digits(word)) && +digits(word) >= 1 && +digits(word) <= 40;
const isSerial = (word) => /^\d{1,4}$/.test(digits(word));

const list = (text) => new Set(text.split(' '));
const NOISE = list('de dr pse qsl tnx tu ok fb es qrl om oc dx hr gm ga ge gd cfm cpy ant rig');
const SLOT_NOISE = {
  call: list('bk qrz qrz? cq sota pota'),
  rst: list('r rr ur qsa qrk bk rst'),
  r: list(''), 73: list(''),
};
const isNoise = (word, slot) => word !== slot && (NOISE.has(word) || SLOT_NOISE[slot].has(word));
// "k" is no noise: it may be the start of a call sign that was keyed with a gap
const ENDS = list('k + ar 73 72 bk kk <sk> <kn> <bk>');
const REPEATS = list('agn rpt ?');
const ITEMS = { rst: 'rst', call: 'call', cl: 'call', qth: 'qth', loc: 'qth', ref: 'ref', sota: 'ref', pota: 'ref', summit: 'ref', name: 'name', op: 'name', nm: 'name',
  rig: 'rig', ant: 'ant', wx: 'wx', age: 'age', nr: 'exchange', zone: 'exchange' };

// The fields of an over in a Standard QSO, told apart by their keywords
class Info {
  constructor() { this.field = null; this.rst = false; this.other = false; this.framed = false; this.name = []; this.qth = []; }

  get any() { return this.rst || this.other || this.name.length > 0 || this.qth.length > 0; }

  feed(word) {
    if (isCall(word)) this.framed = true;
    if (word === 'de') { this.framed = true; this.field = null; }
    else if (/^(name|op|nm)$/.test(word)) this.field = 'name';
    else if (/^(qth|loc|qra)$/.test(word)) this.field = 'qth';
    else if (/^(rig|tcvr|radio|trx|ant|antenna|aerial|wx|temp|age|yrs)$/.test(word)) { this.field = 'other'; this.other = true; }
    else if (/^(rst|ur|urs)$/.test(word)) this.field = 'rst';
    else if (/^(=|es|bt|hw|hw\?|pse)$/.test(word)) this.field = null;
    else if (isRst(word)) { this.rst = true; this.field = null; }
    else if ((this.field === 'name' || this.field === 'qth') && !ENDS.has(word) && this[this.field].at(-1) !== word) this[this.field].push(word);
  }

  retract() {                                // only the last word of the field being keyed
    if (this.field === 'rst') this.rst = false;
    else if (this.field === 'name' || this.field === 'qth') this[this.field].pop();
  }
}

///////////////////////////// how the contacts go (the descriptors in MorseQsoBot.cpp; the tests compare them)

// [kind, ...]: 'cq' [step if nobody calls, what you could send], 'cqLoop' [step after your next CQ, ...], 'send' [text],
// 'expect' [slot, tries (0: the usual number), what you could send], 'optional' [slot, ...], 'loop' [step], 'end'
const SIGN_OFF = 'tnx fb qso = 73 = [BOTCALL] de [MYCALL] <sk>';
const STATION = '[BOTCALL] de [MYCALL] = rig [MYRIG] = ant [MYANT] = wx fine = hw? k';
const FIRST = '[BOTCALL] de [MYCALL] = ur rst 599 599 = name [MYNAME] [MYNAME] = qth [MYQTH] [MYQTH] = hw? k';
const STEPS = {
  sota: [
    ['cq', 5, 'cq sota cq sota de [MYCALL] [MYCALL] k'],
    ['send', '[BOTCALL] [BOTCALL]'],
    ['expect', 'rst', 0, '[BOTCALL] ur 5nn 5nn bk'],
    ['send', 'r ur 5nn 5nn[S2SREF] tu 73 e e <sk>'],
    ['end'],
    ['send', 'cq [ACT] cq [ACT] de [BOTCALL] [BOTCALL] k'],
    ['expect', 'call', 4, '[MYCALL] [MYCALL]'],
    ['send', '[USERCALL] de [BOTCALL] ur 5nn 5nn bk'],
    ['expect', 'rst', 0, 'r ur 5nn 5nn bk'],
    ['send', 'r qth [BOTREF] [BOTREF] bk'],
    ['optional', 'r', 'r r tu 73'],
    ['send', 'tu 73 e e de [BOTCALL] <sk>'],
    ['end'],
  ],
  contest: [
    ['cq', 5, 'cq test de [MYCALL] [MYCALL] test'],
    ['send', '[BOTCALL]'],
    ['expect', 'exchange', 3, '[BOTCALL] 5nn [MYEXCH]'],
    ['send', '5nn [BOTEXCH]'],
    ['cqLoop', 1, 'tu [MYCALL] test'],
    ['send', 'cq test de [BOTCALL] [BOTCALL] test'],
    ['expect', 'call', 4, '[MYCALL]'],
    ['send', '[USERCALL] 5nn [BOTEXCH]'],
    ['expect', 'exchange', 3, 'tu 5nn [MYEXCH]'],
    ['send', 'tu'],
    ['loop', 5],
  ],
  standard: [
    ['cq', 9, 'cq cq de [MYCALL] [MYCALL] k'],
    ['send', '[USERCALL] de [BOTCALL] [BOTCALL] k'],
    ['expect', 'info', 3, FIRST],
    ['send', '[USERCALL] de [BOTCALL] = fb dr [USERNAME] = ur rst 599 599 = name [BOTNAME] [BOTNAME] = qth [BOTQTH] [BOTQTH] = hw? k'],
    ['optional', 'info', STATION],
    ['send', '= all copy fb = rig [BOTRIG] = ant [BOTANT] = wx [BOTWX] = age [BOTAGE] = hw? bk'],
    ['optional', '73', SIGN_OFF],
    ['send', 'tnx fb qso dr [USERNAME] = 73 73 = [USERCALL] de [BOTCALL] <sk>'],
    ['end'],
    ['send', 'cq cq de [BOTCALL] [BOTCALL] k'],
    ['expect', 'call', 4, '[BOTCALL] de [MYCALL] [MYCALL] k'],
    ['send', '[USERCALL] de [BOTCALL] = gm dr om = ur rst 599 599 = name [BOTNAME] [BOTNAME] = qth [BOTQTH] [BOTQTH] = hw? k'],
    ['expect', 'info', 3, FIRST],
    ['send', '[USERCALL] de [BOTCALL] = fb dr [USERNAME] = rig [BOTRIG] = ant [BOTANT] = wx [BOTWX] = age [BOTAGE] = hw? bk'],
    ['optional', 'info', STATION],
    ['send', 'tnx fb qso dr [USERNAME] = 73 73 = [USERCALL] de [BOTCALL] <sk>'],
    ['optional', '73', SIGN_OFF],
    ['end'],
  ],
};

const KINDS = {
  sota: { name: 'SOTA or POTA (short)', steps: STEPS.sota },
  standard: { name: 'Standard QSO', steps: STEPS.standard },
  cqww: { name: 'Contest: CQ WW (zones)', steps: STEPS.contest, contest: true },
  wpx: { name: 'Contest: WPX, Sprint (serial numbers)', steps: STEPS.contest, contest: true },
};

// By level: seconds that end an over, seconds to wait for a reply, extra tries, chance of another speed and by how much
const LEVELS = {
  beginner: { over: 3.2, reply: 16, tries: 1, chance: 0, off: [0, 0] },
  intermediate: { over: 2.5, reply: 12, tries: 0, chance: 0.3, off: [4, 4] },
  advanced: { over: 2, reply: 9, tries: -1, chance: 0.5, off: [4, 8] },
};
const PROMPTS = {
  call: { beginner: ['qrz?', 'pse agn', 'ur call agn?'], intermediate: ['qrz?', 'agn agn', 'call?', 'pse agn'], advanced: ['qrz?', 'agn', 'call?'] },
  rst: { beginner: ['pse ur rst?', 'ur rst agn?'], intermediate: ['pse ur rst?', 'rst?', 'ur rst agn?', 'pse rpt rst'], advanced: ['rst?', 'rst pse'] },
  other: { beginner: ['pse agn', 'agn agn', 'pse rpt'], intermediate: ['agn agn', 'agn?', 'pse rpt', 'hw?'], advanced: ['agn', 'agn?', '?'] },
};
const OPENING = 5, CQ_OVER = 1.8, NO_ACK = 4, CONTEST_IDLE = 15;      // seconds
const MIN_WPM = 5, MAX_WPM = 50;

///////////////////////////// the bot

const ALL = { has: () => true };

class Bot {
  // io: play(tokens, wpm), stop(), changed(), corpus: an E.Corpus, rng,
  //     settings() -> {kind, level, wpm, call, name, qth, rig, ant}
  constructor(io) {
    this.io = io;
    this.state = 'idle';                     // 'idle', 'opening' (you may call CQ), 'sending' (the bot does) or 'expect' (your turn)
    this.log = [];                           // {from: 'bot' | 'you', text or tokens and sounded, done}
    this.result = '';
    this.time = 0;
    this.contacts = 0;
  }

  start() {
    const s = this.set = { ...this.io.settings() };
    this.kind = KINDS[s.kind];
    this.level = LEVELS[s.level];
    this.my = { call: (s.call || 'oe1xxx').toLowerCase(), name: s.name, qth: s.qth, rig: s.rig, ant: s.ant };
    const place = E.placeOf(this.io.corpus.json.places, this.io.corpus.prefixes, this.my.call, this.io.rng);
    this.my.zone = place?.zone || 14;
    this.log = [];
    this.result = '';
    this.contacts = 0;
    this.userCall = this.my.call;
    this.userName = '';
    this.rstReceived = this.warm = this.informal = false;
    this.lastSent = '';
    this.word = [];
    this.meet();
    this.enter(0);
  }

  pause() { if (this.state !== 'idle') { this.io.stop(); this.finish('Stopped.'); } }
  again() {}

  finish(result) {
    this.state = 'idle';
    this.result = result;
    this.io.changed();
  }

  random(n) { return Math.floor(this.io.rng() * n); }
  one(items) { return items[this.random(items.length)]; }

  // A new station; everything about it fits the country (and call area) of its call sign
  meet() {
    const { corpus, rng } = this.io, bot = this.bot = {};
    this.activity = this.one(['sota', 'pota']);
    let values = {};
    for (let i = 0; i < 20; i++) {
      const drawn = E.randomCall(corpus.prefixes, { rng });
      bot.call = drawn.call;
      const place = E.placeOf(corpus.json.places, corpus.prefixes, drawn.call, rng);
      bot.zone = place?.zone || drawn.zone || 1 + this.random(40);
      values = place ? corpus._placeValues(place, ['NAME', 'QTH', 'WX', 'SOTA', 'POTA'], ALL, rng) : {};
      if (!values[this.activity.toUpperCase()]) this.activity = 'pota';
      bot.ref = values[this.activity.toUpperCase()];
      if (bot.ref) break;
    }
    const pool = (name) => { const v = this.one(corpus.pools[name]); return Array.isArray(v) ? v[0] : v; };
    bot.name = values.NAME || pool('NAME');
    bot.qth = values.QTH || pool('QTH');
    bot.wx = values.WX || pool('WX');
    bot.rig = pool('RIG');
    bot.ant = pool('ANT');
    bot.age = pool('AGE');
    bot.serial = 1 + this.random(599);
    bot.alsoActivator = this.io.rng() < 0.15;
    const [least, most] = this.level.off;
    this.offset = this.io.rng() < this.level.chance ? (least + this.random(most - least + 1)) * this.one([-1, 1]) : 0;
    const wpm = this.io.settings().wpm;
    if (wpm + this.offset < MIN_WPM || wpm + this.offset > MAX_WPM) this.offset *= -1;
  }

  get wpm() { return Math.min(MAX_WPM, Math.max(MIN_WPM, this.io.settings().wpm + this.offset)); }

  exchange(zone, serial) { return this.set.kind === 'cqww' ? String(zone) : String(serial).padStart(3, '0'); }

  expand(template, unknown = null) {
    const { bot, my } = this;
    const values = { ACT: this.activity, S2SREF: bot.alsoActivator ? ` = qth ${bot.ref} ${bot.ref}` : '', BOTEXCH: this.exchange(bot.zone, bot.serial),
      BOTCALL: unknown || bot.call, BOTREF: bot.ref, BOTNAME: bot.name, BOTQTH: bot.qth, BOTRIG: bot.rig, BOTANT: bot.ant, BOTWX: bot.wx, BOTAGE: bot.age,
      USERCALL: this.userCall, USERNAME: this.userName || 'om', MYCALL: my.call, MYNAME: my.name || '(your name)', MYQTH: my.qth || '(your town)',
      MYRIG: my.rig || '(your rig)', MYANT: my.ant || '(your antenna)', MYEXCH: this.exchange(my.zone, this.contacts + 1) };
    const text = template.replace(/\[([A-Z0-9]+)\]/g, (_, name) => values[name]).toLowerCase();
    return this.set.level === 'beginner' ? text.replace(/5nn/g, '599') : text;
  }

  // What you could send now, or ''. hideCall: the bot's call sign is still for you to copy
  suggestion(hideCall) {
    if (this.state !== 'opening' && this.state !== 'expect') return '';
    return this.expand(this.step.at(-1), hideCall ? '(their call)' : null);
  }

  ///////////////////////////// steps

  enter(index) {
    this.index = index;
    const step = this.step = this.kind.steps[index], [kind] = step;
    if (kind === 'send') {
      this.lastSent = this.expand(step[1]);
      this.send(this.lastSent);
    } else if (kind === 'expect' || kind === 'optional') {
      this.tries = Math.max(1, (kind === 'expect' && step[2] || 2) + this.level.tries);
      this.expect();
    } else if (kind === 'cq' || kind === 'cqLoop') {
      this.state = 'opening';
      this.called = this.callSeen = this.cqSeen = false;
      this.since = this.active = this.time;
      this.word = [];
      this.io.changed();
    } else if (kind === 'loop') {
      this.meet();
      this.enter(step[1]);
    } else {
      this.finish(this.rstReceived ? 'Contact complete.' : 'Contact complete, but without your signal report.');
    }
  }

  send(text, recovery = false) {
    const { call } = this.bot, opening = `${this.userCall} de ${call}`;
    // Once the contact is under way the bot leaves out the call signs when you do; an advanced one does so anyway
    if (this.warm && this.set.level !== 'beginner' && (this.informal || this.set.level === 'advanced') && text.startsWith(opening + ' '))
      text = text.slice(opening.length).trim().replace(/^= /, '');
    const tokens = E.tokenize(text);
    this.state = 'sending';
    this.recovery = recovery;
    this.log.push({ from: 'bot', tokens, sounded: 0, done: false });
    this.io.play(tokens, this.wpm);
    this.io.changed();
  }

  mark(n) { if (this.state === 'sending') { this.log.at(-1).sounded = n; this.io.changed(); } }

  played() {
    if (this.state !== 'sending') return;
    this.log.at(-1).done = true;
    if (this.recovery) this.expect(); else this.enter(this.index + 1);
  }

  expect() {
    this.state = 'expect';
    this.word = [];
    this.over = { started: false, value: null, repeat: false, item: null, speed: false, joined: '', info: new Info(), endAt: Infinity };
    this.since = this.active = this.time;
    this.io.changed();
  }

  ///////////////////////////// what you key

  get listening() { return this.state === 'opening' || this.state === 'expect'; }

  element() {
    this.active = this.time;
    if (this.state === 'opening') this.called = true;
    if (this.state === 'expect') { this.over.started = true; this.over.endAt = Infinity; }
  }

  character(token) {
    if (!this.listening) return;
    this.active = this.time;
    if (this.log.at(-1)?.from !== 'you') this.log.push({ from: 'you', text: '' });
    this.log.at(-1).text += token;
    if (token === '<err>') { this.word = []; this.retract(); }
    else if (token === '=' || token === '+' || token[0] === '<') {      // they stand for themselves, with or without a gap
      this.submit();
      if (this.listening) { this.word = [token]; this.submit(); }
    } else {
      this.word.push(token);
      if (this.word.slice(-4).join('') === 'eeee') { this.word = []; this.retract(); }
    }
    this.io.changed();
  }

  endWord() {
    if (!this.listening) return;
    this.active = this.time;
    if (this.log.at(-1)?.from === 'you') this.log.at(-1).text += ' ';
    this.submit();
    this.io.changed();
  }

  submit() {
    const word = this.word.join('');
    this.word = [];
    if (!word) return;
    if (this.state === 'opening') this.hearCq(word);
    else this.hear(word);
  }

  hearCq(word) {
    if (word === 'cq') this.cqSeen = true;
    if (isCall(word)) {
      if (word !== this.bot.call) this.userCall = word;
      this.callSeen = true;
    }
    if (ENDS.has(word) && this.callSeen) this.answerCq();
  }

  answerCq() {
    if (this.step[0] === 'cqLoop') { this.meet(); this.enter(this.step[1]); }
    else this.enter(this.index + 1);
  }

  hear(word) {
    const { over } = this, slot = this.step[1];
    if (word === 'qrs' || word === 'qrq') { this.offset = this.wpm + (word === 'qrs' ? -3 : 3) - this.io.settings().wpm; over.speed = true; }
    else if (REPEATS.has(word)) { over.repeat = true; over.item = null; }
    else if (word.endsWith('?') && ITEMS[word.slice(0, -1)]) { over.repeat = true; over.item = ITEMS[word.slice(0, -1)]; }
    else if (over.repeat && !over.item && ITEMS[word]) over.item = ITEMS[word];
    else {
      if (isCall(word) && word !== this.bot.call) this.userCall = word;
      this.match(word, slot);
    }
    if (!ENDS.has(word) || !(over.value || over.repeat || over.info.any)) return;
    if (word === '73' || word === '72') over.endAt = this.time + 1;      // often more follows
    else this.answer();
  }

  matches(word, slot) {
    return slot === 'call' ? isCall(word) && word !== this.bot.call
      : slot === 'rst' ? isRst(word)
      : slot === 'exchange' ? (this.set.kind === 'cqww' ? isZone(word) : isSerial(word))
      : word === slot;
  }

  // A complete word counts, also instead of an earlier one ("599 = 579"); pieces of one are joined ("oe1 abc")
  match(word, slot) {
    const { over } = this;
    if (slot === 'info') { over.info.feed(word); if (over.info.rst) over.value = 'rst'; return; }
    const number = slot === 'exchange';
    if (this.matches(word, slot)) {
      over.value = word;
      if (!number) { over.joined = ''; return; }
    } else if (!number && (word === '=' || isNoise(word, slot) || over.value || slot === 'r' || slot === '73')) return;
    if (number && !/^\d+$/.test(digits(word))) return;
    over.joined = (over.joined + (number ? digits(word) : word)).slice(number ? -8 : -16);
    if (this.matches(over.joined, slot)) over.value = over.joined;
  }

  retract() {
    if (this.state !== 'expect') return;
    if (this.step[1] === 'info') { this.over.info.retract(); if (!this.over.info.rst) this.over.value = null; }
    else Object.assign(this.over, { value: null, repeat: false, item: null, joined: '' });
  }

  ///////////////////////////// turns

  tick(seconds) {
    this.time += seconds;
    const quiet = this.time - this.active, waited = this.time - this.since;
    if (this.state === 'opening') {
      if (this.called) {
        if (this.word.length || quiet <= CQ_OVER) return;
        if (this.callSeen || this.cqSeen) this.answerCq();
        else { this.called = false; this.since = this.time; }        // only a stray touch
      } else if (this.step[0] === 'cqLoop') {
        if (waited > CONTEST_IDLE) this.finish('The contest is over.');
      } else if (waited > OPENING) this.enter(this.step[1]);
    } else if (this.state === 'expect') {
      const { over } = this, [kind, slot] = this.step;
      if (over.started) {
        if (!this.word.length && (quiet > this.level.over || this.time >= over.endAt)) this.answer();
        return;
      }
      const nobody = this.kind.contest && slot === 'call';
      if (waited <= (nobody ? CONTEST_IDLE : kind === 'optional' && slot !== 'info' ? NO_ACK : this.level.reply)) return;
      if (kind === 'optional') this.enter(this.index + 1);
      else if (nobody) this.finish('The contest is over.');
      else this.askAgain(slot);
    }
  }

  askAgain(slot) {
    if (this.tries-- > 0) this.send(this.one((PROMPTS[slot] || PROMPTS.other)[this.set.level]), true);
    else this.finish('The other station gave up.');
  }

  // Your over is complete
  answer() {
    const { over, step: [kind, slot] } = this;
    if (over.repeat || (over.speed && !over.value && !over.info.any)) {
      this.send(over.item ? this.item(over.item) : this.lastSent, true);
      return;
    }
    if (slot === 'info') {
      const { info } = over;
      if (info.name.length) this.userName = info.name.join(' ');
      this.warm = true;
      this.informal = !info.framed;
      if (info.rst) this.rstReceived = true;
      if (kind === 'expect' && !info.rst && this.tries > 0) this.askAgain('rst');
      else this.enter(this.index + 1);
      return;
    }
    if (over.value) {
      if (slot === 'call') this.userCall = over.value;
      if (slot === 'rst') this.rstReceived = true;
      if (slot === 'exchange') this.contacts++;
    }
    if (over.value || kind === 'optional') this.enter(this.index + 1);
    else this.askAgain(slot);
  }

  item(name) {
    const { bot } = this, sota = this.set.kind === 'sota';
    if (name === 'rst') return this.expand('ur 5nn 5nn');
    if (name === 'exchange') return this.kind.contest ? this.expand('[BOTEXCH] [BOTEXCH]') : this.lastSent;
    if (name === 'ref' || (name === 'qth' && sota)) return sota ? `qth ${bot.ref} ${bot.ref}` : this.lastSent;
    if (name === 'call') return `${bot.call} ${bot.call}`;
    return `${name} ${bot[name]} ${bot[name]}`;
  }
}

return { Bot, KINDS, LEVELS, STEPS, NOISE, SLOT_NOISE, PROMPTS, Info, isCall, isRst, isZone, isSerial, isNoise };
}));
