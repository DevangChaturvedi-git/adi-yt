#!/usr/bin/env python3
"""adi@yt store: tiny per-user JSON + image storage for the adi@yt app (playlist covers,
home layout, saves, listening stats). Stdlib only. Lives behind Caddy at yt.adi.arpa/store/.
Every write needs a valid Invidious token (checked against Invidious, cached 10 min)."""
import json, os, re, time, threading, urllib.request, urllib.parse, urllib.error, secrets
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler

DATA = os.environ.get('DATA', '/data')
INV = os.environ.get('INVIDIOUS', 'http://invidious:3000')
OK_KEY = re.compile(r'^[A-Za-z0-9_.-]{1,80}$')
IMG_TYPES = {'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp'}
_cache, _lock = {}, threading.Lock()
ACC = os.path.join(DATA, 'accounts.json')  # TV profiles' Invidious logins (passwords never leave the server)
ACC_NAME = re.compile(r'^[a-z0-9][a-z0-9._-]{1,30}$')

class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *a, **k): return None
_op = urllib.request.build_opener(_NoRedirect)

def _req(path, data=None, cookie=None):
    h = {'User-Agent': 'adiyt-store'}
    if cookie: h['Cookie'] = cookie
    if data is not None: h['Content-Type'] = 'application/x-www-form-urlencoded'
    try:
        r = _op.open(urllib.request.Request(INV + path, data=urllib.parse.urlencode(data, doseq=True).encode() if data is not None else None, headers=h), timeout=20)
        return r.status, r.headers, r.read().decode('utf-8', 'replace')
    except urllib.error.HTTPError as e:
        return e.code, e.headers, e.read().decode('utf-8', 'replace')

def inv_token(user, pw):
    # sign in (Invidious creates the account on first sign-in when registration is open and captcha is off)
    sid = None
    for _ in range(2):  # a brand-new account sometimes answers the first sign-in with an error after creating it; the second one logs in
        st, hd, _ = _req('/login?referer=%2F&type=invidious', {'email': user, 'password': pw, 'action': 'signin'})
        for c in hd.get_all('Set-Cookie') or []:
            m = re.match(r'SID=([^;]+)', c)
            if m: sid = m.group(1)
        if sid: break
    if not sid: return None
    cookie = 'SID=' + sid
    cb = 'http://adiyt.local/cb'
    st, hd, html = _req('/authorize_token?' + urllib.parse.urlencode({'scopes': ':*', 'callback_url': cb, 'expire': int(time.time()) + 3600 * 24 * 365 * 5}), cookie=cookie)
    forms = re.findall(r'<form[\s\S]*?</form>', html); form = next((f for f in forms if 'action="/authorize_token"' in f), '')
    fields = []
    for tag in re.findall(r'<(?:input|button)[^>]*>', form):
        if tag.startswith('<input') and 'hidden' not in tag: continue
        n = re.search(r'name="([^"]+)"', tag); v = re.search(r'value="([^"]*)"', tag)
        if n: fields.append((n.group(1), v.group(1) if v else ''))
    if not fields: return None
    st, hd, _ = _req('/authorize_token', [(k, v.replace('&amp;', '&').replace('&#39;', "'").replace('&quot;', '"')) for k, v in fields], cookie=cookie)
    loc = hd.get('Location') or ''
    q = urllib.parse.parse_qs(urllib.parse.urlparse(loc).query)
    tok = q.get('token', [None])[0]
    if tok: sess_remember(tok, user)
    return tok

def account(name):
    user = re.sub(r'[^a-z0-9._-]', '', re.sub(r'\s+', '.', (name or '').strip().lower()))[:30]
    if not ACC_NAME.match(user): return 400, {'error': 'use 2–30 letters or numbers'}
    with _lock:
        accs = json.load(open(ACC)) if os.path.exists(ACC) else {}
        created = user not in accs
        pw = accs.get(user) or secrets.token_urlsafe(18)
    if created: return 403, {'error': 'new people request access with a password', 'register': True}
    tok = inv_token(user, pw)
    if not tok: return 409, {'error': 'that name is already taken on this server'} if created else {'error': 'could not sign in'}
    if created:
        with _lock:
            accs = json.load(open(ACC)) if os.path.exists(ACC) else {}
            accs[user] = pw; tmp = ACC + '.tmp'
            with open(tmp, 'w') as f: json.dump(accs, f)
            os.chmod(tmp, 0o600); os.replace(tmp, ACC)
    return 200, {'user': user, 'token': tok, 'created': created, 'nd': nd_for(user)}

OWNER = os.environ.get('OWNER', 'dualrypt')
REG = os.path.join(DATA, 'users.json')   # people who asked for access: status pending/approved/declined, their music login
ND = os.environ.get('NAVIDROME', 'http://192.168.1.90:5274')
HUB = os.environ.get('HUB', 'http://jellstrip-hub:8098')
OWNER_DEVS = [d for d in os.environ.get('OWNER_DEVICES', 'phone-cvgho537xh,phone-y82g8sevmv').split(',') if d]
_reg_hits = {}
def reg_load(): return _jload(REG, {})
def reg_save(r):
    _jsave(REG, r)
    try: os.chmod(REG, 0o600)
    except Exception: pass
