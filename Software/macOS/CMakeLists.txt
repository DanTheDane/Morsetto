# Morserino-32 for the Mac: the M32 Pocket firmware, built as a desktop app. See README.md.
cmake_minimum_required(VERSION 3.20)
project(Morserino32 LANGUAGES C CXX)

if(NOT CMAKE_BUILD_TYPE)
  set(CMAKE_BUILD_TYPE Release)
endif()
set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_EXTENSIONS ON)
set(FIRMWARE "${CMAKE_SOURCE_DIR}/../src/Version 6 and newer")
set(SIDETONE "${CMAKE_SOURCE_DIR}/../src/vendor/cw-i2s-sidetone")

find_package(PkgConfig REQUIRED)
pkg_check_modules(SDL2 REQUIRED IMPORTED_TARGET sdl2)
find_package(Python3 REQUIRED COMPONENTS Interpreter)

# ---- Libraries: the versions Software/src/platformio.ini uses. Downloaded once, on the first run.
# Except ArduinoJson: 6.21.6 fixes a buffer overrun when parsing long numbers (platformio.ini has 6.20.1).
include(FetchContent)
set(FETCHCONTENT_UPDATES_DISCONNECTED ON)
FetchContent_Declare(arduinojson    GIT_REPOSITORY https://github.com/bblanchon/ArduinoJson.git GIT_TAG v6.21.6 GIT_SHALLOW ON SOURCE_SUBDIR none)
FetchContent_Declare(lovyangfx      GIT_REPOSITORY https://github.com/lovyan03/LovyanGFX.git    GIT_TAG 1.2.36  GIT_SHALLOW ON SOURCE_SUBDIR none)
FetchContent_Declare(displaywrapper GIT_REPOSITORY https://github.com/haklein/DisplayWrapper.git GIT_TAG v1.0.4 GIT_SHALLOW ON SOURCE_SUBDIR none)
FetchContent_MakeAvailable(arduinojson lovyangfx displaywrapper)

# LovyanGFX has its Arduino String functions only where ARDUINO is defined, and that would pick a microcontroller
# as the platform. So switch them on in this one header.
set(header "${lovyangfx_SOURCE_DIR}/src/lgfx/v1/LGFXBase.hpp")
file(READ "${header}" text)
string(REPLACE "#if defined (ARDUINO)" "#if 1 /* Arduino String functions, see Software/macOS/CMakeLists.txt */" patched "${text}")
if(NOT patched STREQUAL text)
  file(WRITE "${header}" "${patched}")
endif()
file(STRINGS "${header}" check REGEX "Arduino String functions")
list(LENGTH check count)
if(NOT count EQUAL 3)
  message(FATAL_ERROR "LGFXBase.hpp has changed: expected 3 places to patch, found ${count}")
endif()

set(LGFX "${lovyangfx_SOURCE_DIR}/src/lgfx")
file(GLOB LGFX_SOURCES
  "${LGFX}/Fonts/efont/*.c" "${LGFX}/Fonts/IPA/*.c" "${LGFX}/Fonts/lvgl/*.c" "${LGFX}/utility/*.c"
  "${LGFX}/v1/*.cpp" "${LGFX}/v1/panel/*.cpp" "${LGFX}/v1/touch/*.cpp" "${LGFX}/v1/lv_font/*.c")
add_library(lgfx STATIC ${LGFX_SOURCES})
target_include_directories(lgfx PUBLIC "${lovyangfx_SOURCE_DIR}/src")
target_include_directories(lgfx PRIVATE shim arduino)
target_compile_definitions(lgfx PUBLIC LGFX_SDL)
target_compile_options(lgfx PRIVATE -w)
target_link_libraries(lgfx PUBLIC PkgConfig::SDL2)

# ---- The app
set(SKETCH "${CMAKE_BINARY_DIR}/m32_v6.ino.cpp")
add_custom_command(OUTPUT "${SKETCH}"
  COMMAND Python3::Interpreter "${CMAKE_SOURCE_DIR}/ino2cpp.py" "${FIRMWARE}/m32_v6.ino" "${SKETCH}"
  DEPENDS ino2cpp.py "${FIRMWARE}/m32_v6.ino" VERBATIM)

file(GLOB FIRMWARE_SOURCES CONFIGURE_DEPENDS "${FIRMWARE}/*.cpp" "${FIRMWARE}/*.c")
list(FILTER FIRMWARE_SOURCES EXCLUDE REGEX "\\.ino.*\\.cpp$")      # leftovers of a PlatformIO build
file(GLOB ARDUINO_SOURCES "arduino/*.cpp" "arduino/*.c")
set(ICON "${CMAKE_BINARY_DIR}/Morserino-32.icns")
set(ICON_PNG "${CMAKE_SOURCE_DIR}/../iOS/M32Config/Resources/Assets.xcassets/AppIcon.appiconset/AppIcon-1024.png")
add_custom_command(OUTPUT "${ICON}"
  COMMAND sips -s format icns "${ICON_PNG}" --resampleHeightWidth 512 512 --out "${ICON}" > /dev/null
  DEPENDS "${ICON_PNG}" VERBATIM)
set_source_files_properties("${ICON}" PROPERTIES MACOSX_PACKAGE_LOCATION Resources)

add_executable(Morserino-32 MACOSX_BUNDLE
  src/main.cpp src/input.cpp src/audio.cpp src/display.cpp src/storage.cpp
  "${SKETCH}" ${FIRMWARE_SOURCES} "${displaywrapper_SOURCE_DIR}/src/DisplayWrapper.cpp" ${ARDUINO_SOURCES} "${ICON}")
set_target_properties(Morserino-32 PROPERTIES MACOSX_BUNDLE_INFO_PLIST "${CMAKE_SOURCE_DIR}/Info.plist.in")
target_include_directories(Morserino-32 PRIVATE
  shim arduino "${FIRMWARE}" "${SIDETONE}/include"
  "${arduinojson_SOURCE_DIR}/src" "${displaywrapper_SOURCE_DIR}/include")
target_link_libraries(Morserino-32 PRIVATE lgfx)
target_compile_options(Morserino-32 PRIVATE -w)        # the firmware's own warnings are the firmware build's business
set_source_files_properties(src/main.cpp src/input.cpp src/audio.cpp src/display.cpp src/storage.cpp
  PROPERTIES COMPILE_OPTIONS "-Wall")

# The Pocket's features (see platformio.ini), less everything that needs a radio, Bluetooth, USB or a key line
target_compile_definitions(Morserino-32 PRIVATE
  CONFIG_DESKTOP=1                   # this build: hides what a computer cannot do, no inactivity time-out
  CONFIG_TFT=1 ST7789_DRIVER=1 TFT_WIDTH=170 TFT_HEIGHT=320 TFT_BL=21
  CONFIG_CW_GAME=1 CONFIG_QSO_BOT=1 CONFIG_PRACTICE_STATS=1 CONFIG_SCROLL_FONT_SIZE=1
  CONFIG_SOUND_I2S=1 CONFIG_ENGLISH_OXFORD=1
  LORA_DISABLED=1 TOUCHPADDLES_DISABLED=1 SKIP_BATTERY_PROTECT=1 INTERNAL_PULLUP=1 SKIP_LEGACY_PINDEFS=1
  PIN_ROT_DT=14 PIN_ROT_CLK=13 PIN_ROT_BTN=12 PIN_PADDLE_LEFT=2 PIN_PADDLE_RIGHT=1 PIN_KEYER=41
  PIN_TOUCH_LEFT=4 PIN_TOUCH_RIGHT=5 PIN_AUDIO_IN=-1
  "HW_NAME=\"Mac\"" CORE_DEBUG_LEVEL=0 ESP32=1
  ARDUINOJSON_ENABLE_ARDUINO_STRING=1 ARDUINOJSON_ENABLE_ARDUINO_STREAM=1 ARDUINOJSON_ENABLE_ARDUINO_PRINT=1
  ARDUINOJSON_ENABLE_PROGMEM=0)

enable_testing()
add_test(NAME smoke COMMAND Python3::Interpreter "${CMAKE_SOURCE_DIR}/tests/smoke_test.py" $<TARGET_FILE:Morserino-32>)
