// What the parts of the desktop host offer each other. Firmware code never includes this.
#pragma once
#include <Arduino.h>
#include <atomic>
#include <string>

// main.cpp
extern std::atomic<bool> quitRequested;    // window closed or Cmd-Q; the firmware thread then saves and leaves
uint64_t hostClockUs();                    // since the start; unlike micros() it does not wrap after 71 minutes
void hostPoll();                           // called wherever the firmware waits or reads a key

// input.cpp
void inputBegin();                         // main thread, before the event loop
void scriptPoll();                         // M32_SCRIPT, for the tests

// storage.cpp
std::string dataPath(const std::string &file);
void settingsSave();                       // writes the file if anything changed

// display.cpp
void displayUpdateWindow();                // main thread, every turn of the event loop
void displaySnapshot();                    // PNG of the display into the data folder