def hub_notify(title, body):
    for d in OWNER_DEVS:
        try: urllib.request.urlopen(urllib.request.Request(HUB + '/send', data=json.dumps({'from': 'adiyt-store', 'fromName': 'adi@yt server', 'to': d, 'type': 'notify', 'title': title, 'body': body, 'open': 'requests'}).encode(), headers={'Content-Type': 'application/json'}), timeout=4)
        except Exception as e: print('notify', d, e, flush=True)
def nd_admin():
    a = _jload(os.path.join(DATA, 'nd-admin.json'), {})
    r = urllib.request.urlopen(urllib.request.Request(ND + '/auth/login', data=json.dumps({'username': a['user'], 'password': a['password']}).encode(), headers={'Content-Type': 'application/json'}), timeout=8)
    return {'x-nd-authorization': 'Bearer ' + json.loads(r.read())['token'], 'Content-Type': 'application/json'}
def nd_create(user, name):
    h = nd_admin(); pw = secrets.token_urlsafe(18)
    users = json.loads(urllib.request.urlopen(urllib.request.Request(ND + '/api/user', headers=h), timeout=8).read())
    old = next((u for u in users if u.get('userName', '').lower() == user), None)
    if old:   # they had a music account before: keep its likes and plays, give it a fresh password
        if old.get('isAdmin'): raise Exception('that music name belongs to an admin')
        urllib.request.urlopen(urllib.request.Request(ND + '/api/user/' + old['id'], data=json.dumps({**old, 'password': pw}).encode(), headers=h, method='PUT'), timeout=8)
        return pw
    urllib.request.urlopen(urllib.request.Request(ND + '/api/user', data=json.dumps({'userName': user, 'name': name or user, 'password': pw, 'isAdmin': False}).encode(), headers=h, method='POST'), timeout=8)
    return pw
def nd_for(user):
    """the music login a signed-in person's apps add to their own requests (anyone without one is the guest)"""
    fx = _jload(os.path.join(DATA, 'nd-fixed.json'), {})
    if user == OWNER: return fx.get('owner')
    if user == 'hall': return fx.get('guest')
    r = reg_load().get(user)
    if r and r.get('status') == 'approved' and r.get('nd_pw'): return {'u': user, **nd_creds(r['nd_pw'])}
    return None
def nd_creds(pw):
    import hashlib
    salt = secrets.token_hex(6)
    return {'t': hashlib.md5((pw + salt).encode()).hexdigest(), 's': salt}
def known_names():
    k = {OWNER, *[u for u in os.environ.get('USERS', '').split(',') if u], 'admin', 'hall', 'guest', 'jellstrip-admin'}
    if os.path.exists(ACC): k |= set(json.load(open(ACC)))
    return k
def register(ip, user, pw, name, note):
    user = (user or '').strip().lower()
    if not ACC_NAME.match(user): return 400, {'error': 'username: 2-30 lowercase letters, numbers, dots or dashes'}
    if len(pw or '') < 6: return 400, {'error': 'password: at least 6 characters'}
    now = time.time(); hits = [t for t in _reg_hits.get(ip, []) if now - t < 3600]
    if len(hits) >= 4: return 429, {'error': 'too many requests, try again later'}
    _reg_hits[ip] = hits + [now]
    with _lock:
        reg = reg_load()
        cur = reg.get(user)
        if user in known_names() or (cur and cur.get('status') != 'declined'): return 409, {'error': 'that username is taken'}
        if sum(1 for v in reg.values() if v.get('status') == 'pending') >= 20: return 429, {'error': 'too many people waiting, ask the owner'}
    if not inv_token(user, pw): return 409, {'error': 'that username is taken'}   # creates the video account (or finds it belongs to someone else)
    with _lock:
        reg = reg_load()
        reg[user] = {'status': 'pending', 'name': (name or user).strip()[:40], 'note': (note or '').strip()[:200], 'at': int(now), 'ip': ip}
        reg_save(reg)
    hub_notify('Access request', '%s (%s) wants to use adi@yt.%s' % (reg[user]['name'], user, (' "' + reg[user]['note'] + '"') if reg[user]['note'] else ''))
    return 200, {'ok': True, 'status': 'pending'}
def decide(user, action):
    with _lock:
        reg = reg_load(); r = reg.get(user)
    if not r: return 404, {'error': 'no such request'}
    if action == 'approve':
        if not r.get('nd_pw'):
            try: r['nd_pw'] = nd_create(user, r.get('name'))
            except Exception as e: return 502, {'error': 'could not make the music account: %s' % e}
        r['status'] = 'approved'; r['decided'] = int(time.time())
    elif action == 'decline': r['status'] = 'declined'; r['decided'] = int(time.time())
    elif action == 'revoke': r['status'] = 'declined'; r['decided'] = int(time.time())
    else: return 400, {'error': 'action'}
    with _lock:
        reg = reg_load(); reg[user] = r; reg_save(reg)
    return 200, {'ok': True, 'status': r['status']}
