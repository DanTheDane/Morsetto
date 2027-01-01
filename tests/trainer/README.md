# Trainer engine tests

Tests of the M32 Trainer's engine (`lib/m32_trainer_engine.js`) and its texts (`lib/m32_trainer_corpus.json`),
which the web app uses. They need Node 18 or newer:

```
node --test tests/trainer/*.test.js
```

(Pass the files, not the folder: `node --test <folder>` treats a folder as a script.)

| File | What it covers |
|---|---|
| `engine.test.js` | `m32_trainer_engine.js`: tokenizer (prosigns, also `[sk]` `\sk`, `<ar>`=`+`), the scorer's word and character alignment, the Leitner rules (promotion window, miss drop, what moves no box), replay of the log in time order, confusions, lesson-advance offer, draw weights and group size, the retry after a miss, the session's play/answer/feedback states (paddle stop, help, lost link, pause), export/import merge, keystroke pruning; M4: the Practice Set reply, Farnsworth spacing, a set without a newest character, LICW at 44 characters, characters without a Morse code; M4b: the Call signs and Prefixes kinds, their retries and their separate tally |
| `phrases.test.js` | M3b: the corpus layer (strict filter per length, tier counts, template filling: name, town, weather, summit and park of one country, the sender's when the line has a call, each slot filled once), words and phrases from the scheduler, pinned tiers, recent items, retries, your own lines, the ladder offer |
| `keyed.test.js` | M3c: reading the echo (upper case, a prosign cut in two, word spaces), corrections, what ends an answer, Strict and Lenient, keyed attempts apart from the mastery model |
| `callsign.test.js` | `randomCall()` and `randomPrefix()`, the ports of the firmware's `getRandomCall()` and `getRandomPrefix()` (all regions, VK/ZL included): the same calls and prefixes as the firmware's own code for the same random numbers (fixture from the firmware's `Software/tests/callsign_gen/` on `master`), call-area digits by the table's weights, and with a lesson filter only learned characters; `prefixEntryOf()` and `placeOf()` find the firmware's prefix entry, country and CQ zone for each of those calls (`fixtures/call_places.json`, from the same program) |

The engine tests were checked by breaking the engine on purpose, with 20 breaks (the Leitner thresholds, what moves a
box, log order, draw weights, the retry gap, word-cost normalisation, the stale-play guard, the
unscored replay, import merge, prosign handling): each makes at least one test fail.
