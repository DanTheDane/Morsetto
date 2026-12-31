// The sidetone library's interface, played through SDL. See src/audio.cpp.
#pragma once
#include <Arduino.h>
#include "BlackmanHarrisEnvelope.hpp"
#include "ComplexRotorSine.hpp"

class I2S_Sidetone {
public:
  void begin(int sampleRate = 44100, int bits = 16, int channels = 2, int bufferSize = 32);
  void setFrequency(float hz);
  void setVolume(float volume);
  void setTimbre(ComplexRotorSine::Timbre timbre);
  void setADSR(float attack, float decay, float sustain, float release);
  void on();
  void off();
  bool isOn();

  // No sound files: OK and ERR are the firmware's own two-note signals, as on a Pocket without MP3s
  bool playSPIFFSFile(const char *, bool (*)() = nullptr) { return false; }
  bool startClip(const char *) { return false; }
  bool serviceClip() { return false; }
  void stopClip() {}
};
