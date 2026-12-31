// Settings, high scores and files, in ~/Library/Application Support/Morserino-32 (or in $M32_DATA).
#include <SDL.h>
#include <Preferences.h>
#include <SPIFFS.h>
#include <unistd.h>

#include <map>

#include "host.h"

std::string dataPath(const std::string &file) {
  static const std::string folder = [] {
    if (const char *dir = getenv("M32_DATA"))
      return std::string(dir) + "/";
    char *dir = SDL_GetPrefPath("", "Morserino-32");       // creates the folder
    std::string path = dir ? dir : "./";
    SDL_free(dir);
    return path;
  }();
  return folder + file;
}

///////////////////////////// settings
// One file: a header, then <length><name><length><value> for every entry. Only the firmware thread gets here.

static const char HEADER[] = "M32 settings 1\n";
static bool changed = false;

static std::map<std::string, std::string> load() {
  std::map<std::string, std::string> entries;
  FILE *f = fopen(dataPath("settings.dat").c_str(), "rb");
  if (!f)
    return entries;
  auto readPart = [f](std::string &part) {
    uint32_t n;
    if (fread(&n, sizeof n, 1, f) != 1 || n > 100000)
      return false;
    part.resize(n);
    return fread(&part[0], 1, n, f) == n;
  };
  char header[sizeof HEADER] = "";
  std::string name, value;
  if (fread(header, 1, sizeof HEADER - 1, f) == sizeof HEADER - 1 && strcmp(header, HEADER) == 0)
    while (readPart(name) && readPart(value))
      entries[name] = value;
  else
    fprintf(stderr, "settings.dat is not a Morserino-32 settings file - starting with the defaults\n");
  fclose(f);
  return entries;
}

static std::map<std::string, std::string> &entries() {
  static std::map<std::string, std::string> all = load();
  return all;
}

void settingsSave() {
  if (!changed)
    return;
  const std::string path = dataPath("settings.dat"), temp = path + ".new";     // never leaves half a file
  FILE *f = fopen(temp.c_str(), "wb");
  bool ok = f && fwrite(HEADER, 1, sizeof HEADER - 1, f) == sizeof HEADER - 1;
  auto writePart = [&](const std::string &part) {
    const uint32_t n = part.size();
    ok = ok && fwrite(&n, sizeof n, 1, f) == 1 && fwrite(part.data(), 1, n, f) == n;
  };
  for (const auto &entry : entries()) {
    writePart(entry.first);
    writePart(entry.second);
  }
  if (f && fclose(f) != 0)
    ok = false;
  if (ok && rename(temp.c_str(), path.c_str()) == 0)
    changed = false;
  else
    fprintf(stderr, "Cannot save the settings in %s\n", path.c_str());
}

bool Preferences::begin(const char *name, bool readOnly) {
  prefix_ = std::string(name) + "/";
  readOnly_ = readOnly;
  const auto first = entries().lower_bound(prefix_);
  const bool exists = first != entries().end() && first->first.compare(0, prefix_.size(), prefix_) == 0;
  return open_ = exists || !readOnly;
}

void Preferences::end() {
  if (open_ && !readOnly_)
    settingsSave();
  open_ = false;
}

bool Preferences::isKey(const char *key) { return open_ && entries().count(prefix_ + key); }

bool Preferences::remove(const char *key) {
  if (!open_ || readOnly_ || !entries().erase(prefix_ + key))
    return false;
  return changed = true;
}

bool Preferences::clear() {
  if (!open_ || readOnly_)
    return false;
  for (auto it = entries().lower_bound(prefix_); it != entries().end() && it->first.compare(0, prefix_.size(), prefix_) == 0;)
    it = entries().erase(it);
  return changed = true;
}

size_t Preferences::putBytes(const char *key, const void *data, size_t n) {
  if (!open_ || readOnly_ || strlen(key) > 15)              // the ESP32 refuses longer names too
    return 0;
  std::string value((const char *)data, n), &stored = entries()[prefix_ + key];
  if (stored != value) {
    stored = value;
    changed = true;
  }
  return n;
}

size_t Preferences::getBytesLength(const char *key) { return isKey(key) ? entries()[prefix_ + key].size() : 0; }

size_t Preferences::getBytes(const char *key, void *data, size_t n) {
  const size_t length = getBytesLength(key);
  if (length == 0 || length > n)
    return 0;
  memcpy(data, entries()[prefix_ + key].data(), length);
  return length;
}

String Preferences::getString(const char *key, const String &fallback) {
  return isKey(key) ? String(entries()[prefix_ + key].c_str()) : fallback;
}

///////////////////////////// files

static std::string filePath(const String &name) { return dataPath(name.substring(name.lastIndexOf('/') + 1).c_str()); }

File HostFS::open(const String &name, const char *mode) {
  File file;
  if (name != "/") {
    file.f = fopen(filePath(name).c_str(), mode);
    file.nm = name;
  }
  return file;
}
bool HostFS::exists(const String &name) { return access(filePath(name).c_str(), F_OK) == 0; }
bool HostFS::remove(const String &name) { return unlink(filePath(name).c_str()) == 0; }
bool HostFS::rename(const String &from, const String &to) {
  return ::rename(filePath(from).c_str(), filePath(to).c_str()) == 0;
}
