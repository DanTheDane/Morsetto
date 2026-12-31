// The little of arduino-audio-tools that the vendored ComplexRotorSine.hpp builds on.
#pragma once
#include <stdint.h>

namespace audio_tools {
struct AudioInfo {
  int sample_rate = 44100;
  int channels = 1;
  int bits_per_sample = 16;
};

template <class T> class SoundGenerator {
public:
  virtual ~SoundGenerator() = default;
  virtual bool begin() { return true; }
  virtual bool begin(AudioInfo info) { info_ = info; return true; }
  virtual void setFrequency(float) {}
  virtual T readSample() = 0;
  AudioInfo audioInfo() { return info_; }

private:
  AudioInfo info_;
};
}
