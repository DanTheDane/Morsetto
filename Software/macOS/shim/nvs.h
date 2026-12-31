#pragma once
#ifdef __cplusplus
#include <Arduino.h>
typedef int esp_err_t;
typedef struct {
  size_t used_entries, free_entries, total_entries, namespace_count;
} nvs_stats_t;
#define ESP_OK 0
#define ESP_FAIL -1
inline esp_err_t nvs_get_stats(const char *, nvs_stats_t *s) {
  *s = {100, 530, 630, 5};
  return 0;
}
#endif
