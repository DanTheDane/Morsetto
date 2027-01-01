/*
 * radiocave.js -- Radio Cave: a text adventure whose commands are keyed in Morse.
 * World, texts and rules follow MorseRadioCave.cpp. Words are compared without their spaces: a gap that is too long
 * or too short between characters does not change a command.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.M32RadioCave = factory();
}(typeof self !== 'undefined' ? self : this, function () {
'use strict';

const CARRIED = 0, GONE = -1, MAX_CARRIED = 2, MOST_LOG = 200;

// exits: north, east, south, west (0: none); map: x, y, width, height on the plan of the cave
const ROOMS = [null,
  { name: 'Forest Path', exits: [2, 0, 0, 0], map: [1, 20, 29, 2] },
  { name: 'Cave Entrance', exits: [3, 0, 1, 0], map: [9, 16, 10, 2] },
  { name: 'Main Corridor', exits: [9, 7, 2, 4], map: [9, 6, 10, 9] },
  { name: 'Generator Room', exits: [0, 3, 5, 0], map: [1, 6, 6, 2] },
  { name: 'Storage Room', exits: [4, 3, 6, 0], map: [1, 9, 6, 2] },
  { name: 'Workshop', exits: [5, 3, 0, 0], map: [1, 12, 6, 3] },
  { name: 'Operating Room', exits: [8, 11, 0, 3], map: [20, 9, 5, 6] },
  { name: 'Receiver Alcove', exits: [0, 0, 7, 0], map: [20, 6, 5, 2] },
  { name: 'Antenna Tunnel', exits: [10, 0, 3, 0], map: [9, 3, 10, 2] },
  { name: 'Antenna Platform', exits: [0, 0, 9, 0], map: [4, 0, 20, 2] },
  { name: "Captain's Office", exits: [0, 0, 0, 7], map: [26, 6, 4, 9] },
];
const DIRECTIONS = { n: 0, north: 0, e: 1, east: 1, s: 2, south: 2, w: 3, west: 3 };

const ITEMS = {
  fuel: { name: 'fuel canister', examine: 'A red metal fuel canister. Sloshes when shaken.' },
  manual: { name: 'operating manual', examine: 'The RC0 station operating manual. Thick, dusty.' },
  mic: { name: 'microphone', examine: 'A vintage desk microphone. The connector is incompatible with anything in this station.' },
  key: { name: 'brass key', examine: 'A small, heavy brass key. Warm to the touch.' },
  choke: { name: 'choke coil', examine: 'A wire-wound RF choke. Its solder joint is blackened and cracked. Needs repair.' },
  tube: { name: '6146 tube', examine: 'A pristine 6146 power tetrode wrapped in oilcloth. Its getter flash is a silver mirror.' },
};

const WALL = '88   CQ DX   6HKE   0ULP   W3DZZ\nQRZ?   XYZZY   DE RC0 QSL <SK>\nQTH?   QLF G5RV   RST 577  55';
const SAFE = 12, CALLING = 'rc0 rc0 de ir7 ir7 k', TWICE = 'rc0 de ir7 pse qsz';

const newState = () => ({
  room: 1, steps: 0, visited: [1], generator: false, grounded: true, office: false, safe: false, repaired: false, choke: false, tube: false,
  power: false, tx: false, wallLooks: 0, qso: 0, items: { fuel: 5, manual: 5, mic: 5, key: 4, choke: 7, tube: SAFE },
});

// What a room looks like: [the short text, for a room seen before; the full one]
function describe(s) {
  switch (s.room) {
    case 1: return ['Forest trail. A squeaking metal door leads north into the mountain.',
      'A narrow forest trail. The wind pushes an old metal door back and forth on its rusty hinges — it squeaks with every gust. Behind it, a dark passage leads into the mountainside.'];
    case 2: return ['Cave entrance. "RC0" stenciled above the door. Corridor leads north.',
      'A heavy steel door, rusted but ajar, leads deeper into the mountain. Cold air flows from inside. Above the door, faded stenciled letters read: RC0. Beyond the door, a corridor stretches into darkness.'];
    case 3: return ['Main corridor. Doors lead in all directions.',
      'A long concrete corridor lit by emergency strips that barely glow. Doors line both sides. Signs on the walls point to various rooms. The air smells of dust and old electronics. A faded poster on the wall shows radio operating procedures.'];
    case 4: return s.generator ? ['Generator room. The generator hums steadily.', 'The generator hums steadily, powering the station.']
      : ['Generator room. The generator is silent. Fuel gauge reads empty.',
        'A large diesel generator dominates this room. The fuel gauge reads empty. A thick power cable runs from the generator through the wall. The room smells of old oil. It is dim in here.'];
    case 5: return ['Storage room. Shelves with equipment.', 'Metal shelves line the walls, stacked with dusty boxes and old equipment.'];
    case 6: return s.generator ? ['Workshop. Soldering iron ready.',
      'The workbench is brightly lit. The soldering iron is hot, ready for use. Wire cutters, solder, and various tools are neatly arranged.']
      : ['Workshop. Soldering iron is cold — no power.',
        'A sturdy workbench with a soldering iron plugged into an outlet, wire cutters, and various tools. A magnifying lamp hangs over the bench. Without power, the soldering iron is cold and useless.'];
    case 7: {
      if (s.tube) return s.office ? ["Operating room. All equipment ready. Captain's door is open.",
        "The transmitter rack gleams with the new 6146 — its getter flash a pristine silver mirror. The Captain's door stands open to the east."]
        : ['Operating room. All equipment ready.', 'The transmitter rack gleams with the new 6146 — its getter flash a pristine silver mirror.'];
      const door = s.office ? '— it stands open.' : '— it is locked.';
      const short = `Operating room. Tube dead, choke ${s.choke ? 'installed' : 'disconnected'}. Captain's door is ${s.office ? 'open' : 'locked'}.`;
      if (s.choke) return [short, 'The heart of the station. A large transmitter rack fills one wall, dominated by a 6146 power tube — its getter flash is milky white, clearly dead. The choke coil is back in its place. A straight key is bolted to the operating desk. On the wall: a master power switch and TX/RX toggle. The walls are covered in scribbled notes. On the east wall, a heavy door marked "Captain" ' + door];
      return [short, (s.items.choke === 7
        ? 'The heart of the station. A large transmitter rack fills one wall, dominated by a 6146 power tube. The tube\'s getter flash has turned milky white — it\'s clearly dead. A choke coil is disconnected from a wire going to the plate connector and obviously needs repair. A straight key is bolted to the operating desk. On the wall: a master power switch (OFF position) and a TX/RX toggle switch. The walls are covered in scribbled notes, callsigns, and doodles. On the east wall, a heavy door is marked "Captain" '.replace('OFF', s.power ? 'ON' : 'OFF')
        : 'The heart of the station. A large transmitter rack fills one wall, dominated by a 6146 power tube — its getter flash is milky white, clearly dead. The plate connector wire hangs loose where a choke coil was removed. A straight key is bolted to the operating desk. On the wall: a master power switch and TX/RX toggle. The walls are covered in scribbled notes. On the east wall, a heavy door marked "Captain" ') + door];
    }
    case 8: return !s.generator ? ['Receiver alcove. No power.', 'A small alcove with a receiver setup. A pair of old headphones hangs from a hook. The receiver is dark and silent.']
      : s.grounded ? ['Receiver alcove. Static only.', 'The receiver hums with power, but produces only static.']
      : ['Receiver alcove. A CW signal is coming in!', 'The receiver crackles to life. Through the headphones you hear a clear CW signal — someone is calling!'];
    case 9: return ['Antenna tunnel. Ground switch on the wall.',
      'A long, sloping tunnel leading upward. A ladder-wire feed line runs along the ceiling toward daylight. Halfway through, a heavy double knife switch is mounted on the wall, labeled "ANTENNA GROUND".'];
    case 10: return ['Antenna platform. Mast towers above.',
      'Daylight! You emerge onto a rocky platform high on the mountainside. A tall antenna mast rises above you, its guy wires creaking in the wind. The view across the valley is breathtaking.'];
    default: return s.safe ? ["Captain's office. Logbook on desk. Safe is open.",
      'A small office with a wooden desk and a leather chair. A framed sign reading "RC0" hangs on the wall. On the desk lies a thick logbook, its pages yellowed with age. The heavy safe in the corner stands open.']
      : ["Captain's office. Logbook on desk. Safe in the corner.",
        'A small office with a wooden desk and a leather chair. A framed sign reading "RC0" hangs on the wall. On the desk lies a thick logbook, its pages yellowed with age. A heavy safe sits in the corner, its door closed.'];
  }
}

// What else can be looked at: room -> [names, text]
const FEATURES = {
  1: [[['door', 'sign'], () => 'An old metal door hanging off one hinge, squeaking in the wind.']],
  2: [[['door', 'sign'], () => 'Faded stenciled letters above the door: "RC0".']],
  3: [[['poster', 'sign'], () => 'A faded poster with radio operating procedures.']],
  4: [[['generator'], (s) => (s.generator ? 'The generator rumbles steadily.' : 'A large diesel generator. Fuel gauge reads empty.')]],
  5: [[['shelf', 'shelves'], () => 'Metal shelves lined with dusty boxes and old equipment.']],
  6: [[['bench', 'iron'], (s) => (s.generator ? 'The soldering iron is hot and ready.' : 'The soldering iron is cold — no power.')]],
  7: [
    [['door'], (s) => (s.office ? "The Captain's door stands open. The office is to the east." : 'A heavy door marked "Captain". It is locked. There is a keyhole below the handle.')],
    [['switch'], (s) => `Master power: ${s.power ? 'ON' : 'OFF'}. Mode: ${s.tx ? 'TX' : 'RX'}.`],
    [['tube'], (s) => (s.tube ? 'The new 6146 gleams with a pristine silver getter flash.' : "The 6146's getter flash has turned milky white. The vacuum seal is broken. This tube is dead.")],
    [['wall'], null],
  ],
  8: [[['receiver', 'phones'], (s) => (!s.generator ? 'Receiver is dead. No power.' : s.grounded ? 'Only static through the phones.' : 'A clear CW signal comes through!')]],
  9: [
    [['switch'], (s) => `Antenna ground switch: ${s.grounded ? 'GROUND' : 'OPERATE'}.`],
    [['cable', 'feedline'], () => 'Ladder-wire feed line running up to the antenna platform.'],
  ],
  10: [[['antenna', 'mast'], () => 'Tall antenna mast. Guy wires creak. Looks functional.']],
  11: [
    [['desk', 'log', 'logbook'], () => 'A thick logbook lies on the desk. Use READ LOG to examine it.'],
    [['safe'], (s) => (s.safe ? 'The safe stands open.' : 'A heavy safe. The door is closed. There is a combination lock.')],
  ],
};

const HELP = 'N, S, E, W: move\nL: look around, L and a thing: examine it\nI: what you carry\nT, D and an item: take, drop\nU and an item or thing: use it. U TX, U RX: transmit, receive\n' +
  'F and an item: fix it\nR and a thing: read it\nK and a word: key it as CW\nQRS: hear the last CW slower\nNEW: start over\nWhole words work too, and so does the beginning of a name.\nEight dits delete what you keyed.';

const WORDS = { ...Object.fromEntries(Object.keys(DIRECTIONS).map((w) => [w, w])), i: 'inv', inv: 'inv', inventory: 'inv', h: 'help', help: 'help', qrs: 'qrs', pseqrs: 'qrs',
  new: 'new', y: 'yes', yes: 'yes', l: 'look', look: 'look' };
const VERBS = Object.entries({ take: 'take', t: 'take', drop: 'drop', dr: 'drop', d: 'drop', use: 'use', u: 'use', solder: 'fix', fix: 'fix', f: 'fix', read: 'read', r: 'read',
  look: 'look', l: 'look', key: 'key', k: 'key' }).sort(([a], [b]) => b.length - a.length);
const PHRASES = [['xyzzy', /^xyzzy$/], ['jn78dh', /^jn78dh$/], ['once', /^derc0qsl(<sk>|sk|k)$/], ['twice', /^dederc0rc0qslqsl(<sk>|sk|k){2}$/]];
const phraseOf = (text) => PHRASES.find(([, pattern]) => pattern.test(text))?.[0];

// A keyed command, without its spaces -> {verb, arg} or {phrase}; {} when it is none
function parse(text) {
  const phrase = phraseOf(text);
  if (phrase) return { phrase };
  if (WORDS[text]) return { verb: WORDS[text], arg: '' };
  const found = VERBS.find(([word]) => text.startsWith(word));
  if (!found) return {};
  const arg = text.slice(found[0].length);
  return found[1] === 'key' && phraseOf(arg) ? { phrase: phraseOf(arg) } : { verb: found[1], arg };
}

const joined = (text) => text.replace(/ /g, '');

const INSTANT = ['s', 'e', 'w', 'i', 'h'];
const USABLE = ['fuel', 'key', 'switch', 'tx', 'rx', 'choke', 'tube', 'manual', 'mic'];

// states: idle (the story stays), playing
class RadioCave {
  // io: wpm(), play(text, wpm) which ends in played(), stop(), changed(), save(data), or save(null) when the story is over.
  // saved: what save() was given last
  constructor(io, saved = null) {
    Object.assign(this, { io, state: 'idle', finished: false, ending: null, s: null, log: [] });
    if (saved?.s && ROOMS[saved.s.room]) Object.assign(this, { s: saved.s, log: saved.log });
    this._clear();
  }

  get begun() { return !!this.s && !this.finished; }

  start() {
    if (!this.begun) this._reset();
    this.state = 'playing';
    this._clear();
    this.io.changed();
  }

  _reset() {
    Object.assign(this, { s: newState(), log: [], clue: null, confirming: false, finished: false, ending: null });
    this._room(true);
    this._save();
  }

  restart() { this.io.stop(); this._reset(); this.state = 'playing'; this._clear(); this.io.changed(); }

  pause() {
    if (this.state !== 'playing') return;
    this.state = 'idle';
    this._clear();
    this.sounding = false;
    this.io.stop();
    this.io.changed();
  }

  _clear() { this.keyed = ''; this.keying = false; this.quiet = null; }
  _save() { this.io.save(this.finished ? null : { s: this.s, log: this.log }); }
  _say(text, kind = 'text') { this.log = [...this.log, { kind, text }].slice(-MOST_LOG); }

  get carried() { return Object.keys(ITEMS).filter((it) => this.s.items[it] === CARRIED); }
  get here() { return Object.keys(ITEMS).filter((it) => this.s.items[it] === this.s.room && (it !== 'key' || this.s.room !== 4 || this.s.generator)); }
  exit(direction) {
    const to = ROOMS[this.s.room].exits[direction];
    return to === 11 && !this.s.office ? 0 : to;
  }
  get exits() { return ['N', 'E', 'S', 'W'].filter((_, i) => this.exit(i)); }

  _room(full) {
    const names = this.here.map((it) => ITEMS[it].name);
    const list = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0];
    this._say(ROOMS[this.s.room].name, 'room');
    this._say(describe(this.s)[full ? 1 : 0] + (list ? `\n\nYou see: ${list}.` : ''));
  }

  _play(text, wpm) {
    this.clue = { text, wpm };
    this.sounding = true;
    this._say(`CW at ${wpm} wpm.${wpm > 5 ? ' Key QRS to hear it slower.' : ''}`, 'cw');
    this.io.play(text, wpm);
  }
  played() { this.sounding = false; this.keying = false; this.io.changed(); }

  // The player has begun to key; a paddle also cuts off what sounds
  element() {
    if (this.state !== 'playing') return;
    this.keying = true;
    if (this.sounding) { this.sounding = false; this.io.changed(); }
  }

  character(token) {
    this.keying = false;
    if (this.state !== 'playing') return;
    this.keyed = token === '<err>' || (this.keyed + token).endsWith('eeee') ? '' : (this.keyed + token).slice(0, 80);
    this.quiet = this.keyed ? 0 : null;
    this.io.changed();
  }
  endWord() { if (this.state === 'playing' && this.keyed && !this.keyed.endsWith(' ')) { this.keyed += ' '; this.io.changed(); } }

  get _text() { return joined(this.keyed); }

  // How long the silence must be before what was keyed counts: short for a single letter that says all, long while it means nothing yet
  get _patience() {
    const dit = 1.2 / this.io.wpm(), text = this._text;
    if (INSTANT.includes(text) || (this.confirming && text === 'y')) return 5 * dit;
    const usual = Math.max(0.4, 17.5 * dit);
    return this.confirming || this._understood(text) ? usual : Math.max(5, usual);
  }

  tick(seconds) {
    if (this.state !== 'playing' || this.quiet === null || this.keying) return;
    this.quiet += seconds;
    if (this.quiet <= this._patience) return;
    const text = this.keyed.trim();
    this._clear();
    this.command(text);
  }

  // The things an argument can mean: one, none or several
  _meant(verb, arg) {
    if (!arg) return [];
    const among = (names) => names.filter((name) => name.startsWith(arg));
    if (verb === 'take') return among(this.here);
    if (verb === 'drop') return among(this.carried);
    if (verb === 'fix') return among(['choke']);
    if (verb === 'read') return [...new Set(among(['manual', 'log', 'logbook', 'wall']).map((name) => name.slice(0, 6).replace('logboo', 'log')))];
    if (verb === 'look') {
      const items = among([...this.here, ...this.carried]);
      return items.length ? items : (FEATURES[this.s.room] || []).filter(([names]) => among(names).length);
    }
    if (verb === 'use') {
      const all = among(USABLE.filter((name) => arg.length > 1 || !['tx', 'rx'].includes(name))), mine = all.filter((name) => this.carried.includes(name));
      return all.length > 1 && mine.length ? mine : all;
    }
    return [];
  }

  _understood(text) {
    const { phrase, verb, arg } = parse(text);
    return !!phrase || (!!verb && (WORDS[text] !== undefined || this._meant(verb, arg).length === 1));
  }

  command(text) {
    this.s.steps++;
    this._say(text.toUpperCase(), 'you');
    const answer = this._do(joined(text));
    if (answer) this._say(answer);
    this._save();
    this.io.changed();
  }

  _do(text) {
    const { s } = this, { phrase, verb, arg } = parse(text);
    if (this.confirming) {
      this.confirming = false;
      if (verb !== 'yes') return 'Cancelled.';
      this._reset();
      return '';
    }
    if (phrase) return this._phrase(phrase);
    if (!verb || verb === 'yes') return 'What? Key H for help.';
    if (verb in DIRECTIONS) return this._go(DIRECTIONS[verb]);
    if (verb === 'help') return HELP;
    if (verb === 'inv') return this.carried.length ? `Carrying: ${this.carried.map((it) => ITEMS[it].name).join(' and ')}.` : "You're carrying nothing.";
    if (verb === 'new') { this.confirming = true; return 'Start over from the beginning? Key Y to confirm.'; }
    if (verb === 'qrs') {
      if (!this.clue) return 'QRS — nothing to replay yet';
      this._play(this.clue.text, Math.max(5, Math.floor(this.clue.wpm / 2)));
      return '';
    }
    if (verb === 'look' && !arg) { this._room(true); return ''; }
    if (!arg) return `${verb[0].toUpperCase()}${verb.slice(1)} what?`;
    if (verb === 'key') return 'Nothing happens.';
    const meant = this._meant(verb, arg);
    if (meant.length > 1) return 'Which one?';
    return this['_' + verb](meant[0], arg);
  }

  _go(direction) {
    const { s } = this, to = this.exit(direction);
    if (!to) return "You can't go that way.";
    s.room = to;
    this._room(!s.visited.includes(to));
    if (!s.visited.includes(to)) s.visited.push(to);
    if (to === 8 && s.generator && !s.grounded && s.qso === 0) this._play(CALLING, 30);
    return '';
  }

  _look(thing) {
    if (!thing) return "You don't see anything special.";
    if (ITEMS[thing]) return thing === 'choke' && this.s.repaired ? 'A wire-wound RF choke. Its solder joint is freshly made.' : ITEMS[thing].examine;
    return thing[1] ? thing[1](this.s) : this._wall();
  }

  _wall() {
    this._say(WALL, 'sign');
    this._play(this.s.wallLooks++ ? 'de rc0 qsl <sk>' : 'xyzzy', 16);
    return '';
  }

  _take(item, arg) {
    const { s } = this;
    if (!item) return this.carried.some((it) => it.startsWith(arg)) ? 'You already have that.' : "There's nothing like that here.";
    if (this.carried.length >= MAX_CARRIED) return 'Your hands are full. Drop something.';
    if (item === 'choke' && s.room === 7 && s.power) return this._die();
    s.items[item] = CARRIED;
    return `You take the ${ITEMS[item].name}.`;
  }

  _drop(item) {
    if (!item) return "You don't have that.";
    this.s.items[item] = this.s.room;
    return `You drop the ${ITEMS[item].name}.`;
  }

  _fix(item) {
    const { s } = this;
    if (!item) return 'Nothing to fix like that.';
    if (!this.carried.includes('choke')) return "You don't have that.";
    if (s.room !== 6) return 'Nothing happens.';
    if (!s.generator) return 'Soldering iron is cold. No power.';
    if (s.repaired) return 'The choke coil is already repaired.';
    s.repaired = true;
    return 'Choke coil resoldered.';
  }

  _read(thing) {
    if (thing === 'manual') {
      if (!this.carried.includes('manual')) return "You don't have that.";
      this._say('STATION RC0 — OPERATING PROCEDURES\n\n! Danger! High Voltage!\nCheck tubes before powering on!\n\nAlways verify all tubes are seated and functional before engaging the master power switch.', 'sign');
      this._play('danger', 12);
      return '';
    }
    if (thing === 'log') {
      if (this.s.room !== 11) return "There's nothing to read here.";
      this._say('STATION LOG\n\n19510901 23:15  IR5    LOC BK29??\n19510917 04:45  XYZZY  LOC JN78DH\n19540430 05:05  K666?  LOC CM87VK', 'sign');
      this._play('19510917', 36);
      return '';
    }
    return thing === 'wall' && this.s.room === 7 ? this._wall() : "There's nothing to read.";
  }

  _use(thing) {
    const { s } = this, has = (item) => this.carried.includes(item);
    if (!thing) return 'Nothing happens.';
    if (ITEMS[thing] && !has(thing)) return thing === 'choke' && s.choke && s.room === 7 ? 'The choke coil is already installed.' : "You don't have that.";
    switch (thing) {
      case 'fuel':
        if (s.room !== 4) return 'Nothing happens.';
        s.generator = true;
        s.items.fuel = GONE;
        return 'You pour the fuel into the tank. The generator coughs, sputters... and rumbles to life! Lights flicker on throughout the station. In the light, you notice a small brass key hanging on a nail behind the generator.';
      case 'key':
        if (s.room !== 7 && s.room !== 11) return "The key doesn't fit anything here.";
        if (s.office) return 'The door is already open.';
        s.office = true;
        return 'Click! The door swings open.';
      case 'switch':
        if (s.room === 9) {
          s.grounded = !s.grounded;
          return s.grounded ? 'Switch → GROUND.' : 'Switch → OPERATE. Antenna live.';
        }
        if (s.room !== 7) return "There's no switch here.";
        s.power = !s.power;
        return !s.power ? 'You flip the master power switch OFF. The transmitter goes silent.'
          : s.tube && s.choke ? 'You flip the master power switch ON. The transmitter hums to life. Meters flicker. The station is operational!'
          : 'You flip the master power switch ON. Nothing much happens — the transmitter section seems dead.';
      case 'tx':
        if (s.room !== 7) return 'Nothing happens.';
        if (!s.power) return 'Master power is off.';
        if (s.grounded && s.tube) {
          Object.assign(s, { tube: false, choke: false, repaired: false });
          s.items.choke = 7;
          return "A loud POP from the transmitter and a puff of smoke! The 6146 now looks milky white — the tube is dead. The choke's solder joint has cracked open. There are no spare tubes left. The station cannot be revived.\n\nStation dead. Key NEW to restart.";
        }
        s.tx = true;
        return s.tube && !s.grounded && s.qso === 0 ? 'Switched to TX mode.\n\nThe frequency is clear. You can key your message now.' : 'Switched to TX mode.';
      case 'rx':
        if (s.room !== 7) return 'Nothing happens.';
        s.tx = false;
        this._say('Switched to RX mode.');
        if (s.power && s.tube && !s.grounded) this._play(s.qso ? TWICE : CALLING, 30);
        return '';
      case 'choke':
        if (s.room === 6) return this._fix('choke');
        if (s.room !== 7) return 'Nothing happens.';
        if (s.power) return this._die();
        if (!s.repaired) return 'Joint still cracked. Fix it first.';
        s.choke = true;
        s.items.choke = GONE;
        return 'Choke coil reattached.';
      case 'tube':
        if (s.room === 6) return 'Install the tube in Operating Room.';
        if (s.room !== 7) return 'Nothing happens.';
        if (s.power) return this._die();
        if (!s.choke) return "Choke isn't installed yet.";
        s.tube = true;
        s.items.tube = GONE;
        return '6146 installed. Transmitter ready!';
      case 'manual': return 'Use READ MANUAL to read it.';
      default: return 'Connector incompatible. CW-only.';
    }
  }

  // Words keyed at something that listens
  _phrase(phrase) {
    const { s } = this;
    if (phrase === 'xyzzy') {
      if (s.room === 11) return "You're already inside.";
      if (s.room !== 7 || s.office) return 'Nothing happens.';
      s.office = true;
      return "You key X-Y-Z-Z-Y on the straight key. From the east, you hear a click — the Captain's Office door swings open!";
    }
    if (phrase === 'jn78dh') {
      if (s.room !== 11) return 'Nothing happens.';
      if (s.safe) return 'The safe is already open.';
      s.safe = true;
      s.items.tube = 11;
      return "You key J-N-7-8-D-H. The safe's lock whirs and clicks. The heavy door swings open. Inside: a pristine 6146 tube wrapped in oilcloth.";
    }
    if (s.room !== 7) return "You're not at the transmitter.";
    if (!s.power) return 'Master power is off.';
    if (!s.tx) return 'Not in TX mode.';
    if (!s.tube) return 'The tube is dead.';
    if (s.grounded) return 'Antenna is grounded.';
    if (phrase === 'twice') {
      if (!s.qso) return 'You key the message. No response.';
      this._end('won', `After 50 years of silence, station RC0 has returned to the air. Your message has been received.\n\n73 de IR7\n\nSteps taken: ${s.steps}`);
      this.io.play('r r tu 73 <sk> <sk> <sk>', 16);
      return '';
    }
    this._say(s.qso ? 'IR7 patiently repeats: RC0 DE IR7 PSE QSZ\n\n(Hint: QSZ means send each word twice.)'
      : 'You key: DE RC0 QSL <SK>\n\nA pause... then the receiver comes alive!\n\nIR7 responds: RC0 DE IR7 PSE QSZ');
    s.qso = 1;
    this._play(TWICE, 30);
    return '';
  }

  _die() {
    this._end('dead', 'A blinding arc of high voltage leaps through your hand. Everything goes dark.\n\nYou suffered a painful death by high voltage.\n\nIR7 continues to call... waiting.');
    return '';
  }

  _end(ending, text) {
    this._say(text, ending);
    Object.assign(this, { state: 'idle', finished: true, ending, sounding: false });
  }
}

return { RadioCave, ROOMS, ITEMS, FEATURES, describe, newState, parse, MAX_CARRIED };
}));
