#!/usr/bin/env python3
"""Serves the web app to this computer only, and opens it in Chrome: python3 Software/Web/serve.py"""
import functools
import http.server
import os
import subprocess
import sys

PORT = 8472
SOFTWARE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


class Handler(http.server.SimpleHTTPRequestHandler):
    def do_GET(self):
        path = self.path.split("?")[0]
        if path == "/":
            self.send_response(302)
            self.send_header("Location", "/Web/")
            self.end_headers()
        elif path.startswith(("/Web/", "/Utilities/m32_trainer_")):
            super().do_GET()
        else:
            self.send_error(404)

    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")      # a changed file counts at the next reload
        super().end_headers()

    def log_message(self, *args):
        pass


if __name__ == "__main__":
    url = f"http://127.0.0.1:{PORT}/"
    try:
        server = http.server.ThreadingHTTPServer(("127.0.0.1", PORT), functools.partial(Handler, directory=SOFTWARE))
    except OSError as e:
        sys.exit(f"Cannot use port {PORT} ({e.strerror}). If the app is already being served, open {url}")
    print(f"Morserino is at {url} - press Ctrl+C to stop")
    if "--no-browser" not in sys.argv and subprocess.run(["open", "-a", "Google Chrome", url], stderr=subprocess.DEVNULL).returncode:
        print("Chrome was not found: open the address in your browser")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print()
