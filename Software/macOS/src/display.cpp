// The window that stands in for the Pocket's LCD.
#include <ST7789.h>
#include "DisplayWrapper.h"
#include "host.h"

static const int WINDOW_LONG = 960, WINDOW_SHORT = 510;     // three times the LCD's 320 x 170

static DesktopPanel &desktopPanel() {       // made on first use: DisplayWrapper's LGFX is a global in another file
  static DesktopPanel instance;
  return instance;
}

LGFX::LGFX() { setPanel(&desktopPanel()); }

DesktopPanel::DesktopPanel() {
  auto cfg = config();
  cfg.memory_width = cfg.panel_width = 170;                 // the LCD's own orientation is upright
  cfg.memory_height = cfg.panel_height = 320;
  config(cfg);
  setScaling(3, 3);
  setWindowTitle("Morserino-32");
  wantedRotation_ = seenRotation_ = shownRotation_ = 3;     // what DisplayWrapper::init() starts with
  setFrameRotation(4 - 3);                                  // the frame turns the other way round
}

// The firmware initialises the display again after every game; the window must be made only once
bool DesktopPanel::init(bool useReset) {
  if (!initialised_)
    initialised_ = lgfx::Panel_sdl::init(useReset);
  return initialised_;
}

void DesktopPanel::setRotation(uint_fast8_t r) {
  lgfx::Panel_sdl::setRotation(r);
  wantedRotation_ = r & 3;
}

// Some games are played with the Pocket turned upright. The window turns by itself, so the picture is
// always the right way up. Leaving a game passes through a rotation nobody sees, hence the short wait.
void DesktopPanel::updateWindow() {
  if (!monitor.window)
    return;
  const uint32_t now = SDL_GetTicks();
  if (wantedRotation_ != seenRotation_) {
    seenRotation_ = wantedRotation_;
    seenSince_ = now;
  }
  const bool turn = seenRotation_ != shownRotation_ && now - seenSince_ >= 100;
  if (!turn && sized_)
    return;

  int x, y, w = WINDOW_LONG, h = WINDOW_SHORT;
  if (sized_)
    SDL_GetWindowSize(monitor.window, &w, &h);
  const bool swap = turn && ((seenRotation_ ^ shownRotation_) & 1);
  SDL_GetWindowPosition(monitor.window, &x, &y);
  if (turn) {
    shownRotation_ = seenRotation_;
    setFrameRotation((4 - shownRotation_) & 3);
  }
  if (swap) {
    SDL_SetWindowPosition(monitor.window, x + (w - h) / 2, y + (h - w) / 2);
    std::swap(w, h);
  }
  if (swap || !sized_)
    SDL_SetWindowSize(monitor.window, w, h);
  if (!sized_)
    SDL_SetWindowPosition(monitor.window, SDL_WINDOWPOS_CENTERED, SDL_WINDOWPOS_CENTERED);
  sized_ = true;
  sdl_invalidate();
}

void displayUpdateWindow() { desktopPanel().updateWindow(); }

void displaySnapshot() {
  static int number = 0;
  size_t size = 0;
  auto *lcd = DisplayWrapper::getLGFX();
  void *png = lcd->createPng(&size, 0, 0, lcd->width(), lcd->height());
  if (!png)
    return;
  char name[32];
  snprintf(name, sizeof name, "shot%02d.png", number++);
  if (FILE *f = fopen(dataPath(name).c_str(), "wb")) {
    fwrite(png, 1, size, f);
    fclose(f);
  }
  free(png);
}
