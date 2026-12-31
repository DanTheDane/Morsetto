// The ESP32's settings store (NVS), kept in one file in the app's data folder. See src/storage.cpp.
#pragma once
#include <Arduino.h>
#include <string>

class Preferences {
public:
  ~Preferences() { end(); }
  bool begin(const char *name, bool readOnly = false);   // false: read-only and nothing stored under that name, as on the ESP32
  void end();
  bool clear();
  bool remove(const char *key);
  bool isKey(const char *key);
  size_t freeEntries() { return 400; }

  size_t putBytes(const char *key, const void *data, size_t n);
  size_t getBytesLength(const char *key);
  size_t getBytes(const char *key, void *data, size_t n);
  size_t putString(const char *key, const String &s) { return putBytes(key, s.c_str(), s.length() + 1); }
  String getString(const char *key, const String &fallback = String());
  size_t getString(const char *key, char *buf, size_t n) { return getBytes(key, buf, n); }

#define PREFERENCES_TYPE(NAME, T)                                                                \
  size_t put##NAME(const char *key, T v) { return putBytes(key, &v, sizeof v); }                 \
  T get##NAME(const char *key, T fallback = T()) {                                               \
    T v;                                                                                         \
    return getBytesLength(key) == sizeof v && getBytes(key, &v, sizeof v) ? v : fallback;        \
  }
  PREFERENCES_TYPE(Bool, bool)
  PREFERENCES_TYPE(Char, int8_t)
  PREFERENCES_TYPE(UChar, uint8_t)
  PREFERENCES_TYPE(Short, int16_t)
  PREFERENCES_TYPE(UShort, uint16_t)
  PREFERENCES_TYPE(Int, int32_t)
  PREFERENCES_TYPE(UInt, uint32_t)
  PREFERENCES_TYPE(Long, int32_t)
  PREFERENCES_TYPE(ULong, uint32_t)
  PREFERENCES_TYPE(ULong64, uint64_t)
  PREFERENCES_TYPE(Float, float)
#undef PREFERENCES_TYPE

private:
  std::string prefix_;      // "<namespace>/"
  bool open_ = false, readOnly_ = false;
};
