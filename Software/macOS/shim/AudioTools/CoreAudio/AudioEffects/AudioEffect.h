// The little of arduino-audio-tools that the vendored BlackmanHarrisEnvelope.hpp builds on.
#pragma once
#include <stdint.h>

namespace audio_tools {
class AudioEffect {
public:
  typedef int16_t effect_t;
  virtual ~AudioEffect() = default;
  virtual AudioEffect *clone() = 0;
  virtual effect_t process(effect_t input) = 0;
  bool active() const { return true; }

protected:
  void copyParent(AudioEffect *) {}
};
}
