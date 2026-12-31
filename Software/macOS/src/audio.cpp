// The CW sidetone: the firmware's own oscillator and key envelope (vendor/cw-i2s-sidetone), played by SDL.
#include <SDL.h>
#include "I2S_Sidetone.hpp"

static ComplexRotorSine       oscillator;
static BlackmanHarrisEnvelope envelope;
static SDL_AudioDeviceID      device = 0;
static float                  gain = 0, frequency = 0;
static bool                   keyed = false;          // stands in for the envelope when there is no sound

static void SDLCALL fill(void *, Uint8 *stream, int bytes) {
  int16_t *out = (int16_t *)stream;
  for (int i = 0; i < bytes / 2; i++)
    out[i] = envelope.process(oscillator.readSample()) * gain;
}

// The audio thread is held off while a parameter changes. Without a device both calls do nothing.
struct AudioLock {
  AudioLock() { SDL_LockAudioDevice(device); }
  ~AudioLock() { SDL_UnlockAudioDevice(device); }
};

void I2S_Sidetone::begin(int sampleRate, int, int, int bufferSize) {
  audio_tools::AudioInfo info;
  info.sample_rate = sampleRate;
  oscillator.begin(info);
  envelope.setSampleRate(sampleRate);
  if (getenv("M32_MUTE"))
    return;
  SDL_AudioSpec want{};
  want.freq = sampleRate;
  want.format = AUDIO_S16SYS;
  want.channels = 1;
  want.samples = bufferSize;
  want.callback = fill;
  if (SDL_InitSubSystem(SDL_INIT_AUDIO) == 0)
    device = SDL_OpenAudioDevice(nullptr, 0, &want, nullptr, 0);
  if (device == 0)
    fprintf(stderr, "No sound: %s\n", SDL_GetError());
  else
    SDL_PauseAudioDevice(device, 0);
}

void I2S_Sidetone::setFrequency(float hz) { AudioLock lock; frequency = hz; oscillator.setFrequency(hz); }
void I2S_Sidetone::setTimbre(ComplexRotorSine::Timbre timbre) { AudioLock lock; oscillator.setTimbre(timbre); }

// The firmware gives volume / 19. Squared, the 20 steps sound about evenly spaced; full volume stays below clipping.
void I2S_Sidetone::setVolume(float volume) { AudioLock lock; gain = 0.6f * volume * volume; }

void I2S_Sidetone::setADSR(float attack, float, float, float release) {
  AudioLock lock;
  envelope.setAttackRate(attack);
  envelope.setReleaseRate(release);
}

// M32_TONES=1 prints every tone's length and the silence before it, in ms, and its pitch (used by the tests)
static void logEdge(bool on) {
  static const bool enabled = getenv("M32_TONES") != nullptr;
  static uint32_t last = 0;
  const uint32_t now = micros();
  if (enabled)
    fprintf(stderr, "\n%s %.1f %.0f\n", on ? "GAP" : "TONE", (now - last) / 1000.0, frequency);
  last = now;
}

void I2S_Sidetone::on() {
  if (!keyed) logEdge(true);
  keyed = true;
  AudioLock lock;
  envelope.keyOn();
}

void I2S_Sidetone::off() {
  if (keyed) logEdge(false);
  keyed = false;
  AudioLock lock;
  envelope.keyOff();
}

bool I2S_Sidetone::isOn() {
  if (device == 0)
    return keyed;
  AudioLock lock;
  return envelope.isActive();
}
