# Morserino-32 for the Mac

The M32 Pocket firmware built as a Mac app: the trainers and games, without a Morserino. It compiles the same
source files as the device (`Software/src/Version 6 and newer/`), so firmware updates come along by rebuilding.

## Build and start

Needs the Xcode command line tools and [Homebrew](https://brew.sh):

```sh
brew install cmake sdl2 pkgconf
cd Software/macOS
cmake -B build && cmake --build build -j 8
open build/Morserino-32.app
```

The first run downloads three libraries (LovyanGFX, ArduinoJson, DisplayWrapper). The app uses Homebrew's SDL2, so
it runs on this Mac only; to use it elsewhere, build it there.

## Controls

| Key | On the Morserino |
|---|---|
| `[` (å on a Danish keyboard) or left Ctrl | left paddle, dits |
| `]` (¨ on a Danish keyboard) or right Ctrl | right paddle, dahs |
| Arrow keys or mouse wheel | turn the encoder |
| Return | encoder button (click, double click, hold) |
| Esc | hold the encoder button: back to the menu |
| Backspace | FN button |

Keys are recognised by position, whatever the keyboard layout. USB paddle adapters that act as a keyboard and type
`[` and `]`, or Ctrl, work as they are. To use other keys as paddles, edit `keys.txt` (see *Your data*) and restart
the app; the file explains itself.

- **Settings:** double click Return. **Speed or volume:** arrow keys; Backspace switches between the two.
- **Dits and dahs swapped?** Change the setting *Paddle Polar.*
- The [user manual](../../Documentation/User%20Manual/) applies, for the M32 Pocket.
- Some games are played upright; the window turns by itself.

## What is different from the device

- Not in the menu: LoRa, WiFi and iCW transceivers, CW Decoder, WiFi functions. *Transceiver* holds only the QSO Bot.
- The games still offer *Multiplayer*, but there is no radio, so no other player will ever show up.
- *Go To Sleep* quits. There is no switch-off after inactivity; the *Time Out* setting does nothing, and neither do
  the settings for Bluetooth, WiFi, serial output and external transmitters.
- A changed speed is saved when you quit.

## Your data

`~/Library/Application Support/Morserino-32/`

- `settings.dat`: settings, snapshots and high scores. Delete it to start from scratch.
- `keys.txt`: the keys for dits and dahs. Delete it to get the original ones back.
- `player.txt`: the text for *File Player*. Replace it with your own.
- `stats.jsonl`: the practice log, if you have switched it on.

## How it works

| | |
|---|---|
| `src/` | the host: window, keys, sound, storage, clock. The firmware runs in a thread of its own |
| `shim/` | stand-ins for the ESP32 headers the firmware includes. The radio ones do nothing |
| `arduino/` | `String`, `Print`, `Stream`, `IPAddress` from the ESP32 Arduino core 2.0.17, unchanged (LGPL 2.1) |
| `ino2cpp.py` | turns `m32_v6.ino` into C++, as the Arduino build does |
| `CMakeLists.txt` | the feature flags, and one patch to LovyanGFX |

The firmware itself knows about this build only through `CONFIG_DESKTOP` (hidden menu entries, no time-out, no battery
display). Sound uses the firmware's own oscillator and envelope from `Software/src/vendor/cw-i2s-sidetone`.

If a firmware update no longer compiles here, it usually uses an ESP32 function that `shim/` lacks: add it there.

## Tests

```sh
ctest --test-dir build --output-on-failure
```

Runs the app without window or sound, presses keys by script and checks the tones. The same switches help when
debugging: `M32_SCRIPT` (see `src/input.cpp`), `M32_TONES=1` (log every tone), `M32_MUTE=1`, `M32_DATA=<folder>` (other
data folder) and `SDL_VIDEODRIVER=dummy` (no window).
