#!/usr/bin/env python3
"""hall@tv live TV list: the IPTV playlists (India, Pakistan, USA) -> adiyt/hall/tv/live.json.
Every stream is checked first, so only channels that answer right now are listed; each plays through
mediaflow-proxy (adds the headers browsers need). Runs daily from cron."""
import concurrent.futures as cf, json, os, re, subprocess, urllib.parse, urllib.request

SRC = [('India', 'https://iptv-org.github.io/iptv/countries/in.m3u')]   # the family's playlist (iptv-org India), Hindi and English
OUT = '/opt/homestack/adiyt/hall/tv/live.json'
PROXY = 'http://192.168.1.90:8889/proxy/hls?url='
GROUPS = ['News', 'Entertainment', 'General', 'Movies', 'Music', 'Kids', 'Sports', 'Comedy', 'Lifestyle', 'Documentary']
HINDI = re.compile(r'aaj tak|abp|zee|ndtv|india tv|republic|news ?18|times now|dd |sony|colors|star|sab|b4u|9x|mastii|zing|bollywood|hindi|dangal|shemaroo|goldmines|manoranjan|bharat|tv9|news nation|sansad|lok sabha', re.I)

def parse(country, name):
    raw = (urllib.request.urlopen(urllib.request.Request(name, headers={'User-Agent': 'Mozilla/5.0'}), timeout=60).read() if name.startswith('http') else subprocess.check_output(['docker', 'exec', 'threadfin', 'cat', '/home/threadfin/conf/data/' + name])).decode('utf-8', 'replace')
    out, meta = [], None
    for line in raw.splitlines():
        line = line.strip()
        if line.startswith('#EXTINF'):
            g = re.search(r'group-title="([^"]*)"', line); l = re.search(r'tvg-logo="([^"]*)"', line); tid = re.search(r'tvg-id="([^"]*)"', line)
            n = re.sub(r'\s*\((\d+p|[^)]*Geo-blocked[^)]*|[^)]*Not 24/7[^)]*)\)', '', line.rsplit(',', 1)[-1]).strip()
            meta = {'n': n, 'g': (g.group(1).split(';')[0] if g else '') or 'General', 'l': l.group(1) if l else '', 'c': country, 'id': tid.group(1) if tid else ''}
        elif line and not line.startswith('#') and meta:
            meta['src'] = line; out.append(meta); meta = None
    return out

UA = {'User-Agent': 'Mozilla/5.0 (Linux; Android 11) AppleWebKit/537.36 Chrome/120 Safari/537.36'}
def get(u, n=65536, rng=False):
    h = dict(UA)
    if rng: h['Range'] = 'bytes=0-4095'
    r = urllib.request.urlopen(urllib.request.Request(u, headers=h), timeout=7)
    return r.geturl(), r.read(n)
def alive(ch):
    # a stream counts only if a real video segment downloads: master -> variant -> first segment
    try:
        u, b = get(ch['src']); t = b.decode('utf-8', 'replace')
        if '#EXTM3U' not in t: return None
        for _ in range(2):
            lines = [l.strip() for l in t.splitlines() if l.strip() and not l.startswith('#')]
            if not lines: return None
            nxt = urllib.parse.urljoin(u, lines[0])
            if '#EXT-X-STREAM-INF' in t: u, b = get(nxt); t = b.decode('utf-8', 'replace'); continue
            _, seg = get(nxt, 4096, True)
            return ch if len(seg) > 500 else None
        return None
    except Exception:
        return None

