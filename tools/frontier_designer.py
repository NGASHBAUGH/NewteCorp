"""Frontier Designer: the private unit editor for Frontier Realms.

Runs a small web server on this computer only (127.0.0.1), opens the designer in your browser,
and lets "Save to game" rewrite games/frontier/js/unit-styles.js. Commit and push that file to
publish the new looks. Nobody else can save: the published site has no server behind it.

Start it with "Frontier Designer.bat" (double-click) or:  python tools/frontier_designer.py
"""
import http.server
import json
import os
import re
import socketserver
import sys
import threading
import webbrowser

HOST, PORT = "127.0.0.1", 8765
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
STYLES_FILE = os.path.join(ROOT, "games", "frontier", "js", "unit-styles.js")
PAGE = f"http://{HOST}:{PORT}/games/frontier/designer.html"
NAME = re.compile(r"^[a-z][a-zA-Z]{1,20}$")
VALUE = re.compile(r"^(#[0-9a-fA-F]{6}|[a-z]{1,20})$")
HEADER = ("/* Unit looks for Frontier Realms.\n"
          "   Written by the Frontier Designer (tools/Frontier Designer.bat). Edit them there rather than by hand. */\n"
          "window.FR = window.FR || {};\n")


def clean(data):
    """Accept only {civ: {unit: {key: short string or number}}}; anything else is rejected."""
    if not isinstance(data, dict):
        raise ValueError("expected an object")
    out = {}
    for civ, units in data.items():
        if not NAME.match(civ) or not isinstance(units, dict):
            raise ValueError(f"bad civilization {civ!r}")
        for unit, style in units.items():
            if not NAME.match(unit) or not isinstance(style, dict):
                raise ValueError(f"bad unit {unit!r}")
            row = {}
            for key, val in style.items():
                if not NAME.match(key):
                    raise ValueError(f"bad setting {key!r}")
                if isinstance(val, bool):
                    raise ValueError(f"bad value for {key}")
                if isinstance(val, (int, float)):
                    row[key] = round(float(val), 3)
                elif isinstance(val, str) and VALUE.match(val):
                    row[key] = val
                else:
                    raise ValueError(f"bad value for {key}")
            out.setdefault(civ, {})[unit] = row
    return out


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")   # always show the newest files while designing
        super().end_headers()

    def trusted(self):
        # Only pages served by this tool may use the API: the Host must be ours (stops DNS rebinding)
        # and the custom header forces a CORS preflight, which this server never approves.
        host_ok = self.headers.get("Host", "") in (f"{HOST}:{PORT}", f"localhost:{PORT}")
        return host_ok and self.headers.get("X-Frontier-Designer") == "1"

    def reply(self, code, text):
        body = text.encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "text/plain; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path == "/api/ping":
            return self.reply(200, "ok") if self.trusted() else self.reply(403, "forbidden")
        return super().do_GET()

    def do_POST(self):
        if self.path != "/api/styles" or not self.trusted():
            return self.reply(403, "forbidden")
        length = int(self.headers.get("Content-Length") or 0)
        if length <= 0 or length > 256_000:
            return self.reply(413, "too large")
        try:
            styles = clean(json.loads(self.rfile.read(length).decode("utf-8")))
        except (ValueError, json.JSONDecodeError) as err:
            return self.reply(400, f"not saved: {err}")
        text = HEADER + "FR.UNIT_STYLES = " + json.dumps(styles, indent=2, sort_keys=True) + ";\n"
        tmp = STYLES_FILE + ".tmp"
        with open(tmp, "w", encoding="utf-8", newline="\n") as f:
            f.write(text)
        os.replace(tmp, STYLES_FILE)
        count = sum(len(u) for u in styles.values())
        print(f"Saved {count} unit look{'s' if count != 1 else ''} to {os.path.relpath(STYLES_FILE, ROOT)}")
        return self.reply(200, "saved")

    def log_message(self, fmt, *args):   # keep the window quiet apart from saves
        pass


class Server(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True
    allow_reuse_address = True


def main():
    try:
        server = Server((HOST, PORT), Handler)
    except OSError:
        print(f"The designer already seems to be running. Opening {PAGE}")
        webbrowser.open(PAGE)
        return
    print("Frontier Designer is running.")
    print(f"  Open: {PAGE}")
    print("  'Save to game' writes games/frontier/js/unit-styles.js. Commit and push it to publish.")
    print("  Close this window (or press Ctrl+C) to stop.")
    if "--no-browser" not in sys.argv:
        threading.Timer(0.6, lambda: webbrowser.open(PAGE)).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
