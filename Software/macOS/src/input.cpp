// Keyboard and mouse wheel as the Pocket's paddles, two buttons and encoder.
//
// Keys are read by position, not by the letter printed on them, so the keyboard layout (and a dead key such
// as the Danish ¨) does not matter. A paddle adapter that types [ and ] - å and ¨ on a Danish layout - works.
// keys.txt in the data folder chooses other keys for the paddles.
#include <SDL.h>
#include <Arduino.h>
#include <ESP32Encoder.h>

#include <chrono>
#include <fstream>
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

struct Key { SDL_Scancode code; Contact *contact; uint32_t minUs; bool hold; bool isDown; };
static std::vector<Key> keys = {                     // main thread only; readKeysFile() adds the paddles
  {SDL_SCANCODE_RETURN,    &mainButton, BUTTON_US,     true,  false},
  {SDL_SCANCODE_ESCAPE,    &mainButton, LONG_PRESS_US, false, false},
  {SDL_SCANCODE_BACKSPACE, &fnButton,   BUTTON_US,     true,  false},
};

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
  for (Key &key : keys) {
    if (key.code != e.keysym.scancode || key.isDown == down)       // the second test drops key repeat
      continue;
    key.isDown = down;
    if (down)
      key.contact->closedUntil = hostClockUs() + key.minUs;
    if (key.hold)
      key.contact->held += down ? 1 : -1;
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

///////////////////////////// keys.txt

static const char KEYS_FILE[] =
  "# The keys that work as paddles. Quit and reopen Morserino-32 after a change.\n"
  "#\n"
  "# Write the character on the key (z, 1, å, ¨) or its name: Space, Tab, Left Shift, Right Shift, Left Ctrl,\n"
  "# Right Ctrl, Left Alt, Right Alt, F1, Keypad 1, Comma. Separate several keys with commas.\n"
  "# Not possible: arrow keys, Return, Esc, Backspace, Cmd and Caps Lock.\n"
  "# [ and ] are the keys å and ¨ on a Danish keyboard.\n"
  "# Delete this file to get the original keys back.\n"
  "\n"
  "dits = [, Left Ctrl\n"
  "dahs = ], Right Ctrl\n";

static std::string trimmed(const std::string &s) {
  const size_t first = s.find_first_not_of(" \t\r");
  return first == std::string::npos ? "" : s.substr(first, s.find_last_not_of(" \t\r") - first + 1);
}

static SDL_Scancode keyNamed(const std::string &name) {
  if (SDL_strcasecmp(name.c_str(), "Comma") == 0)
    return SDL_SCANCODE_COMMA;
  // A single character: the key that types it on the current keyboard layout
  const unsigned char c0 = name[0], c1 = name.size() == 2 ? name[1] : 0;
  SDL_Keycode character = 0;
  if (name.size() == 1)
    character = tolower(c0);
  else if (name.size() == 2 && (c0 & 0xE0) == 0xC0) {              // two bytes of UTF-8: å, ¨, ø ...
    character = (c0 & 0x1F) << 6 | (c1 & 0x3F);
    if (character >= 0xC0 && character <= 0xDE && character != 0xD7)
      character += 0x20;                                           // Å -> å
  }
  if (character)
    for (int code = SDL_SCANCODE_A; code < SDL_SCANCODE_KP_DIVIDE; code++)
      if (SDL_GetKeyFromScancode((SDL_Scancode)code) == character)
        return (SDL_Scancode)code;
  if (character == 0xE5) return SDL_SCANCODE_LEFTBRACKET;          // å and ¨ also when another layout is active
  if (character == 0xA8) return SDL_SCANCODE_RIGHTBRACKET;
  return SDL_GetScancodeFromName(name.c_str());                    // names, and characters by US position
}

static bool usable(SDL_Scancode code) {
  switch (code) {
    case SDL_SCANCODE_UNKNOWN: case SDL_SCANCODE_CAPSLOCK: case SDL_SCANCODE_LGUI: case SDL_SCANCODE_RGUI:
    case SDL_SCANCODE_UP: case SDL_SCANCODE_DOWN: case SDL_SCANCODE_LEFT: case SDL_SCANCODE_RIGHT:
      return false;
    default:
      return std::none_of(keys.begin(), keys.end(), [code](const Key &key) { return key.code == code; });
  }
}

static void readKeysFile() {
  const std::string path = dataPath("keys.txt");
  std::ifstream file(path);
  if (!file)
    std::ofstream(path) << KEYS_FILE;

  std::string problems, line;
  while (std::getline(file, line)) {
    line = trimmed(line);
    if (line.empty() || line[0] == '#')
      continue;
    const size_t equals = line.find('=');
    const std::string what = trimmed(line.substr(0, equals));
    Contact *paddle = what == "dits" ? &leftPaddle : what == "dahs" ? &rightPaddle : nullptr;
    if (!paddle || equals == std::string::npos) {
      problems += "Not understood: " + line + "\n";
      continue;
    }
    for (size_t at = equals + 1, end; at <= line.size(); at = end + 1) {
      end = std::min(line.find(',', at), line.size());
      const std::string name = trimmed(line.substr(at, end - at));
      if (name.empty())
        continue;
      const SDL_Scancode code = keyNamed(name);
      if (usable(code))
        keys.push_back({code, paddle, PADDLE_US, true, false});
      else
        problems += "Unknown key, or already in use: " + name + "\n";
    }
  }

  // A paddle without a key gets its original ones, as far as they are free
  const struct { Contact *paddle; SDL_Scancode codes[2]; } ORIGINAL[] = {
    {&leftPaddle,  {SDL_SCANCODE_LEFTBRACKET,  SDL_SCANCODE_LCTRL}},
    {&rightPaddle, {SDL_SCANCODE_RIGHTBRACKET, SDL_SCANCODE_RCTRL}},
  };
  for (const auto &original : ORIGINAL)
    if (std::none_of(keys.begin(), keys.end(), [&](const Key &key) { return key.contact == original.paddle; }))
      for (SDL_Scancode code : original.codes)
        if (usable(code))
          keys.push_back({code, original.paddle, PADDLE_US, true, false});

  if (!problems.empty()) {
    problems += "\nThe file is " + path;
    fprintf(stderr, "keys.txt: %s\n", problems.c_str());
    if (!getenv("M32_SCRIPT"))                       // nobody could close it in a test
      SDL_ShowSimpleMessageBox(SDL_MESSAGEBOX_WARNING, "Problem in keys.txt", problems.c_str(), nullptr);
  }
}

void inputBegin() {
  readKeysFile();
  SDL_SetEventFilter(eventFilter, nullptr);
}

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