FAMOUS = ['aaj tak', 'abp news', 'zee news', 'india tv', 'ndtv india', 'news18 india', 'tv9 bharatvarsh', 'republic bharat', 'times now navbharat', 'dd news', 'india today', 'ndtv 24x7',
    'cnn news18', 'cnn-news18', 'times now', 'republic tv', 'wion', 'mirror now', 'news nation', 'zee business', 'cnbc awaaz', 'et now',
    'sony entertainment television', 'colors', 'zee tv', 'star plus', 'sony sab', 'star bharat', '&tv', 'dd national', 'sony pal', 'colors rishtey', 'dangal', 'shemaroo tv', 'zee anmol',
    'zee cinema', 'sony max', 'star gold', '&pictures', 'colors cineplex', 'b4u movies', 'zee anmol cinema', 'goldmines', 'sony wah', 'star utsav movies',
    '9xm', 'b4u music', 'zing', 'mtv beats', 'music india', '9x jalwa', 'zoom',
    'pogo', 'cartoon network', 'hungama', 'sony yay', 'discovery kids', 'nick',
    'dd sports', 'star sports', 'sony ten', 'sony sports']
def fame(n):
    n = re.sub(r'\s+hd$', '', n.lower().strip())
    return FAMOUS.index(n) if n in FAMOUS else 999
def rank(ch):
    return (ORDER.index(ch['k']), fame(ch['n']), ch['n'].lower())

# languages come from iptv-org's database (the playlists don't carry them); the hall only watches Hindi and English
FEEDS = json.load(urllib.request.urlopen('https://iptv-org.github.io/api/feeds.json', timeout=60))
LANG = {}
for f in FEEDS:
    LANG.setdefault(f['channel'], set()).update(f.get('languages') or [])
CATS = {'News': 'News', 'Business': 'News', 'Weather': 'News', 'Legislative': 'News', 'Sports': 'Sports',
        'Entertainment': 'Entertainment', 'General': 'Entertainment', 'Series': 'Entertainment', 'Comedy': 'Entertainment', 'Lifestyle': 'Entertainment',
        'Music': 'Music', 'Movies': 'Movies', 'Classic': 'Movies', 'Kids': 'Kids', 'Animation': 'Kids', 'Family': 'Kids', 'Education': 'Kids'}
ORDER = ['News', 'Sports', 'Entertainment', 'Music', 'Movies', 'Kids', 'Others']
def lang_ok(ch):
    cid = ch.get('id', '').split('@')[0]
    langs = LANG.get(cid)
    if langs: return 'hin' in langs or 'eng' in langs
    return bool(HINDI.search(ch['n']))
chans = [ch for c, f in SRC for ch in parse(c, f) if ch['src'].startswith('http')]
chans = [ch for ch in chans if lang_ok(ch)]   # Hindi and English, from the family's playlist only
for ch in chans: ch['k'] = CATS.get(ch['g'], 'Others')
with cf.ThreadPoolExecutor(48) as ex: ok = [c for c in ex.map(alive, chans) if c]
# one entry per channel: HD first, every other working stream kept as a fallback
def nkey(n): return re.sub(r'[^a-z0-9]', '', re.sub(r'\s+hd$', '', n.lower().strip()))
groups = {}
for ch in sorted(ok, key=rank): groups.setdefault(nkey(ch['n']), []).append(ch)
final = []
for k, g in groups.items():
    g.sort(key=lambda c: (0 if c['n'].lower().endswith(' hd') else 1))
    b = g[0]; alts = [c['src'] for c in g[1:] if c['src'] != b['src']]
    final.append({'n': b['n'], 'g': b['g'], 'k': b['k'], 'l': b['l'] or next((c['l'] for c in g if c['l']), ''), 'c': b['c'], 's': b['src'], 'u': PROXY + urllib.parse.quote(b['src'], safe=''), 'a': alts[:4]})
def has_audio(u):
    try:
        out = subprocess.run(['docker', 'exec', 'jellyfin', '/usr/lib/jellyfin-ffmpeg/ffprobe', '-v', 'error', '-rw_timeout', '8000000', '-show_entries', 'stream=codec_type', '-of', 'csv=p=0', u],
                             capture_output=True, text=True, timeout=15).stdout
        return 'audio' in out if out.strip() else True   # cannot tell: keep it
    except Exception: return True
def fix_audio(c):
    if c.get('a') and not has_audio(c['s']):
        for i, a in enumerate(c['a']):
            if has_audio(a): c['a'][i] = c['s']; c['s'] = a; c['u'] = PROXY + urllib.parse.quote(a, safe=''); print('silent stream swapped:', c['n']); break
    return c
