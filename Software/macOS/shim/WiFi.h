#pragma once
#include <Arduino.h>
#include "nvs.h"
#include "FS.h"
enum wifi_mode_t { WIFI_OFF, WIFI_STA, WIFI_AP, WIFI_AP_STA, WIFI_MODE_STA = 1, WIFI_MODE_NULL = 0 };
enum wl_status_t { WL_CONNECTED = 3, WL_DISCONNECTED = 6 };
#define WIFI_IF_STA 0
#define WIFI_PS_NONE 0
struct HostWiFi {
  bool mode(int) { return true; }
  int getMode() { return 0; }
  bool disconnect(bool = false, bool = false) { return true; }
  IPAddress localIP() { return IPAddress(); }
  IPAddress softAPIP() { return IPAddress(); }
  String macAddress() { return "00:00:00:00:00:00"; }
  uint8_t *macAddress(uint8_t *m) {
    memset(m, 0, 6);
    return m;
  }
  void setSleep(bool) {}
  int hostByName(const char *, IPAddress &) { return 0; }
  static void useStaticBuffers(bool) {}
  int status() { return 6; }
  bool softAP(const char *, const char *p = nullptr) { return true; }
  void setHostname(const char *) {}
  int begin(const char *, const char *) { return 6; }
  int RSSI() { return 0; }
  int channel() { return 1; }
  String SSID() { return ""; }
  int scanNetworks() { return 0; }
};
extern HostWiFi WiFi;
