// How each mode and game works, shown under it. A string is a paragraph, an array a list; `x` is a key to press
'use strict';

const GUIDE = {
  learn: [
    'Learn the newest character of your Koch lesson. It is played again and again, with its code shown.',
    'Key it back on the paddle if you like; here keying is a help, not a test.',
    ['Start or pause with `Enter`, hear it again with `R`, change the speed with `↑` and `↓`.',
      'Click a character below to learn it instead. It also becomes your lesson in the Echo trainer, which is that character and all those before it.',
      'When you know it, practise it in the Echo trainer.'],
  ],
  echo: [
    'Something is played, or shown, as you choose under Prompt. Key it back on the paddle. A short pause after your last character sends the answer.',
    ['Right: the next one comes. Wrong: it is asked again, as often as “After a miss, ask again” says, and then shown.',
      'If you do not begin to key within the “Time to start answering”, it counts as missed. After three with no keying at all, it pauses.',
      '`R` plays it again before you answer. `↑` and `↓` change the speed.',
      'The colours of the characters below go from new to solid. Weak characters come up more often.',
      'When you know the lesson well, a button offers the next character.',
      'Every first answer counts in Progress.'],
  ],
  listen: [
    'Characters, words, calls or sentences are played one after the other. Copy them in your head, on paper, or by typing.',
    ['Under “After each one”, choose to go on by itself, to mark yourself, or to type what you heard. Typed answers are checked and count in Progress.',
      'Going on by itself: “Show the text” decides when you see what was sent: while it sounds, after it, or only when you pause.',
      'Marking yourself: the text is shown after the delay you set. Then press `H` for a hit or `M` for a miss. A miss is played once more. Your hits count on the page, not in Progress.',
      '`Esc` pauses; `↑` and `↓` change the speed. This mode keeps playing when the window is in the background.'],
  ],
  qso: [
    'Make a contact with a station that answers what you key. Nothing goes on the air.',
    ['Start, then call CQ, for example `cq cq de` your call `k`. If you do not call within about 5 seconds, the other station calls CQ and you answer it.',
      'Then key your overs as in a real contact; a short pause ends each one. What the other station sends appears as the contact goes on.',
      '“Suggest what to send” shows an example for your turn. Eight dits mark a mistake; key the word again.',
      'Set your call sign and name under Your station. Kind and The other operator set the contact and how patient the operator is.',
      'It keeps going when the window is in the background.'],
  ],
  keyer: [
    'Key freely. What you key is decoded and shown, so you can see whether your characters and gaps come out right.',
    ['Clear empties it. `↑` and `↓` change the speed.'],
  ],
  progress: [
    'Your answers from the Echo trainer, and from Listening when you type what you heard.',
    ['The charts show how often you were right, how quickly you answered, and at what speed, over the period you choose.',
      'The table lists your characters weakest first, with what you mistook them for. The button beside it practises the weakest ones in the Echo trainer.',
      'Results stay in this browser. Export them now and then, to keep them or to take them to another computer.'],
  ],
  games: [
    'Choose a game above. `Enter` starts and pauses; `Esc` or leaving the window pauses. The speed setting is your own keying speed.',
  ],
  invaders: [
    'Characters from your lesson fall in six lanes. Key one to destroy it before it lands.',
    ['Keying a character destroys the lowest one that matches.',
      'Each hit earns your speed in points, double in the red zone at the bottom, and 1.5, 2 or 3 times as much after 5, 10 or 20 hits in a row.',
      'A character that lands costs a life. You have 3, and get another every 1000 points, up to 5. A wrong character ends the run of hits.',
      'Every 10 hits bring a new level: faster, with more characters at once. Begin at a higher level in the settings.',
      'Choose the characters below before you start.'],
  ],
  pileup: [
    'Stations call you. Key each call sign back before the station gives up.',
    ['First key the four characters shown, to get into the pileup.',
      'The station whose turn it is plays its call, a few times, and then the call is shown. Key it back; a short pause sends it.',
      'Right: 100 points and 10 more for each in a row. Then it is your turn: key the call shown for 50 more, while the others wait.',
      'The bars show how long each station will wait. One that gives up costs 25 points, and every few that give up cost a life (Drops left).',
      'Eight dits clear what you keyed.',
      'Difficulty: Easy has three-character calls, Normal four, the others any length, with less patience and more callers.'],
  ],
  morsel: [
    'A word is played fast, with one of its letters shown in its box. Key the whole word, the shown letter too. A short pause sends it once every letter is there.',
    ['Green letters are right, red ones wrong. After a miss the word is played 5 wpm slower.',
      'Easy starts at 40 wpm and slows to 15; Normal, as on the device, 48 to 18.',
      '`R` plays the word again; it also plays again by itself after 5 quiet seconds. `S` skips it. Eight dits delete the last letter.',
      'Ten words make a game. Each guess adds 5 seconds and a skip 60. The least time wins.',
      'The words use only the characters of your lesson, chosen below. Word length is in the settings.'],
  ],
  trail: [
    'A hidden path leads through a field of characters, from the arrow on the left to the one on the right. Key the highlighted character to step into it.',
    ['Only the trail behind you is drawn; the next step lights up when you arrive.',
      'A wrong character costs 5 seconds. The score is characters a minute, penalties included.',
      'The characters are those of your lesson, chosen below.'],
  ],
  fox: [
    'The same hidden path as in Trailblazer, but the next character is only played, not shown. Find it among the cells beside you, and key the direction it lies in.',
    ['The four keys under the field show the letter for each direction: N, E, S and W once you have learned them. A yellow one stands in for a compass letter you have not learned yet.',
      'Keying cuts the character off. `R` plays it again; it also plays again by itself after a few quiet seconds.',
      'A wrong direction, or a letter that is no direction, costs 5 seconds. The score is characters a minute, penalties included.',
      'The characters are those of your lesson, chosen below.'],
  ],
  chain: [
    'Each round one new character joins the chain, shown big or played, as you choose under New character. Then key the whole chain from its first character, from memory.',
    ['The boxes are your place in the chain: the yellow one is next, green ones are done. They stay empty, so the chain lives only in your head.',
      'There is no sound for right or wrong; the boxes are the only answer. The new character is played once, at your speed and at the pitch of the Echo trainer. Keying cuts it off.',
      'Characters: random characters of your lesson, chosen below, without prosigns. One mistake a round is forgiven: its box turns red and shows the right one, and you go on. A second mistake ends the game. The score is the longest chain you finished.',
      'Call signs: one call appears a character at a time, from all characters. When it is complete, a new one begins. No mistake is forgiven. The score is the calls completed, then the characters of the last one.',
      'At the end the whole chain is shown, in call signs with the rest of the call. Each mode has its own best scores.'],
  ],
  cave: [
    'A text adventure in an abandoned radio station. Explore, repair the station, and answer a call that has gone unheard for 50 years. You key every command.',
    ['`N`, `E`, `S` and `W` move you. The commands and their codes are listed beside the story; the start of a name is enough, so `T F` takes the fuel.',
      'Gaps between words do not matter. An unfinished command waits 5 seconds. Eight dits delete what you keyed.',
      'Some clues come only in Morse. Key `QRS` to hear the last one slower, again for slower still. Keying cuts a clue off.',
      '`H` gives help. The story is saved after every command; Start over begins again.'],
  ],
};

// The guide of the current mode, or of the current game
function renderGuide() {
  const { view } = settings, game = view === 'games' ? settings.game : null;
  const blocks = game ? [...GUIDE[game] || [], ...GUIDE.games] : GUIDE[view] || [];
  const inline = (text) => text.split(/`([^`]+)`/).map((part, i) => (i % 2 ? element('kbd', '', part) : part));
  $('guide').hidden = !blocks.length;
  $('guide').querySelector('summary').textContent = game ? `How to play ${GAMES[game].name}` : 'How it works';
  $('guideText').replaceChildren(...blocks.map((b) => (Array.isArray(b) ? element('ul', '', ...b.map((li) => element('li', '', ...inline(li)))) : element('p', '', ...inline(b)))));
}