with cf.ThreadPoolExecutor(8) as ex: final = list(ex.map(fix_audio, final))
final.sort(key=lambda c: rank(dict(c, src=c['s'])))
# The default line-up, in the family's order; everything else that answers goes to live-all.json for the picker.
TOP = ['Aaj Tak', 'ABP News', 'DD News', 'Zee News', 'NDTV India', 'India TV', 'Republic Bharat', 'News18 India', 'TV9 Bharatvarsh', 'India Today', 'Times Now Navbharat', 'NDTV 24x7', 'CNN-News18', 'Times Now', 'Republic TV', 'WION', 'Mirror Now']
def key(n): return re.sub(r'[^a-z0-9]', '', re.sub(r'\s+hd$', '', n.lower().strip()))
TK = {key(t): i for i, t in enumerate(TOP)}; TK[key('CNN News18')] = TOP.index('CNN-News18')
best = {}
for ch in final:
    i = TK.get(key(ch['n']))
    if i is not None and (i not in best or ch['n'].lower().endswith(' hd')): ch['k'] = 'News'; best[i] = ch
lineup = [best[i] for i in sorted(best)]
ids = {id(c) for c in lineup}; allc = lineup + [c for c in final if id(c) not in ids]
tmpa = OUT.replace('live.json', 'live-all.json') + '.tmp'; json.dump(allc, open(tmpa, 'w')); os.replace(tmpa, tmpa[:-4])
print('all:', len(allc), 'missing from line-up:', [t for i, t in enumerate(TOP) if i not in best])
final = lineup
os.makedirs(os.path.dirname(OUT), exist_ok=True)
tmp = OUT + '.tmp'; json.dump(final, open(tmp, 'w')); os.replace(tmp, OUT)
from collections import Counter
print(f'{len(chans)} Hindi listed, {len(ok)} answering, {len(final)} kept', dict(Counter(c['k'] for c in final)))

# ---------------------------------------------------------------- programme guide (what was on, what is on, what is next)
import gzip, time, xml.etree.ElementTree as ET
from datetime import datetime
EPGS = ['https://avkb.short.gy/jioepg.xml.gz', 'https://iptv-epg.org/files/epg-in.xml.gz', 'https://www.open-epg.com/files/india3.xml.gz']
def ekey(n): n = re.sub(r'^(in|ind)\s*-\s*', '', n.strip(), flags=re.I); n = re.sub(r'\.in$', '', n, flags=re.I); return nkey(n)
def ts(v):
    try: return int(datetime.strptime(v.strip()[:20], '%Y%m%d%H%M%S %z').timestamp())
    except Exception: return 0
want = {nkey(c['n']): c['n'] for c in allc}; guide = {}; now = time.time(); lo, hi = now - 4 * 3600, now + 14 * 3600
for url in EPGS:
    try:
        raw = urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=90).read()
        try: raw = gzip.decompress(raw)
        except Exception: pass
        root = ET.fromstring(raw); ids = {}
        for c in root.iter('channel'):
            for d in c.iter('display-name'):
                k = ekey(d.text or '')
                if k in want and want[k] not in guide: ids.setdefault(c.get('id'), want[k])
        got = {}
        for p in root.iter('programme'):
            n = ids.get(p.get('channel'))
            if not n: continue
            s0, e0 = ts(p.get('start', '')), ts(p.get('stop', ''))
            if e0 < lo or s0 > hi: continue
            t = (p.findtext('title') or '').strip()
            if t: got.setdefault(n, []).append({'t': t[:80], 's': s0, 'e': e0})
        for n, l in got.items():
            if n not in guide: guide[n] = sorted(l, key=lambda x: x['s'])[:24]
        print('guide', url.split('/')[2], len(got))
    except Exception as e: print('guide failed', url, e)
tmpg = OUT.replace('live.json', 'live-epg.json') + '.tmp'; json.dump(guide, open(tmpg, 'w')); os.replace(tmpg, tmpg[:-4])
print('guide channels', len(guide), 'of', len(allc))
