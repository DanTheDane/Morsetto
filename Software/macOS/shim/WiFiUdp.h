#pragma once
#include "WiFi.h"
struct WiFiUDP : public Stream {
  int available() override { return 0; }
  int read() override { return -1; }
  int read(char *, int) { return 0; }
  int peek() override { return -1; }
  void flush() override {}
  size_t write(uint8_t) override { return 1; }
  size_t write(const uint8_t *, size_t n) override { return n; }
  int begin(int) { return 1; }
  void stop() {}
  int beginPacket(IPAddress, int) { return 1; }
  int beginPacket(const char *, int) { return 1; }
  int endPacket() { return 1; }
  int parsePacket() { return 0; }
  IPAddress remoteIP() { return IPAddress(); }
  int remotePort() { return 0; }
};
