#pragma once
#include <Arduino.h>
#include "nvs.h"
inline esp_err_t esp_read_mac(uint8_t *m, int) {
  memset(m, 0, 6);
  return 0;
}
#define ESP_MAC_WIFI_STA 0
