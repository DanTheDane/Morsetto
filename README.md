# Morserino in the browser

The Morserino's trainers with a desktop layout, without a Morserino. Everything runs in the browser.

```sh
python3 serve.py
```

This opens <http://127.0.0.1:8472/> in Chrome; Ctrl+C stops it. Use Chrome or Brave: Firefox delays the sound of the
paddles noticeably. Bluetooth headphones do so in any browser.

Paddles: a USB adapter that acts as a keyboard. The default keys are `[` and `]` (å and ¨ on a Danish keyboard); choose
others under *Paddle*. Settings and results are kept in the browser, for this address only;
*Progress* exports and imports the results.

## Files

| | |
|---|---|
| `keyer.js` | keyer, sidetone and player; runs in the browser's audio thread, one step per sample |
| `morse.js` | the code, the Koch sequences, text to notes |
| `practice.js` | the practice runs: Echo trainer and Learn a character, and Listening |
| `content.js`, `abbreviations.js` | what comes next: characters, words, call signs, sentences, your own text |
| `qsobot.js` | the QSO partner: what it sends, what it understands, whose turn it is |
| `invaders.js`, `pileup.js`, `morsel.js`, `grid.js`, `chain.js`, `radiocave.js` | the rules of the games Morse Invaders, Fight the Pileup, Morsel, Trailblazer and Fox Hunt, Memory Chain, and Radio Cave |
| `guide.js` | how each mode and game works, shown under it |
| `games.js` | how the games look, and their best scores |
| `stats.js`, `progress.js` | the numbers and the charts of the Progress page |
| `app.js`, `index.html`, `style.css` | the page |
| `keyer-test.html` | measures the delay from key press to sound |

Word list, call signs, scoring, choice of weak characters and storage come from the M32 Trainer's engine, in `lib/`.

The keyer follows `doPaddleIambic()` in `m32_v6.ino`, the Echo Trainer `echoTrainerEval()`.
Differences: weak characters always come up more often; an answer as long as the prompt counts after 2.5 dits instead of 8;
three prompts in a row without an answer pause the run.

The QSO partner follows `MorseQsoBot.cpp` and `MorseQsoBotMatch.h`. Differences: `73` ends an over only after a second's pause,
so that a sign-off is not cut short; `qrs` or `qrq` alone repeats the last over at the new speed; `name?`, `nr?` and the like ask
for one item (also exchange, rig, antenna, weather, age), and `rpt qth` gives the town in a Standard QSO; `k` also ends an over without a report; station details get the normal
time to answer; in a contest the other station also calls CQ after 5 seconds; it follows your speed setting during a contact;
a word ends after 6 dits instead of 7.

Morse Invaders follows `MorseGame.cpp`, in six lanes as the manual describes. Differences: weak characters come up more often;
its sounds play beside the keying instead of waiting for it; the points needed for an extra life start again with each game;
it can begin at level 20 at most; the end screen shows which characters landed.

Fight the Pileup follows `MorsePileup.cpp`, played alone. Differences: calls have three characters on Easy and four on Normal; a right answer counts after a short pause instead of 1.2 seconds;
mistakes and lost callers make no sound, which would disturb the keying; eight dits delete what you keyed; a wrong answer does not show the right one; you see how long each waiting caller stays;
it keeps the best five scores; the end screen lists the calls that gave up. A wrong answer costs the streak but no points, as in the
firmware (the manual says 50).

Morsel follows `MorseMorsel.cpp`, played alone, with its word lists and numbers. Differences: the characters are those of your lesson or
your own set; a word's clock stops while the game is paused and does not count the time its result is shown; there is an Easy difficulty, the default, whose clue
begins at 40 wpm and slows to 15 (Normal is the device's 48 to 18); R plays the clue again at any time, and it plays again by itself after
5 quiet seconds instead of 12; a skipped word is shown; the clue lies slightly below your own pitch; there is no return to the lobby
after a minute of nothing; a game ended early is not scored; the end screen lists the words with their code.

Trailblazer follows `MorseTrailblazer.cpp` and the maze of `MorseGridEngine.cpp`, played alone, scored in characters a minute as
`MorseGridScore.cpp` does. Differences: the characters are those of your lesson or your own set, from the first lesson on (the device
needs lesson 6); a wrong character is also shown, not only heard; the clock stops while the game is paused; a game ended early is not scored.

Fox Hunt follows `MorseFoxHunt.cpp` on the same maze, with the same differences; besides, the character plays again 5.5 seconds after
it or your last keying ended, not after it began, and the direction keys show their code.

Memory Chain follows `MorseMemoryChain.cpp`, with its two modes, two prompts and two tables of seven best scores, ranked as the firmware ranks them.
Differences: the characters are those of your lesson or your own set; keying cuts off a sounded character and counts, where the device
plays it to the end and drops what was keyed meanwhile; a character cut off by pausing plays again when you continue; call signs follow
the Calls Region setting, with common prefixes only; a game ended early is not scored; the end screen shows the chain and the rest of the call.

Radio Cave follows `MorseRadioCave.cpp`, with its texts. Differences: the story stays on the page as a log; gaps between words do not matter
(`ta ke fuel` works); a command that is not complete yet gets 5 seconds instead of 17.5 dits; `s`, `e`, `w`, `i` and `h` wait 5 dits, so that
`solder` and `help` can be keyed; keying ends a CW clue; the operating room no longer calls the choke disconnected once it is installed.

Neither the QSO partner nor the games count towards *Progress*.

## Tests

```sh
node --test tests/web/ tests/trainer/*.test.js
```

Many tests compare the app's numbers and texts with the firmware. The firmware files they read are kept in
`tests/reference/`, copied unchanged from the `master` branch; the rest of the firmware is not on this branch.

## Where it comes from

A port of the [Morserino-32](https://github.com/oe1wkl/Morserino-32) firmware by Willi Kraml, OE1WKL, and its contributors,
under the GNU General Public License v3 (`LICENSE`), as is this app.

The texts in `lib/m32_trainer_corpus.json`:
- the words of the firmware's `english_words.h`, in the frequency order of
  [hermitdave/FrequencyWords](https://github.com/hermitdave/FrequencyWords) (CC BY-SA 4.0), adapted;
- phrases by Tommy, OZ1THC, contributed to the Morserino in 2019, and a list by Willi Kraml;
- QSO fragments cut from `RealQSOs.TXT` by Bill, G0ELZ, and Gordon, G3DVW (SK), used with Bill's permission;
- QSO lines and their names, towns, weather, summits and parks, written for the Morserino.
