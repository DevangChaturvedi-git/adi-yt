#!/usr/bin/env python3
"""hall-keyd: remote keys for the hall TV, sent over ADB (works inside every app, unlike an app-level remote).
Listens only on the Docker bridge (the hub calls it). One long-lived `adb shell` keeps each key ~50 ms."""
import json, subprocess, threading, time
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler

TV = '192.168.1.63:5555'; BIND = ('172.20.0.1', 8781)
KEYS = {'up': 19, 'down': 20, 'left': 21, 'right': 22, 'ok': 23, 'back': 4, 'home': 3, 'menu': 82, 'settings': 176,
        'playpause': 85, 'next': 87, 'prev': 88, 'ff': 90, 'rw': 89, 'volup': 24, 'voldown': 25, 'mute': 164, 'power': 26,
        'chup': 166, 'chdown': 167, 'input': 178}
lock = threading.Lock(); sh = [None]

def shell():
    if sh[0] and sh[0].poll() is None: return sh[0]
    subprocess.run(['adb', 'connect', TV], capture_output=True, timeout=8)
    sh[0] = subprocess.Popen(['adb', '-s', TV, 'shell'], stdin=subprocess.PIPE, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    return sh[0]

def send(cmd):
    with lock:
        for _ in range(2):
            try: p = shell(); p.stdin.write((cmd + '\n').encode()); p.stdin.flush(); return True
            except Exception: sh[0] = None; time.sleep(0.3)
    return False

class H(BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def do_POST(self):
        try: j = json.loads(self.rfile.read(int(self.headers.get('Content-Length') or 0)) or b'{}')
        except Exception: j = {}
        k = str(j.get('key', '')); ok = False
        if k in KEYS: ok = send('input keyevent %d' % KEYS[k])
        elif k == 'text':
            t = ''.join(c for c in str(j.get('v', ''))[:200] if c.isalnum() or c in ' .,-_@')
            ok = bool(t) and send("input text '%s'" % t.replace(' ', '%s'))
        b = json.dumps({'ok': ok}).encode()
        self.send_response(200 if ok else 400); self.send_header('Content-Type', 'application/json'); self.send_header('Content-Length', str(len(b))); self.end_headers(); self.wfile.write(b)

ThreadingHTTPServer(BIND, H).serve_forever()
