/*
 * morse.js -- the Morse code, the Koch sequences, and text as notes for the player in keyer.js.
 * Prosigns are written "<sk>", as everywhere in the trainer engine (Utilities/m32_trainer_engine.js).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.M32Morse = factory();
}(typeof self !== 'undefined' ? self : this, function () {
'use strict';

const CODES = Object.fromEntries((
  'a .- b -... c -.-. d -.. e . f ..-. g --. h .... i .. j .--- k -.- l .-.. m -- n -. o --- p .--. q --.- r .-. ' +
  's ... t - u ..- v ...- w .-- x -..- y -.-- z --.. å .--.- æ .-.- ø ---. ' +
  '1 .---- 2 ..--- 3 ...-- 4 ....- 5 ..... 6 -.... 7 --... 8 ---.. 9 ----. 0 ----- ' +
  '. .-.-.- , --..-- : ---... - -....- / -..-. = -...- ? ..--.. @ .--.-. + .-.-. ' +
  '<as> .-... <ka> -.-.- <kn> -.--. <sk> ...-.- <ve> ...-. <bk> -...-.- <err> ........'
).match(/\S+ \S+/g).map((s) => s.split(' ')));
const TOKENS = Object.fromEntries(Object.entries(CODES).map(([token, code]) => [code, token]));

// Koch::..KochChars in MorsePreferences.h, where the prosigns are single capitals (checked by the tests)
const KOCH = {
  m32: { name: 'Morserino (default)', chars: 'mkrsuaptlowi.njef0yv,g5/q9zh38b?427c1d6x-=K+SNAEB@:' },
  lcwo: { name: 'LCWO', chars: 'kmuresnaptlwi.jz=foy,vg5/q92h38b?47c1d60x-K+ASNEB@:' },
  cwa: { name: 'CW Academy', chars: 'teanois14rhdl25ucmw36?fy,pgq79/bv+kj80=xzBK.-ASNE@:' },
};
const PROSIGNS = { S: '<as>', A: '<ka>', N: '<kn>', K: '<sk>', E: '<ve>', B: '<bk>' };
const kochChars = (sequence) => [...KOCH[sequence].chars].map((c) => PROSIGNS[c] || c);

// Tokens -> [[Hz, seconds, mark], ...] for the player; ' ' is a word gap. The gap after a character carries as its mark
// how many tokens have sounded. charGap, wordGap: silence in dits (normally 3 and 7)
function notes(tokens, { wpm, hz, charGap = 3, wordGap = 7 }) {
  const dit = 1.2 / wpm, out = [];
  tokens.forEach((token, i) => {
    if (token === ' ') { out.push([0, Math.max(wordGap, charGap + 4) * dit, i]); return; }
    if (i && tokens[i - 1] !== ' ') out.push([0, charGap * dit, i]);
    [...CODES[token]].forEach((element, j) => {
      if (j) out.push([0, dit]);
      out.push([hz, element === '.' ? dit : 3 * dit]);
    });
  });
  return out;
}

return { CODES, TOKENS, KOCH, kochChars, notes };
}));
