#pragma once
#include <Arduino.h>
#include "nvs.h"
#define MALLOC_CAP_8BIT 0
#define MALLOC_CAP_DMA 0
#define MALLOC_CAP_INTERNAL 0
inline size_t heap_caps_get_largest_free_block(int) { return 100000; }
inline size_t heap_caps_get_free_size(int) { return 200000; }