def login(user, pw):
    # sign in to an EXISTING account only (Invidious would quietly create unknown names, so check first)
    user = (user or '').strip().lower()
    known = {OWNER, *[u for u in os.environ.get('USERS', '').split(',') if u]}
    if os.path.exists(ACC): known |= set(json.load(open(ACC)))
    r = reg_load().get(user)
    if (user not in known and not r) or not pw: time.sleep(1); return 401, {'error': 'wrong username or password'}
    tok = inv_token(user, pw)
    if not tok: time.sleep(1); return 401, {'error': 'wrong username or password'}
    if r and user not in known:
        if r.get('status') == 'pending': return 403, {'error': 'waiting for approval', 'status': 'pending'}
        if r.get('status') != 'approved': return 403, {'error': 'this account was not approved', 'status': r.get('status')}
        return 200, {'user': user, 'name': r.get('name') or user, 'token': tok, 'owner': False, 'nd': nd_for(user)}
    return 200, {'user': user, 'name': user, 'token': tok, 'owner': user == OWNER, 'nd': nd_for(user)}


# ---------- JellsTrip home: TVs, their continue-watching, and "Play on TV" ----------
TVS = os.path.join(DATA, 'tvs.json'); TVSTATE = os.path.join(DATA, 'tvstate.json'); JF = os.path.join(DATA, 'jellyfin.json')
_titles = {}
def _jload(p, d):
    try: return json.load(open(p))
    except Exception: return d
def _jsave(p, v):
    tmp = p + '.tmp'
    with open(tmp, 'w') as f: json.dump(v, f)
    os.replace(tmp, p)
def _get(url, headers=None, timeout=6):
    r = urllib.request.urlopen(urllib.request.Request(url, headers=headers or {'User-Agent': 'adiyt-store'}), timeout=timeout)
    return r.read(), r.headers.get('Content-Type', '')
def vtitle(vid):
    if vid in _titles: return _titles[vid]
    try: j = json.loads(_get(INV + '/api/v1/videos/' + urllib.parse.quote(vid) + '?fields=title,author,lengthSeconds')[0])
    except Exception: j = {}
    _titles[vid] = j if j.get('title') else None
    return _titles[vid]
def jf():
    c = _jload(JF, {})
    return c if c.get('url') and c.get('key') and c.get('user') else None
# ---------- guest TVs (the hall TV): everything they do is the guest account, never the owner's ----------
GUESTF = os.path.join(DATA, 'guest.json')   # {"tvs": {"192.168.1.63": {"user": "hall", "ips": [], "inv": token, "jf": {url,key,user}}}} (root-only)
def guest_of(ip):
    for tip, g in _jload(GUESTF, {}).get('tvs', {}).items():
        if ip == tip or ip in (g.get('ips') or []): return tip, g
    if ip in _jload(TVS, {}):   # every TV in the house is the guest, not just the first one set up
        for tip, g in _jload(GUESTF, {}).get('tvs', {}).items(): return tip, g
    return None, None
def is_guest(ip): return guest_of(ip)[1] is not None

def jf_resume(c=None):
    c = c or jf()
    if not c: return []
    try:
        j = json.loads(_get(c['url'] + '/Users/' + c['user'] + '/Items/Resume?Limit=8&MediaTypes=Video&Fields=SeriesName', {'X-Emby-Token': c['key']})[0])
    except Exception: return []
    out = []
    for it in j.get('Items', []):
        ud = it.get('UserData') or {}; ticks = it.get('RunTimeTicks') or 0
        name = it.get('Name', ''); sub = it.get('SeriesName') or str(it.get('ProductionYear') or '')
        if it.get('Type') == 'Episode': sub = '%s · S%sE%s' % (it.get('SeriesName', ''), it.get('ParentIndexNumber', '?'), it.get('IndexNumber', '?'))
        out.append({'src': 'jellyfin', 'id': it.get('Id'), 'title': name, 'sub': sub, 'pct': round(100 * (ud.get('PlaybackPositionTicks') or 0) / ticks) if ticks else 0,
                    'img': '/store/jfimg/' + it.get('Id', '')})
    return out
NOWP = {}   # what each phone / Mac is playing: ip -> {...}
_status = {'at': 0, 'v': None}
SERVICES = [('YouTube', INV + '/api/v1/stats'), ('Music', 'http://192.168.1.90:5274/rest/ping?f=json'),
            ('Jellyfin', 'http://192.168.1.90:8096/System/Ping'), ('Ad blocking', 'dns:192.168.1.50')]
def _up(url):
    if url.startswith('dns:'):
        import socket
        q = b'\x12\x34\x01\x00\x00\x01\x00\x00\x00\x00\x00\x00\x07example\x03com\x00\x00\x01\x00\x01'
        try:
            so = socket.socket(socket.AF_INET, socket.SOCK_DGRAM); so.settimeout(3); so.sendto(q, (url[4:], 53)); so.recv(512); so.close(); return True
        except Exception: return False
    try: urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'adiyt-store'}), timeout=3); return True
    except urllib.error.HTTPError: return True        # it answered
    except Exception: return False
