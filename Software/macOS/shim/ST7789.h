// The display: a window (LovyanGFX's SDL panel) instead of the ST7789 LCD. Shadows DisplayWrapper's header.
#pragma once
#include <SDL.h>
#include <atomic>
#include <LovyanGFX.hpp>

class DesktopPanel : public lgfx::Panel_sdl {
public:
  DesktopPanel();
  bool init(bool useReset) override;
  void setRotation(uint_fast8_t r) override;
  void updateWindow();      // main thread: size the window, and turn it when a game turns the display

private:
  bool initialised_ = false, sized_ = false;
  std::atomic<uint8_t> wantedRotation_{0};
  uint8_t seenRotation_ = 0, shownRotation_ = 0;
  uint32_t seenSince_ = 0;
};

class LGFX : public lgfx::LGFX_Device {
public:
  LGFX();
};
