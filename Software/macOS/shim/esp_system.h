#pragma once
#ifdef __cplusplus
#include <Arduino.h>
#include "nvs.h"
enum esp_reset_reason_t {
  ESP_RST_POWERON = 1,
  ESP_RST_SW = 3,
  ESP_RST_DEEPSLEEP = 8,
  ESP_RST_PANIC = 4,
  ESP_RST_BROWNOUT = 9
};
inline esp_reset_reason_t esp_reset_reason() { return ESP_RST_POWERON; }
#endif
