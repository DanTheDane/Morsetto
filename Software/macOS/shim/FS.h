#pragma once
#include <Arduino.h>
#include <memory>
#define FILE_READ "r"
#define FILE_WRITE "w"
#define FILE_APPEND "a"
enum SeekMode { SeekSet, SeekCur, SeekEnd };
struct File : public Stream {
  FILE *f = nullptr;
  String nm;
  int available() override {
    if (!f)
      return 0;
    long p = ftell(f);
    fseek(f, 0, SEEK_END);
    long e = ftell(f);
    fseek(f, p, SEEK_SET);
    return e - p;
  }
  int read() override { return f ? fgetc(f) : -1; }
  size_t read(uint8_t *b, size_t n) { return f ? fread(b, 1, n, f) : 0; }
  int peek() override {
    if (!f)
      return -1;
    int c = fgetc(f);
    if (c >= 0)
      ungetc(c, f);
    return c;
  }
  void flush() override {
    if (f)
      fflush(f);
  }
  size_t write(uint8_t c) override { return f && fputc(c, f) != EOF; }
  size_t write(const uint8_t *b, size_t n) override { return f ? fwrite(b, 1, n, f) : 0; }
  using Print::write;
  void close() {
    if (f)
      fclose(f);
    f = nullptr;
  }
  bool seek(uint32_t p, SeekMode = SeekSet) { return f && !fseek(f, p, SEEK_SET); }
  size_t position() { return f ? ftell(f) : 0; }
  size_t size() {
    if (!f)
      return 0;
    long p = ftell(f);
    fseek(f, 0, SEEK_END);
    long e = ftell(f);
    fseek(f, p, SEEK_SET);
    return e;
  }
  operator bool() const { return f; }
  const char *name() { return nm.c_str(); }
  const char *path() { return nm.c_str(); }
  bool isDirectory() { return false; }
  File openNextFile() { return File(); }
};
struct HostFS {
  bool begin(bool = false) { return true; }
  File open(const String &, const char *m = "r");
  bool exists(const String &);
  bool remove(const String &);
  bool rename(const String &, const String &);
  size_t usedBytes() { return 0; }
  size_t totalBytes() { return 1500000; }
};
namespace fs {
using ::File;
typedef HostFS FS;
} // namespace fs
