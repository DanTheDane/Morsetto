// Program memory is ordinary memory here.
#pragma once
#include <lgfx/utility/pgmspace.h>
#include <stdio.h>
#include <string.h>
#ifndef PSTR
#define PSTR(x) x
#endif
#ifndef strstr_P
#define strstr_P strstr
#endif
#ifndef snprintf_P
#define snprintf_P snprintf
#endif
#ifndef vsnprintf_P
#define vsnprintf_P vsnprintf
#endif