def server_status():
    if _status['v'] and time.time() - _status['at'] < 60: return _status['v']
    import shutil
    du = shutil.disk_usage(DATA)
    out = {'services': [{'name': n, 'up': _up(u)} for n, u in SERVICES],
           'disk': {'used_pct': round(100 * du.used / du.total), 'free_gb': round(du.free / 1e9)}}
    cfg = _jload(os.path.join(DATA, 'home.json'), {})
    if cfg.get('lat') is not None:
        try:
            w = json.loads(_get('https://api.open-meteo.com/v1/forecast?latitude=%s&longitude=%s&current=temperature_2m,weather_code&daily=temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=1' % (cfg['lat'], cfg['lon']))[0])
            out['weather'] = {'place': cfg.get('place', ''), 'temp': round(w['current']['temperature_2m']), 'code': w['current']['weather_code'],
                              'hi': round(w['daily']['temperature_2m_max'][0]), 'lo': round(w['daily']['temperature_2m_min'][0])}
        except Exception: pass
    _status.update(at=time.time(), v=out); return out
def now_for(ip):
    tvs = _jload(TVS, {}); best = None
    for src, n in NOWP.items():
        if src == ip or src in tvs or not n.get('playing') or time.time() - n['at'] > 600: continue
        if not best or n['at'] > best['at']: best = n
    if not best: return None
    b = dict(best); b['t'] = int(b['t'] + (time.time() - b['at'])); return b
def offer_all(n):
    for ip, tv in _jload(TVS, {}).items():
        if is_guest(ip) or not tv.get('port'): continue
        if time.time() - tv['seen'] > 7 * 86400: continue
        def go(ip=ip, port=tv['port']):
            try: urllib.request.urlopen(urllib.request.Request('http://%s:%d/offer' % (ip, port), data=json.dumps(n).encode(), headers={'Content-Type': 'application/json'}), timeout=4)
            except Exception: pass
        threading.Thread(target=go, daemon=True).start()
# ---------- JellsTrip Connect: the TV's live state and a command channel to adi@tv (long-poll, no polling) ----------
_cv = threading.Condition()
PLAY = {}    # tv ip -> {'ver': n, 'state': {...}, 'at': t}
CMDS = {}    # tv ip -> [cmd, ...]
ADI_SEEN = {}  # tv ip -> last time adi@tv was waiting for commands
def tv_send_launcher(ip, path, payload, timeout=4):
    tv = _jload(TVS, {}).get(ip)
    if not tv: return None
    try:
        r = urllib.request.urlopen(urllib.request.Request('http://%s:%d%s' % (ip, tv['port'], path), data=json.dumps(payload).encode(), headers={'Content-Type': 'application/json'}), timeout=timeout)
        return json.loads(r.read() or b'{}')
    except Exception: return None
def adi_alive(ip): return time.time() - ADI_SEEN.get(ip, 0) < 35
def push_cmd(ip, cmd):
    with _cv:
        CMDS.setdefault(ip, []).append(cmd); CMDS[ip] = CMDS[ip][-30:]; _cv.notify_all()
def tv_route(ip, j):
    """one Connect command for a TV: through its home screen when that is the right path, otherwise to adi@tv"""
    c = j.get('cmd', '')
    if not (_jload(TVS, {}).get(ip) or {}).get('port'):
        # a TV with only the native adi@tv (no home launcher): everything goes to the app
        push_cmd(ip, j); return 200, {'ok': True}
    if c in ('vol', 'volset', 'volup', 'voldown', 'mute', 'home', 'settings'):
        r = tv_send_launcher(ip, '/key', {'key': c, 'v': j.get('v')})
        return (200, r) if r is not None else (502, {'error': 'the TV did not answer'})
    st = (PLAY.get(ip) or {}).get('state') or {}
    fresh = adi_alive(ip) and time.time() - (PLAY.get(ip) or {}).get('at', 0) < 40
    if c == 'playnow':
        # adi@tv is open on the screen: hand it the item directly (no app switch). Otherwise the home screen opens it.
        if adi_alive(ip) and st.get('visible'): push_cmd(ip, j); return 200, {'ok': True}
        r = tv_send_launcher(ip, '/play', {'kind': j.get('kind'), 'id': j.get('id'), 't': j.get('t', 0), 'title': j.get('title', '')})
        if r is None: push_cmd(ip, j)
        return 200, {'ok': True}
    if c == 'text':
        r = tv_send_launcher(ip, '/key', {'key': 'text', 'v': j.get('text', '')})
        if r is not None and r.get('typed'): return 200, r
        # no text box on the TV: adi@tv searches for it
        tv_send_launcher(ip, '/play', {'kind': 'open'}); push_cmd(ip, j)
        return 200, {'ok': True, 'via': 'adi'}
    if c == 'key' and not (fresh and st.get('visible')):
        r = tv_send_launcher(ip, '/key', {'key': j.get('key'), 'v': ''})
        return (200, r) if r is not None else (502, {'error': 'the TV did not answer'})
    if c == 'share' and is_guest(ip):   # a guest TV shows photos and videos in its own home screen viewer
        r = tv_send_launcher(ip, '/show', {k: j.get(k) for k in ('what', 'url', 'file', 'fromName')})
        return (200, {'ok': True}) if r is not None else (502, {'error': 'the TV did not answer'})
    if c in ('search', 'login'): tv_send_launcher(ip, '/play', {'kind': 'open'})
    push_cmd(ip, j)
    return 200, {'ok': True}

