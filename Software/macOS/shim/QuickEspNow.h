#pragma once
#include "WiFi.h"
#include "esp_now.h"
#define ESPNOW_BROADCAST_ADDRESS ((uint8_t *)"\xff\xff\xff\xff\xff\xff")
typedef std::function<void(uint8_t *, uint8_t *, uint8_t, signed int, bool)> comms_hal_rcvd_data;
typedef std::function<void(uint8_t *, uint8_t)> comms_hal_sent_data;
struct HostNow {
  bool begin(uint8_t = 1, uint32_t = 0, bool = true) { return true; }
  void stop() {}
  int send(const uint8_t *, const uint8_t *, size_t) { return 0; }
  int sendBcast(const uint8_t *, size_t) { return 0; }
  template <class T> void onDataRcvd(T) {}
  template <class T> void onDataSent(T) {}
  bool readyToSendData() { return true; }
  bool setWiFiBandwidth(int) { return true; }
  void enableTransmit(bool) {}
  int getMaxMessageLength() { return 250; }
  int getAddressLength() { return 6; }
};
extern HostNow quickEspNow;
