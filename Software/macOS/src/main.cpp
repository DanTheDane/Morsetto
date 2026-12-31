// Morserino-32 on the Mac: starts the firmware's setup()/loop() on a thread of its own, while the main
// thread runs the window. Also the clock, waiting, quitting and restarting.
#include <SDL.h>
#include <Arduino.h>
#include <ESP32Encoder.h>
#include <ESPmDNS.h>
#include <QuickEspNow.h>
#include <SPIFFS.h>
#include <ST7789.h>
#include <Update.h>
#include <WiFi.h>

#include <mach-o/dyld.h>
#include <pthread.h>
#include <spawn.h>
#include <unistd.h>

#include <chrono>
#include <thread>
#include <vector>

#include "MorsePracticeStats.h"
#include "MorsePreferences.h"
#include "host.h"

extern char **environ;
void setup();
void loop();

HostSerial Serial;
HostESP    ESP;
HostFS     SPIFFS;
HostWiFi   WiFi;
HostNow    quickEspNow;
HostMDNS   MDNS;
HostUpdate Update;
puType     ESP32Encoder::useInternalWeakPullResistors;

std::atomic<bool> quitRequested{false};

///////////////////////////// clock

uint64_t hostClockUs() {
  static const auto start = std::chrono::steady_clock::now();
  return std::chrono::duration_cast<std::chrono::microseconds>(std::chrono::steady_clock::now() - start).count();
}

uint32_t hostMicros() { return hostClockUs(); }
uint32_t hostMillis() { return hostClockUs() / 1000; }

void delay(uint32_t ms) {
  const uint64_t end = hostClockUs() + ms * 1000ull;
  hostPoll();
  for (uint64_t now; (now = hostClockUs()) < end; hostPoll())
    std::this_thread::sleep_for(std::chrono::microseconds(std::min<uint64_t>(500, end - now)));
}

void delayMicroseconds(uint32_t us) {
  const uint64_t end = hostClockUs() + us;
  while (hostClockUs() < end)
    ;
}

///////////////////////////// small Arduino functions

long hostRandom(long max) { return max > 0 ? arc4random_uniform(max) : 0; }
long hostRandom(long min, long max) { return min >= max ? min : min + arc4random_uniform(max - min); }

long map(long x, long inMin, long inMax, long outMin, long outMax) {
  return inMax == inMin ? outMin : (x - inMin) * (outMax - outMin) / (inMax - inMin) + outMin;
}

// In the ESP32's C library, but not in macOS's; ltoa() and ultoa() come with the Arduino core
extern "C" char *itoa(int value, char *text, int base) { return ltoa(value, text, base); }
extern "C" char *utoa(unsigned value, char *text, int base) { return ultoa(value, text, base); }

///////////////////////////// leaving

[[noreturn]] static void leave() {
  settingsSave();
  fflush(nullptr);
  _exit(0);        // no static destructors: the audio and window threads are still running
}

// "Go To Sleep": the firmware has saved everything by now
void esp_deep_sleep_start() { leave(); }

// Some hardware settings and a factory reset restart the device
void HostESP::restart() {
  settingsSave();
  uint32_t size = 0;
  _NSGetExecutablePath(nullptr, &size);
  std::vector<char> path(size);
  if (_NSGetExecutablePath(path.data(), &size) == 0) {
    char *argv[] = {path.data(), nullptr};
    pid_t pid;
    if (posix_spawn(&pid, path.data(), nullptr, nullptr, argv, environ) != 0)
      fprintf(stderr, "Restart failed - please start the app again\n");
  }
  leave();
}

void hostPoll() {
  static bool leaving = false;     // the calls below may wait, and so come back here
  if (quitRequested && !leaving) {
    leaving = true;
    MorsePreferences::writeVolume();        // these two are what shutMeDown() saves as well
    MorsePracticeStats::endSegment();
    MorsePreferences::fireCharSeen(true);   // the speed: the firmware saves a new one only after some characters
    leave();
  }
  scriptPoll();
}

///////////////////////////// threads

static int firmwareThread(void *) {
  // Keying needs exact timing: keep macOS from slowing this thread down
  pthread_set_qos_class_self_np(QOS_CLASS_USER_INTERACTIVE, 0);
  setup();
  for (;;)
    loop();
}

int main(int, char **) {
  if (lgfx::Panel_sdl::setup() != 0) {
    fprintf(stderr, "Cannot start SDL: %s\n", SDL_GetError());
    return 1;
  }
  inputBegin();
  SDL_CreateThread(firmwareThread, "firmware", nullptr);

  while (lgfx::Panel_sdl::loop() == 0) {
    if (SDL_IsTextInputActive())
      SDL_StopTextInput();                  // keys are paddles here: no dead keys or accent pop-ups
    displayUpdateWindow();
  }
  quitRequested = true;
  SDL_Delay(2000);                          // the firmware thread ends the process; this is only the safety net
  _exit(1);
}