def home_for(ip, name, port):
    with _lock:
        tvs = _jload(TVS, {})
        if name and port: tvs[ip] = {'name': name[:40], 'port': int(port), 'seen': int(time.time())}; _jsave(TVS, tvs)
        st = _jload(TVSTATE, {}).get(ip, {})
    cont = []
    for x in sorted(st.get('items', []), key=lambda x: -x.get('at', 0))[:8]:
        v = vtitle(x.get('id', ''))
        if not v: continue
        cont.append({'src': 'adi', 'id': x['id'], 't': int(x.get('t', 0)), 'title': v['title'], 'sub': v.get('author', ''),
                     'pct': round(100 * x.get('t', 0) / x['len']) if x.get('len') else 0, 'img': '/vi/' + x['id'] + '/mqdefault.jpg'})
    g = guest_of(ip)[1]
    if g: return {'ok': True, 'cont': cont + jf_resume(g.get('jf')), 'now': None, 'guest': g.get('user', 'hall')}
    return {'ok': True, 'cont': cont + jf_resume(), 'now': now_for(ip)}

# which account a token really belongs to: its Invidious session id -> username
# (sessions-db.json is refreshed from Invidious every minute by cron; sessions-minted.json is what this store signs in itself)
SESSF, MINTF = os.path.join(DATA, 'sessions-db.json'), os.path.join(DATA, 'sessions-minted.json')
_sess = {'at': 0, 'm': {}}
def _sid(auth):
    try:
        t = auth.split(' ', 1)[1] if auth.startswith('Bearer ') else auth
        return json.loads(urllib.parse.unquote(t)).get('session')
    except Exception: return None
def sess_remember(tok, user):
    sid = _sid(tok)
    if not sid: return
    with _lock:
        m = _jload(MINTF, {}); m[sid] = user; _jsave(MINTF, dict(list(m.items())[-2000:]))
    _sess['at'] = 0
def sess_user(auth):
    sid = _sid(auth)
    if not sid: return None
    for fresh in (False, True):
        if fresh or time.time() - _sess['at'] > 30:
            m = _jload(SESSF, {}) or {}; m.update(_jload(MINTF, {})); _sess.update(at=time.time(), m=m)
        u = _sess['m'].get(sid)
        if u: return u
    return None
def user_ok(user, auth):
    if not OK_KEY.match(user or '') or not auth: return False
    if sess_user(auth) != user: return False   # a valid token only speaks for its own account
    k = user + '|' + auth
    with _lock:
        t = _cache.get(k)
        if t and t > time.time(): return True
    try:
        r = urllib.request.urlopen(urllib.request.Request(INV + '/api/v1/auth/preferences', headers={'Authorization': auth}), timeout=8)
        good = r.status == 200
    except Exception:
        good = False
    if good:
        with _lock: _cache[k] = time.time() + 600
    return good

