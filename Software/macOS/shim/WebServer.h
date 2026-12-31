#pragma once
#include "WiFi.h"
#include "FS.h"
enum HTTPMethod { HTTP_ANY, HTTP_GET, HTTP_POST };
enum HTTPUploadStatus { UPLOAD_FILE_START, UPLOAD_FILE_WRITE, UPLOAD_FILE_END, UPLOAD_FILE_ABORTED };
struct HTTPUpload {
  HTTPUploadStatus status;
  String filename, name, type;
  size_t totalSize, currentSize;
  uint8_t buf[2048];
};
struct WebServer {
  WebServer(int = 80) {}
  void begin() {}
  void stop() {}
  void close() {}
  void handleClient() {}
  template <class... A> void on(A...) {}
  template <class T> void onNotFound(T) {}
  template <class... A> void send(int, A...) {}
  void sendHeader(const String &, const String &, bool = false) {}
  String arg(const String &) { return ""; }
  String arg(int) { return ""; }
  String argName(int) { return ""; }
  int args() { return 0; }
  bool hasArg(const String &) { return false; }
  String uri() { return ""; }
  HTTPMethod method() { return HTTP_GET; }
  HTTPUpload &upload() {
    static HTTPUpload u;
    return u;
  }
  template <class T> size_t streamFile(T &, const String &) { return 0; }
  struct C {
    void stop() {}
    IPAddress remoteIP() { return IPAddress(); }
  };
  C client() { return C(); }
  void setContentLength(size_t) {}
  void sendContent(const String &) {}
};
