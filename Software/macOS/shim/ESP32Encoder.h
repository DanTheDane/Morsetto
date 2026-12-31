// The rotary encoder: arrow keys and mouse wheel add to the count (src/input.cpp).
#pragma once
#include <Arduino.h>
#include <atomic>

enum class puType { up, down, none };
#define UP puType::up
#define DOWN puType::down

struct ESP32Encoder {
  static puType useInternalWeakPullResistors;
  void attachHalfQuad(int, int) {}
  void setFilter(uint16_t) {}
  void setCount(int64_t n) { count = n; }
  int64_t getCount() { return count; }
  std::atomic<int64_t> count{0};
};
