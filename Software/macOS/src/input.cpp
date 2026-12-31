// Keyboard and mouse wheel as the Pocket's paddles, two buttons and encoder.
//
// Keys are read by position, not by the letter printed on them, so the keyboard layout (and a dead key such
// as the Danish ¨) does not matter. A paddle adapter that types [ and ] - å and ¨ on a Danish layout - works.
#include <SDL.h>
#include <Arduino.h>
#include <ESP32Encoder.h>

#include <chrono>
#include <thread>
#include <vector>

#include "host.h"

extern ESP32Encoder rotaryEncoder;       // m32_v6.ino

static const uint32_t PADDLE_US = 8000;       // a contact stays closed at least this long, so that the firmware
static const uint32_t BUTTON_US = 30000;      // sees even the shortest tap; its buttons are debounced for 11 ms
static const uint32_t LONG_PRESS_US = 500000; // Esc: a long press starts at 350 ms

// One contact on the device; several keys can close it
struct Contact {
  std::atomic<int> held{0};
  std::atomic<uint64_t> closedUntil{0};
  bool closed() const { return held > 0 || hostClockUs() < closedUntil; }
};
static Contact leftPaddle, rightPaddle, mainButton, fnButton;

static const struct { SDL_Scancode key; Contact *contact; uint32_t minUs; bool hold; } KEYS[] = {
  {SDL_SCANCODE_LEFTBRACKET,  &leftPaddle,  PADDLE_US,  true},
  {SDL_SCANCODE_RIGHTBRACKET, &rightPaddle, PADDLE_US,  true},
  {SDL_SCANCODE_LCTRL,        &leftPaddle,  PADDLE_US,  true},
  {SDL_SCANCODE_RCTRL,        &rightPaddle, PADDLE_US,  true},
  {SDL_SCANCODE_RETURN,       &mainButton,  BUTTON_US,      true},
  {SDL_SCANCODE_ESCAPE,       &mainButton,  LONG_PRESS_US, false},
  {SDL_SCANCODE_BACKSPACE,    &fnButton,    BUTTON_US,      true},
};
static bool isDown[sizeof KEYS / sizeof KEYS[0]];    // main thread only

static void turnEncoder(int steps) { rotaryEncoder.count += 2 * steps; }     // two counts are one click

static void keyEvent(const SDL_KeyboardEvent &e) {
  const bool down = e.type == SDL_KEYDOWN;
  if (down && (e.keysym.mod & KMOD_GUI))             // Cmd-Q and the like
    return;
  switch (e.keysym.scancode) {                       // held arrow keys repeat
    case SDL_SCANCODE_UP:   case SDL_SCANCODE_RIGHT: if (down) turnEncoder(1);  return;
    case SDL_SCANCODE_DOWN: case SDL_SCANCODE_LEFT:  if (down) turnEncoder(-1); return;
    default: break;
  }
  for (size_t i = 0; i < sizeof KEYS / sizeof KEYS[0]; i++) {
    if (KEYS[i].key != e.keysym.scancode || isDown[i] == down)     // the second test drops key repeat
      continue;
    isDown[i] = down;
    if (down)
      KEYS[i].contact->closedUntil = hostClockUs() + KEYS[i].minUs;
    if (KEYS[i].hold)
      KEYS[i].contact->held += down ? 1 : -1;
  }
}

// Sees every event first. Key events stop here: the panel has shortcuts of its own on L, R and 1-6.
static int SDLCALL eventFilter(void *, SDL_Event *e) {
  switch (e->type) {
    case SDL_KEYDOWN:
    case SDL_KEYUP:
      keyEvent(e->key);
      return 0;
    case SDL_MOUSEWHEEL:
      if (e->wheel.y)
        turnEncoder(e->wheel.y > 0 ? 1 : -1);
      return 0;
  }
  return 1;
}

void inputBegin() { SDL_SetEventFilter(eventFilter, nullptr); }

int digitalRead(int pin) {
  // The firmware asks for its keys in tight loops. A short nap here keeps the Mac cool and costs no accuracy.
  static uint32_t lastNap = 0;
  if (micros() - lastNap > 30) {
    std::this_thread::sleep_for(std::chrono::microseconds(150));
    lastNap = micros();
  }
  hostPoll();
  switch (pin) {                                     // closed contacts read LOW
    case PIN_PADDLE_LEFT:  return !leftPaddle.closed();
    case PIN_PADDLE_RIGHT: return !rightPaddle.closed();
    case PIN_ROT_BTN:      return !mainButton.closed();
    case 0:                return !fnButton.closed();
  }
  return HIGH;
}

///////////////////////////// scripted input for the tests
// M32_SCRIPT="<ms>:<what>[:<hold ms>] ..." with what = l, r (paddles), b (main button), f (FN), u, d (encoder),
// s (snapshot), q (quit). Goes through SDL's event queue, so the tests cover the real key handling.

void scriptPoll() {
  struct Step { uint32_t at; SDL_Scancode key; char what; bool down; };
  static std::vector<Step> steps;
  static size_t next = 0;
  static bool parsed = false;
  if (!parsed) {
    parsed = true;
    const char *s = getenv("M32_SCRIPT");
    unsigned at, hold;
    char what;
    int n;
    while (s && sscanf(s, " %u:%c%n", &at, &what, &n) == 2) {
      s += n;
      hold = 80;
      if (sscanf(s, ":%u%n", &hold, &n) == 1)
        s += n;
      const SDL_Scancode key = what == 'l' ? SDL_SCANCODE_LEFTBRACKET : what == 'r' ? SDL_SCANCODE_RIGHTBRACKET
                             : what == 'b' ? SDL_SCANCODE_RETURN      : what == 'f' ? SDL_SCANCODE_BACKSPACE
                             : what == 'e' ? SDL_SCANCODE_ESCAPE      : what == 'u' ? SDL_SCANCODE_UP
                             : what == 'd' ? SDL_SCANCODE_DOWN        : SDL_SCANCODE_UNKNOWN;
      steps.push_back({at, key, what, true});
      if (key != SDL_SCANCODE_UNKNOWN)
        steps.push_back({at + hold, key, what, false});
    }
    std::stable_sort(steps.begin(), steps.end(), [](const Step &a, const Step &b) { return a.at < b.at; });
  }
  while (next < steps.size() && steps[next].at <= millis()) {
    const Step step = steps[next++];
    if (step.what == 's')
      displaySnapshot();
    else if (step.what == 'q')
      quitRequested = true;
    else {
      SDL_Event e{};
      e.type = step.down ? SDL_KEYDOWN : SDL_KEYUP;
      e.key.keysym.scancode = step.key;
      SDL_PushEvent(&e);
    }
  }
}