class H(BaseHTTPRequestHandler):
    server_version = 'adiyt-store/1'
    def log_message(self, *a): pass
    def send(self, code, body=b'', ctype='application/json', extra=None):
        self.send_response(code); self.send_header('Content-Type', ctype); self.send_header('Content-Length', str(len(body)))
        self.send_header('Cache-Control', 'no-store' if ctype == 'application/json' else 'public, max-age=31536000, immutable')
        for k, v in (extra or {}).items(): self.send_header(k, v)
        self.end_headers(); self.wfile.write(body)
    def ip(self):
        return (self.headers.get('X-Tv-Ip') or (self.headers.get('X-Forwarded-For') or '').split(',')[0].strip() or self.client_address[0])
    def dev(self):
        # the TV's own address, sent by the native adi@tv (all TVs share the guest identity, but each has its own queue and state)
        d = (self.headers.get('X-Adi-Dev') or '').strip()
        return d if re.match(r'^192\.168\.\d{1,3}\.\d{1,3}$', d) else self.ip()
    def qs(self): return dict(urllib.parse.parse_qsl(self.path.split('?', 1)[1])) if '?' in self.path else {}
    def parts(self): return [p for p in self.path.split('?')[0].split('/') if p]
    def authed(self):
        g = guest_of(self.ip())[1]
        u = g.get('user', 'hall') if g else self.headers.get('X-User', '')   # a guest TV is always its guest account, whatever it claims
        return u if user_ok(u, self.headers.get('Authorization', '')) else None
    def body(self, limit):
        n = int(self.headers.get('Content-Length') or 0)
        if n > limit: return None
        return self.rfile.read(n)

    def do_GET(self):
        p = self.parts()
        if p == ['health']: return self.send(200, b'{"ok":true}')
        if p == ['hallphotos'] or (len(p) == 2 and p[0] == 'hallphoto' and OK_KEY.match(p[1])):
            # the hall TV's photos: only an Immich album shared by link (guest.json "immich": {"base", "key"}), never the whole library
            g = guest_of(self.ip())[1]; im = (g or {}).get('immich') or {}
            if not g or not im.get('key'): return self.send(404, b'[]')
            try:
                if p[0] == 'hallphotos':
                    j = json.loads(_get(im['base'] + '/api/shared-links/me?key=' + urllib.parse.quote(im['key']), timeout=10)[0])
                    ids = [a['id'] for a in (j.get('assets') or (j.get('album') or {}).get('assets') or []) if a.get('type') == 'IMAGE']
                    return self.send(200, json.dumps(['/store/hallphoto/' + i for i in ids[:400]]).encode())
                data, ct = _get(im['base'] + '/api/assets/' + p[1] + '/thumbnail?size=preview&key=' + urllib.parse.quote(im['key']), timeout=15)
                return self.send(200, data, ct or 'image/jpeg')
            except Exception: return self.send(502, b'[]')
        if p == ['guest']:   # only a guest TV gets its session (its own guest logins); everyone else gets 404
            g = guest_of(self.ip())[1]
            if not g: return self.send(404, b'{}')
            jfc = g.get('jf') or {}
            return self.send(200, json.dumps({'user': g.get('user', 'hall'), 'name': g.get('name', 'Hall TV'), 'token': g.get('inv', ''),
                                              'jf': {'base': g.get('jf_lan', ''), 'token': jfc.get('key', ''), 'user': jfc.get('user', '')},
                                              'prefs': g.get('prefs', {})}).encode())
        if p == ['home']:
            q = self.qs(); return self.send(200, json.dumps(home_for(self.ip(), q.get('name', ''), q.get('port', ''))).encode())
        if p == ['tvplay']:
            q = self.qs(); ip = q.get('ip', ''); ver = int(q.get('ver', '-1') or -1); end = time.time() + min(25, float(q.get('wait', '0') or 0))
            with _cv:
                while PLAY.get(ip, {}).get('ver', 0) <= ver and time.time() < end: _cv.wait(max(0.1, end - time.time()))
                cur = dict(PLAY.get(ip, {'ver': 0, 'state': None, 'at': 0}))
            cur['age'] = time.time() - cur.get('at', 0); cur['adi'] = adi_alive(ip)
            return self.send(200, json.dumps(cur).encode())
        if p == ['tvreg']:
            d = self.dev(); name = (self.qs().get('name') or 'TV').strip()[:40] or 'TV'
            with _lock:
                tvs = _jload(TVS, {}); cur = tvs.get(d) or {'name': name, 'port': 0}
                if not cur.get('port'): cur['name'] = name
                cur['seen'] = int(time.time()); tvs[d] = cur; _jsave(TVS, tvs)
            return self.send(200, json.dumps({'ok': True, 'ip': d, 'name': cur['name']}).encode())
        if p == ['tvcmd']:
            ip = self.dev(); end = time.time() + min(25, float(self.qs().get('wait', '0') or 0))
            ADI_SEEN[ip] = time.time()
            with _cv:
                while not CMDS.get(ip) and time.time() < end: _cv.wait(max(0.1, end - time.time()))
                out = CMDS.pop(ip, [])
            ADI_SEEN[ip] = time.time()
            return self.send(200, json.dumps(out).encode())
        if p == ['status']: return self.send(200, json.dumps(server_status()).encode())
        if p == ['ndme']:
            u = self.authed()
            if not u: return self.send(401, b'{"error":"login"}')
            n = nd_for(u)
            return self.send(200 if n else 404, json.dumps(n or {}).encode())
        if p == ['regstatus']:
            r = reg_load().get(self.qs().get('user', '').strip().lower())
            return self.send(200, json.dumps({'status': (r or {}).get('status', 'none')}).encode())
        if p == ['requests']:
            if self.authed() != OWNER: return self.send(403, b'{"error":"owner only"}')
            out = [{'user': k, **{f: v.get(f) for f in ('status', 'name', 'note', 'at', 'decided')}} for k, v in reg_load().items()]
            out.sort(key=lambda x: (x['status'] != 'pending', -(x.get('at') or 0)))
            return self.send(200, json.dumps(out).encode())
        if p == ['tvs']:
            print('tvs from', self.ip(), flush=True)
            tvs = _jload(TVS, {}); now = time.time()
            return self.send(200, json.dumps([{'ip': k, 'name': v['name'], 'fresh': now - v['seen'] < 7 * 86400} for k, v in sorted(tvs.items(), key=lambda kv: -kv[1]['seen'])]).encode())
        if len(p) == 2 and p[0] == 'jfimg' and OK_KEY.match(p[1]):
            c = jf()
            if not c: return self.send(404, b'{}')
            try: data, ct = _get(c['url'] + '/Items/' + p[1] + '/Images/Primary?maxWidth=480&quality=80', {'X-Emby-Token': c['key']})
            except Exception: return self.send(404, b'{}')
            return self.send(200, data, ct or 'image/jpeg')
        if len(p) == 3 and p[0] == 'img' and OK_KEY.match(p[1]) and OK_KEY.match(p[2]):
            for ext, ct in (('.jpg', 'image/jpeg'), ('.png', 'image/png'), ('.webp', 'image/webp')):
                f = os.path.join(DATA, p[1], 'img', p[2] + ext)
                if os.path.exists(f): return self.send(200, open(f, 'rb').read(), ct)
            return self.send(404, b'{}')
        if len(p) == 2 and p[0] == 'kv' and OK_KEY.match(p[1]):
            u = self.authed()
            if not u: return self.send(401, b'{"error":"login"}')
            f = os.path.join(DATA, u, 'kv', p[1] + '.json')
            return self.send(200, open(f, 'rb').read()) if os.path.exists(f) else self.send(404, b'null')
        if p == ['kv']:
            u = self.authed()
            if not u: return self.send(401, b'{"error":"login"}')
            d = os.path.join(DATA, u, 'kv'); out = {}
            if os.path.isdir(d):
                for n in os.listdir(d):
                    if n.endswith('.json'): out[n[:-5]] = int(os.path.getmtime(os.path.join(d, n)) * 1000)
            return self.send(200, json.dumps(out).encode())
        self.send(404, b'{}')

    def do_POST(self):
        if self.parts() == ['tvstate']:
            b = self.body(64 << 10)
            try: items = [{'id': str(x['id'])[:20], 't': float(x.get('t', 0)), 'len': float(x.get('len', 0)), 'at': int(x.get('at', 0))} for x in json.loads(b or b'{}').get('items', [])[:30] if OK_KEY.match(str(x.get('id', '')))]
            except Exception: return self.send(400, b'{"error":"json"}')
            with _lock:
                st = _jload(TVSTATE, {}); st[self.ip()] = {'items': items, 'at': int(time.time())}; _jsave(TVSTATE, st)
            return self.send(204, b'')
        if self.parts() == ['cast']:
            b = self.body(8192)
            try: j = json.loads(b or b'{}')
            except Exception: return self.send(400, b'{"error":"json"}')
            tv = _jload(TVS, {}).get(str(j.get('ip', '')))
            print('cast from', self.ip(), '->', j.get('ip'), j.get('kind'), j.get('id'), flush=True)
            if not tv: return self.send(404, b'{"error":"that TV has not checked in"}')
            msg = json.dumps({k: j[k] for k in ('app', 'kind', 'id', 't', 'title') if k in j}).encode()
            try:
                r = urllib.request.urlopen(urllib.request.Request('http://%s:%d/play' % (j['ip'], tv['port']), data=msg, headers={'Content-Type': 'application/json'}), timeout=5)
                return self.send(200, json.dumps({'ok': True, 'tv': tv['name']}).encode())
            except Exception as e: return self.send(502, json.dumps({'error': 'the TV did not answer — is it on?'}).encode())
        if self.parts() == ['tvplay']:
            b = self.body(64 << 10)
            try: st = json.loads(b or b'{}')
            except Exception: return self.send(400, b'{}')
            ip = self.dev()
            with _cv:
                PLAY[ip] = {'ver': PLAY.get(ip, {}).get('ver', 0) + 1, 'state': st, 'at': time.time()}
                _cv.notify_all()
            return self.send(204, b'')
        if self.parts() == ['tvcmd']:
            b = self.body(16 << 10)
            try: j = json.loads(b or b'{}'); ip = str(j.pop('ip', ''))
            except Exception: return self.send(400, b'{}')
            if ip not in _jload(TVS, {}): return self.send(404, b'{"error":"unknown TV"}')
            code, r = tv_route(ip, j)
            return self.send(code, json.dumps(r).encode())
        if self.parts() == ['nowplaying']:
            b = self.body(8192)
            try: j = json.loads(b or b'{}')
            except Exception: return self.send(400, b'{}')
            ip = self.ip(); prev = NOWP.get(ip) or {}
            n = {k: str(j.get(k, ''))[:300] for k in ('kind', 'id', 'title', 'author', 'img', 'from')}
            n.update(t=float(j.get('t') or 0), at=time.time(), playing=j.get('ev') != 'pause', ip=ip)
            # offer "Play here" on the TVs when this device starts something new after a break (not on every next song)
            fresh_start = j.get('ev') == 'start' and (not prev or time.time() - prev.get('at', 0) > 300)
            NOWP[ip] = n
            if fresh_start and ip not in _jload(TVS, {}): offer_all(n)
            return self.send(204, b'')
        if self.parts() == ['tvkey']:
            b = self.body(1024)
            try: j = json.loads(b or b'{}'); tv = _jload(TVS, {}).get(str(j.get('ip', '')))
            except Exception: return self.send(400, b'{}')
            if not tv: return self.send(404, b'{"error":"unknown TV"}')
            try:
                urllib.request.urlopen(urllib.request.Request('http://%s:%d/key' % (j['ip'], tv['port']), data=json.dumps({'key': str(j.get('key', ''))[:20]}).encode(), headers={'Content-Type': 'application/json'}), timeout=4)
                return self.send(200, b'{"ok":true}')
            except Exception: return self.send(502, b'{"error":"the TV did not answer"}')
        if self.parts() == ['tvlog']:
            b = self.body(4096) or b''
            try:
                j = json.loads(b); line = json.dumps({'t': time.strftime('%Y-%m-%d %H:%M:%S'), **{k: str(j.get(k, ''))[:600] for k in ('kind', 'msg', 'at', 'app', 'ua')}})
                p = os.path.join(DATA, 'tvlog.txt')
                if os.path.exists(p) and os.path.getsize(p) > 300_000: os.replace(p, p + '.1')
                with _lock, open(p, 'a') as f: f.write(line + '\n')
            except Exception: pass
            return self.send(204, b'')
        if self.parts() == ['login']:
            b = self.body(4096)
            try: j = json.loads(b or b'{}')
            except Exception: return self.send(400, b'{"error":"json"}')
            code, out = login(str(j.get('user', '')), str(j.get('password', '')))
            return self.send(code, json.dumps(out).encode())
        if self.parts() == ['register']:
            b = self.body(4096)
            try: j = json.loads(b or b'{}')
            except Exception: return self.send(400, b'{"error":"json"}')
            code, out = register(self.ip(), str(j.get('user', '')), str(j.get('password', '')), str(j.get('name', '')), str(j.get('note', '')))
            return self.send(code, json.dumps(out).encode())
        if len(self.parts()) == 2 and self.parts()[0] == 'requests':
            if self.authed() != OWNER: return self.send(403, b'{"error":"owner only"}')
            try: act = json.loads(self.body(1024) or b'{}').get('action', '')
            except Exception: return self.send(400, b'{}')
            code, out = decide(self.parts()[1].lower(), act)
            return self.send(code, json.dumps(out).encode())
        if self.parts() == ['account']:
            b = self.body(4096)
            try: name = json.loads(b or b'{}').get('name', '')
            except Exception: return self.send(400, b'{"error":"json"}')
            code, out = account(name)
            return self.send(code, json.dumps(out).encode())
        self.send(404, b'{}')

    def do_PUT(self):
        p = self.parts(); u = self.authed()
        if not u: return self.send(401, b'{"error":"login"}')
        if len(p) == 2 and p[0] == 'kv' and OK_KEY.match(p[1]):
            b = self.body(4 << 20)
            if b is None: return self.send(413, b'{"error":"too big"}')
            try: json.loads(b)
            except Exception: return self.send(400, b'{"error":"json"}')
            d = os.path.join(DATA, u, 'kv'); os.makedirs(d, exist_ok=True)
            tmp = os.path.join(d, '.' + p[1] + '.tmp'); open(tmp, 'wb').write(b); os.replace(tmp, os.path.join(d, p[1] + '.json'))
            return self.send(200, b'{"ok":true}')
        if len(p) == 2 and p[0] == 'img' and OK_KEY.match(p[1]):
            ext = IMG_TYPES.get((self.headers.get('Content-Type') or '').split(';')[0])
            if not ext: return self.send(415, b'{"error":"jpeg/png/webp only"}')
            b = self.body(6 << 20)
            if b is None: return self.send(413, b'{"error":"too big"}')
            d = os.path.join(DATA, u, 'img'); os.makedirs(d, exist_ok=True)
            for e in IMG_TYPES.values():
                try: os.remove(os.path.join(d, p[1] + e))
                except FileNotFoundError: pass
            open(os.path.join(d, p[1] + ext), 'wb').write(b)
            return self.send(200, json.dumps({'url': f'/store/img/{u}/{p[1]}?v={int(time.time())}'}).encode())
        self.send(404, b'{}')

    def do_DELETE(self):
        p = self.parts(); u = self.authed()
        if not u: return self.send(401, b'{"error":"login"}')
        if len(p) == 2 and p[0] in ('kv', 'img') and OK_KEY.match(p[1]):
            d = os.path.join(DATA, u, p[0])
            for e in (['.json'] if p[0] == 'kv' else list(IMG_TYPES.values())):
                try: os.remove(os.path.join(d, p[1] + e))
                except FileNotFoundError: pass
            return self.send(200, b'{"ok":true}')
        self.send(404, b'{}')

if __name__ == '__main__':
    os.makedirs(DATA, exist_ok=True)
    ThreadingHTTPServer(('0.0.0.0', 8099), H).serve_forever()
