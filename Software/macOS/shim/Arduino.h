// Desktop stand-in for the ESP32 Arduino core's Arduino.h: just what the M32 firmware uses.
// The implementations are in ../src; String, Print, Stream and IPAddress are the real ones (../arduino).
#pragma once
#include <ctype.h>
#include <math.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include "binary.h"
#include "pgmspace.h"

#ifdef __cplusplus
#include <algorithm>
#include <cmath>
#include <functional>

typedef bool     boolean;
typedef uint8_t  byte;
typedef uint16_t word;
typedef uint32_t touch_value_t;

#define F(x) (x)
#define IRAM_ATTR
#define ICACHE_RAM_ATTR
#define RTC_NOINIT_ATTR
#define RTC_DATA_ATTR

#define HIGH 1
#define LOW 0
#define INPUT 1
#define OUTPUT 3
#define INPUT_PULLUP 5
#define RISING 1
#define FALLING 2
#define CHANGE 3
#define DEC 10
#define HEX 16
#define ADC_0db 0
#define ADC_11db 3
#define GPIO_NUM_0 0
static const int T2 = 2;   // touch channels: constants, not macros - the names clash with template parameters
static const int T5 = 12;

#define PI 3.14159265358979323846
#define TWO_PI (2 * PI)
#define constrain(a, l, h) ((a) < (l) ? (l) : ((a) > (h) ? (h) : (a)))
#define bitRead(v, b) (((v) >> (b)) & 1)
#define bitSet(v, b) ((v) |= (1UL << (b)))
#define bitClear(v, b) ((v) &= ~(1UL << (b)))
#define bit(b) (1UL << (b))
#define lowByte(w) ((uint8_t)((w) & 0xff))
#define highByte(w) ((uint8_t)((w) >> 8))
using std::abs;
using std::isinf;
using std::isnan;
using std::max;
using std::min;
template <class A, class B> auto max(A a, B b) -> decltype(a + b) { return a > b ? a : b; }
template <class A, class B> auto min(A a, B b) -> decltype(a + b) { return a < b ? a : b; }
long map(long x, long inMin, long inMax, long outMin, long outMax);

inline bool isSpace(int c) { return isspace(c); }
inline bool isDigit(int c) { return isdigit(c); }
inline bool isAlpha(int c) { return isalpha(c); }
inline bool isAlphaNumeric(int c) { return isalnum(c); }
inline bool isUpperCase(int c) { return isupper(c); }
inline bool isPrintable(int c) { return isprint(c); }
inline bool isWhitespace(int c) { return c == ' ' || c == '\t'; }

// Time
uint32_t hostMillis();
uint32_t hostMicros();
inline unsigned long millis() { return hostMillis(); }
inline unsigned long micros() { return hostMicros(); }
inline int64_t esp_timer_get_time() { return hostMicros(); }
void delay(uint32_t ms);
void delayMicroseconds(uint32_t us);
inline void vTaskDelay(uint32_t ms) { delay(ms); }
#define portTICK_PERIOD_MS 1
inline void yield() {}
inline void configTime(long, int, const char *, const char * = nullptr, const char * = nullptr) {}   // the Mac's clock is right

// Random numbers. A variadic macro, because macOS declares its own long random(void).
long hostRandom(long max);
long hostRandom(long min, long max);
#define random(...) hostRandom(__VA_ARGS__)
inline void randomSeed(unsigned long) {}
inline uint32_t esp_random() { return arc4random(); }

// Pins: digitalRead() is the keyboard (src/input.cpp), the rest goes nowhere
int digitalRead(int pin);
inline void digitalWrite(int, int) {}
inline void pinMode(int, int) {}
inline void attachInterrupt(int, void (*)(), int) {}
inline void detachInterrupt(int) {}
inline int digitalPinToInterrupt(int pin) { return pin; }
inline touch_value_t touchRead(int) { return 1; }
inline int analogRead(int) { return 0; }
inline uint32_t analogReadMilliVolts(int) { return 0; }
inline void analogReadResolution(int) {}
inline void analogSetAttenuation(int) {}
inline void analogSetPinAttenuation(int, int) {}
inline void analogSetClockDiv(int) {}
inline void analogSetWidth(int) {}
inline void adcAttachPin(int) {}
inline double ledcSetup(int, double, int) { return 0; }
inline void ledcAttachPin(int, int) {}
inline void ledcDetachPin(int) {}
inline void ledcWrite(int, int) {}
inline double ledcWriteTone(int, double) { return 0; }

#include "IPAddress.h"
#include "Print.h"
#include "Stream.h"
#include "WString.h"
#include "stdlib_noniso.h"
#include "esp_system.h"
#include "nvs.h"

enum hardwareSerial_error_t {
  UART_NO_ERROR, UART_BREAK_ERROR, UART_BUFFER_FULL_ERROR, UART_FIFO_OVF_ERROR, UART_FRAME_ERROR, UART_PARITY_ERROR
};

// The serial port: what the firmware prints goes to stderr, nothing ever comes in
struct HostSerial : public Stream {
  void begin(long) {}
  void end() {}
  int available() override { return 0; }
  int read() override { return -1; }
  int peek() override { return -1; }
  void flush() override {}
  size_t write(uint8_t c) override { return fputc(c, stderr) != EOF; }
  size_t write(const uint8_t *data, size_t n) override { return fwrite(data, 1, n, stderr); }
  using Print::write;
  int availableForWrite() { return 1024; }
  void updateBaudRate(long) {}
  void setTxBufferSize(size_t) {}
  void setRxBufferSize(size_t) {}
  template <class T> void onReceiveError(T) {}
  operator bool() { return true; }
};
extern HostSerial Serial;

struct HostESP {
  void restart();
  uint32_t getFreeHeap() { return 200000; }
  uint32_t getMinFreeHeap() { return 200000; }
  uint32_t getMaxAllocHeap() { return 200000; }
  uint32_t getHeapSize() { return 300000; }
  uint64_t getEfuseMac() { return 0; }
  const char *getChipModel() { return "Mac"; }
  int getChipRevision() { return 0; }
};
extern HostESP ESP;

inline void esp_sleep_enable_ext0_wakeup(int, int) {}
void esp_deep_sleep_start();   // quits the app
#endif
