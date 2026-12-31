#pragma once
#include "WiFi.h"
struct AsyncUDPPacket {
  uint8_t *data() { return nullptr; }
  size_t length() { return 0; }
  IPAddress remoteIP() { return IPAddress(); }
  int remotePort() { return 0; }
};
struct AsyncUDP {
  bool listen(int) { return true; }
  bool listen(IPAddress, int) { return true; }
  template <class T> void onPacket(T) {}
  void close() {}
  size_t broadcastTo(const char *, int) { return 0; }
  size_t broadcast(const char *) { return 0; }
  size_t writeTo(const uint8_t *, size_t n, IPAddress, int) { return n; }
  bool connected() { return false; }
};
