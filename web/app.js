/* adi@yt — front end for the JellsTrip Invidious server (v3). */
(() => {
'use strict';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const view = $('#view'), shell = $('#shell'), dockEl = $('#player-dock');
const LS = {
  get(k, d) { try { const v = localStorage.getItem('adiyt.' + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('adiyt.' + k, JSON.stringify(v)); } catch {} },
  del(k) { try { localStorage.removeItem('adiyt.' + k); } catch {} },
};
const SS = {
  get(k) { try { const v = JSON.parse(sessionStorage.getItem('adiyt.' + k)); return v && v.exp > Date.now() ? v.val : null; } catch { return null; } },
  set(k, val, ttlMin = 30) { try { sessionStorage.setItem('adiyt.' + k, JSON.stringify({ val, exp: Date.now() + ttlMin * 60000 })); } catch {} },
};
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const P = () => window.AdiPlayer;
const TOUCH = matchMedia('(pointer: coarse)').matches; document.documentElement.classList.toggle('touch', TOUCH);
const hashParams = () => new URLSearchParams(location.hash.split('?')[1] || '');

/* ---------- auth ---------- */
(() => { const u = new URL(location.href); const t = u.searchParams.get('token'); if (t) { LS.set('token', t); u.searchParams.delete('token'); window.history.replaceState(null, '', u.pathname + (u.hash || '#/feed')); } })();
let token = LS.get('token', null);
const userName = () => LS.get('user', 'dualrypt');
/* ---------- each person's own music login; anything without one plays as the guest ---------- */
function ndQ() { const n = LS.get('ndq', ''); return n ? n + '&' : ''; }
function ndStr(n) { return 'u=' + encodeURIComponent(n.u) + '&t=' + n.t + '&s=' + n.s + '&v=1.16.1&c=adiyt'; }
async function ndSync() {
  if (!token) { LS.del('ndq'); return; }
  try {
    const r = await fetch('/store/ndme', { headers: { Authorization: 'Bearer ' + token, 'X-User': userName() } });
    if (r.ok) LS.set('ndq', ndStr(await r.json())); else if (r.status === 404 || r.status === 401) LS.del('ndq');
  } catch {}
}
var ndReady = ndSync();
const EMOJIS = ['🧑‍💻', '🦊', '🐼', '🚀', '⚡', '🎧', '🛠️', '🏎️', '🌙', '👾', '🐉', '🍜'];
const myEmoji = () => LS.get('emoji', '🧑‍💻');
const login = () => authSheet();
/* ---------- sign in / request access: new people wait for the owner's approval ---------- */
var authPw = '';
function authSheet(step) {
  step = step || (LS.get('pendU', '') ? 'wait' : 'in');
  document.querySelector('.auth')?.remove();
  const ov = document.createElement('div'); ov.className = 'auth'; document.body.appendChild(ov);
  let timer = 0, err = '', busy = false;
  const close = () => { clearTimeout(timer); ov.classList.add('out'); setTimeout(() => ov.remove(), 180); };
  ov.addEventListener('mousedown', (e) => { if (e.target === ov) close(); });
  ov.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); if (e.key === 'Enter' && e.target.matches('input')) ov.querySelector('.auth-go')?.click(); });
  const inp = (id, ph, type, v, ac) => `<input class="auth-in" id="${id}" type="${type || 'text'}" placeholder="${ph}" value="${esc(v || '')}" autocomplete="${ac || 'off'}" autocapitalize="off" spellcheck="false">`;
  const val = (id) => (ov.querySelector('#' + id)?.value || '').trim();
  const post = async (path, body) => { try { const r = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); return [r.status, await r.json().catch(() => ({}))]; } catch { return [0, {}]; } };
  const msg = (j, code) => code === 0 ? "Can't reach the server." : String(j.error || 'That did not work').replace(/^./, (c) => c.toUpperCase());
  const signedIn = (j) => {
    token = j.token; LS.set('token', j.token); LS.set('user', j.user); if (j.nd) LS.set('ndq', ndStr(j.nd)); else LS.del('ndq');
    LS.del('pendU'); authPw = ''; ndReady = Promise.resolve(); apiMem.clear(); close(); renderWho(); toast('Signed in as ' + j.user); route();
  };
  const draw = (s, keep) => {
    step = s; clearTimeout(timer);
    const u = keep?.u ?? val('a-u'), name = keep?.n ?? val('a-n');
    let h;
    if (s === 'wait') h = `<div class="mono auth-k">ADI@YT</div><h2>Waiting for approval</h2><p class="sub">Your request reached the owner. Keep this open or come back later. You'll go straight in once it's approved.</p>
      <div class="auth-wait"><i></i><span class="mono">@${esc(LS.get('pendU', ''))}</span></div><button class="auth-alt" data-a="other" type="button">Use another account</button>`;
    else if (s === 'ask') h = `<div class="mono auth-k">ADI@YT</div><h2>Request access</h2><p class="sub">Pick a username and password. The owner approves new people before they can listen or watch.</p>
      ${inp('a-n', 'Your name', 'text', name, 'name')}${inp('a-u', 'Username', 'text', u, 'username')}${inp('a-p', 'Password (6+ characters)', 'password', '', 'new-password')}${inp('a-note', 'Note for the owner (optional)')}
      ${err ? `<div class="auth-err">${esc(err)}</div>` : ''}<button class="auth-go" type="button">${busy ? 'Sending…' : 'Send request'}</button><button class="auth-alt" data-a="in" type="button">I already have an account</button>`;
    else h = `<div class="mono auth-k">ADI@YT</div><h2>Who's watching?</h2><p class="sub">Sign in to your profile. Your likes, history and subscriptions follow it on every device.</p>
      ${inp('a-u', 'Username', 'text', u, 'username')}${inp('a-p', 'Password', 'password', '', 'current-password')}
      ${err ? `<div class="auth-err">${esc(err)}</div>` : ''}<button class="auth-go" type="button">${busy ? 'Signing in…' : 'Continue'}</button><button class="auth-alt" data-a="ask" type="button">New here? <b>Request access</b></button>`;
    ov.innerHTML = `<div class="auth-card" role="dialog" aria-modal="true"><button class="auth-x" type="button" aria-label="Close"></button>${h}</div>`;
    ov.querySelector('.auth-x').onclick = close;
    ov.querySelectorAll('[data-a]').forEach((b) => b.onclick = () => { err = ''; if (b.dataset.a === 'other') { LS.del('pendU'); authPw = ''; } draw(b.dataset.a === 'other' ? 'in' : b.dataset.a, { u: b.dataset.a === 'other' ? '' : val('a-u'), n: val('a-n') }); });
    (ov.querySelector('.auth-in[value=""]') || ov.querySelector('.auth-in'))?.focus();
    const go = ov.querySelector('.auth-go');
    if (go) go.onclick = async () => {
      if (busy) return;
      const uu = val('a-u').toLowerCase(), pw = ov.querySelector('#a-p')?.value || '';
      if (uu.length < 2) { err = 'Enter a username'; return draw(step); }
      busy = true; err = ''; draw(step, { u: uu, n: val('a-n') }); ov.querySelector('#a-p') && (ov.querySelector('#a-p').value = pw);
      if (step === 'ask') {
        const [c, j] = await post('/store/register', { user: uu, password: pw, name: val('a-n'), note: val('a-note') }); busy = false;
        if (c >= 200 && c < 300) { LS.set('pendU', uu); authPw = pw; return draw('wait'); }
        err = msg(j, c); return draw('ask', { u: uu });
      }
      const [c, j] = await post(pw ? '/store/login' : '/store/account', pw ? { user: uu, password: pw } : { name: uu }); busy = false;
      if (c === 200 && j.token) return signedIn(j);
      if (c === 403 && j.status === 'pending') { LS.set('pendU', uu); authPw = pw; return draw('wait'); }
      err = c === 403 && j.register ? 'Enter your password, or request access below.' : msg(j, c); draw('in', { u: uu });
    };
    if (s === 'wait') {
      const poll = async () => {
        const pu = LS.get('pendU', ''); if (!pu || !ov.isConnected) return;
        const st = await fetch('/store/regstatus?user=' + encodeURIComponent(pu)).then((r) => r.json()).catch(() => ({}));
        if (st.status === 'approved') {
          if (authPw) { const [c, j] = await post('/store/login', { user: pu, password: authPw }); if (c === 200 && j.token) return signedIn(j); }
          LS.del('pendU'); err = "You're approved. Sign in to continue."; return draw('in', { u: pu });
        }
        if (st.status === 'declined' || st.status === 'none') { LS.del('pendU'); err = 'Your request was not approved.'; return draw('in', { u: '' }); }
        timer = setTimeout(poll, 6000);
      };
      timer = setTimeout(poll, 1500);
    }
  };
  draw(step);
}
/* ---------- owner: who asked for access ---------- */
async function requestsSheet() {
  document.querySelector('.auth')?.remove();
  const ov = document.createElement('div'); ov.className = 'auth'; document.body.appendChild(ov);
  const close = () => { ov.classList.add('out'); setTimeout(() => ov.remove(), 180); };
  ov.addEventListener('mousedown', (e) => { if (e.target === ov) close(); });
  const hdr = { Authorization: 'Bearer ' + token, 'X-User': userName() };
  const ago = (t) => { const s = Date.now() / 1000 - t; return s < 90 ? 'just now' : s < 3600 ? Math.round(s / 60) + ' min ago' : s < 86400 ? Math.round(s / 3600) + ' h ago' : Math.round(s / 86400) + ' d ago'; };
  const draw = async () => {
    const rows = await fetch('/store/requests', { headers: hdr }).then((r) => r.ok ? r.json() : null).catch(() => null);
    if (!ov.isConnected) return;
    const by = (st) => (rows || []).filter((x) => x.status === st);
    const row = (x, acts) => `<div class="req"><div class="req-t"><b>${esc(x.name || x.user)}</b><span class="mono">@${esc(x.user)}${x.at ? ' · ' + ago(x.at) : ''}</span>${x.note ? `<p>${esc(x.note)}</p>` : ''}</div><div class="req-a">${acts.map(([a, l, c]) => `<button type="button" class="${c || ''}" data-u="${esc(x.user)}" data-do="${a}">${l}</button>`).join('')}</div></div>`;
    const grp = (t, list, acts) => list.length ? `<div class="mono req-h">${t}</div>` + list.map((x) => row(x, acts)).join('') : '';
    ov.innerHTML = `<div class="auth-card wide" role="dialog" aria-modal="true"><button class="auth-x" type="button" aria-label="Close"></button><div class="mono auth-k">ADI@YT:~$ ACCESS</div><h2>Access requests</h2>
      <p class="sub">Each approved person gets their own music and video account, so your likes and playlists stay yours.</p>
      ${rows === null ? '<p class="sub">Only the owner can see this.</p>' : !rows.length ? '<p class="sub">No requests yet. People can ask from the sign-in screen.</p>' : ''}
      ${grp('WAITING', by('pending'), [['approve', 'Approve', 'pri'], ['decline', 'Decline']])}${grp('HAVE ACCESS', by('approved'), [['revoke', 'Remove', 'bad']])}${grp('DECLINED', by('declined'), [['approve', 'Approve']])}</div>`;
    ov.querySelector('.auth-x').onclick = close;
    ov.querySelectorAll('[data-do]').forEach((b) => b.onclick = async () => {
      b.disabled = true; b.textContent = b.dataset.do === 'approve' ? 'Setting up…' : '…';
      const r = await fetch('/store/requests/' + encodeURIComponent(b.dataset.u), { method: 'POST', headers: { ...hdr, 'Content-Type': 'application/json' }, body: JSON.stringify({ action: b.dataset.do }) }).then((r) => r.json()).catch(() => ({ error: "Can't reach the server" }));
      toast(r.error || (b.dataset.do === 'approve' ? 'Approved ' : b.dataset.do === 'decline' ? 'Declined ' : 'Removed ') + b.dataset.u); draw();
    });
  };
  ov.innerHTML = '<div class="auth-card wide"><p class="sub">Loading…</p></div>'; draw();
}
const logout = () => { LS.del('ndq'); LS.del('user'); LS.del('token'); LS.del('shortsIdx'); LS.del('wlId'); token = null; histSet = new Set(); myPls = null; renderWho(); toast('logged out'); route(); };
const apiMem = new Map(), apiFlight = new Map();
async function api(path, opts = {}) {
  const get = !opts.method || opts.method === 'GET', key = get && !opts.json ? (opts.auth === false ? 'p:' : 'a:') + path : null;
  if (key) {
    const hit = apiMem.get(key); if (hit && hit.exp > Date.now()) return structuredClone(hit.v);
    if (apiFlight.has(key)) return apiFlight.get(key).then((v) => structuredClone(v));
    const p = apiRaw(path, opts).then((v) => { if (opts.auth === false && v && typeof v === 'object') { apiMem.set(key, { v, exp: Date.now() + 300e3 }); if (apiMem.size > 300) apiMem.delete(apiMem.keys().next().value); } return v; }).finally(() => apiFlight.delete(key));
    apiFlight.set(key, p); return p.then((v) => (v && typeof v === 'object' ? structuredClone(v) : v));
  }
  return apiRaw(path, opts);
}
async function apiRaw(path, opts = {}) {
  const headers = Object.assign({}, opts.headers || {});
  if (token && opts.auth !== false) headers.Authorization = 'Bearer ' + token;
  const o = { ...opts, headers };
  if (opts.json !== undefined) { headers['Content-Type'] = 'application/json'; o.body = JSON.stringify(opts.json); }
  let r;
  for (let i = 0; ; i++) {
    r = await fetch(path, o);
    if (r.status < 500 || i >= (opts.retries ?? ((o.method || 'GET') === 'GET' ? 2 : 0))) break;
    await new Promise((res) => setTimeout(res, 450 * (i + 1)));
  }
  if (r.status === 403 && token && opts.auth !== false) toast('session expired — log in again');
  if (!r.ok) throw new Error(r.status + ' ' + path);
  if (r.status === 204) return null;
  const ct = r.headers.get('content-type') || '';
  return ct.includes('json') ? r.json() : r.text();
}

/* ---------- formatting ---------- */
const fmtDur = (s) => { s = Math.max(0, s | 0); const h = (s / 3600) | 0, m = ((s % 3600) / 60) | 0, x = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0'); };
const fmtNum = (n) => n == null || n === '' ? '' : new Intl.NumberFormat('en', { notation: 'compact' }).format(n);
const thumbOf = (v, q = 'mqdefault') => (v.nd || String(v.videoId).startsWith('nd:')) ? '/nd/rest/getCoverArt?' + ndQ() + 'id=' + encodeURIComponent(v.coverArt || String(v.videoId).slice(3)) + '&size=' + (q === 'maxresdefault' ? 900 : q === 'hqdefault' ? 600 : q === 'small' ? 96 : 300) : 'https://i.ytimg.com/vi/' + v.videoId + '/' + (q === 'small' ? 'mqdefault' : q) + '.jpg';
const ggpht = (u) => { u = u || ''; if (u.startsWith('//')) u = 'https:' + u; return u.replace(/^\/ggpht\//, 'https://yt3.ggpht.com/'); };
const avatar = (arr, min = 64) => { if (typeof arr === 'string') return ggpht(arr); const s = (arr || []).slice().sort((x, y) => x.width - y.width); const a = s.find((x) => x.width >= min) || s[s.length - 1]; return a ? ggpht(a.url) : ''; };
const views_ = (v) => v.viewCount != null ? fmtNum(v.viewCount) + ' views' : (v.viewCountText || '');
let shortIds = new Set((LS.get('shortsIdx', { list: [] }).list || []).map((v) => v.videoId));
// Invidious marks every subscription-feed item "shortVideo" (even 3-hour videos), so that label only counts for 3 minutes or less
const isShort = (v) => !v.nd && ((v.type === 'shortVideo' && !(v.lengthSeconds > 180)) || shortIds.has(v.videoId) || (v.lengthSeconds > 0 && v.lengthSeconds <= 75) || /#shorts?\b/i.test(v.title || ''));
/* Hide Shorts: one switch for the web and the phone (the phone's setting syncs as "appprefs".hs) */
var hideShortsW = !LS.get('shortsInFeed', true);
function shortsHidden() { return hideShortsW; }
const mini_ = (v) => ({ ...(v.src ? { src: v.src } : {}), ...(v.auto ? { auto: 1 } : {}), videoId: v.videoId, title: v.title, author: v.author, authorId: v.authorId, lengthSeconds: v.lengthSeconds, ...(v.nd ? { nd: true, ndId: v.ndId, album: v.album, albumId: v.albumId, artistId: v.artistId, coverArt: v.coverArt, external: v.external, streamUrl: v.streamUrl, genre: v.genre } : {}) });
let toastT;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2400); }
async function pool(items, fn, n = 6) { const out = new Array(items.length); let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k]); } })); return out.filter(Boolean); }
const dedupe = (vs) => { const s = new Set(); return vs.filter((v) => v && v.videoId && !s.has(v.videoId) && s.add(v.videoId)); };
const shuffle = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
const interleave = (lists) => { const out = [], n = Math.max(0, ...lists.map((l) => l.length)); for (let i = 0; i < n; i++) lists.forEach((l) => l[i] && out.push(l[i])); return out; };

/* ---------- theme: accent + ambient ---------- */
const ACCENTS = { green: '#30D158', cyan: '#5AE6FF', amber: '#FFB45A', violet: '#B9A6FF', pink: '#FF6FAE', blue: '#4C9DFF', coral: '#FF7A59' };
function applyAccent() {
  const music = document.documentElement.classList.contains('mode-music');
  const pick = (k) => ACCENTS[k] || (/^#[0-9a-f]{6}$/i.test(k) ? k : null);
  const hex = (music ? pick(LS.get('accentMusic', 'pink')) : pick(LS.get('accent', 'green'))) || ACCENTS.green, n = parseInt(hex.slice(1), 16);
  document.documentElement.style.setProperty('--accent', hex);
  document.documentElement.style.setProperty('--accent-rgb', [(n >> 16) & 255, (n >> 8) & 255, n & 255].join(','));
}
applyAccent();
const colorCache = new Map(); let ambOn = 'a', ambCur = null, ambTimer, pageAmb = null;
function colorOf(src) {
  if (!src) return Promise.resolve(null);
  if (colorCache.has(src)) return Promise.resolve(colorCache.get(src));
  return new Promise((res) => {
    const img = new Image(); img.crossOrigin = 'anonymous';
    img.onload = () => { try {
      const c = document.createElement('canvas'); c.width = 24; c.height = 14; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0, 24, 14);
      const d = x.getImageData(0, 0, 24, 14).data; let r = 0, g = 0, b = 0, w = 0;
      for (let i = 0; i < d.length; i += 4) { const R = d[i], G = d[i + 1], B = d[i + 2], mx = Math.max(R, G, B), mn = Math.min(R, G, B), sat = mx ? (mx - mn) / mx : 0, lum = (mx + mn) / 2; const wt = 0.2 + sat * 1.6 * (lum > 25 && lum < 235 ? 1 : 0.2); r += R * wt; g += G * wt; b += B * wt; w += wt; }
      let rgb = [r / w, g / w, b / w]; const mx = Math.max(...rgb) || 1, k = Math.min(1.8, 215 / mx); rgb = rgb.map((v) => Math.round(Math.min(255, v * k)));
      const out = rgb.join(','); colorCache.set(src, out); res(out);
    } catch { res(null); } };
    img.onerror = () => res(null); img.src = src;
  });
}
async function setAmbient(rgb, src) {
  if (src) rgb = await colorOf(src);
  if (document.documentElement.classList.contains('np-open')) rgb = null;
  if (rgb === ambCur) return; ambCur = rgb;
  // one layer whose colour glides (registered CSS colour property) — no cross-fade dip between two layers
  const k = Math.max(0, +LS.get('ambInt', 0.5)), el = $('#amb-a'), pc = (x) => Math.min(100, Math.round(x * k * 100)) + '%';
  if (el.dataset.k !== String(k)) { el.dataset.k = String(k); el.style.background = `radial-gradient(1200px 720px at 78% -10%, color-mix(in srgb, var(--amb-c) ${pc(0.58)}, transparent), transparent 70%), radial-gradient(1000px 700px at -5% 110%, color-mix(in srgb, var(--amb-c) ${pc(0.3)}, transparent), transparent 70%), radial-gradient(700px 500px at 40% 60%, color-mix(in srgb, var(--amb-c) ${pc(0.08)}, transparent), transparent 75%), #000`; el.style.opacity = 1; $('#amb-b').style.opacity = 0; }
  el.style.setProperty('--amb-c', rgb && k > 0 ? `rgb(${rgb})` : '#000');
  document.documentElement.style.setProperty('--glow', rgb || '0,0,0');
}
const onWatchish = () => /^#\/(watch|shorts)/.test(location.hash);
let ambPending = false;
/* the page shows first; its background colour arrives whenever the cover has loaded */
function ambLater(src) { if (!src) return; ambPending = true; const at = location.hash; colorOf(src).then((c) => { if (location.hash !== at || !c) return; pageAmb = c; if (!onWatchish()) setAmbient(c); }); }
function hoverAmbient(src) { clearTimeout(ambTimer); ambTimer = setTimeout(() => setAmbient(null, src), 40); }
/* any colour, not just the presets */
const customSw = (key, cur, def) => { const isHex = /^#/.test(cur); return `<label class="swatch custom ${isHex ? 'on' : ''}" title="Pick any colour" style="${isHex ? 'background:' + cur : ''}"><input type="color" data-acccustom="${key}" value="${isHex ? cur : ACCENTS[cur] || ACCENTS[def]}"><span>+</span></label>`; };
document.addEventListener('input', (e) => { const i = e.target.closest('[data-acccustom]'); if (!i) return; const key = i.dataset.acccustom; LS.set(key, i.value); applyAccent(); const lab = i.parentElement; lab.style.background = i.value; lab.classList.add('on'); $$(key === 'accent' ? '[data-acc]' : '[data-accm]').forEach((x) => x.classList.remove('on')); });
function restAmbient() { clearTimeout(ambTimer); ambTimer = setTimeout(() => setAmbient(pageAmb), 300); }

/* ---------- avatars (cached per channel, filled lazily) ---------- */
const avc = LS.get('avc', {}); const avReq = new Map(); let avSaveT;
const saveAvc = () => { clearTimeout(avSaveT); avSaveT = setTimeout(() => { const ks = Object.keys(avc); if (ks.length > 600) ks.slice(0, ks.length - 600).forEach((k) => delete avc[k]); LS.set('avc', avc); }, 800); };
function seedAv(o) { if (o && o.authorId && o.authorThumbnails && o.authorThumbnails.length && !avc[o.authorId]) { avc[o.authorId] = avatar(o.authorThumbnails, 88); saveAvc(); } }
function avFor(id) {
  if (avc[id]) return Promise.resolve(avc[id]);
  if (!avReq.has(id)) avReq.set(id, api('/api/v1/channels/' + id + '?fields=authorThumbnails', { auth: false }).then((c) => { const u = c && avatar(c.authorThumbnails, 88); if (u) { avc[id] = u; saveAvc(); } return u || ''; }).catch(() => ''));
  return avReq.get(id);
}
const avImg = (id, cls = 'avs') => id ? `<img class="${cls}" alt="" loading="lazy" data-avid="${esc(id)}"${avc[id] ? ` src="${esc(avc[id])}"` : ''}>` : '';
async function fillAvatars(root = document) {
  const els = $$('img[data-avid]:not([src])', root); if (!els.length) return;
  const ids = [...new Set(els.map((e) => e.dataset.avid))];
  await pool(ids, async (id) => { const u = await avFor(id); if (u) $$(`img[data-avid="${CSS.escape(id)}"]:not([src])`).forEach((e) => { e.src = u; }); return 1; }, 4);
}

/* ---------- history (server, all devices) ---------- */
let histSet = new Set(), histList = [];
async function getHistory(n = 200) { if (!token) return []; const h = await api('/api/v1/auth/history?max_results=' + n).catch(() => null); if (!h) return histList.slice(0, n); if (n >= histList.length) { histList = h; histSet = new Set(h); } return h; }
const markWatched = (id) => { if (!histSet.has(id)) { histSet.add(id); histList.unshift(id); } };

/* ---------- queue + played stack ---------- */
const played = { list() { return LS.get('played', []); }, push(v) { const l = this.list().filter((x) => x.videoId !== v.videoId); l.push(mini_(v)); LS.set('played', l.slice(-40)); }, pop() { const l = this.list(); const v = l.pop(); LS.set('played', l); return v; } };
function dockOnNow() { try { return mode === 'music' && !!LS.get('npSide2', true) && !!(P() && P().current) && $('#npfull').hidden; } catch { return false; } }
const Q = {
  key() { try { return mode === 'music' ? 'queueM' : 'queue'; } catch { return LS.get('mode', 'video') === 'music' ? 'queueM' : 'queue'; } },
  list() { return LS.get(this.key(), []); },
  save(l) { LS.set(this.key(), l); this.render(); },
  add(v, quiet) { if (CN.tv) return cnQueue([v]); const l = this.list(); if (l.some((x) => x.videoId === v.videoId)) return quiet || toast('already in queue'); l.push(mini_(v)); this.save(l); quiet || toast('added to queue · ' + l.length); },
  addMany(vs) { if (CN.tv) return cnQueue(vs); const l = this.list(), have = new Set(l.map((x) => x.videoId)); vs.forEach((v) => { if (!have.has(v.videoId)) { have.add(v.videoId); l.push(mini_(v)); } }); this.save(l); toast('queue · ' + l.length + ' videos'); },
  front(v) { if (CN.tv) return cnQueue([v], true); this.save([mini_(v), ...this.list().filter((x) => x.videoId !== v.videoId)]); },
  remove(id) { this.save(this.list().filter((x) => x.videoId !== id)); },
  move(id, d) { const l = this.list(), i = l.findIndex((x) => x.videoId === id), j = i + d; if (i < 0 || j < 0 || j >= l.length) return; [l[i], l[j]] = [l[j], l[i]]; this.save(l); },
  render() {
    const l = this.list(); $('#queue-count').textContent = l.length; $('#queue-count').toggleAttribute('data-zero', !l.length);
    const dockOn = dockOnNow(); document.documentElement.classList.toggle('np-dock', dockOn);
    if ($('#queue').hidden && $('#npfull').hidden && !dockOn) return;
    const cur = P() && P().current, past = played.list().slice(-6).reverse();
    const auto = (watchCtx && cur && watchCtx.v.videoId === cur.videoId ? watchCtx.next : []).filter((n) => !n.fromQueue && !l.some((x) => x.videoId === n.videoId)).slice(0, 4);
    const row = (v, cls, ops) => `<div class="qi ${cls}" data-id="${esc(v.videoId)}"><img loading="lazy" decoding="async" alt="" src="${esc(thumbOf(v))}" data-play><div class="t" data-play>${esc(v.title)}<div class="small sub">${esc(v.author || '')}</div></div>${ops || ''}</div>`;
    let h = '';
    if (past.length) h += `<div class="qsec">previously played</div>` + past.map((v) => row(v, 'past')).join('');
    h += `<div class="qsec">now playing</div>` + (cur ? row(cur, 'now') : '<div class="small sub">Nothing playing.</div>');
    h += `<div class="qsec">up next · ${l.length}${l.length > 1 ? ' <span class="sub">· drag to reorder</span>' : ''}${l.length ? '<button class="linkish small" data-qclear>clear</button>' : ''}</div>`;
    h += queueExtras(l);
    const grpHead = (i) => { const src = l[i].auto ? 'Autoplay' : l[i].src || ''; let n = 0; while (i + n < l.length && (l[i + n].auto ? 'Autoplay' : l[i + n].src || '') === src) n++; return n > 1 || src ? `<div class="qgrp"><span>${src ? 'from ' + esc(src) : 'added by you'} · ${n}</span><button type="button" class="linkish small" data-qgshuf data-gs="${i}" data-gn="${n}">shuffle</button><button type="button" class="linkish small" data-qgrm data-gs="${i}" data-gn="${n}">remove</button></div>` : ''; };
    h += l.length ? l.map((v, i) => (i === 0 || (l[i - 1].auto ? 'Autoplay' : l[i - 1].src || '') !== (v.auto ? 'Autoplay' : v.src || '') ? grpHead(i) : '') + row(v, 'drag', `<button class="icon-btn" data-rm aria-label="Remove" title="Remove">✕</button><span class="grip" title="Drag to reorder" aria-hidden="true">⠿</span>`).replace('<div class="qi drag"', `<div class="qi drag" draggable="true" data-qi="${i}"`)).join('')
      : '<div class="small sub">Queue is empty. Hover a video and press <kbd>shift</kbd>+<kbd>q</kbd>, or use + on a thumbnail.</div>';
    if (auto.length) h += `<div class="qsec">then autoplay</div>` + auto.map((v) => row(v, 'past')).join('');
    $('#queue-list').innerHTML = h; if (!$('#npfull').hidden) $('#npf-queue').innerHTML = h;
    if (dockOn && cur) { const el = $('#npdock'), st = el.scrollTop; el.innerHTML = `<div class="dk-art"><img alt="" src="${esc(thumbOf(cur))}"></div><div class="dk-t">${esc(cur.title)}</div><div class="dk-a">${esc(cur.author || '')}</div><div class="dk-h">Next in queue</div><div class="queue-list" id="dock-q">${l.length ? l.slice(0, 40).map((v) => row(v, '', '<button class="icon-btn" data-rm aria-label="Remove" title="Remove">✕</button>')).join('') : '<div class="small sub">Nothing queued. Songs you play next appear here.</div>'}</div>`; el.scrollTop = st; }
    // opening the queue starts at what's playing, not at the top
    [['#queue', '#queue-list'], ['#npfull', '#npf-queue']].forEach(([w, b]) => { const vis = !$(w).hidden; if (vis && !Q['_v' + w]) requestAnimationFrame(() => { const n = $(b + ' .qi.now'); if (n) n.scrollIntoView({ block: 'start' }); }); Q['_v' + w] = vis; });
  },
};
function onQueueClick(e) {
  if (e.target.closest('[data-qclear]')) return Q.save([]);
  const row = e.target.closest('.qi'); if (!row) return; const id = row.dataset.id;
  if (e.target.closest('[data-rm]')) return Q.remove(id);
  if (e.target.closest('[data-qup]')) return Q.move(id, -1);
  if (e.target.closest('[data-qdown]')) return Q.move(id, 1);
  if (e.target.closest('[data-play]') && !row.classList.contains('now')) { const v = Q.list().find((x) => x.videoId === id) || played.list().find((x) => x.videoId === id) || { videoId: id }; Q.remove(id); if (mode === 'music') playMusic(v); else go('#/watch?v=' + encodeURIComponent(id)); }
}
$('#queue-list').addEventListener('click', onQueueClick); $('#npf-queue').addEventListener('click', onQueueClick); $('#npdock').addEventListener('click', onQueueClick);
{ let dk = ''; setInterval(() => { try { const c = P() && P().current, sig = (c && c.videoId) + '|' + dockOnNow() + '|' + Q.list().length; if (sig !== dk) { dk = sig; Q.render(); } } catch {} }, 900); }
Q.moveTo = function (from, to) { const l = this.list(); if (from === to || from < 0 || from >= l.length) return; const [it] = l.splice(from, 1); l.splice(Math.max(0, Math.min(l.length, to)), 0, it); this.save(l); };
let qDrag = null;
['#queue-list', '#npf-queue'].forEach((sel) => {
  const box = document.querySelector(sel); if (!box) return;
  box.addEventListener('dragstart', (e) => { const r = e.target.closest('.qi.drag'); if (!r) return; qDrag = +r.dataset.qi; r.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', r.dataset.qi); });
  box.addEventListener('dragover', (e) => { const r = e.target.closest('.qi.drag'); if (qDrag == null || !r) return; e.preventDefault(); const rc = r.getBoundingClientRect(), after = e.clientY > rc.top + rc.height / 2; box.querySelectorAll('.qi').forEach((x) => x.classList.remove('drop-before', 'drop-after')); r.classList.add(after ? 'drop-after' : 'drop-before'); });
  box.addEventListener('drop', (e) => { const r = e.target.closest('.qi.drag'); if (qDrag == null || !r) return; e.preventDefault(); let to = +r.dataset.qi + (r.classList.contains('drop-after') ? 1 : 0); if (to > qDrag) to--; const f = qDrag; qDrag = null; Q.moveTo(f, to); });
  box.addEventListener('dragend', () => { qDrag = null; box.querySelectorAll('.qi').forEach((x) => x.classList.remove('dragging', 'drop-before', 'drop-after')); });
});
const toggleQueue = (on = $('#queue').hidden) => { $('#queue').hidden = !on; if (on) Q.render(); };
$('#queue-btn').onclick = () => toggleQueue();
$('#queue-close').onclick = () => toggleQueue(false);
Q.render();

/* ---------- playlists + watch later ---------- */
let myPls = null;
async function myPlaylists(force) { if (!token) return []; if (!myPls || force) myPls = await api('/api/v1/auth/playlists').catch(() => []); return myPls; }
async function createPlaylist(title) { const r = await api('/api/v1/auth/playlists', { method: 'POST', json: { title, privacy: 'private' } }); myPls = null; return r && r.playlistId; }
async function addToPlaylist(plId, videoId) { await api(`/api/v1/auth/playlists/${plId}/videos`, { method: 'POST', json: { videoId } }); myPls = null; }
async function watchLater(v) {
  if (!token) return toast('log in to use watch later');
  try {
    let id = LS.get('wlId', null);
    if (id && !(await myPlaylists()).some((p) => p.playlistId === id)) id = null;
    if (!id) { const f = (await myPlaylists()).find((p) => /^watch later$/i.test(p.title)); id = f ? f.playlistId : await createPlaylist('Watch later'); LS.set('wlId', id); }
    await addToPlaylist(id, v.videoId); wlIds = null; toast('saved to watch later');
  } catch { toast('could not save to watch later'); }
}
async function openSave(v, anchor) {
  $('#pl-pop').classList.remove('share'); shareCtx = null;
  if (v && (v.nd || String(v.videoId).startsWith('nd:'))) return ndOpenSave(v, anchor);
  $('#pl-pop').dataset.nd = '';
  if (!token) return toast('log in to use playlists');
  const pop = $('#pl-pop'), r = anchor ? anchor.getBoundingClientRect() : { right: innerWidth / 2 + 150, bottom: innerHeight / 3, top: innerHeight / 3 };
  pop.style.left = Math.max(12, Math.min(innerWidth - 312, r.right - 300)) + 'px';
  pop.style.top = Math.min(innerHeight - 320, r.bottom + 8) + 'px';
  pop.dataset.vid = v.videoId; pop.hidden = false; pop.innerHTML = '<div class="small sub" style="padding:10px">loading playlists…</div>';
  const pls = await myPlaylists();
  pop.innerHTML = `<div class="prompt mono" style="padding:6px 12px 8px">save → <span>${esc(v.title || v.videoId)}</span></div>` +
    pls.map((p) => `<button type="button" data-pl="${esc(p.playlistId)}"><span>≡ ${esc(p.title)}</span><span class="sub small" style="margin-left:auto">${p.videoCount}</span></button>`).join('') +
    `<form id="pl-new"><input name="t" placeholder="new playlist…" aria-label="New playlist name" required><button class="pill xs on" type="submit">Create</button></form>`;
  $('#pl-new input', pop).focus();
}
$('#pl-pop').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-pl]'); if (!b) return; if (!b) return; const pop = $('#pl-pop');
  try { await addToPlaylist(b.dataset.pl, pop.dataset.vid); toast('saved to ' + b.textContent.replace(/^≡\s*/, '').replace(/\d+$/, '').trim()); } catch { toast('could not save'); }
  pop.hidden = true;
});
$('#pl-pop').addEventListener('submit', async (e) => {
  e.preventDefault(); const pop = $('#pl-pop'), t = e.target.t.value.trim(); if (!t) return;
  try { const id = await createPlaylist(t); await addToPlaylist(id, pop.dataset.vid); toast('created “' + t + '” and saved'); } catch { toast('could not create playlist'); }
  pop.hidden = true;
});

/* ---------- cards ---------- */
const posOf = (id) => LS.get('pos.' + id, null);
const vstore = new Map();
function card(v, { prompt = true, short = false, chan = true, rm = '' } = {}) {
  if (v && hideShortsW && !short && isShort(v) && !/^#\/shorts/.test(location.hash)) return '';
  if (v && !v.nd && vBlocked(v)) return '';
  if (v && !v.nd && v.lengthSeconds > 70 * 60 && /^#\/(feed)?($|\?)/.test(location.hash || '#/feed')) return '';
  if (!v || !v.videoId) return '';
  vstore.set(v.videoId, v); seedAv(v);
  const pos = posOf(v.videoId), len = v.lengthSeconds || (pos && pos.len) || 0;
  const pct = pos && len ? Math.min(100, (pos.t / len) * 100) : 0;
  const seen = histSet.has(v.videoId) && !pct;
  const href = short ? '#/shorts?v=' + v.videoId : '#/watch?v=' + v.videoId;
  const thq = thumbOf(v, short ? 'hqdefault' : 'mqdefault');
  const line2 = v.nd ? [v.album, v.external ? 'via Octo' : (v.qualityText || '').split(' · ')[0]].filter(Boolean).join(' · ') : [views_(v), v.publishedText].filter(Boolean).join(' · ');
  return `<div class="card" data-href="${esc(href)}" data-id="${esc(v.videoId)}" data-thumb="${esc(thq)}">
    <div class="thumb${short ? ' short' : ''}${seen ? ' seen-dim' : ''}"><img loading="lazy" alt="" src="${esc(thq)}">
      ${v.liveNow ? '<span class="dur mono live">LIVE</span>' : len && !short ? `<span class="dur mono">${fmtDur(len)}</span>` : ''}
      ${seen ? '<span class="seen">✓ watched</span>' : ''}
      ${pct ? `<span class="bar"><i style="width:${pct.toFixed(1)}%"></i></span>` : ''}
      <div class="tbtns">${rm}<button type="button" data-qadd aria-label="Add to queue" title="Add to queue (shift+q)">${IC.queue}</button>${v.nd ? `<button type="button" data-save aria-label="Save to playlist" title="Save to playlist (s)">${IC.save}</button>` : token ? `<button type="button" data-save aria-label="Save to playlist" title="Save to playlist (s)">${IC.save}</button><button type="button" data-wl aria-label="Watch later" title="Watch later (w)">${IC.later}</button>` : ''}</div></div>
    <div class="info">${chan && !short ? avImg(v.authorId) : ''}<div class="txt">
      ${prompt && !short ? '<div class="p mono">adi@yt:~/videos$</div>' : ''}
      <a class="t" href="${esc(href)}">${esc(v.title)}</a>
      <div class="m">${chan && v.author ? `<a href="${v.nd ? '#/artist?id=' + esc(v.artistId || '') : '#/channel?id=' + esc(v.authorId)}">${esc(v.author)}</a>` : ''}${line2 ? `<span>${esc(line2)}</span>` : ''}</div></div><button type="button" class="more-btn" data-more aria-label="More options">⋯</button></div></div>`;
}
function cwCard(v) {
  const pos = posOf(v.videoId), len = v.lengthSeconds || (pos && pos.len) || 0, pct = pos && len ? Math.min(100, (pos.t / len) * 100) : 0;
  return `<a class="cw" href="#/watch?v=${esc(v.videoId)}" data-thumb="${esc(thumbOf(v))}">
    <div class="thumb"><img loading="lazy" alt="" src="${esc(thumbOf(v))}">${pct ? `<span class="bar"><i style="width:${pct.toFixed(1)}%"></i></span>` : ''}</div>
    <div style="min-width:0;display:flex;flex-direction:column;gap:4px"><div class="t">${esc(v.title)}</div><div class="small sub">${esc(v.author || '')}</div>
    <div class="mono small sub">${pos && len ? fmtDur(len - pos.t) + ' left · this mac' : 'continue · another device'}</div></div></a>`;
}
const section = (cmd, title, inner, extra = '') => `<section class="sec"><div class="prompt mono">adi@yt:~$ <span>${esc(cmd)}</span></div><div class="sec-head"><h2>${esc(title)}</h2>${extra}</div>${inner}</section>`;
const empty = (msg) => `<div class="empty">${msg}</div>`;
const loginBox = () => empty('Sign in to see your subscriptions, history and recommendations.<br><br><button class="pill" id="login-btn" type="button">Sign in</button>');
const grid = (vs, o) => `<div class="grid">${vs.map((v) => card(v, o)).join('')}</div>`;
const shortsGrid = (vs) => `<div class="grid six">${vs.map((v) => card(v, { short: true })).join('')}</div>`;
const chanCard = (c) => `<a class="chan" href="#/channel?id=${esc(c.authorId)}">${c.thumb ? `<img alt="" loading="lazy" src="${esc(c.thumb)}">` : avImg(c.authorId, 'avc')}<div class="t">${esc(c.author)}</div>${c.sub ? `<div class="small sub">${esc(c.sub)}</div>` : ''}</a>`;
const plCard = (pl, mix) => { const v = (pl.videos || [])[0]; const th = plCover('yt', pl.playlistId) || (pl.playlistThumbnail ? ggpht(pl.playlistThumbnail) : v ? thumbOf(v) : '');
  return `<a class="card" href="#/playlist?id=${esc(pl.playlistId)}" ${th ? `data-thumb="${esc(th)}"` : ''}><div class="thumb">${th ? `<img alt="" loading="lazy" src="${esc(th)}">` : ''}<span class="dur mono">${pl.videoCount} videos</span></div><div class="info"><div class="txt"><div class="t">${esc(pl.title)}</div><div class="m"><span>${esc(pl.author || '')}</span></div></div></div></a>`; };

/* ---------- data ---------- */
const vCache = new Map(); const vmeta = LS.get('vmeta', {}); let vmT;
const keepMeta = (v) => { if (!v || !v.videoId) return; vmeta[v.videoId] = { videoId: v.videoId, title: v.title, author: v.author, authorId: v.authorId, lengthSeconds: v.lengthSeconds, viewCount: v.viewCount, publishedText: v.publishedText, genre: v.genre }; clearTimeout(vmT); vmT = setTimeout(() => { const ks = Object.keys(vmeta); if (ks.length > 1200) ks.slice(0, ks.length - 1200).forEach((k) => delete vmeta[k]); LS.set('vmeta', vmeta); }, 1000); };
function full(id) { if (String(id).startsWith('nd:')) { if (!vCache.has(id)) vCache.set(id, ndFull(id.slice(3)).catch(() => { vCache.delete(id); return null; })); return vCache.get(id); }
  if (!vCache.has(id)) vCache.set(id, api('/api/v1/videos/' + id, { auth: false }).then((v) => { seedAv(v); keepMeta(v); return v; }).catch(() => { vCache.delete(id); return null; })); return vCache.get(id); }
const search = (q, p = {}) => api('/api/v1/search?' + new URLSearchParams({ q, type: 'video', region: 'IN', ...p }), { auth: false }).catch(() => []);
const search2 = (q, p = {}) => Promise.all([search(q, p), search(q, { ...p, page: 2 })]).then((x) => x.flat());
const chanVideos = (id, n = 8) => api(`/api/v1/channels/${id}/videos`, { auth: false }).then((r) => (r.videos || []).slice(0, n)).catch(() => []);
const trending = (type) => (type === 'music' ? Promise.all([search2('new songs this week', { date: 'week', sort_by: 'view_count' }), search('latest hindi song', { date: 'week', sort_by: 'view_count' }), search('latest punjabi song', { date: 'week', sort_by: 'view_count' })]).then((l) => interleave(l).filter(looksLikeMusic)) : api('/api/v1/trending?region=IN' + (type ? '&type=' + type : ''), { auth: false }).catch(() => []));
/* only keep things that are actually songs: no live streams, news, shorts or hour-long videos */
function looksLikeMusic(v) {
  if (!v || v.type && v.type !== 'video' || v.liveNow || /\blive\b|🔴|news|headlines|breaking|podcast|gameplay|stream|asmr|episode|full movie|trailer/i.test(v.title || '') && !/live (version|performance|session|at)/i.test(v.title || '')) return false;
  const len = v.lengthSeconds || 0; if (len && (len < 90 || len > 720)) return false;
  return /official|audio|song|lyric|music video|video song|\bft\.?\b|feat|remix|\| ?(t-series|sony music|zee music|saregama|tips|speed records|white hill|desi melodies)/i.test((v.title || '') + ' | ' + (v.author || '')) || /( - Topic|VEVO|Records|Music|T-Series|Saregama|Studios)$/i.test(v.author || '');
}
let subsCache = null;
async function subs(force) { if (!token) return []; if (!subsCache || force) subsCache = await api('/api/v1/auth/subscriptions').catch(() => []); return subsCache; }

/* Recommendation engine: related videos of what you watched, ranked by recurrence. */
let brainP = null;
async function brain() {
  const hit = SS.get('brain'); if (hit) return hit;
  if (brainP) return brainP;
  brainP = brainInner().finally(() => { brainP = null; }); return brainP;
}
/* video details for recommendations: cached on the server, so For you does not wait on YouTube */
const recFull = (id) => String(id).startsWith('nd:') ? full(id) : fetch('/rec/vinfo/' + id).then((r) => (r.ok ? r.json() : full(id))).catch(() => full(id));
async function brainInner() {
  const ids = (await getHistory(80)).slice(0, 20);
  const seeds = (await pool(ids, recFull, 10)).filter(notMusic);
  const score = new Map(), byGenre = {}, authors = new Map(), genreAuthors = {};
  seeds.forEach((s, rank) => {
    authors.set(s.authorId, { author: s.author, authorId: s.authorId, n: (authors.get(s.authorId)?.n || 0) + 1 });
    const g = s.genre || 'Other'; byGenre[g] = byGenre[g] || []; genreAuthors[g] = genreAuthors[g] || [];
    if (!genreAuthors[g].some((a) => a.authorId === s.authorId)) genreAuthors[g].push({ author: s.author, authorId: s.authorId });
    (s.recommendedVideos || []).forEach((r, i) => {
      if (histSet.has(r.videoId) || isShort(r) || !notMusic(r)) return;
      const e = score.get(r.videoId) || { v: r, s: 0 };
      e.s += (1 / (1 + i * 0.15)) * (1 / (1 + rank * 0.08)) + (authors.has(r.authorId) ? 0.3 : 0);
      score.set(r.videoId, e); byGenre[g].push(r);
    });
  });
  const forYou = [...score.values()].sort((a, b) => b.s - a.s).map((x) => x.v);
  const out = { forYou, byGenre, genreAuthors, topAuthors: [...authors.values()].sort((a, b) => b.n - a.n).slice(0, 8), genres: seeds.map((s) => s.genre) };
  SS.set('brain', out, 30); return out;
}

/* Shorts index: the Shorts tab of every channel you subscribe to (plus the ones you watch most). */
async function shortsIndex(force) {
  const c = LS.get('shortsIdx', null);
  if (!force && c && c.exp > Date.now() && c.list && c.list.length) return c.list;
  const chans = (await subs()).map((s) => ({ authorId: s.authorId, author: s.author }));
  const b = token ? await brain().catch(() => null) : null;
  if (b) b.topAuthors.forEach((a) => { if (!chans.some((x) => x.authorId === a.authorId)) chans.push(a); });
  if (!chans.length) return [];
  const lists = await pool(chans, async (ch) => {
    const r = await api(`/api/v1/channels/${ch.authorId}/shorts`, { auth: false }).catch(() => null);
    return ((r && r.videos) || []).slice(0, 10).map((v) => ({ videoId: v.videoId, title: v.title, author: v.author || ch.author, authorId: v.authorId || ch.authorId, viewCount: v.viewCount, viewCountText: v.viewCountText }));
  }, 4);
  const all = dedupe(interleave(lists));
  const list = [...all.filter((v) => !histSet.has(v.videoId)), ...all.filter((v) => histSet.has(v.videoId))];
  LS.set('shortsIdx', { exp: Date.now() + 6 * 3600e3, list }); shortIds = new Set(list.map((v) => v.videoId));
  return list;
}

/* ---------- views ---------- */
const views = {
  async feed() {
    if (!token) { setTimeout(() => lazyFill('f-pop', async () => { const pop = await api('/api/v1/popular', { auth: false }).catch(() => []); return pop.length ? section('ls --popular', 'Popular on this server', grid(pop.filter((v) => !isShort(v)).slice(0, 16))) : ''; }), 0); return section('whoami', 'Not logged in', loginBox()) + '<div id="f-pop"></div>'; }
    const [vids] = await Promise.all([feedCached(), histList.length ? null : getHistory(300)]);
    const long = vids.filter((v) => !isShort(v));
    setTimeout(fillFeed, 0);
    const ph = (id, h = 180) => `<div id="${id}" class="lazy"><div class="skel" style="height:${h}px;margin-bottom:34px"></div></div>`;
    return `<div id="f-tags">${tagBar(SS.get('brain'))}</div>${ph('f-cont', 110)}${ph('f-rec', 260)}<div id="f-boxes"></div><div id="f-shorts"></div>` +
      section('ls --subscriptions --new', 'New from subscriptions', long.length ? grid(long) : empty('Nothing new yet.')) + '<div id="f-pop"></div>';
  },

  async explore(p) {
    const tab = p.get('tab') || 'all';
    if (tab === 'all' || (CATS[tab] && !['music', 'news', 'trending'].includes(tab))) {
      const tabsH = `<div class="chips">${[['all', 'Everything'], ['foryou', 'For you'], ...Object.entries(CATS).map(([k, v]) => [k, v[0]]), ['trailers', 'Trailers']].map(([k, n]) => `<a class="pill sm ${k === tab ? 'on' : ''}" href="#/explore?tab=${k}">${CATS[k] ? CATS[k][1] : ''}${n}</a>`).join('')}</div>`;
      if (tab !== 'all') { const l = await catVideos(tab); return section('ls ~/explore/' + tab, CATS[tab][0], '', tabsH) + (l.length ? grid(l) : empty('Nothing here right now.')); }
      setTimeout(() => Object.keys(CATS).forEach((k) => lazyFill('ex-' + k, async () => { const l = await catVideos(k); return l.length ? section('ls ~/explore/' + k, CATS[k][0], `<div class="grid">${l.slice(0, k === 'trending' ? 8 : 4).map((v) => card(v)).join('')}</div>`, `<a class="pill xs" href="#/explore?tab=${k}">view all</a>`) : ''; })), 0);
      return section('ls ~/explore', 'Explore', '', tabsH) + Object.keys(CATS).map((k) => `<div id="ex-${k}" class="lazy"><div class="skel" style="height:${k === 'trending' ? 420 : 230}px;margin-bottom:34px"></div></div>`).join('');
    }
    const chips = `<div class="chips">${[['all', 'Everything'], ['foryou', 'For you'], ['music', 'Music'], ['trailers', 'Trailers'], ['news', 'News & discussions'], ['trending', 'Trending for you'], ['gaming', 'Gaming'], ['sports', 'Sports'], ['learning', 'Learning'], ['tech', 'Tech']]
      .map(([k, n]) => `<a class="pill sm ${k === tab ? 'on' : ''}" href="#/explore?tab=${k}">${n}</a>`).join('')}</div>`;
    const b = token ? await brain().catch(() => null) : null;
    const clean = (l) => dedupe((Array.isArray(l) ? l : []).filter((v) => v && v.type !== 'channel' && v.type !== 'playlist')).filter((v) => !isShort(v));
    const secs = [];
    const add = (cmd, title, vs) => { vs = clean(vs); if (vs.length) secs.push(section(cmd, title, grid(vs))); };
    if (tab === 'foryou') {
      if (!b) secs.push(empty('Log in so recommendations can learn from what you watch.'));
      else {
        add('ls --recommended', 'Picked for you', b.forYou.slice(0, 32));
        const fresh = await pool(b.topAuthors.slice(0, 6), (a) => chanVideos(a.authorId, 4).then((l) => l.filter((v) => !histSet.has(v.videoId))), 3);
        add('ls --latest --from-favourites', 'New from channels you watch most', interleave(fresh));
        add('ls --recommended --more', 'More like what you watch', b.forYou.slice(32, 80));
      }
    }
    if (tab === 'music') {
      const artists = (b && b.genreAuthors.Music || []).slice(0, 6);
      const [fromArtists, tr, fresh, hits] = await Promise.all([
        pool(artists, (a) => chanVideos(a.authorId, 6), 3), trending('music'),
        search2('new song official video', { date: 'week', sort_by: 'view_count' }), search2('official music video', { date: 'month', sort_by: 'view_count' }),
      ]);
      add('ls ~/music --for-you', 'Your music', (b && b.byGenre.Music) || []);
      add('ls ~/music --artists', 'From artists you play', interleave(fromArtists));
      add('ls ~/music --trending', 'Trending music', tr);
      add('ls ~/music --new', 'New this week', fresh);
      add('ls ~/music --hits', 'Big this month', hits);
    }
    if (tab === 'trailers') {
      const [mv, a, c] = await Promise.all([trending('movies'), search2('official trailer', { date: 'month', sort_by: 'view_count' }), search2('teaser trailer', { date: 'week', sort_by: 'view_count' })]);
      add('ls ~/trailers --new', 'New trailers this week', c);
      add('ls ~/trailers --month', 'Most watched this month', a);
      add('ls ~/trailers --movies', 'Movies trending', mv);
    }
    if (tab === 'news') {
      const mine = b ? [...(b.byGenre['News & Politics'] || []), ...(b.byGenre['Education'] || []), ...(b.byGenre['Science & Technology'] || [])] : [];
      const [n, d, t] = await Promise.all([search2('news today', { date: 'today', sort_by: 'view_count' }), search2('podcast discussion', { date: 'week', sort_by: 'view_count' }), search2('tech news', { date: 'week', sort_by: 'view_count' })]);
      add('ls ~/news --for-you', 'For you', mine);
      add('ls ~/news --today', 'Today', n);
      add('ls ~/news --tech', 'Tech this week', t);
      add('ls ~/podcasts', 'Podcasts & discussions', d);
    }
    if (tab === 'trending') {
      const authors = b ? b.topAuthors.slice(0, 6) : [];
      const [byA, gm, pop, tr] = await Promise.all([
        pool(authors, (a) => search(a.author, { date: 'week', sort_by: 'view_count' }).then((l) => l.filter((v) => v.authorId === a.authorId).slice(0, 4)), 3),
        b && b.genres.includes('Gaming') ? trending('gaming') : [], api('/api/v1/popular', { auth: false }).catch(() => []), trending(),
      ]);
      add('ls --trending --mine', 'Big this week on your channels', interleave(byA));
      add('ls --trending --gaming', 'Gaming', gm);
      add('ls --trending', 'Trending in India', tr);
      add('ls --popular', 'Popular on your server', pop);
    }
    return section('ls ~/explore --' + tab, 'Explore', '', chips) + (secs.join('') || empty('Nothing here yet.'));
  },

  async subscriptions(p) {
    if (!token) return section('ls ~/subscriptions', 'Subscriptions', loginBox());
    const tab = p.get('tab') || 'timeline', viewMode = LS.get('subView', 'grid');
    const s = (await subs(true)).slice().sort((a, b) => a.author.localeCompare(b.author));
    const tabs = `<div class="chips">${[['channels', 'Channels'], ['timeline', 'Timeline'], ['collections', 'Collections']].map(([k, n]) => `<a class="pill sm ${k === tab ? 'on' : ''}" href="#/subscriptions?tab=${k}">${n}</a>`).join('')}</div>`;
    const head = (body) => section('ls ~/subscriptions', `Subscriptions <span class="sub">· ${s.length}</span>`.replace(/<[^>]+>/g, '') , body, tabs);
    if (tab === 'timeline') return head(timeline(await feedCached()));
    if (tab === 'collections') {
      const C = colls();
      return head(`<div class="sub small" style="margin-bottom:12px">Group channels into collections (Gaming, Tech, Design…). Each one gets its own feed and shows in the sidebar. Add channels with the ${IC.coll} button on any channel below.</div>` +
        (Object.keys(C).length ? `<div class="tiles">${Object.entries(C).map(([n, l]) => `<div class="tile"><a href="#/coll?name=${encodeURIComponent(n)}"><b>${esc(n)}</b></a><span class="small sub">${l.length} channels · ${esc(l.slice(0, 3).map((x) => x.name).join(', '))}</span><button class="linkish small" type="button" data-colldel="${esc(n)}">delete</button></div>`).join('')}</div>` : empty('No collections yet.')) +
        `<div class="grid six" style="margin-top:20px">${s.map((x) => `<div class="chan-wrap">${chanCard({ author: x.author, authorId: x.authorId })}<button class="pill xs" type="button" data-chcoll='${esc(JSON.stringify({ id: x.authorId, name: x.author }))}'>${IC.coll} add</button></div>`).join('')}</div>`);
    }
    const c = newCounts(await feedCached());
    const toggle = `<div class="chips" style="margin-bottom:12px"><button class="pill xs ${viewMode === 'grid' ? 'on' : ''}" type="button" data-subview="grid">${IC.grid} Grid</button><button class="pill xs ${viewMode === 'list' ? 'on' : ''}" type="button" data-subview="list">${IC.list} List</button></div>`;
    const body = viewMode === 'list'
      ? `<div class="sublist">${s.map((x) => `<div class="subrow"><div class="subrow-h"><a href="#/channel?id=${esc(x.authorId)}" class="subrow-a">${avImg(x.authorId, 'sav2')}<b>${esc(x.author)}</b>${c[x.authorId] ? `<span class="cnt">${c[x.authorId]} new</span>` : ''}</a><button class="pill xs" type="button" data-chcoll='${esc(JSON.stringify({ id: x.authorId, name: x.author }))}'>${IC.coll}</button><button class="pill xs" type="button" data-subexp="${esc(x.authorId)}">latest ${IC.chev}</button></div><div class="subrow-v"></div></div>`).join('')}</div>`
      : `<div class="grid six">${s.map((x) => `<div class="chan-wrap">${chanCard({ author: x.author, authorId: x.authorId, sub: c[x.authorId] ? c[x.authorId] + ' new' : '' })}<button class="pill xs" type="button" data-chcoll='${esc(JSON.stringify({ id: x.authorId, name: x.author }))}' title="add to a collection">${IC.coll}</button></div>`).join('')}</div>`;
    return head(toggle + (s.length ? fbar('grid', body, 'filter channels…') : empty('No subscriptions.')));
  },

  async shorts(p) {
    if (p.get('view') !== 'grid') return shortsView(p.get('v'));
    const list = token ? await shortsIndex().catch(() => []) : [], tag = p.get('ch') || '';
    const chans = [...new Map(list.map((v) => [v.authorId, v.author])).entries()].slice(0, 30);
    const shown = tag ? list.filter((v) => v.authorId === tag) : list;
    return section('ls ~/shorts --grid', 'Shorts', `<div class="tagbar">${[['', 'All'], ...chans].map(([k, n]) => `<a class="tag ${k === tag ? 'on' : ''}" href="#/shorts?view=grid${k ? '&ch=' + encodeURIComponent(k) : ''}">${k ? avImg(k, 'tav') : ''}${esc(n)}</a>`).join('')}</div>` + (shown.length ? shortsGrid(shown) : empty('No Shorts.')), `<div class="chips"><a class="pill sm" href="#/shorts">▶ Feed</a><a class="pill sm on" href="#/shorts?view=grid">${IC.grid} Grid</a><button type="button" class="switch ${LS.get('shortsAuto', false) ? 'on' : ''}" data-sw="shortsAuto" data-d="false">autoplay next <i></i></button></div>`);
  },

  async history(p) {
    if (!token) return section('cat ~/.history', 'History', loginBox());
    const ids = await getHistory(300);
    const vids = await histPage(ids, 0);
    const rm = HRM;
    if (p && p.get('order') === 'oldest') { const old = await histPage(ids.slice().reverse(), 0, 60); return section('cat ~/.history | tac', 'History — oldest first', fbar('text', `<div class="grid" id="hist-grid">${old.map((v) => card(v, { rm })).join('')}</div>`, 'filter…'), '<div class="chips"><a class="pill xs" href="#/history">Newest first</a><a class="pill xs on" href="#/history?order=oldest">Oldest first</a></div>'); }
    return section('cat ~/.history', 'History — all devices', vids.length ? bulkBar(true) + fbar('text', `<div class="grid" id="hist-grid">${vids.map((v) => card(v, { rm })).join('')}</div>`, 'filter loaded history…') + `${ids.length > 40 ? '<button class="pill sm more" type="button" id="hist-more" data-off="40">load more</button>' : ''}` : empty('No history yet.'),
      ids.length ? `<div class="chips"><a class="pill xs on" href="#/history">Newest first</a><a class="pill xs" href="#/history?order=oldest">Oldest first</a><button class="pill xs" type="button" id="sel-toggle">${IC.select} Select</button><button class="pill sm warn" type="button" id="hist-clear">Clear all history</button></div>` : '');
  },

  async playlists() {
    if (!token) return section('ls ~/playlists', 'Playlists', loginBox());
    const yt = await myPlaylists(true);
    return section('ls ~/playlists', 'Playlists', yt.length ? fbar('grid', `<div class="grid">${yt.map((x) => plCard(x)).join('')}</div>`, 'filter playlists…') : empty('No playlists yet. Press <kbd>s</kbd> on any video to create one.'),
      `<form id="pl-create" class="chips"><input class="field" style="height:34px;flex:0 1 220px;color:var(--text)" name="t" placeholder="new playlist…" aria-label="New playlist name" required><input type="hidden" name="kind" value="y"><button class="pill sm on" type="submit">Create</button></form>`);
  },
  async playlist(p) {
    const id = p.get('id'), mix = p.get('mix');
    let pl, owned = false;
    if (mix) { const m = await api('/api/v1/mixes/' + mix, { auth: false, retries: 0 }).catch(() => null); pl = m && (m.videos || []).length ? { title: m.title || 'Mix', videos: m.videos, author: 'YouTube mix' } : await buildMix(mix.replace(/^RD/, '')); }
    else { pl = await api('/api/v1/auth/playlists/' + id).then((x) => { owned = true; return x; }).catch(() => api('/api/v1/playlists/' + id, { auth: false })); }
    const vids = (pl.videos || []).filter((v) => v.videoId && v.title !== '[Deleted video]' && v.title !== '[Private video]');
    playlistCtx = vids;
    const rm = (v) => owned && v.indexId ? `<button type="button" data-plrm="${esc(v.indexId)}" aria-label="Remove from playlist" title="Remove from playlist">✕</button>` : '';
    if (vids[0]) ambLater(thumbOf(vids[0]));
    const totalDur = vids.reduce((a, v) => a + (v.lengthSeconds || 0), 0);
    const btns = vids.length ? `<div class="chips"><span class="pl-meta mono small">${vids.length} videos · ${fmtDur(totalDur)} total</span><button class="pill sm" type="button" id="sel-toggle">${IC.select} Select</button><button class="pill sm on" type="button" data-plplay="all">▶ Play all</button><button class="pill sm" type="button" data-plplay="shuffle">⤮ Shuffle</button><button class="pill sm" type="button" data-plplay="queue">+ Add all to queue</button>${owned ? `<button class="pill sm warn" type="button" id="pl-del" data-id="${esc(id)}">Delete playlist</button>` : ''}</div>` : '';
    const body = vids.length ? bulkBar(owned) + fbar('text', `<div class="grid" data-pl="${esc(id || '')}">${vids.map((v) => card(v, { rm: rm(v) })).join('')}</div>`, 'filter this playlist…') : empty('This playlist is empty.');
    if (owned && id) {
      const desc = plDesc('yt', id, pl.description || ''), covers = vids.map((v) => thumbOf(v));
      window.__plCtx = { kind: 'yt', id, name: pl.title, desc, privacy: pl.privacy, covers };
      if (plCover('yt', id)) ambLater(plCover('yt', id));
      return plHead({ kind: 'yt', id, name: pl.title, desc, covers, sub: `${vids.length} videos · ${fmtDur(totalDur)} · ${esc(pl.privacy || 'private')}`, chips: btns.replace('<div class="chips">', '<div class="chips" style="margin-top:14px"><button class="pill sm" type="button" data-pledit>' + IC.edit + ' Edit</button>').replace(/<span class="pl-meta[^<]*<\/span>/, '') }) + body;
    }
    return section('cat ' + (mix || id), pl.title, `<div class="sub small">${vids.length} videos${pl.author ? ' · ' + esc(pl.author) : ''}</div>` + body, btns);
  },
  async music() {
    return section('play --music', 'Music', empty('Music lives in Octo for now.<br><br><a class="pill" href="https://player.adi.arpa" target="_blank" rel="noopener">Open the music player</a><br><br><span class="mono small">JellsTrip Connect will bring music and video together here. Meanwhile: Explore → Music, and press <kbd>a</kbd> on any song for audio-only with lyrics.</span>'));
  },

  async search(p) {
    const q = p.get('q') || ''; $('#q').value = q;
    if (!q) return mode === 'music' ? views.browse() : section('grep', 'Search', empty('Type something to search.'));
    const f = { type: p.get('type') || 'all', date: p.get('date') || '', duration: p.get('duration') || '', sort_by: p.get('sort_by') || 'relevance', features: p.get('features') || '' };
    const page = +(p.get('page') || 1);
    const ops = [p.get('after') ? 'after:' + p.get('after') : '', p.get('before') ? 'before:' + p.get('before') : ''].filter(Boolean).join(' '), len = p.get('len') || '';
    const qs = new URLSearchParams({ q: ops ? q + ' ' + ops : q, page, region: 'IN' }); Object.entries(f).forEach(([k, v]) => v && qs.set(k, v)); if (len === 'u1' || len === '1to4') qs.set('duration', 'short');
    const wantMusic = page === 1 && ['all', 'video'].includes(f.type) && !f.date && !f.features;
    const plQ = false ? api('/api/v1/search?' + new URLSearchParams({ q, type: 'playlist', region: 'IN' }), { auth: false }).catch(() => []) : Promise.resolve([]);
    if (mode === 'music' && page === 1) return musicSearchView(q, qs, plQ);
    const [res, sr] = await Promise.all([api('/api/v1/search?' + qs, { auth: false }).catch(() => []), wantMusic ? nd('search3', { query: q, songCount: 8, albumCount: 6, artistCount: 4 }).then((j) => j.searchResult3 || {}).catch(() => ({})) : {}]);
    const link = (k, v) => { const n = new URLSearchParams(p); if (v) n.set(k, v); else n.delete(k); n.delete('page'); return '#/search?' + n; };
    const chip = (k, v, label) => `<a class="pill xs ${((f[k] || '') === v) ? 'on' : ''}" href="${esc(link(k, v))}">${label}</a>`;
    const filters = `<div class="chips"><span class="lbl mono">type</span>${chip('type', 'all', 'All')}${chip('type', 'video', 'Videos')}${chip('type', 'channel', 'Channels')}${chip('type', 'playlist', 'Playlists')}
      <span class="lbl mono">date</span>${chip('date', '', 'Any')}${chip('date', 'hour', 'Hour')}${chip('date', 'today', 'Today')}${chip('date', 'week', 'Week')}${chip('date', 'month', 'Month')}${chip('date', 'year', 'Year')}</div>
      <div class="chips"><span class="lbl mono">length</span>${chip('duration', '', 'Any')}${chip('duration', 'short', '&lt; 4 min')}${chip('duration', 'medium', '4–20 min')}${chip('duration', 'long', '&gt; 20 min')}${chip('len', 'u1', '&lt; 1 min')}${chip('len', '1to4', '1–4 min')}
      <span class="lbl mono">sort</span>${chip('sort_by', 'relevance', 'Relevance')}${chip('sort_by', 'upload_date', 'Newest')}${chip('sort_by', 'view_count', 'Most viewed')}${chip('sort_by', 'rating', 'Rating')}
      <span class="lbl mono">between</span><form class="drange" data-drange><input type="date" name="after" value="${esc(p.get('after') || '')}" aria-label="From date"><span class="sub">–</span><input type="date" name="before" value="${esc(p.get('before') || '')}" aria-label="To date"><button class="pill xs" type="submit">go</button></form>
      <span class="lbl mono">features</span>${chip('features', '', 'Any')}${chip('features', 'hd', 'HD')}${chip('features', '4k', '4K')}${chip('features', 'subtitles', 'Subtitles')}${chip('features', 'live', 'Live')}</div>`;
    const lenOk = (v) => len === 'u1' ? v.lengthSeconds > 0 && v.lengthSeconds < 60 : len === '1to4' ? v.lengthSeconds >= 60 && v.lengthSeconds <= 240 : true;
    const chans = res.filter((r) => r.type === 'channel'), vids = res.filter((r) => r.type === 'video' && lenOk(r)), pls = res.filter((r) => r.type === 'playlist');
    chans.forEach(seedAv);
    let inner = mode === 'music' ? '' : filters;
    const songs = (sr.song || []).map(fromSong), albums = sr.album || [], artists = sr.artist || [];
    if (mode === 'music' && (songs.length || albums.length || artists.length)) {
      if (mode === 'music') inner += `<div class="chips" style="margin-bottom:6px">${[['', 'All'], ['songs', 'Songs'], ['albums', 'Albums'], ['artists', 'Artists'], ['playlists', 'Community playlists'], ['videos', 'Music videos']].map(([k, n], i) => `<button type="button" class="pill xs ${i ? '' : 'on'}" data-sect-show="${k}">${n}</button>`).join('')}</div>`;
      inner += `<div class="music-hit"><div class="prompt mono">octo:~$ <span>grep -r "${esc(q)}" ~/music</span></div>`;
      if (artists.length) inner += `<div class="chips" data-sect="artists">${artists.map((a) => `<a class="pill sm" href="#/artist?id=${esc(a.id)}">♫ ${esc(a.name)}</a>`).join('')}</div>`;
      if (songs.length) inner += `<div data-solo="1" data-sect="songs">${songList(songs, (s) => ({ yt: vids.find((x) => sameSong(s, x, 150)) }))}</div>`;
      if (albums.length) inner += `<div data-sect="albums">${albumGrid(albums.slice(0, 6))}</div>`;
      inner += '</div>';
    }
    if (mode === 'music') { const cpl = (await plQ).filter((x) => x.type === 'playlist' && x.videoCount > 2).slice(0, 12); if (cpl.length) inner += `<div data-sect="playlists"><div class="sec-head" style="margin-top:18px"><h2 style="font-size:17px">Playlists from the community</h2><span class="small sub">made by people on YouTube · plays your library copies where you have them</span></div><div class="grid six">${cpl.map(ytPlCard).join('')}</div></div>`; if (vids.length) inner += `<div data-sect="videos"><div class="sec-head" style="margin-top:18px"><h2 style="font-size:17px">Music videos</h2><span class="small sub">plays your library copy when you have it</span></div><div class="grid" data-mplay="1" id="sgrid">${vids.filter((v) => !isShort(v)).map((v) => card(v, { prompt: false })).join('')}</div></div>`; if (!res.length && !songs.length) inner += empty('No results.'); else inner += `<div class="sentinel mono small sub" data-qs="${esc(qs.toString())}" data-music="1">loading more…</div>`; return section(`grep -r "${q}" ~/music`, `“${q}”`, inner); }
    if (chans.length) inner += `<div class="grid six" style="margin-top:8px">${chans.slice(0, 12).map((c) => chanCard({ author: c.author, authorId: c.authorId, thumb: avatar(c.authorThumbnails, 88), sub: fmtNum(c.subCount) + ' subscribers' })).join('')}</div>`;
    if (pls.length) inner += `<div class="grid" style="margin-top:8px">${pls.map((x) => plCard(x)).join('')}</div>`;
    // video mode: videos first; your music only as a small side panel, and only when the search is clearly for a song
    const matched = songs.filter((s) => vids.slice(0, 8).some((v) => sameSong(s, v, 150)));
    const musicy = matched.length > 0 || vids.slice(0, 8).filter(looksLikeMusic).length >= 4;
    const side = musicy && songs.length ? (matched.length ? matched : songs).slice(0, 5) : [];
    if (vids.length && side.length) inner += `<div class="s-split"><div>${grid(vids).replace('<div class="grid">', '<div class="grid" id="sgrid">')}</div><aside class="s-aside"><div class="prompt mono">octo:~$ <span>in your music</span></div><div data-solo="1">${songList(side, (s) => ({ yt: vids.find((x) => sameSong(s, x, 150)), album: false }))}</div><a class="pill xs" href="#/search?q=${encodeURIComponent(q)}" data-mode-music-search="1">more in Music →</a></aside></div>`;
    else if (vids.length) inner += grid(vids).replace('<div class="grid">', '<div class="grid" id="sgrid">');
    if (!res.length) inner += empty('No results.');
    else inner += `<div class="sentinel mono small sub" data-qs="${esc(qs.toString())}">loading more…</div>`;
    return section(`grep -r "${q}"`, `Results for “${q}”`, inner);
  },

  async settings() { return settingsView(); },
  async profile() {
    if (!token) return section('whoami', 'Not logged in', loginBox());
    const L = LS.get('listen', {}), plays = LS.get('plays', []), now = Date.now(), DAY = 864e5;
    const sumK = (days, keys) => Object.entries(L).filter(([d]) => now - new Date(d).getTime() < days * DAY).reduce((a, [, r]) => a + keys.reduce((x, k) => x + (r[k] || 0), 0), 0);
    const hrs = (s) => (s >= 36000 ? Math.round(s / 3600) : (s / 3600).toFixed(1)) + ' h';
    const vids = plays.filter((x) => x.v), songs = plays.filter((x) => !x.v);
    const top = (arr) => { const m = new Map(); arr.filter((x) => now - x.at < 30 * DAY && x.a).forEach((x) => m.set(x.a, (m.get(x.a) || 0) + 1)); return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5); };
    const since = plays.length ? new Date(plays[0].at).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }) : 'today';
    const [sb, pl] = await Promise.all([subs().catch(() => []), myPlaylists().catch(() => [])]);
    const list = (t, arr, unit) => `<div class="pf-card"><div class="small sub">${t}</div>${arr.length ? `<ol>${arr.map(([a, n]) => `<li><span>${esc(a)}</span><b>${n} ${unit}</b></li>`).join('')}</ol>` : '<div class="small dim">nothing yet</div>'}</div>`;
    return `<div class="pf-head"><button type="button" class="pf-big" id="pf-emo" title="change avatar">${myEmoji()}</button><div><div class="mono small" style="color:var(--accent)">adi@yt:~$ whoami</div><h1>${esc(userName())}</h1><div class="sub small">yt.adi.arpa · on adi@yt since ${since}</div></div>
      <div class="pf-act"><a class="pill sm" href="#/settings">Settings</a><button type="button" class="pill sm" data-acct="logout">Log out</button></div></div>
      <div class="pf-emos" id="pf-emos" hidden>${['🧑‍💻', '😎', '🦊', '🐼', '🎧', '🎮', '🌙', '🔥', '🚀', '🍜', '🐧', '👾'].map((e) => `<button type="button" data-emo="${e}">${e}</button>`).join('')}</div>
      ${section('du -h ~/time', 'This week', `<div class="stats">${statTile(hrs(sumK(7, ['video'])), 'watching videos')}${statTile(hrs(sumK(7, ['library', 'octo', 'ytmusic'])), 'listening to music')}${statTile(hrs(sumK(30, ['video', 'library', 'octo', 'ytmusic'])), 'last 30 days, total')}</div>`)}
      ${section('ls ~', 'Your stuff', `<div class="stats">${statTile(sb.length, 'subscriptions')}${statTile(pl.length, 'video playlists')}${statTile(histList.length.toLocaleString(), 'videos in history')}${statTile(vids.length.toLocaleString(), 'videos played here')}${statTile(songs.length.toLocaleString(), 'songs played')}${statTile(Object.keys(colls()).length, 'collections')}</div>`)}
      ${section('sort | uniq -c', 'Your month', `<div class="pf-grid">${list('Most watched channels', top(vids), 'videos')}${list('Most played artists', top(songs), 'plays')}</div>`, `<a class="pill xs" href="#/stats">music stats</a>`)}`;
  },
  async channel(p) { return channelView(p); },
  async watch(p) { return watchView(p.get('v'), Number(p.get('t') || 0)); },
};
let playlistCtx = [];
const HRM = '<button type="button" data-hrm aria-label="Remove from history" title="Remove from history">✕</button>';
async function histPage(ids, off, n = 40) {
  const page = ids.slice(off, off + n);
  await pool(page.filter((id) => !vmeta[id]), full, 8);
  return page.map((id) => vmeta[id]).filter(Boolean);
}
/* Our own mix: Invidious' /mixes endpoint is broken upstream, so build a radio from related videos. */
async function buildMix(id) {
  const seed = await full(id); if (!seed) throw new Error('video unavailable');
  const rel = (seed.recommendedVideos || []).filter((r) => !isShort(r));
  const deep = await pool(rel.slice(0, 4).map((r) => r.videoId), full, 4);
  const music = P().isMusic(seed);
  const list = dedupe([seed, ...interleave([rel, ...deep.map((d) => (d.recommendedVideos || []).filter((r) => !isShort(r)))])])
    .filter((v, i) => i === 0 || !music || /music|official|audio|lyric|song|video|ft\.|feat/i.test(v.title) || v.authorId === seed.authorId || / - Topic$|VEVO$/.test(v.author || '')).slice(0, 50);
  return { title: 'Mix · ' + seed.title, videos: list, author: 'built from ' + seed.author };
}

/* ---------- settings ---------- */
const SB_CATS = [['sponsor', 'Sponsors', true], ['selfpromo', 'Self-promotion', true], ['interaction', 'Like / subscribe reminders', true], ['music_offtopic', 'Non-music parts of music videos', true], ['intro', 'Intros', false], ['outro', 'Outros / end cards', false], ['preview', 'Previews / recaps', false], ['filler', 'Filler tangents', false]];
const sbOn = (c) => { const s = LS.get('sb', {}); if (c in s) return s[c]; const d = SB_CATS.find((x) => x[0] === c); return d ? d[2] : false; };
function settingsView() {
  const sw = (k, d, on) => `<button type="button" class="switch ${on ?? LS.get(k, d) ? 'on' : ''}" data-sw="${k}" data-d="${d}" aria-pressed="${on ?? LS.get(k, d)}"><i></i></button>`;
  const row = (t, s, ctl) => `<div class="srow"><div class="l"><b>${t}</b>${s ? `<span>${s}</span>` : ''}</div>${ctl}</div>`;
  const sel = (k, d, opts) => `<select class="pill sm" data-sel="${k}" style="appearance:auto">${opts.map(([v, n]) => `<option value="${v}" ${String(LS.get(k, d)) === String(v) ? 'selected' : ''}>${n}</option>`).join('')}</select>`;
  const acc = LS.get('accent', 'green');
  return section('vim ~/.adiytrc', 'Settings', `<div class="set">
    <h3># playback</h3>
    ${row('Maximum quality', 'Auto quality never goes above this. 1440p looks sharp on the MacBook without wasting bandwidth.', sel('maxQ', 1440, [['auto', 'No limit'], [2160, '2160p 4K'], [1440, '1440p'], [1080, '1080p'], [720, '720p'], [480, '480p']]))}
    ${row('Default speed', '', sel('rate', 1, [[0.75, '0.75×'], [1, '1×'], [1.25, '1.25×'], [1.5, '1.5×'], [1.75, '1.75×'], [2, '2×']]))}
    ${row('Autoplay next video', 'Also on the up-next header of every video.', sw('autoplay', true))}
    ${row('Mini player when leaving a video', 'Keeps playing in the corner while you browse.', sw('mini', true))}
    ${row('Captions on by default', '', sw('cc', false))}
    ${row('Caption language', '', sel('ccLang', 'en', [['en', 'English'], ['hi', 'Hindi'], ['ta', 'Tamil'], ['te', 'Telugu'], ['ja', 'Japanese'], ['es', 'Spanish']]))}
    ${row('Audio only for music', 'Music videos open as artwork + lyrics to save bandwidth.', sw('musicAudioOnly', false))}
    ${row('Show lyrics automatically', 'In audio-only mode when synced lyrics exist.', sw('lyricsAuto', true))}
    <h3># sponsorblock — skip automatically</h3>
    ${SB_CATS.map(([c, n]) => row(n, '', sw('sb.' + c, false, sbOn(c)))).join('')}
    <h3># music</h3>
    ${row('When a song is in your library and on YouTube', 'Clicking it in search plays this. Press <kbd>v</kbd> anytime to switch.', sel('musicSrc', 'library', [['library', 'Library file'], ['video', 'Music video']]))}
    ${row('Stream library files as-is', 'Off: convert to 320 kbps MP3 (saves data away from home).', sw('ndRaw', true))}
    <h3># sound</h3>
    ${row('Song transitions', 'Crossfade blends the end of one song into the next. Gapless preloads the next song so albums flow.', sel('xfade', 0, [[0, 'Gapless'], [3, 'Crossfade 3 s'], [6, 'Crossfade 6 s'], [9, 'Crossfade 9 s'], [12, 'Crossfade 12 s']]))}
    ${row('Bottom bar while Now Playing is open', 'Show the song’s name there (and drop it from under the artwork), or show what’s playing next — click it to skip ahead.', sel('npLeft', 'title', [['title', 'Song name in the bar'], ['next', 'Up next in the bar']]))}
    ${row('Now Playing background', 'The album art, blurred and slowly moving, breathing with the beat.', sel('viz', 'live', [['live', 'Living artwork (synced to the beat)'], ['still', 'Still artwork'], ['off', 'Plain dark']]))}
    ${row('Volume levelling', 'Uses the loudness tags (ReplayGain) in your music files so songs play at the same volume.', sel('rgMode', 'track', [['track', 'Per song'], ['album', 'Per album'], ['off', 'Off']]))}
    ${row('Autoplay radio', 'When you play a song, the queue fills with songs that fit after it.', sw('autoRadio', true))}${row('Equalizer', 'Ten bands. Pick a preset or drag any slider — it applies instantly. Also in the player ⚙ menu, with karaoke mode.', '')}<div class="set-eq eq-panel"><div class="eq-presets">${['off', 'bass', 'warm', 'vocal', 'treble', 'loud', 'acoustic', 'electronic', 'hiphop', 'classical', 'late', 'airpods', 'custom'].map((k) => `<button type="button" data-eqpreset="${k}" class="${LS.get('eq', 'off') === k ? 'sel' : ''}">${P().EQ_NAMES[k]}</button>`).join('')}</div>${P().eqSliders()}</div>
    <h3># feed & shorts</h3>
    ${row('Show Shorts', 'Off hides Shorts everywhere: feed, recommendations, search and the Shorts tab. Same switch as Hide Shorts in the phone app.', sw('shortsInFeed', true))}
    ${row('Shorts in the sidebar', '', sw('shortsNav', true))}
    ${row('Tile size', 'Videos per row. Also <kbd>=</kbd> / <kbd>-</kbd>.', sel('cols', 4, [[3, '3 — big'], [4, '4'], [5, '5'], [6, '6 — dense']]))}
    ${row('Refresh the Shorts index', 'Happens automatically every 6 hours.', '<button class="pill sm" type="button" data-act="shorts">Refresh now</button>')}
    <h3># look</h3>
    ${row('Your emoji', 'Shown on the account button.', `<div class="chips">${EMOJIS.map((x) => `<button type="button" class="pill round ${x === myEmoji() ? 'on' : ''}" data-emoji="${x}" style="font-size:18px;width:38px;height:38px">${x}</button>`).join('')}</div>`)}
    ${row('Quality mode', 'Fixed: always plays at the maximum quality above (falls back to auto if the network struggles). Auto: adapts to bandwidth.', sel('qMode', 'fixed', [['fixed', 'Fixed at max'], ['auto', 'Auto']]))}
    ${row('Accent colour', '', `<div class="chips">${Object.entries(ACCENTS).map(([k, c]) => `<button type="button" class="swatch ${k === acc ? 'on' : ''}" data-acc="${k}" style="background:${c}" aria-label="${k}"></button>`).join('')}${customSw('accent', acc, 'green')}</div>`)}
    ${row('Music mode accent', 'Music mode gets its own colour so you always know where you are.', `<div class="chips">${Object.entries(ACCENTS).map(([k, c]) => `<button type="button" class="swatch ${k === LS.get('accentMusic', 'pink') ? 'on' : ''}" data-accm="${k}" style="background:${c}" aria-label="${k}"></button>`).join('')}${customSw('accentMusic', LS.get('accentMusic', 'pink'), 'pink')}</div>`)}
    ${row('Background glow strength', 'How strongly the background takes the colour of what you’re watching.', `<input type="range" min="0" max="1.6" step="0.1" value="${LS.get('ambInt', 0.5)}" data-range="ambInt" aria-label="Background glow strength" style="accent-color:var(--accent);width:180px">`)}
    ${row('Live glow while playing', 'Follows the colours of the video as it plays.', sw('liveAmbient', true))}
    <h3># search</h3>
    ${row('Remember searches', 'Shown under the search box; remove any with ✕.', sw('shistOn', true))}
    ${row('Clear search history', '', '<button class="pill sm" type="button" data-act="shist">Clear</button>')}
    <h3># account & data</h3>
    ${row('Signed in as', token ? esc(userName()) + ' on yt.adi.arpa' : 'not logged in', token ? '<button class="pill sm warn" type="button" data-act="logout">Log out</button>' : '<button class="pill sm on" type="button" id="login-btn">Log in</button>')}
    ${token ? row('Clear watch history', 'Removes it from the server — every device.', '<button class="pill sm warn" type="button" id="hist-clear">Clear all history</button>') : ''}
    ${row('Forget resume positions', 'Only on this Mac.', '<button class="pill sm" type="button" data-act="pos">Forget</button>')}
  </div>`);
}
view.addEventListener('change', (e) => {
  const s = e.target.closest('[data-sel]'); if (!s) return;
  const k = s.dataset.sel, v = isNaN(+s.value) ? s.value : +s.value; LS.set(k, v);
  if (k === 'cols') applyCols();
  if (k === 'eq') P().setEQ(v);
  if (k === 'npLeft') applyNPLeft();
  toast(k + ' = ' + s.value);
});
view.addEventListener('input', (e) => { const r = e.target.closest('[data-range]'); if (!r) return; LS.set(r.dataset.range, +r.value); const c = ambCur; ambCur = '_'; setAmbient(c || '120,120,140'); clearTimeout(r._t); r._t = setTimeout(() => setAmbient(pageAmb), 1200); });

/* ---------- channel ---------- */
async function channelView(p) {
  const id = p.get('id'), tab = p.get('tab') || 'home', sort = p.get('sort') || 'newest', cq = p.get('q') || '';
  const prevSeen = chanSeen()[id] || 0; markChanSeen(id); setTimeout(renderSide, 300);
  const c = await api('/api/v1/channels/' + id, { auth: false }); seedAv(c);
  const banner = (c.authorBanners || []).slice().sort((a, b) => b.width - a.width)[0];
  const subbed = token ? (await subs()).some((s) => s.authorId === id) : false;
  const link = (o) => '#/channel?' + new URLSearchParams({ id, tab, sort, ...o });
  const tabs = [['home', 'Home'], ['videos', 'Videos'], ['shorts', 'Shorts'], ['streams', 'Live'], ['playlists', 'Playlists'], ['posts', 'Posts'], ['similar', 'Channels'], ['about', 'About']].filter(([k]) => ['home', 'similar', 'about', 'posts'].includes(k) || !c.tabs || c.tabs.includes(k))
    .map(([k, n]) => `<a class="pill sm ${k === tab && !cq ? 'on' : ''}" href="${esc(link({ tab: k, q: '' }))}">${n}</a>`).join('');
  const sorts = ['videos', 'shorts', 'streams'].includes(tab) && !cq ? [['newest', 'Latest'], ['popular', 'Popular'], ['oldest', 'Oldest']].map(([k, n]) => `<a class="pill xs ${k === sort ? 'on' : ''}" href="${esc(link({ sort: k }))}">${n}</a>`).join('') : '';
  let body = '';
  if (cq) {
    const r = await api('/api/v1/channels/' + id + '/search?q=' + encodeURIComponent(cq), { auth: false }).catch(() => []);
    body = r.length ? grid(r.filter((x) => x.type === 'video'), { chan: false }) : empty('Nothing found in this channel.');
  } else if (tab === 'home') {
    const [latest, popular, posts] = await Promise.all([api(`/api/v1/channels/${id}/videos?sort_by=newest`, { auth: false }).then((r) => r.videos || []).catch(() => []), api(`/api/v1/channels/${id}/videos?sort_by=popular`, { auth: false }).then((r) => r.videos || []).catch(() => []), channelPosts(id)]);
    const fill = (l) => l.map((v) => ({ author: c.author, authorId: id, ...v }));
    const missed = fill(latest.filter((v) => !histSet.has(v.videoId) && (!prevSeen || (v.published || 0) > prevSeen - 14 * 86400))).slice(0, 4);
    body = (missed.length ? section('ls --unwatched', 'In case you missed', grid(missed, { chan: false }), '<a class="pill xs" href="' + esc(link({ tab: 'videos' })) + '">all videos</a>') : '') +
      (posts.length ? section('cat posts | head -3', 'Latest posts', `<div class="posts">${posts.slice(0, 3).map(postCard).join('')}</div>`, '<a class="pill xs" href="' + esc(link({ tab: 'posts' })) + '">all posts</a>') : '') +
      (popular.length ? section('sort --popular', 'Popular videos', grid(fill(popular).slice(0, 8), { chan: false })) : '') || empty('Nothing here.');
  } else if (tab === 'posts') {
    const posts = await channelPosts(id), ps = p.get('psort') || 'latest';
    const l = ps === 'popular' ? posts.slice().sort((a, b) => (b.likeCount || 0) - (a.likeCount || 0)) : posts;
    body = posts.length ? `<div class="chips" style="margin-bottom:12px">${[['latest', 'Latest'], ['popular', 'Popular']].map(([k, n]) => `<a class="pill xs ${k === ps ? 'on' : ''}" href="${esc(link({ tab: 'posts', psort: k }))}">${n}</a>`).join('')}<span class="small sub">${posts.length} posts</span></div><div class="posts grid-posts">${l.map(postCard).join('')}</div>` : empty('This channel has no posts.');
  } else if (tab === 'about') {
    const links = linksOf(c.description);
    body = `<div class="about"><div class="ab-desc">${linkify(c.description || 'No description.')}</div><div class="ab-side">${links.length ? `<h3 class="mono small">links</h3>${links.map((u) => `<a class="ab-link" href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(linkLabel(u))}</a>`).join('')}` : ''}
      <h3 class="mono small">stats</h3><div>${fmtNum(c.subCount)} subscribers</div>${c.totalViews ? `<div>${Number(c.totalViews).toLocaleString()} views</div>` : ''}${c.joined ? `<div>Joined ${new Date(c.joined * 1000).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })}</div>` : ''}<div>${(c.latestVideos || []).length ? 'Active' : ''}</div></div></div>`;
  } else if (tab === 'similar') {
    const seeds = await pool((c.latestVideos || []).slice(0, 5).map((v) => v.videoId), full, 4);
    const cnt = new Map();
    seeds.forEach((s) => (s.recommendedVideos || []).forEach((r) => { if (r.authorId && r.authorId !== id) { const e = cnt.get(r.authorId) || { author: r.author, authorId: r.authorId, n: 0 }; e.n++; cnt.set(r.authorId, e); } }));
    const list = [...cnt.values()].sort((a, b) => b.n - a.n).slice(0, 18);
    body = list.length ? `<div class="grid six">${list.map(chanCard).join('')}</div>` : empty('Not enough data to find similar channels.');
  } else if (tab === 'playlists') {
    const r = await api(`/api/v1/channels/${id}/playlists`, { auth: false }).catch(() => ({ playlists: [] }));
    body = (r.playlists || []).length ? `<div class="grid">${r.playlists.map((x) => plCard(x)).join('')}</div>` : empty('No playlists.');
  } else {
    const r = await api(`/api/v1/channels/${id}/${tab}?sort_by=${sort}`, { auth: false }).catch(() => ({ videos: [] }));
    const sh = tab === 'shorts';
    body = (r.videos || []).length ? `<div class="grid ${sh ? 'six' : ''}" id="ch-grid">${r.videos.map((v) => card({ author: c.author, authorId: id, ...v }, { chan: false, short: sh })).join('')}</div>` : empty('Nothing here.');
    if (r.continuation) body += `<button class="pill sm more" type="button" id="ch-more" data-cont="${esc(r.continuation)}" data-path="${esc(`/api/v1/channels/${id}/${tab}?sort_by=${sort}`)}" data-short="${sh ? 1 : ''}">load more</button>`;
  }
  ambLater(banner ? ggpht(banner.url) : avatar(c.authorThumbnails, 176));
  return `<div class="prompt mono" style="margin-bottom:12px">adi@yt:~$ <span>cd ~/channels/${esc(c.author)}</span></div>
    ${banner ? `<div class="banner" style="background-image:url('${esc(ggpht(banner.url))}')">${linksOf(c.description).length ? `<div class="ban-links">${linksOf(c.description).slice(0, 3).map((u) => `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer" title="${esc(u)}">${esc(linkLabel(u).split('.')[0])}</a>`).join('')}${linksOf(c.description).length > 3 ? `<a href="${esc(link({ tab: 'about' }))}">+${linksOf(c.description).length - 3}</a>` : ''}</div>` : ''}</div>` : ''}
    <div class="ch-head"><img loading="lazy" decoding="async" alt="" src="${esc(avatar(c.authorThumbnails, 176))}"><div style="flex:1;min-width:0">
      <h1>${esc(c.author)}</h1><div class="sub small">${fmtNum(c.subCount)} subscribers${c.totalViews ? ' · ' + fmtNum(c.totalViews) + ' views' : ''}${c.joined ? ' · joined ' + new Date(c.joined * 1000).getFullYear() : ''}</div>
      ${c.description ? `<p class="ch-bio" id="ch-bio">${linkify(c.description)}</p><button class="linkish bio-more" type="button" id="bio-more" hidden>more</button>` : ''}</div>
      ${token ? `<button class="pill ${subbed ? '' : 'on'}" type="button" id="sub-btn" data-id="${esc(id)}" data-sub="${subbed ? 1 : ''}">${subbed ? 'Subscribed ✓' : 'Subscribe'}</button>` : ''}</div>
    <div class="ch-bar"><div class="chips">${tabs}</div><span style="flex:1"></span><div class="chips">${sorts}</div>
      <form id="ch-search" class="field" data-id="${esc(id)}"><svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg><input aria-label="Search this channel" placeholder="search channel" value="${esc(cq)}"></form></div>
    ${body}`;
}

/* ---------- watch ---------- */
let watchCtx = null, navPrev = false;
function upNext(v) {
  let rel = (v.recommendedVideos || []).filter((r) => !isShort(r));
  try { if (mode === 'music') rel = rel.filter((r) => !notMusic(r)); } catch {}
  if (!v.nd && notMusic(v)) { const vid = rel.filter(notMusic); if (vid.length >= 4) rel = vid; }
  const fresh = rel.filter((r) => !histSet.has(r.videoId) && !posOf(r.videoId));
  return dedupe([...fresh, ...rel]).filter((r) => r.videoId !== v.videoId);
}
function nextFor(v) {
  const q = Q.list().find((x) => x.videoId !== v.videoId); if (q) return { ...q, fromQueue: true };
  const recent = new Set(played.list().slice(-15).map((x) => x.videoId));
  const list = watchCtx && watchCtx.v.videoId === v.videoId ? watchCtx.next : upNext(v);
  return list.find((n) => !recent.has(n.videoId)) || list[0];
}
async function extendUpNext(v) {
  if (v.nd) return;
  const [chan, b] = await Promise.all([chanVideos(v.authorId, 10), token ? brain().catch(() => null) : null]);
  const rel = (v.recommendedVideos || []).filter((r) => !isShort(r)).slice(0, 3);
  const rr = await pool(rel.map((r) => r.videoId), full, 3);
  const more = interleave([
    chan.filter((x) => x.videoId !== v.videoId && !histSet.has(x.videoId)),
    ...rr.map((x) => (x.recommendedVideos || []).filter((r) => !histSet.has(r.videoId) && (!notMusic(v) || notMusic(r)))),
    b ? b.forYou.slice(0, 20) : [],
  ]).filter((x) => !isShort(x));
  if (!watchCtx || watchCtx.v.videoId !== v.videoId) return;
  const before = new Set(watchCtx.next.map((x) => x.videoId));
  watchCtx.next = dedupe([...watchCtx.next, ...more]).filter((x) => x.videoId !== v.videoId).slice(0, 80);
  const list = $('#upnext'); if (!list) return;
  list.insertAdjacentHTML('beforeend', watchCtx.next.filter((x) => !before.has(x.videoId)).map((r) => card(r, { prompt: false })).join(''));
  Q.render();
}
async function watchView(id, startAt) {
  if (String(id).startsWith('nd:')) return ndWatchView(id, startAt);
  warmManifest(id);
  const v = await full(id); if (!v) throw new Error('video unavailable');
  vstore.set(id, v);
  ambLater(thumbOf(v));
  watchCtx = { v, next: upNext(v) };
  const theatre = LS.get('theatre', false);
  const subbed = token ? (await subs()).some((s) => s.authorId === v.authorId) : false;
  setTimeout(() => { attachPlayer(v, startAt); loadComments(id); extendUpNext(v).catch(() => {}); offerLibrary(v).catch(() => {}); }, 0);
  const ap = LS.get('autoplay', true);
  dislikes(id).then((r) => { const el = document.getElementById('dislikes'); if (el) el.textContent = r && r.dislikes != null ? fmtNum(r.dislikes) : '—'; });
  const tv = LS.get('tvch', null);
  return `<div class="watch ${theatre ? 'theatre' : ''} ${LS.get('stickyVideo', false) ? 'sticky' : ''}" id="watch">
    <div class="w-stage"><div class="player-slot" id="slot">${tv ? `<div class="tv-bug mono">📺 CH · ${esc(tv)} <button type="button" data-tvnext title="Next video (n)">next ▸</button><button type="button" data-tvoff title="Turn TV channel off">off</button></div>` : ''}</div></div>
    <div class="w-main"><div class="winfo">
      <div class="prompt mono">adi@yt:~/videos$ <span>play ${esc(id)}</span></div>
      <h1>${esc(v.title)}</h1>
      <div class="wmeta">${fmtNum(v.viewCount)} views · <span title="${esc(v.publishedText || '')}">${esc(fullDate(v) || v.publishedText || '')}</span>${v.publishedText ? ` <span class="sub">(${esc(v.publishedText)})</span>` : ''}${v.genre ? ' · ' + esc(v.genre) : ''}</div>
      <div class="wrow">
        <div class="wchan"><a class="author" href="#/channel?id=${esc(v.authorId)}">${avatar(v.authorThumbnails, 88) ? `<img loading="lazy" decoding="async" alt="" src="${esc(avatar(v.authorThumbnails, 88))}">` : `<img alt="" data-avid="${esc(v.authorId)}">`}<div style="min-width:0"><div class="n">${esc(v.author)}</div>${v.subCountText && v.subCountText !== '-' ? `<div class="small sub">${esc(v.subCountText)} subscribers</div>` : ''}</div></a>
        ${token ? `<button class="pill sm ${subbed ? '' : 'on'}" type="button" id="sub-btn" data-id="${esc(v.authorId)}" data-sub="${subbed ? 1 : ''}">${subbed ? 'Subscribed ✓' : 'Subscribe'}</button>` : ''}</div>
        <div class="wacts">
        <span class="pill sm likes" id="like" title="Likes / dislikes (dislikes from Return YouTube Dislike)">${IC.like} ${fmtNum(v.likeCount)}<i class="sep"></i>${IC.dislike} <span id="dislikes">…</span></span>
        <button class="pill sm" type="button" id="share">${IC.share} Share</button>
        <button class="pill sm" type="button" id="tvcur" title="Play on another device">${IC_TV} Play on…</button>
        <button class="pill sm" type="button" id="qcur">${IC.queue} Queue</button>
        ${token ? `<button class="pill sm" type="button" id="savecur">${IC.save} Save</button><button class="pill sm" type="button" id="wlcur" title="One click — no popup">${IC.later} Later</button>` : ''}
        ${P().isMusic(v) ? `<button class="pill sm" type="button" id="radio-cur">${IC.radio} Radio</button>` : `<a class="pill sm" href="#/playlist?mix=RD${esc(id)}" title="An endless mix based on this video">${IC.mix} Mix</a>`}
        <button class="pill sm ${LS.get('stickyVideo', false) ? 'on' : ''}" type="button" id="sticky-btn" title="Keep the video pinned while you read comments">${IC.pin} Sticky</button>
        <button class="pill sm" type="button" id="theatre">${IC.theatre} Theatre</button>
      </div></div>
      <div class="desc" id="desc">${linkify(v.description || '') || '<span class="sub">No description.</span>'}</div>
      <div class="comments" id="comments"><div class="prompt mono">adi@yt:~$ <span>cat comments | head</span></div><div class="skel" style="height:80px"></div></div>
    </div></div>
    <aside class="w-side"><div class="upnext-head"><div class="prompt mono">adi@yt:~$ <span>ls --up-next</span></div>
      <button type="button" class="switch ${ap ? 'on' : ''}" data-sw="autoplay" data-d="true" aria-pressed="${ap}" title="Autoplay">autoplay <i></i></button></div>
      ${Q.list().length ? `<div class="small sub mono">${Q.list().length} in your queue play first · <button class="linkish" type="button" id="open-q">open queue</button></div>` : ''}
      <div class="side-list" id="upnext">${watchCtx.next.map((r) => card(r, { prompt: false })).join('')}</div></aside></div>`;
}
function linkify(text) {
  return esc(text).replace(/(^|\s|\()((?:\d{1,2}:)?\d{1,2}:\d{2})(?=\s|$|\)|,)/gm, (m, a, ts) => `${a}<span class="ts" data-ts="${ts.split(':').reduce((x, y) => x * 60 + +y, 0)}">${ts}</span>`)
    .replace(/(https?:\/\/[^\s<]+)/g, (u) => { const yt = u.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/)([\w-]{11})/); return yt ? `<a class="ts" href="#/watch?v=${yt[1]}">${u}</a>` : `<a class="ts" href="${u}" target="_blank" rel="noopener noreferrer">${u}</a>`; });
}
async function attachPlayer(v, startAt) {
  const slot = $('#slot'); if (!slot) return;
  const pl = P(), same = pl.current && pl.current.videoId === v.videoId;
  pl.undockIfAny(); pl.mount(slot);
  if (!same) await startPlayback(v, startAt);
}
const listen = { last: null, buf: {}, t: 0 };
function trackListening() {
  const pl = P(), vd = pl.video, v = pl.current; if (!vd || !v) return;
  const now = vd.currentTime, prev = listen.last; listen.last = now;
  if (prev == null || vd.paused) return; const d = now - prev; if (d <= 0 || d > 2) return;
  const src = v.nd ? (v.external ? 'octo' : 'library') : pl.isMusic(v) ? 'ytmusic' : 'video';
  listen.buf[src] = (listen.buf[src] || 0) + d;
  if (Date.now() - listen.t > 10000) flushListening();
}
function flushListening() {
  listen.t = Date.now(); if (!Object.keys(listen.buf).length) return;
  const all = LS.get('listen', {}), day = new Date().toISOString().slice(0, 10), rec = all[day] || {};
  Object.entries(listen.buf).forEach(([k, s]) => { rec[k] = Math.round(((rec[k] || 0) + s) * 10) / 10; }); all[day] = rec; listen.buf = {};
  const days = Object.keys(all).sort(); if (days.length > 800) days.slice(0, days.length - 800).forEach((d) => delete all[d]);
  LS.set('listen', all); Cloud.set('listen', all, 30000);
}
window.addEventListener('pagehide', flushListening);
async function startPlayback(v, startAt, extra = {}) {
  if (CN.tv && !extra.local) { if (extra.paused || extra.restore) return; return cnPlayNow(v, startAt || 0); }
  const pl = P(), prev = pl.current;
  listen.last = null;
  if (prev && prev.videoId === v.videoId) return;
  if (prev) { if (navPrev) Q.front(prev); else played.push(prev); }
  navPrev = false;
  if (v.nd) nd('scrobble', { id: v.ndId, submission: false }).catch(() => {});
  const saved = posOf(v.videoId);
  const start = startAt || (!v.nd && saved && saved.t > 10 && (!v.lengthSeconds || saved.t < v.lengthSeconds - 15) ? saved.t : 0);
  const inMusic = () => mode === 'music' && !location.hash.startsWith('#/watch');
  await pl.load(v, {
    start, ...extra,
    onWatched: (id) => { logPlay(v); if (v.nd) { nd('scrobble', { id: v.ndId, submission: true }).catch(() => {}); return; } if (mode === 'music' || P().isMusic(v)) return; markWatched(id); if (token) api('/api/v1/auth/history/' + id, { method: 'POST' }).then(() => SS.set('brain', null, 0)).catch(() => {}); },
    onProgress: (t, d) => { const id = v.videoId; if (t < 5 || v.nd) return; if (t > d - 20) LS.del('pos.' + id); else if (Math.floor(t) % 4 === 0) LS.set('pos.' + id, { t: Math.floor(t), len: Math.floor(d), at: Date.now() }); },
    onEnded: () => { LS.del('pos.' + v.videoId); if (!v.nd) wlRemind(v).catch(() => {}); },
    getNext: () => nextFor(v),
    onNext: (n) => { if (n.fromQueue) Q.remove(n.videoId); if (inMusic()) playMusic(n); else go('#/watch?v=' + encodeURIComponent(n.videoId)); },
    onPrev: () => { const p = played.pop(); if (!p) { pl.seekTo(0); return; } navPrev = true; if (inMusic()) playMusic(p); else go('#/watch?v=' + encodeURIComponent(p.videoId)); },
    onSong: async () => { const alt = (watchCtx && watchCtx.v.videoId === v.videoId && watchCtx.alt) || await findLibraryFor(v).catch(() => null); if (alt) { if (watchCtx && watchCtx.v.videoId === v.videoId) watchCtx.alt = alt; switchSource(); } else { toast('not on your music server — playing the video as audio'); pl.audioOnly(true); } },
    onVideo: () => { if (v.nd) switchSource(); else pl.audioOnly(false); },
    getPanel: () => (watchCtx && watchCtx.v.videoId === v.videoId ? watchCtx.next : upNext(v)).slice(0, 20).map((r) => `<div class="fsp-item" data-href="#/watch?v=${esc(r.videoId)}"><img loading="lazy" decoding="async" alt="" src="${esc(thumbOf(r))}"><div><b>${esc(r.title)}</b><span>${esc(r.author || '')}</span></div></div>`).join(''),
    onPanelPick: (h) => go(h),
    onTheatre: toggleTheatre,
    onMini: () => { if (location.hash.startsWith('#/watch')) { window.history.length > 1 ? window.history.back() : go('#/feed'); } else go('#/watch?v=' + encodeURIComponent(v.videoId)); },
    onExpand: (cur) => (mode === 'music' ? openNP(true) : go('#/watch?v=' + encodeURIComponent(cur.videoId))),
  });
  if (pl.video) { pl.video.loop = repeatOne; if (!pl.video._lt) { pl.video._lt = 1; pl.video.addEventListener('timeupdate', trackListening); pl.video.addEventListener('seeking', () => { listen.last = null; }); pl.video.addEventListener('pause', flushListening); } }
  Q.render(); updateNP(true);
}
function toggleTheatre() { const w = $('#watch'); if (!w) return; const on = !w.classList.contains('theatre'); w.classList.toggle('theatre', on); LS.set('theatre', on); }

async function loadComments(id, sort = 'top', cont = '') {
  const box = $('#comments'); if (!box) return;
  const r = await api(`/api/v1/comments/${id}?sort_by=${sort}${cont ? '&continuation=' + encodeURIComponent(cont) : ''}`, { auth: false }).catch(() => null);
  if (!box.isConnected) return;
  if (!r) { box.innerHTML = '<div class="sub small">Comments are unavailable for this video.</div>'; return; }
  const html = (r.comments || []).map(cmt).join('');
  if (!cont) { box.innerHTML = `<div class="sec-head"><h2 style="font-size:18px">${fmtNum(r.commentCount)} comments</h2><div class="chips"><button class="pill xs ${sort === 'top' ? 'on' : ''}" data-csort="top">Top</button><button class="pill xs ${sort === 'new' ? 'on' : ''}" data-csort="new">Newest</button><button class="pill xs" type="button" data-ctimed>Timestamps</button><button class="pill xs" type="button" data-cliked>Most liked</button></div><label class="field cs-q">${IC.search}<input id="csearch" placeholder="search all comments…" aria-label="Search comments"><span id="csn" class="mono small sub"></span></label></div><div id="clist">${html}</div>`; creatorReplies(id, r.comments || []).catch(() => {}); }
  else $('#clist').insertAdjacentHTML('beforeend', html);
  $('#cmore')?.remove();
  if (r.continuation) box.insertAdjacentHTML('beforeend', `<button class="pill sm more" id="cmore" data-cont="${esc(r.continuation)}" data-csort2="${sort}">more comments</button>`);
}
const cmt = (c) => `<div class="cmt" data-cid="${esc(c.commentId || '')}" data-likes="${c.likeCount || 0}"><a href="#/channel?id=${esc(c.authorId)}"><img alt="" loading="lazy" src="${esc(avatar(c.authorThumbnail || c.authorThumbnails, 48))}"></a><div class="body">
  <div class="who"><b class="${c.authorIsChannelOwner ? 'own' : ''}">${esc(c.author)}</b>${esc(c.publishedText || '')}${c.isEdited ? ' (edited)' : ''} ${c.isPinned ? '<span class="badge">pinned</span>' : ''}</div>
  <div class="txt">${linkify(c.content || '')}</div>
  <div class="act"><span>♡ ${fmtNum(c.likeCount)}</span>${c.replies && c.replies.replyCount ? `<button class="linkish" data-replies="${esc(c.replies.continuation)}">${c.replies.replyCount} replies</button>` : ''}</div>
  <div class="replies"></div></div></div>`;

/* ---------- shorts ---------- */
let sPlayer = null, sObs = null, sActive = null, sGen = 0, resumeMain = false;
async function shortsView(startId) {
  let list = token ? await shortsIndex().catch(() => []) : [];
  if (startId) { const v = vstore.get(startId) || (await full(startId)) || { videoId: startId, title: '' }; list = dedupe([v, ...list]); }
  if (!list.length) return section('ls ~/shorts', 'Shorts', token ? empty('None of your channels have posted Shorts yet.') : loginBox());
  list.forEach((v) => vstore.set(v.videoId, v));
  setTimeout(setupShorts, 0);
  return `<div class="shorts-tools"><a class="pill xs" href="#/shorts?view=grid">${IC.grid} Grid</a><button type="button" class="switch ${LS.get('shortsAuto', false) ? 'on' : ''}" data-sw="shortsAuto" data-d="false">autoplay next <i></i></button></div><div class="shorts-feed" id="sfeed">${list.map((v) => `<section class="short-item" data-id="${esc(v.videoId)}">
    <div class="short-frame" data-thumb="${esc(thumbOf(v, 'hqdefault'))}"><img class="poster" alt="" loading="lazy" src="${esc(thumbOf(v, 'hqdefault'))}">
      <button class="short-mute" type="button" aria-label="Mute (m)">🔊</button>
      <div class="short-info"><a href="#/channel?id=${esc(v.authorId)}" class="small" style="font-weight:600;display:flex;align-items:center;gap:8px">${avImg(v.authorId, 'avs')}@${esc(v.author || '')}</a><div class="t">${esc(v.title)}</div></div>
      <div class="short-prog"><i></i></div></div>
    <div class="short-side">
      <div><button class="sb" type="button" data-s="like" aria-label="Likes">♡</button><div class="lbl" data-likes></div></div>
      <div><button class="sb" type="button" data-s="cm" aria-label="Comments">💬</button><div class="lbl">comments</div></div>
      <div><button class="sb" type="button" data-s="share" aria-label="Share">↗</button><div class="lbl">share</div></div>
      ${token ? '<div><button class="sb" type="button" data-s="save" aria-label="Save to playlist">≡</button><div class="lbl">save</div></div>' : ''}
      <div><a class="sb" href="#/watch?v=${esc(v.videoId)}" aria-label="Open as video">▭</a><div class="lbl">full</div></div>
    </div>
    <div class="short-cmts"></div></section>`).join('')}</div>`;
}
function setupShorts() {
  const feed = $('#sfeed'); if (!feed) return;
  $$('.short-info .avs', feed).forEach((i) => { i.style.width = '26px'; i.style.height = '26px'; i.style.borderRadius = '50%'; });
  sObs = new IntersectionObserver((ents) => ents.forEach((e) => { if (e.isIntersecting && e.intersectionRatio > 0.6) activateShort(e.target); }), { root: feed, threshold: [0.6] });
  $$('.short-item', feed).forEach((s) => sObs.observe(s));
  feed.addEventListener('click', async (e) => {
    const item = e.target.closest('.short-item'); if (!item) return;
    const b = e.target.closest('[data-s]'), id = item.dataset.id;
    if (e.target.closest('.short-mute')) { const vd = $('video', item); if (vd) { vd.muted = !vd.muted; LS.set('shortsMuted', vd.muted); e.target.textContent = vd.muted ? '🔇' : '🔊'; } return; }
    if (b && b.dataset.s === 'like') toast('likes are saved with JellsTrip Connect — coming soon');
    if (b && b.dataset.s === 'save') openSave(vstore.get(id) || { videoId: id }, b);
    if (b && b.dataset.s === 'share') { await navigator.clipboard.writeText(location.origin + '/adi/#/shorts?v=' + id).catch(() => {}); toast('link copied'); }
    if (b && b.dataset.s === 'cm') { item.classList.toggle('cm'); const box = $('.short-cmts', item); if (item.classList.contains('cm') && !box.dataset.loaded) { box.dataset.loaded = 1; box.innerHTML = '<div class="sub small">loading…</div>'; const r = await api('/api/v1/comments/' + id, { auth: false }).catch(() => null); box.innerHTML = r ? `<div class="comments" style="margin:0">${(r.comments || []).map(cmt).join('')}</div>` : '<div class="sub small">No comments.</div>'; } }
    if (e.target.closest('.short-frame') && !e.target.closest('a,button')) { const vd = $('video', item); if (vd) vd.paused ? vd.play() : vd.pause(); }
  });
}
function killVideo(vd) { try { vd.pause(); vd.removeAttribute('src'); vd.load(); } catch {} vd.remove(); }
async function activateShort(item) {
  if (sActive === item) return; sActive = item; const g = ++sGen;
  const id = item.dataset.id, frame = $('.short-frame', item);
  hoverAmbient(frame.dataset.thumb);
  $$('#sfeed video').forEach(killVideo);
  if (sPlayer) { const old = sPlayer; sPlayer = null; await old.destroy().catch(() => {}); }
  if (g !== sGen) return;
  const vd = document.createElement('video'); vd.playsInline = true; vd.loop = !LS.get('shortsAuto', false);
  vd.addEventListener('ended', () => { if (LS.get('shortsAuto', false)) { const f = $('#sfeed'); if (f) f.scrollBy({ top: f.clientHeight, behavior: 'smooth' }); } }); vd.muted = LS.get('shortsMuted', false);
  frame.insertBefore(vd, frame.querySelector('.short-mute'));
  $('.short-mute', item).textContent = vd.muted ? '🔇' : '🔊';
  shaka.polyfill.installAll(); const pl = new shaka.Player(); sPlayer = pl; await pl.attach(vd);
  pl.configure({ abr: { defaultBandwidthEstimate: 15e6 } });
  try { await pl.load('/api/manifest/dash/id/' + id + '?local=true'); } catch { const v = await full(id); const f = v && (v.formatStreams || []).slice(-1)[0]; if (f && g === sGen) { await pl.unload().catch(() => {}); vd.src = f.url; } }
  if (g !== sGen) { pl.destroy().catch(() => {}); killVideo(vd); return; }
  vd.play().catch(() => { vd.muted = true; vd.play().catch(() => {}); });
  const prog = $('.short-prog i', item); vd.ontimeupdate = () => { if (vd.duration) prog.style.width = (vd.currentTime / vd.duration) * 100 + '%'; };
  let marked = false; vd.addEventListener('timeupdate', () => { if (!marked && vd.currentTime > 3) { marked = true; markWatched(id); if (token) api('/api/v1/auth/history/' + id, { method: 'POST' }).catch(() => {}); } });
  full(id).then((v) => { if (v && item.isConnected) $('[data-likes]', item).textContent = fmtNum(v.likeCount); });
}
async function teardownShorts() {
  sGen++; if (sObs) { sObs.disconnect(); sObs = null; } sActive = null;
  $$('#sfeed video').forEach(killVideo);
  if (sPlayer) { const old = sPlayer; sPlayer = null; await old.destroy().catch(() => {}); }
}
function shortsKey(e) {
  const feed = $('#sfeed'); if (!feed) return false;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); feed.scrollBy({ top: (e.key === 'ArrowDown' ? 1 : -1) * feed.clientHeight, behavior: 'smooth' }); return true; }
  const vd = sActive && $('video', sActive); if (!vd) return false;
  if (e.key === ' ' || e.key === 'k') { e.preventDefault(); vd.paused ? vd.play() : vd.pause(); return true; }
  if (e.key === 'm') { vd.muted = !vd.muted; LS.set('shortsMuted', vd.muted); $('.short-mute', sActive).textContent = vd.muted ? '🔇' : '🔊'; return true; }
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { vd.currentTime += e.key === 'ArrowRight' ? 5 : -5; return true; }
  return false;
}

/* ---------- music: your Navidrome library through Octo (/nd is authenticated server-side) ---------- */
const ndMem = new Map(), ND_CACHE = { search3: 120e3, getAlbum: 300e3, getArtist: 300e3, getArtistInfo2: 600e3, getTopSongs: 600e3, getAlbumList2: 60e3, getArtists: 300e3 };
async function nd(method, params = {}) {
  const ttl = ND_CACHE[method];
  if (ttl) { const key = method + JSON.stringify(params), hit = ndMem.get(key); if (hit && hit.exp > Date.now()) return hit.p;
    const p = ndRaw(method, params); ndMem.set(key, { p, exp: Date.now() + ttl }); if (ndMem.size > 200) ndMem.delete(ndMem.keys().next().value); p.catch(() => ndMem.delete(key)); return p; }
  if (/^(update|create|delete|star|unstar|scrobble)/.test(method)) ndMem.clear();
  return ndRaw(method, params);
}
/* slow lookups (similar songs, artist info) come from the server's cache */
const REC_ND = new Set(['getSimilarSongs2', 'getTopSongs', 'getArtistInfo2', 'getAlbumInfo2']);
async function ndRaw(method, params = {}) {
  const qs = new URLSearchParams({ f: 'json' }); Object.entries(params).forEach(([k, v]) => (Array.isArray(v) ? v.forEach((x) => qs.append(k, x)) : qs.set(k, v)));
  await ndReady; let r = REC_ND.has(method) ? await fetch('/rec/nd/' + method + '?' + ndQ() + qs).catch(() => null) : null;
  if (!r || !r.ok) r = await fetch('/nd/rest/' + method + '?' + ndQ() + qs);
  if (!r.ok) throw new Error(r.status + ' ' + method);
  const j = (await r.json())['subsonic-response'];
  if (!j || j.status !== 'ok') throw new Error((j && j.error && j.error.message) || method + ' failed');
  return j;
}
const ndCover = (id, size = 300) => '/nd/rest/getCoverArt?' + ndQ() + new URLSearchParams({ id, size });
const qualityText = (s) => [s.suffix && s.suffix.toUpperCase(), s.bitDepth ? s.bitDepth + '-bit' : '', s.samplingRate ? s.samplingRate / 1000 + ' kHz' : '', s.bitRate ? s.bitRate + ' kbps' : ''].filter(Boolean).join(' · ');
function fromSong(s) {
  const v = { videoId: 'nd:' + s.id, nd: true, ndId: s.id, title: s.title, author: s.displayArtist || s.artist, artistId: s.artistId, album: s.album, albumId: s.albumId, year: s.year,
    lengthSeconds: s.duration || 0, plays: s.playCount || 0, played: s.played || '', genre: 'Music', coverArt: s.coverArt || s.id, external: !!s.isExternal, starred: !!s.starred, qualityText: qualityText(s), path: s.path, replayGain: s.replayGain || {}, track: s.track, disc: s.discNumber || 1, explicit: s.explicitStatus === 'e' || s.explicitStatus === 'explicit',
    streamUrl: '/nd/rest/stream?' + ndQ() + new URLSearchParams({ id: s.id, ...(LS.get('ndRaw', true) ? { format: 'raw' } : { format: 'mp3', maxBitRate: 320 }) }), recommendedVideos: [] };
  vstore.set(v.videoId, v); return v;
}
const ndList = (j, k1, k2) => ((j && j[k1] && j[k1][k2]) || []);
async function ndFull(id) {
  // song + album continue/genre fill come back fast; Octo's similar-songs (slow, last.fm) is merged in later
  const s = await nd('getSong', { id }).then((j) => j.song);
  const v = fromSong(s);
  const [al, rnd] = await Promise.all([
    s.albumId ? nd('getAlbum', { id: s.albumId }).then((j) => j.album.song || []).catch(() => []) : [],
    nd('getRandomSongs', { size: 25, ...(s.genre ? { genre: s.genre } : {}) }).then((j) => ndList(j, 'randomSongs', 'song')).catch(() => []),
  ]);
  const i = al.findIndex((x) => x.id === id);
  v.recommendedVideos = musicPipeline([...al.slice(i + 1, i + 3).map(fromSong), ...rnd.map(fromSong)], { keepFirst: false }).filter((x) => songKey(x) !== songKey(v));
  nd('getSimilarSongs2', { id, count: 40 }).then((j) => ndList(j, 'similarSongs2', 'song').map(fromSong)).catch(() => []).then((sim) => {
    if (!sim.length) return;
    v.recommendedVideos = musicPipeline(interleave([sim, v.recommendedVideos]), { keepFirst: false }).filter((x) => songKey(x) !== songKey(v));
    if (watchCtx && watchCtx.v.videoId === v.videoId) { watchCtx.v = v; watchCtx.next = upNext(v); Q.render(); }
  });
  return v;
}

/* same-song matching between the library and YouTube */
const normT = (s) => (s || '').toLowerCase().replace(/\s*[\(\[][^)\]]*(official|video|audio|lyric|visuali[sz]er|4k|hd|mv|remaster)[^)\]]*[\)\]]/g, '').replace(/\s+(ft\.?|feat\.?|featuring)\s.*$/, '').replace(/[^\p{L}\p{N}]/gu, '');
const firstArtist = (a) => normT((a || '').split(/,|&| x | feat|\bft\b/i)[0]);
const artistOk = (ytText, artist) => { const a = normT(ytText), b = firstArtist(artist); return !!b && (a.includes(b) || b.includes(a.slice(0, 12))); };
function sameSong(song, v, tol = 8) {
  if (!v || v.nd || !v.title) return false;
  const c = P().cleanTitle(v), dur = v.lengthSeconds || 0;
  return normT(c.t) === normT(song.title) && artistOk(c.a + ' ' + (v.author || ''), song.author) && (!dur || Math.abs(dur - song.lengthSeconds) <= tol);
}
const pairs = LS.get('pairs', {});
const pairUp = (a, b) => { pairs[a.videoId] = b.videoId; pairs[b.videoId] = a.videoId; const ks = Object.keys(pairs); if (ks.length > 2000) ks.slice(0, 400).forEach((k) => delete pairs[k]); LS.set('pairs', pairs); };
async function findLibraryFor(v) {
  if (pairs[v.videoId]) { const p = await full(pairs[v.videoId]); if (p) return p; }
  const c = P().cleanTitle(v);
  const songs = await nd('search3', { query: c.t, songCount: 20, albumCount: 0, artistCount: 0 }).then((j) => ndList(j, 'searchResult3', 'song')).catch(() => []);
  const m = songs.map(fromSong).filter((s) => normT(s.title) === normT(c.t) && artistOk(c.a + ' ' + (v.author || ''), s.author));
  m.sort((a, b) => (a.external - b.external) || Math.abs(a.lengthSeconds - v.lengthSeconds) - Math.abs(b.lengthSeconds - v.lengthSeconds));
  return m[0] || null;
}
async function findYouTubeFor(song) {
  if (pairs[song.videoId]) { const p = await full(pairs[song.videoId]); if (p) return p; }
  const r = (await search(`${song.author} ${song.title} official video`)).filter((x) => !isShort(x));
  const ok = r.filter((x) => sameSong(song, x, 150));
  return ok.find((x) => !/ - Topic$/.test(x.author || '')) || ok[0] || r.find((x) => normT(P().cleanTitle(x).t) === normT(song.title)) || null;
}
async function switchSource() {
  const cur = P().current; if (!cur) return;
  const t = Math.floor(P().video ? P().video.currentTime : 0);
  if (!(watchCtx && watchCtx.alt)) toast(cur.nd ? 'finding the music video…' : 'looking in your library…');
  const alt = (watchCtx && watchCtx.v.videoId === cur.videoId && watchCtx.alt) || (cur.nd ? await findYouTubeFor(cur) : P().isMusic(cur) ? await findLibraryFor(cur) : null);
  if (!alt) return toast(cur.nd ? 'no music video found' : 'not in your library or Octo');
  pairUp(cur, alt);
  // music videos often have an intro: if the video is a bit longer, assume the extra is up front
  const diff = (cur.nd ? alt.lengthSeconds - cur.lengthSeconds : cur.lengthSeconds - alt.lengthSeconds) || 0;
  let at = t; if (Math.abs(diff) > 8) at = diff > 0 && diff <= 60 ? (cur.nd ? t + diff : t - diff) : 0;
  if (alt.lengthSeconds && at > alt.lengthSeconds - 3) at = 0;
  if (alt.nd) return playMusic(alt, { start: at > 3 ? Math.floor(at) : 0, openFull: true, from: playingFrom });
  go('#/watch?v=' + encodeURIComponent(alt.videoId) + (at > 3 ? '&t=' + Math.floor(at) : ''));
}
async function ndStar(id, on, external) {
  try { await nd(on ? 'star' : 'unstar', { id }); toast(!on ? 'removed from loved' : external ? '♥ Octo is fetching it in FLAC — it’ll be in your library soon' : '♥ loved'); return true; }
  catch { toast('could not update'); return false; }
}

/* radio: endless mix from your library and Octo, seeded by a song or an artist */
async function startRadio(seed) {
  toast('∞ tuning the radio…');
  let base = seed;
  if (!seed.nd && !seed.artistOnly) base = await findLibraryFor(seed).catch(() => null);
  if (!base) return go('#/playlist?mix=RD' + seed.videoId);
  const id = base.artistOnly ? base.id : base.ndId, artist = base.artistOnly ? base.name : base.author;
  const [sim, byArtist, top] = await Promise.all([
    nd('getSimilarSongs2', { id, count: 60 }).then((j) => ndList(j, 'similarSongs2', 'song')).catch(() => []),
    nd('search3', { query: artist, songCount: 30, albumCount: 0, artistCount: 0 }).then((j) => ndList(j, 'searchResult3', 'song')).catch(() => []),
    nd('getTopSongs', { artist, count: 15 }).then((j) => ndList(j, 'topSongs', 'song')).catch(() => []),
  ]);
  const own = (l) => l.map(fromSong);
  let list = dedupe([...(base.artistOnly ? [] : [base]), ...interleave([own(sim), own(top), own(byArtist).filter((x) => normT(x.author).includes(firstArtist(artist)) || x.external)])]);
  list = musicPipeline(list, { keepFirst: !base.artistOnly, limit: 80 });
  if (list.length < 2) return toast('not enough similar music yet');
  toast('∞ radio · ' + list.length + ' songs'); playList(list, 0, (base.artistOnly ? base.name : base.title) + ' radio');
}

/* markup */
const songCtx = new Map(); let songCtxN = 0;
const ctxOf = (list) => { const k = 'c' + ++songCtxN; songCtx.set(k, list); if (songCtx.size > 40) songCtx.delete(songCtx.keys().next().value); return k; };
function songRow(v, i, { num = false, album = true, yt = null, rm = false, drag = false, hideArtist = false, numArt = false } = {}) {
  const fmt = (v.qualityText || '').split(' · ')[0] || 'library';
  return `<div class="song${drag ? ' drag' : ''}" ${drag ? 'draggable="true"' : ''} data-i="${i}" data-src="${!v.nd ? 'yt' : v.external ? 'octo' : 'library'}" data-id="${esc(v.videoId)}" data-thumb="${esc(thumbOf(v))}">
    <span class="n mono ${numArt ? 'na' : ''}">${numArt ? `<b>${i + 1}</b><img alt="" loading="lazy" decoding="async" src="${esc(thumbOf(v, 'small'))}">` : num ? (v.track || i + 1) : `<img alt="" loading="lazy" decoding="async" src="${esc(thumbOf(v, 'small'))}">`}</span>
    <div class="st"><div class="t">${esc(v.title)}</div><div class="m">${hideArtist ? '' : `<a href="${v.nd ? '#/artist?id=' + esc(v.artistId || '') : '#/channel?id=' + esc(v.authorId || '')}">${esc(v.author || '')}</a>`}${album && v.album ? `${hideArtist ? '' : ' · '}<a href="#/album?id=${esc(v.albumId)}">${esc(v.album)}</a>` : ''}</div></div>
    <div class="badges">${v.explicit ? '<span class="badge" title="Explicit">E</span>' : ''}${!v.nd ? '<span class="badge yt" title="From YouTube — plays your library copy if you have it">▶ youtube</span>' : v.external ? '<span class="badge octo" title="Not downloaded — Octo streams it">◐ octo</span>' : `<span class="badge" title="${esc(v.qualityText)}">● ${esc(fmt)}</span>`}${yt ? `<button type="button" class="badge yt" data-ytplay="${esc(yt.videoId)}" title="Play the music video">○ video</button>` : ''}</div>
    <span class="d mono">${fmtDur(v.lengthSeconds)}</span>
    <div class="ops"><button type="button" data-sstar class="${isLiked(v) ? 'liked' : ''}" aria-label="Like" title="Add to Liked songs">${likeIcon(isLiked(v))}</button>${rm ? `<button type="button" data-ndrm aria-label="Remove from playlist" title="Remove from playlist">✕</button>` : ''}<button type="button" data-qadd aria-label="Add to queue" title="Add to queue">+</button><button type="button" data-save aria-label="Save to playlist" title="Save to playlist">≡</button></div><button type="button" class="more-btn" data-more aria-label="More options">⋯</button></div>`;
}
const songList = (list, o) => `<div class="songs" data-ctx="${ctxOf(list)}">${list.map((v, i) => songRow(v, i, typeof o === 'function' ? o(v, i) : o)).join('')}</div>`;
const albumCard = (a) => `<div class="card" data-href="#/album?id=${esc(a.id)}" data-thumb="${esc(ndCover(a.coverArt || a.id))}"><div class="thumb sq"><img loading="lazy" alt="" src="${esc(ndCover(a.coverArt || a.id))}"><div class="tbtns"><button type="button" data-peek="al:${esc(a.id)}" aria-label="Look inside" title="Look inside">≡</button><button type="button" data-alplay="${esc(a.id)}" aria-label="Play album" title="Play">▶</button><button type="button" data-alq="${esc(a.id)}" aria-label="Add album to queue" title="Add to queue">+</button><button type="button" data-almore="${esc(a.id)}" data-arid="${esc(a.artistId || '')}" data-name="${esc(a.name || '')}" data-artist="${esc(a.artist || '')}" aria-label="More" title="More">⋯</button></div></div>
  <div class="info"><div class="txt"><div class="t">${esc(a.name || a.title)}</div><div class="m"><a href="#/artist?id=${esc(a.artistId || '')}">${esc(a.artist || '')}</a><span>${[a.year, a.songCount ? a.songCount + ' songs' : ''].filter(Boolean).join(' · ')}</span></div></div></div></div>`;
const albumGrid = (as) => `<div class="grid six">${as.map(albumCard).join('')}</div>`;
const artistCard = (a) => `<a class="chan" href="#/artist?id=${esc(a.id)}"><img alt="" loading="lazy" src="${esc(ndCover(a.coverArt || 'ar-' + a.id, 200))}"><div class="t">${esc(a.name)}</div>${a.albumCount ? `<div class="small sub">${a.albumCount} albums</div>` : ''}</a>`;
const ndPlCard = (p) => `<div class="card pl" ${plCover('nd', p.id) ? '' : `data-plcov="${esc(p.id)}" data-n="${p.songCount || 0}"`} data-href="#/ndpl?id=${esc(p.id)}" data-thumb="${esc(plCover('nd', p.id) || ndCover(p.coverArt || p.id))}"><div class="thumb sq"><img loading="lazy" alt="" src="${esc(plCover('nd', p.id) || ndCover(p.coverArt || p.id))}"><span class="dur mono">${p.songCount} songs</span><div class="tbtns"><button type="button" data-peek="pl:${esc(p.id)}" aria-label="Look inside" title="Look inside">≡</button></div></div><div class="info"><div class="txt"><div class="t">${esc(p.name)}</div><div class="m"><span>${esc(p.owner || '')}${p.duration ? ' · ' + fmtDur(p.duration) : ''}</span></div></div></div></div>`;
const albumSongs = (id) => nd('getAlbum', { id }).then((j) => (j.album.song || []).map(fromSong));
function playList(list, i = 0, from = '') { if (!list.length) return; list = list.map((x) => (from ? { ...x, src: from } : x)); if (list.some((x) => x && (x.nd || P().isMusic(x)))) { const pick = list[i]; list = uniqSongs(list); i = Math.max(0, list.indexOf(pick)); } Q.save(list.slice(i + 1).map(mini_)); if (mode === 'music' || list[i].nd) return playMusic(list[i], { from }); go('#/watch?v=' + encodeURIComponent(list[i].videoId)); }
const ctxButtons = (k) => `<div class="chips"><button class="pill sm on" type="button" data-cplay="${k}">▶ Play</button><button class="pill sm" type="button" data-cshuf="${k}">⤮ Shuffle</button><button class="pill sm" type="button" data-cq="${k}">+ Add all to queue</button></div>`;

views.musicOld = async () => {
  const types = [['recent', 18], ['newest', 18], ['frequent', 18], ['starred', 18], ['random', 12]];
  const [lists, pls, loved] = await Promise.all([
    Promise.all(types.map(([type, size]) => nd('getAlbumList2', { type, size }).then((j) => ndList(j, 'albumList2', 'album')).catch(() => []))),
    nd('getPlaylists').then((j) => ndList(j, 'playlists', 'playlist')).catch(() => []),
    nd('getStarred2').then((j) => ((j.starred2 || {}).song || []).map(fromSong)).catch(() => []),
  ]);
  const [recent, newest, frequent, starred, random] = lists;
  if (recent[0]) ambLater(ndCover(recent[0].coverArt));
  const lk = ctxOf(loved);
  let h = section('ls ~/music', 'Music', '<div class="sub small">Your library through Octo — FLAC where you have it, streamed by Octo where you don’t.</div>',
    `<div class="chips"><button class="pill sm on" type="button" id="nd-radio">∞ Shuffle my library</button><a class="pill sm" href="#/explore?tab=music">Music on YouTube</a></div>`);
  const add = (cmd, title, inner) => { if (inner) h += section(cmd, title, inner); };
  add('ls --recently-played', 'Recently played', recent.length && albumGrid(recent));
  add('ls --on-repeat', 'On repeat', frequent.length && albumGrid(frequent));
  add('ls --recently-added', 'Recently added', newest.length && albumGrid(newest));
  if (loved.length) h += section('cat ~/loved', 'Loved songs', `<div class="songs" data-ctx="${lk}">${loved.slice(0, 12).map((v, i) => songRow(v, i)).join('')}</div>`, ctxButtons(lk));
  add('ls --loved-albums', 'Loved albums', starred.length && albumGrid(starred));
  add('ls ~/music/playlists', 'Playlists', pls.length && `<div class="grid six">${pls.map(ndPlCard).join('')}</div>`);
  add('ls --random', 'Something different', random.length && albumGrid(random));
  return h;
};
/* the library-track "watch" page */
async function ndWatchView(id, startAt) {
  const v = await full(id); if (!v) throw new Error('track unavailable');
  ambLater(thumbOf(v));
  watchCtx = { v, next: upNext(v) };
  setTimeout(() => attachPlayer(v, startAt), 0);
  setTimeout(() => findYouTubeFor(v).then((y) => { if (y && watchCtx && watchCtx.v.videoId === v.videoId) { watchCtx.alt = y; pairUp(v, y); } }).catch(() => {}), 2500);
  return `<div class="watch ${LS.get('theatre', false) ? 'theatre' : ''}" id="watch">
    <div class="w-stage"><div class="player-slot" id="slot"></div></div>
    <div class="w-main"><div class="winfo">
      <div class="prompt mono">adi@yt:~/music$ <span>play "${esc(v.title)}"</span></div>
      <h1>${esc(v.title)}</h1>
      <div class="wrow">
        <a class="author" href="#/artist?id=${esc(v.artistId || '')}"><img loading="lazy" decoding="async" alt="" src="${esc(ndCover('ar-' + v.artistId, 120))}"><div style="min-width:0"><div class="n">${esc(v.author)}</div><div class="small sub">artist · your library</div></div></a>
        <button class="pill sm" type="button" id="ndstar">${likeIcon(isLiked(v))} ${isLiked(v) ? 'Liked' : 'Like'}</button>${v.external ? `<button class="pill sm" type="button" data-getflac="1">${SVG.flac} Get in FLAC</button>` : ''}
        <button class="pill sm" type="button" id="qcur">+ Queue</button>
        <button class="pill sm" type="button" id="savecur">≡ Save</button>
        <button class="pill sm" type="button" id="radio-cur">∞ Radio</button>
        <button class="pill sm" type="button" id="src-switch" title="Same song as the music video (v)">▶ Watch the video</button>
        <button class="pill sm" type="button" id="theatre">▭ Theatre</button>
      </div>
      <div class="desc open"><span class="stats">${v.album ? `<a class="ts" href="#/album?id=${esc(v.albumId)}">${esc(v.album)}</a>` : ''}${v.year ? ' · ' + v.year : ''}</span>${v.external ? '◐ Not downloaded — Octo is streaming it. “Get in FLAC” downloads it; Like just saves it to Liked songs.' : '● ' + esc(v.qualityText || 'library file')}</div>
    </div></div>
    <aside class="w-side"><div class="upnext-head"><div class="prompt mono">adi@yt:~$ <span>ls --up-next</span></div>
      <button type="button" class="switch ${LS.get('autoplay', true) ? 'on' : ''}" data-sw="autoplay" data-d="true" title="Autoplay">autoplay <i></i></button></div>
      ${Q.list().length ? `<div class="small sub mono">${Q.list().length} in your queue play first · <button class="linkish" type="button" id="open-q">open queue</button></div>` : ''}
      <div class="side-list" id="upnext">${watchCtx.next.map((r) => card(r, { prompt: false })).join('')}</div></aside></div>`;
}
/* on a YouTube music video: offer the library copy */
async function offerLibrary(v) {
  if (!P().isMusic(v)) return;
  const m = await findLibraryFor(v).catch(() => null);
  if (!m || !watchCtx || watchCtx.v.videoId !== v.videoId) return;
  watchCtx.alt = m; P().warm(m.streamUrl);
  const row = $('#watch .wrow'); if (!row) return;
  row.insertAdjacentHTML('beforeend', m.external
    ? `<button class="pill sm" type="button" data-gosrc="1" title="Stream the audio through Octo (v)">◐ Play via Octo</button><button class="pill sm on" type="button" data-addlib="${esc(m.ndId)}">♡ Add to library</button>`
    : `<button class="pill sm on" type="button" data-gosrc="1" title="Same song from your library (v)">▶ Play from library · ${esc((m.qualityText || '').split(' · ')[0] || 'FLAC')}</button>`);
}
async function ndOpenSave(v, anchor) {
  const many = Array.isArray(v) ? v.filter((x) => x && x.nd) : null; if (many) v = { title: many.length + ' songs', videoId: many.map((x) => x.videoId).join(',') };
  $('#pl-pop').classList.remove('share'); shareCtx = null;
  const pop = $('#pl-pop'), r = anchor ? anchor.getBoundingClientRect() : { right: innerWidth / 2 + 150, bottom: innerHeight / 3 };
  pop.style.left = Math.max(12, Math.min(innerWidth - 312, r.right - 300)) + 'px'; pop.style.top = Math.min(innerHeight - 320, r.bottom + 8) + 'px';
  pop.dataset.vid = v.videoId; pop.dataset.nd = '1'; pop.hidden = false; pop.innerHTML = '<div class="small sub" style="padding:10px">loading playlists…</div>';
  const pls = (await nd('getPlaylists').then((j) => ndList(j, 'playlists', 'playlist')).catch(() => [])).filter((p) => !p.readonly);
  pop.innerHTML = `<div class="prompt mono" style="padding:6px 12px 8px">save → <span>${esc(v.title)}</span></div>` +
    (pls.length ? pls.map((p) => `<button type="button" data-ndpl="${esc(p.id)}"><span>♫ ${esc(p.name)}</span><span class="sub small" style="margin-left:auto">${p.songCount}</span></button>`).join('') : '<div class="small sub" style="padding:4px 12px">No playlists you can edit yet.</div>') +
    `<form id="nd-pl-new"><input name="t" placeholder="new music playlist…" aria-label="New playlist name" required><button class="pill xs on" type="submit">Create</button></form>`;
  $('#nd-pl-new input', pop).focus();
}
$('#pl-pop').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-ndpl]'); if (!b) return; const pop = $('#pl-pop');
  try { await nd('updatePlaylist', { playlistId: b.dataset.ndpl, songIdToAdd: pop.dataset.vid.split(',').map((x) => x.slice(3)) }); toast('saved to ' + b.querySelector('span').textContent.slice(2)); } catch { toast('could not save'); }
  pop.hidden = true;
});
$('#pl-pop').addEventListener('submit', async (e) => {
  if (e.target.id !== 'nd-pl-new') return; e.preventDefault(); e.stopImmediatePropagation();
  const pop = $('#pl-pop'), t = e.target.t.value.trim(); if (!t) return;
  try { await nd('createPlaylist', { name: t, songId: pop.dataset.vid.split(',').map((x) => x.slice(3)) }); toast('created “' + t + '”'); } catch { toast('could not create playlist'); }
  pop.hidden = true;
}, true);

/* music clicks */
view.addEventListener('click', async (e) => {
  const t = e.target;
  const ctxEl = (el) => songCtx.get(el.dataset.cplay || el.dataset.cshuf || el.dataset.cq) || [];
  const cp = t.closest('[data-cplay]'); if (cp) return playList(ctxEl(cp));
  const cs = t.closest('[data-cshuf]'); if (cs) return playList(shuffle(ctxEl(cs)));
  const cq = t.closest('[data-cq]'); if (cq) return askQueue(ctxEl(cq));
  const ap = t.closest('[data-alplay]'); if (ap) { e.stopPropagation(); return playList(await albumSongs(ap.dataset.alplay)); }
  const aq = t.closest('[data-alq]'); if (aq) { e.stopPropagation(); return Q.addMany(await albumSongs(aq.dataset.alq)); }
  const as = t.closest('[data-alstar]'); if (as) { const on = !as.dataset.on; try { await nd(on ? 'star' : 'unstar', { albumId: as.dataset.alstar }); as.dataset.on = on ? 1 : ''; as.textContent = on ? '♥ Loved' : '♡ Love'; } catch { toast('could not update'); } return; }
  const yp = t.closest('[data-ytplay]'); if (yp) { e.stopPropagation(); return go('#/watch?v=' + yp.dataset.ytplay); }
  const ss = t.closest('[data-sstar]'); if (ss) { e.stopPropagation(); return toggleLike(vstore.get(ss.closest('[data-id]').dataset.id)); }
  const st = t.closest('#ndstar'); if (st) return toggleLike(P().current || watchCtx.v);
  if (t.closest('[data-getflac]')) return getFlac(P().current || watchCtx.v);
  const al = t.closest('[data-addlib]'); if (al) { if (await ndStar(al.dataset.addlib, true, true)) { al.textContent = '♥ Octo is fetching it'; al.disabled = true; } return; }
  if (t.closest('#src-switch,[data-gosrc]')) return switchSource();
  if (t.closest('#radio-cur')) return startRadio(P().current || watchCtx.v);
  const arr = t.closest('[data-arradio]'); if (arr) return startRadio({ artistOnly: true, id: arr.dataset.arradio, name: arr.dataset.name });
  if (t.closest('#nd-radio')) { const l = await nd('getRandomSongs', { size: 60 }).then((j) => ndList(j, 'randomSongs', 'song').map(fromSong)).catch(() => []); return playList(l); }
  const row = t.closest('.song'); if (row && !t.closest('a,button')) {
    const list = songCtx.get(row.closest('[data-ctx]').dataset.ctx) || [], i = +row.dataset.i, v = list[i];
    const yt = row.querySelector('[data-ytplay]');
    if (row.closest('[data-solo]')) { if (LS.get('musicSrc', 'library') === 'video' && yt) return go('#/watch?v=' + yt.dataset.ytplay); return playMusic(v, { from: 'Search' }); }
    return playList(list, i, (row.closest('[data-from]') || {}).dataset?.from || '');
  }
}, true);

/* ---------- touch: action sheet (⋯ or long-press) ---------- */
const sheet = $('#sheet'); let sheetCtx = null;
function closeSheet() { if (sheet) { sheet.hidden = true; sheetCtx = null; } }
sheet.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-sa]'); if (!b) { if (e.target === sheet) closeSheet(); return; }
  const { v, el } = sheetCtx || {}; const a = b.dataset.sa; closeSheet(); if (!v) return;
  if (a === 'next') { Q.front(v); toast('plays next'); }
  if (a === 'queue') askQueue(v);
  if (a === 'save') openSave(v, null);
  if (a === 'wl') watchLater(v);
  if (a === 'love') toggleLike(v);
  if (a === 'flac') getFlac(v);
  if (a === 'album') goAlbumFor(v);
  if (a === 'artist') go('#/artist?id=' + (v.artistId || ''));
  if (a === 'channel') go('#/channel?id=' + v.authorId);
  if (a === 'mix') go('#/playlist?mix=RD' + v.videoId);
  if (a === 'radio') startRadio(v);
  if (a === 'share') shareSong(v);
  if (a === 'hrm') { await api('/api/v1/auth/history/' + v.videoId, { method: 'DELETE' }).then(() => { histSet.delete(v.videoId); histList = histList.filter((x) => x !== v.videoId); el && el.remove(); toast('removed from history'); }).catch(() => toast('could not remove')); }
});
view.addEventListener('click', (e) => { const m = e.target.closest('[data-more]'); if (!m) return; e.preventDefault(); e.stopPropagation(); openSheet(cardVideo(m), m.closest('.card,.song')); }, true);
view.addEventListener('contextmenu', (e) => { const c = e.target.closest('.card[data-id],.song[data-id]'); if (!c) return; e.preventDefault(); openSheet(cardVideo(c), c); });
$('#m-back').onclick = () => (window.history.length > 1 ? window.history.back() : go('#/feed'));

views.library = async () => {
  const wl = LS.get('wlId', null);
  const tiles = [['#/history', '◷', 'History', 'every device'], ['#/playlists', '≡', 'Playlists', 'YouTube'], ...(wl ? [['#/playlist?id=' + wl, '◷', 'Watch later', '']] : []),
    ['#/around', '◉', 'Around the house', 'what every device plays'], ['#/tvch', '📺', 'TV channels', 'videos back to back'], ['#/subscriptions?tab=collections', '▦', 'Collections', 'your channel groups'], ['#/music', '♫', 'Music', 'your library'], ['#/explore', '✦', 'Explore', 'every category'], ['#/settings', '⚙', 'Settings', '']];
  const recent = histList.slice(0, 8).map((id) => vmeta[id]).filter(Boolean);
  return rewindHtml() + section('ls ~', 'Library', `<div class="tiles">${tiles.map(([h, i, t, sub]) => `<a class="tile" href="${h}"><span class="ic">${i}</span><b>${t}</b>${sub ? `<span class="small sub">${sub}</span>` : ''}</a>`).join('')}</div>`) +
    (recent.length ? section('tail ~/.history', 'Recently watched', grid(recent), '<a class="pill sm" href="#/history">all</a>') : '');
};

/* =================== MUSIC MODE =================== */
const MUSIC_ROUTES = ['discover', 'browse', 'genre', 'decade', 'mood', 'smart', 'music', 'mexplore', 'mlib', 'radio', 'stats', 'album', 'artist', 'ndpl', 'mix', 'release', 'import', 'ytpl'];
const VIDEO_ROUTES = ['feed', 'explore', 'subscriptions', 'shorts', 'channel', 'history', 'playlists', 'playlist', 'library', 'coll', 'tvch'];
let mode = LS.get('mode', 'video'), playingFrom = '', repeatOne = false, keepNP = false;
const applyNPLeft = () => { document.documentElement.dataset.npl = LS.get('npLeft', 'title'); };
applyNPLeft();
function setMode(m) {
  mode = m; LS.set('mode', m);
  document.documentElement.classList.toggle('mode-music', m === 'music'); applyAccent();
  $$('[data-mode]').forEach((b) => b.classList.toggle('on', b.dataset.mode === m));
  const sb = $('#surprise'); if (sb && !sb.disabled) { sb.innerHTML = ''; sb.title = m === 'music' ? 'Surprise me (shift+s)' : 'TV channels'; }
  $('#q').placeholder = m === 'music' ? 'search songs, albums, artists…   /' : 'grep videos, channels, music…   /';
  updateNP(true);
}
document.addEventListener('click', (e) => { const b = e.target.closest('[data-mode]'); if (!b) return; const m = b.dataset.mode; if (m === mode && !location.hash.startsWith('#/watch')) return; setMode(m); go(m === 'music' ? '#/music' : '#/feed'); });
const npEl = (id) => document.getElementById(id);
const isMusicPlayback = () => { const pl = P(), v = pl.current; return !!v && (!!v.nd || (pl.isMusic(v) && pl.audioMode)); };
function parkPlayer() { const pl = P(); if (!pl.current) return; pl.mount(npEl('npfull').hidden ? npEl('np-host') : npEl('npf-slot')); dockEl.hidden = true; }
function openNP(on = true) {
  const f = npEl('npfull'); if (on && !P().current) return;
  f.hidden = !on; document.documentElement.classList.toggle('np-open', on); applyNPSide(); if (on) { ambCur = undefined; setAmbient(null); } else { ambCur = undefined; restAmbient(); }
  if (location.hash.startsWith('#/watch') && !on) return;
  parkPlayer(); if (on) { npEl('npf-from').textContent = playingFrom ? 'playing from · ' + playingFrom : ''; Q.render(); npActions(); startViz(); } else cancelAnimationFrame(viz.raf);
}
npEl('npf-close').onclick = () => openNP(false);

/* play without leaving the page */
async function playMusic(v, { start = 0, openFull = false, paused = false, from, restore = false } = {}) {
  if (!v) return;
  if (from !== undefined) playingFrom = from;
  { const pc = P().current; if (pc && pc.videoId !== v.videoId) noteSkip(pc, P().currentTime); }
  if (!String(v.videoId).startsWith('nd:')) { const alt = await findLibraryFor(v).catch(() => null); if (alt) { pairUp(v, alt); v = alt; } }
  // start right away with what we already know; details and up-next fill in afterwards
  let fv = vstore.get(v.videoId) || v;
  if (fv.nd && !fv.streamUrl) fv = { ...fv, streamUrl: '/nd/rest/stream?' + ndQ() + new URLSearchParams({ id: fv.ndId || String(fv.videoId).slice(3), ...(LS.get('ndRaw', true) ? { format: 'raw' } : { format: 'mp3', maxBitRate: 320 }) }) };
  if (fv.nd && !fv.ndId) fv.ndId = String(fv.videoId).slice(3);
  if (!fv.nd) fv = (await full(fv.videoId)) || fv;
  if (mode !== 'music') setMode('music');
  if (VIDEO_ROUTES.includes(curRoute()) || curRoute() === 'watch') go('#/music');
  watchCtx = { v: fv, next: upNext(fv) };
  if (openFull) { keepNP = true; openNP(true); } else parkPlayer();
  const go_ = startPlayback(fv, start, { audioOnly: !fv.nd, paused, restore });
  full(fv.videoId).then((f) => {
    if (!f || !watchCtx || watchCtx.v.videoId !== f.videoId) return;
    watchCtx.v = f; watchCtx.next = upNext(f);
    const cur = P().current; if (cur && cur.videoId === f.videoId) Object.assign(cur, { starred: f.starred, qualityText: f.qualityText, album: f.album, albumId: f.albumId, artistId: f.artistId, replayGain: f.replayGain, recommendedVideos: f.recommendedVideos });
    Q.render(); updateNP(true);
  }).catch(() => {});
  if (LS.get('autoRadio', true) && (fv.nd || P().isMusic(fv)) && !(restore && Q.list().length)) {
    const autoLeft = Q.list().filter((x) => x.auto).length;
    if (v.fromQueue) { if (autoLeft < 5) autoQueue(fv, { append: true }).catch(() => {}); }
    else autoQueue(fv).catch(() => {});
  }
  await go_; parkPlayer(); updateNP(true);
}
const curRoute = () => (location.hash.replace(/^#\/?/, '') || 'feed').split('?')[0];

/* Now Playing bar */
const npbar = npEl('npbar');
const ICON = { play: '▶', pause: '❚❚' };
function updateNP(meta) {
  const pl = P(), v = pl && pl.current, show = mode === 'music' && !!v && !location.hash.startsWith('#/watch');
  document.documentElement.classList.toggle('bg-music', mode === 'video' && !!v && isMusicPlayback() && !location.hash.startsWith('#/watch'));
  npbar.hidden = !show; document.documentElement.classList.toggle('has-np', show);
  if (!v) return;
  if (pl.video && !pl.video._np) {
    pl.video._np = 1;
    pl.video.addEventListener('timeupdate', npTick);
    let volT = 0;
    pl.video.addEventListener('volumechange', () => {
      const v = pl.video.muted ? 0 : +LS.get('vol', 1); npEl('npb-vol').value = v;
      if (mode === 'music' && npEl('npfull').hidden && document.activeElement !== npEl('npb-vol') && Date.now() - volT > 0) { volT = Date.now(); toast(pl.video.muted ? '🔇 muted' : '🔊 volume ' + Math.round(v * 100) + '%'); }
    });
    ['play', 'pause'].forEach((ev) => pl.video.addEventListener(ev, () => { npbar.querySelector('[data-np=play]').innerHTML = pl.video.paused ? SVG.play : SVG.pause; }));
  }
  if (meta) {
    npEl('npb-art').src = thumbOf(v, 'hqdefault'); npEl('npb-art').classList.toggle('sq', !!v.nd);
    npEl('npb-t').textContent = v.nd ? v.title : P().cleanTitle(v).t;
    npEl('npb-a').innerHTML = v.nd ? `<a href="#/artist?id=${esc(v.artistId || '')}">${esc(v.author || '')}</a>${v.album ? ` · <a href="#/album?id=${esc(v.albumId)}">${esc(v.album)}</a>` : ''}` : `<a href="#/channel?id=${esc(v.authorId)}">${esc(v.author || '')}</a> · YouTube`;
    syncLikeButtons(); npActions(); setNPArt(v);
    npbar.querySelector('[data-np=play]').innerHTML = pl.video && !pl.video.paused ? SVG.pause : SVG.play;
    npbar.querySelector('[data-np=repeat]').classList.toggle('on', repeatOne);
    npEl('npb-vol').value = LS.get('vol', 1);
  }
}
let npSaveT = 0;
function npTick() {
  const pl = P(), vd = pl.video, v = pl.current; if (!vd || !v) return;
  npbar.classList.toggle('np-paused', !pl.playing); setWave(v);
  if (npbar.dataset.cid !== v.videoId) { npbar.dataset.cid = v.videoId; colorOf(thumbOf(v, 'small')).then((c) => { if (c) npbar.style.setProperty('--np-c', `rgb(${c})`); }); songGlow(v); }
  const t = vd.currentTime, d = vd.duration || v.lengthSeconds || 0;
  npEl('npb-cur').textContent = fmtDur(t); npEl('npb-dur').textContent = fmtDur(d);
  npEl('npb-fill').style.width = d ? (t / d) * 100 + '%' : 0;
  const nx = d && d - t < 12 && pl.opts && pl.opts.getNext ? pl.opts.getNext() : null;
  const up = npEl('npb-up'); if (up) { const n2 = pl.opts && pl.opts.getNext ? pl.opts.getNext() : null; const key = n2 ? n2.videoId : ''; if (up.dataset.k !== key) { up.dataset.k = key; up.innerHTML = n2 ? `<img loading="lazy" decoding="async" alt="" src="${esc(thumbOf(n2))}" class="${n2.nd ? 'sq' : ''}"><div class="npb-meta"><div class="mono small" style="color:var(--accent)">up next</div><div class="npb-t">${esc(n2.title)}</div><div class="npb-a">${esc(n2.author || '')}</div></div>` : '<div class="npb-meta"><div class="mono small sub">nothing up next</div></div>'; } }
  const nb = npEl('npb-next'); const html = nx ? `<span class="mono small sub">next</span><img loading="lazy" decoding="async" alt="" src="${esc(thumbOf(nx))}"><span class="nt">${esc(nx.title)}</span>` : '';
  if (nb.dataset.k !== (nx ? nx.videoId : '')) { nb.dataset.k = nx ? nx.videoId : ''; nb.innerHTML = html; nb.classList.toggle('show', !!nx); }
  if (mode === 'music' && Date.now() - npSaveT > 5000) { npSaveT = Date.now(); LS.set('npState', { v: mini_(v), t: Math.floor(t), from: playingFrom, at: Date.now(), np: !npEl('npfull').hidden, playing: P().playing }); }
}
npEl('npb-track').addEventListener('click', (e) => { const r = e.currentTarget.getBoundingClientRect(), d = P().video && P().video.duration; if (d) P().seekAbs(((e.clientX - r.left) / r.width) * d); });
npEl('npb-vol').addEventListener('input', (e) => P().setVol(+e.target.value));
npEl('npb-love').onclick = () => toggleLike(P().current);
npbar.addEventListener('click', (e) => {
  if (e.target.closest('#npb-up')) return P().next();
  if (e.target.closest('#npb-art,.npb-t')) return openNP(npEl('npfull').hidden);
  const b = e.target.closest('[data-np]'); if (!b) return; const a = b.dataset.np, pl = P();
  if (a === 'play') pl.toggle(); if (a === 'next') pl.next(); if (a === 'prev') pl.prev();
  if (a === 'shuffle') { Q.save(shuffle(Q.list())); toast('queue shuffled'); }
  if (a === 'repeat') { repeatOne = !repeatOne; if (pl.video) pl.video.loop = repeatOne; b.classList.toggle('on', repeatOne); toast(repeatOne ? 'repeat this song' : 'repeat off'); }
  if (a === 'queue') musicQueue(); if (a === 'full') openNP(npEl('npfull').hidden);
  if (a === 'lyrics') { openNP(true); if (pl.hasLyrics) pl.lyrics(true); else toast('no lyrics found for this song'); }
  if (a === 'video') switchSource(); if (a === 'mini') openMiniWindow(); if (a === 'more') openSheet(pl.current, null);
});

/* floating mini player (Chrome/Edge: Document Picture-in-Picture) */
async function openMiniWindow() {
  if (!('documentPictureInPicture' in window)) return toast('the floating mini player needs Chrome, Edge or Arc');
  const w = await documentPictureInPicture.requestWindow({ width: 380, height: 120 }).catch(() => null); if (!w) return;
  [...document.styleSheets].forEach((ss) => { try { const st = w.document.createElement('style'); st.textContent = [...ss.cssRules].map((r) => r.cssText).join('\n'); w.document.head.append(st); } catch {} });
  w.document.documentElement.style.cssText = getComputedStyle(document.documentElement).cssText.includes('--accent') ? '' : '';
  ['--accent', '--accent-rgb', '--glow'].forEach((k) => w.document.documentElement.style.setProperty(k, getComputedStyle(document.documentElement).getPropertyValue(k)));
  w.document.body.className = 'mini-win';
  w.document.body.innerHTML = `<img loading="lazy" decoding="async" id="mw-art" alt=""><div class="mw-r"><div class="mw-t" id="mw-t"></div><div class="mw-a" id="mw-a"></div><div class="mw-c"><button data-mw="prev">⏮</button><button data-mw="play" class="big">▶</button><button data-mw="next">⏭</button><button data-mw="love">♡</button></div><div class="mw-p"><i id="mw-f"></i></div></div>`;
  const $w = (id) => w.document.getElementById(id); let last = '';
  w.document.body.addEventListener('click', async (e) => { const b = e.target.closest('[data-mw]'); if (!b) return; const pl = P(), a = b.dataset.mw; if (a === 'play') pl.toggle(); if (a === 'next') pl.next(); if (a === 'prev') pl.prev(); if (a === 'love' && pl.current) toggleLike(pl.current); });
  const tick = () => { const pl = P(), v = pl.current, vd = pl.video; if (!v) return;
    if (last !== v.videoId) { last = v.videoId; $w('mw-art').src = location.origin + thumbOf(v, 'hqdefault'); $w('mw-t').textContent = v.nd ? v.title : P().cleanTitle(v).t; $w('mw-a').textContent = v.author || ''; }
    w.document.querySelector('[data-mw=play]').textContent = vd && !vd.paused ? '❚❚' : '▶'; w.document.querySelector('[data-mw=love]').textContent = isLiked(v) ? '✓' : '+';
    if (vd && vd.duration) $w('mw-f').style.width = (vd.currentTime / vd.duration) * 100 + '%'; };
  tick(); const iv = setInterval(tick, 500); w.addEventListener('pagehide', () => clearInterval(iv));
}

/* ---- data helpers ---- */
const albumList = (type, size = 30, extra = {}) => nd('getAlbumList2', { type, size, ...extra }).then((j) => ndList(j, 'albumList2', 'album')).catch(() => []);
let lovedSongs = () => nd('getStarred2').then((j) => ((j.starred2 || {}).song || []).map(fromSong)).catch(() => []);
const timeout = (p, ms, dflt) => Promise.race([p, new Promise((r) => setTimeout(() => r(dflt), ms))]);
const similar = (id, count = 30, ms = 6000) => timeout(nd('getSimilarSongs2', { id, count }).then((j) => ndList(j, 'similarSongs2', 'song').map(fromSong)).catch(() => []), ms, []);
const today = () => new Date().toISOString().slice(0, 10);

/* daily mixes: one per genre you actually play, rebuilt each day */
async function dailyMixes(force) {
  const c = LS.get('dmix', null); if (!force && c && c.day === today() && c.mixes.length) return c.mixes;
  const [freq, recent, loved] = await Promise.all([albumList('frequent', 40), albumList('recent', 40), lovedSongs()]);
  const g = new Map(), bump = (k, w) => { k = (k || '').trim(); if (k && !/^(other|unknown)$/i.test(k)) g.set(k, (g.get(k) || 0) + w); };
  freq.forEach((a) => bump(a.genre, 2)); recent.forEach((a) => bump(a.genre, 1)); loved.forEach((s) => bump(s.genre === 'Music' ? '' : s.genre, 1.5));
  const genres = [...g.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map((x) => x[0]);
  const mixes = (await pool(genres, async (genre) => {
    const [rnd, seedSongs] = await Promise.all([nd('getRandomSongs', { size: 35, genre }).then((j) => ndList(j, 'randomSongs', 'song').map(fromSong)).catch(() => []),
      Promise.all([...freq, ...recent].filter((a) => a.genre === genre).slice(0, 2).map((a) => albumSongs(a.id).catch(() => []))).then((x) => x.flat())]);
    const sim = seedSongs[0] ? await similar(seedSongs[0].ndId, 25, 5000) : [];
    const songs = musicPipeline([...rnd, ...sim, ...shuffle(seedSongs).slice(0, 8)], { keepFirst: false, limit: 50 });
    if (songs.length < 8) return null;
    const artists = [...new Set(songs.map((s) => s.author))].slice(0, 3);
    return { genre, artists, covers: [...new Set(songs.map((s) => s.coverArt))].slice(0, 4), songs: songs.map(mini_) };
  }, 3)).map((m, i) => ({ ...m, name: 'Daily Mix ' + (i + 1) }));
  LS.set('dmix', { day: today(), mixes }); return mixes;
}
const collage = (covers) => `<div class="collage">${(covers.length >= 4 ? covers.slice(0, 4) : [covers[0], covers[0], covers[0], covers[0]]).map((c) => `<img loading="lazy" alt="" src="${esc(ndCover(c || '', 200))}">`).join('')}</div>`;
const mixCard = (m, i) => `<div class="card" data-href="#/mix?i=${i}"><div class="thumb sq">${collage(m.covers)}<span class="mix-name">${esc(m.name)}</span><div class="tbtns"><button type="button" data-mixplay="${i}" aria-label="Play">▶</button></div></div><div class="info"><div class="txt"><div class="t">${esc(m.genre)}</div><div class="m"><span>${esc(m.artists.join(', '))}</span></div></div></div></div>`;

/* play log for stats (this device, from now on) */
function logPlay(v) { const l = LS.get('plays', []); l.push({ v: !v.nd && !P().isMusic(v) ? 1 : 0, id: v.videoId, t: v.title, a: v.author, g: v.genre && v.genre !== 'Music' ? v.genre : '', d: v.lengthSeconds || 0, at: Date.now() }); LS.set('plays', l.slice(-6000)); tasteC = null; Cloud.set('plays', LS.get('plays', []), 20000); }

/* ---- music pages ---- */
const hello = () => { const h = new Date().getHours(); return h < 5 ? 'Late night' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; };
views.music = async () => {
  const [recent, freq, newest, loved, pls] = await Promise.all([albumList('recent', 12), albumList('frequent', 12), albumList('newest', 12), lovedSongs(), nd('getPlaylists').then((j) => ndList(j, 'playlists', 'playlist')).catch(() => [])]);
  if (recent[0]) ambLater(ndCover(recent[0].coverArt));
  const lk = ctxOf(loved);
  setTimeout(fillHomeLazy, 0);
  return `<div class="m-hero"><div class="prompt mono">adi@yt:~/music$ <span>whoami</span></div><h1>${hello()}</h1>
      <div class="chips"><button class="pill sm on" type="button" id="nd-radio">∞ Shuffle my library</button><a class="pill sm" href="#/radio">📻 Radio</a><a class="pill sm" href="#/stats">Your stats</a></div></div>
    <section class="sec"><div class="prompt mono">adi@yt:~$ <span>ls ~/mixes --today</span></div><div class="sec-head"><h2>Made for you</h2><button class="pill xs" type="button" id="mix-refresh">↻ new mixes</button></div><div id="h-mixes"><div class="grid six">${'<div class="skel" style="height:200px"></div>'.repeat(6)}</div></div></section>
    ${recent.length ? section('ls --recently-played', 'Jump back in', albumGrid(recent)) : ''}
    <div id="h-because"></div>
    <div id="h-new"></div>
    ${freq.length ? section('ls --on-repeat', 'On repeat', albumGrid(freq)) : ''}
    ${loved.length ? section('cat ~/liked', 'Liked songs', `<div class="songs" data-ctx="${lk}" data-from="Loved songs">${loved.slice(0, 10).map((v, i) => songRow(v, i)).join('')}</div>`, ctxButtons(lk) + '<a class="pill sm" href="#/mlib?tab=loved">all</a>') : ''}
    ${newest.length ? section('ls --recently-added', 'Recently added', albumGrid(newest)) : ''}
    ${pls.length ? section('ls ~/playlists', 'Your playlists', `<div class="grid six">${pls.map(ndPlCard).join('')}</div>`) : ''}`;
};
const freshRec = (l) => { const sh = LS.get('recShown', {}), now = Date.now(), f = l.filter((v) => now - (sh[v.videoId] || 0) > 3 * 864e5); return f.length >= 8 ? f : l; };
const markRec = (l) => { const sh = LS.get('recShown', {}), now = Date.now(); l.forEach((v) => { sh[v.videoId] = now; }); for (const k in sh) if (now - sh[k] > 14 * 864e5) delete sh[k]; LS.set('recShown', sh); Cloud.set('recshown', sh, 1500); };
/* the phone's three rows, same method: taste fades (half every 8 days), a new roll every few hours, nothing suggested in the last 3 days */
async function recRowsWeb() {
  const now = Date.now(); let seed = (Math.floor(now / 14400e3) + LS.get('recNonce', 0) * 7919) % 2147483647 || 1; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  let cp = null; try { cp = await Cloud.get('plays'); } catch {} if (cp && !Array.isArray(cp)) cp = cp.v || cp.list || null; const seen0 = new Set(); const log = [...LS.get('plays', []), ...(Array.isArray(cp) ? cp : [])].filter((x) => x && !x.v && x.id).map((x) => ({ ...x, id: String(x.id).startsWith('nd:') ? String(x.id) : 'nd:' + x.id, at: x.at || 0 })).filter((x) => { const k = x.id + '|' + x.at; if (seen0.has(k)) return false; seen0.add(k); return true; }); if (!log.length) return [];
  const art = (x) => (x.a || '').split(',')[0].trim().toLowerCase(), uniq = (l, f) => { const z = new Set(); return l.filter((x) => { const k = f(x); if (z.has(k)) return false; z.add(k); return true; }); };
  const played = new Set(log.map((x) => x.id)), w = new Map(), rep = new Map();
  log.forEach((o) => { w.set(o.id, (w.get(o.id) || 0) + Math.pow(0.5, (now - o.at) / 864e5 / 8)); rep.set(o.id, o); });
  const top = uniq([...w.entries()].map(([id, sc]) => [id, sc * (0.7 + 0.6 * rnd())]).sort((a, b) => b[1] - a[1]).map(([id]) => rep.get(id)), art);
  const recent = uniq(log.slice().sort((a, b) => b.at - a.at), art).slice(0, 9).map((x) => [rnd(), x]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
  const tp = top.length >= 5 ? top : [...top, ...[...w.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => rep.get(id)).filter((x) => !top.includes(x))]; const defs = [['Picked for you', recent.length >= 2 ? recent.slice(0, 4) : tp.slice(0, 4), 24], ['Because you keep playing ' + (tp[0] ? tp[0].t : 'these'), tp.slice(0, 2), 30], ['More like ' + ((tp[2] && tp[2].a) || (tp[0] && tp[0].a) || 'your recent plays').split(',')[0], tp.slice(2, 5).length ? tp.slice(2, 5) : tp.slice(0, 3), 24], ['Discover something new', tp.slice(0, 6).sort(() => rnd() - 0.5).slice(0, 4), 30]];
  const sh = LS.get('recShown', {});
  const rows = await Promise.all(defs.map(async ([title, seeds, n]) => {
    const lists = await Promise.all(seeds.map((x) => similar(x.id.slice(3), n, 7000)));
    const all = uniq(lists.flat().filter((v) => !played.has(v.videoId)), (v) => v.videoId), fresh = all.filter((v) => now - (sh[v.videoId] || 0) > 3 * 864e5), keep = new Set((fresh.length >= 8 ? fresh : all).map((v) => v.videoId));
    const groups = lists.map((g) => g.filter((v) => keep.has(v.videoId))), out = []; for (let k = 0; groups.some((g) => k < g.length); k++) groups.forEach((g) => { if (k < g.length) out.push(g[k]); });
    const per = new Map(), fa = (v) => String(v.author || '').split(/,|&/)[0].trim().toLowerCase(), pa = new Set(log.map((x) => art(x)));
    let l2 = uniq(out, (v) => v.videoId).filter((v) => skipPen(v) < 0.6).filter((v) => { const k = fa(v), n = per.get(k) || 0; per.set(k, n + 1); return n < 2; });
    if (title === 'Discover something new') l2 = l2.filter((v) => !pa.has(fa(v)));
    return [title, l2.slice(0, 24)];
  }));
  const seenR = new Set(), all = rows.map(([t, l]) => [t, l.filter((v) => !seenR.has(v.videoId) && seenR.add(v.videoId))]); markRec(all.flatMap(([, l]) => l.slice(0, 12))); return all;
}
async function fillHomeLazy() {
  Cloud.get('recshown').then((r) => { if (r) LS.set('recShown', { ...r, ...LS.get('recShown', {}) }); }).catch(() => {});
  dailyMixes().then((ms) => { const el = npEl('h-mixes'); if (el) el.innerHTML = ms.length ? `<div class="grid six">${ms.map(mixCard).join('')}</div>` : empty('Play some music and your daily mixes appear here.'); }).catch(() => {});
  const last = played.list().filter((x) => x.nd).pop() || (LS.get('npState', null) || {}).v;
  recRowsWeb().then((rows) => { const el = npEl('h-because'); if (!el || !rows.length) return; el.innerHTML = rows.filter(([, l]) => l.length >= 4).map(([title, l], i) => { const k = ctxOf(l); return section('recommend --row ' + (i + 1), title, `<div class="songs" data-ctx="${k}" data-from="${esc(title)}">${l.slice(0, 8).map((v, j) => songRow(v, j)).join('')}</div>`, ctxButtons(k)); }).join(''); }).catch(() => {});
  newReleases().then((rs) => { const el = npEl('h-new'); if (el && rs.length) el.innerHTML = section('ls --new-releases', 'New from your artists', `<div class="grid six">${rs.slice(0, 12).map(relCard).join('')}</div>`, '<span class="small sub">from MusicBrainz · plays through Octo</span>'); }).catch(() => {});
}
views.mix = async (p) => {
  const ms = await dailyMixes(), i = +p.get('i'), m = ms[i]; if (!m) throw new Error('mix not found');
  const songs = m.songs.map((x) => ({ ...x, nd: true })), k = ctxOf(songs);
  ambLater(ndCover(m.covers[0] || ''));
  return `<div class="alb-head"><div class="collage big">${collage(m.covers).replace(/^<div class="collage">|<\/div>$/g, '')}</div><div class="alb-meta"><div class="mono small sub">made for you · ${today()}</div><h1>${esc(m.name)}</h1><div class="alb-artist">${esc(m.genre)}</div><div class="sub small">${songs.length} songs · ${esc(m.artists.join(', '))} and more</div>
    <div class="chips" style="margin-top:12px"><button class="pill on" type="button" data-cplay="${k}">▶ Play</button><button class="pill" type="button" data-cshuf="${k}">⤮ Shuffle</button><button class="pill" type="button" data-cq="${k}">+ Queue</button></div></div></div>
    <div data-from="${esc(m.name)}">${fbar('songs', songList(songs), 'filter this mix…')}</div>`;
};
views.mlib = async (p) => {
  const tab = p.get('tab') || 'albums', sort = p.get('sort') || '';
  const tabs = [['songs', 'Songs'], ['albums', 'Albums'], ['artists', 'Artists'], ['playlists', 'Playlists'], ['smart', 'Smart'], ['loved', 'Liked'], ['saves', 'Saves'], ['history', 'History'], ['recent', 'Recently added']].map(([k, n]) => `<a class="pill sm ${k === tab ? 'on' : ''}" href="#/mlib?tab=${k}">${n}</a>`).join('');
  let body = '';
  if (tab === 'songs') {
    let l = await nd('search3', { query: '', songCount: 500, songOffset: 0, albumCount: 0, artistCount: 0 }).then((j) => ndList(j, 'searchResult3', 'song').map(fromSong)).catch(() => []);
    const so = p.get('sort') || 'new', likedK = new Set([...likedIds]);
    if (so === 'new') l.sort((a, b) => (b.year || 0) - (a.year || 0)); else if (so === 'old') l.sort((a, b) => (a.year || 9999) - (b.year || 9999));
    else if (so === 'played') l.sort((a, b) => b.plays - a.plays); else if (so === 'popular') l.sort((a, b) => (likedK.has(b.videoId) * 50 + b.plays * 3 + (b.starred ? 20 : 0)) - (likedK.has(a.videoId) * 50 + a.plays * 3 + (a.starred ? 20 : 0)));
    else if (so === 'recent') l.sort((a, b) => String(b.played || '').localeCompare(String(a.played || '')));
    const sorts = `<div class="chips" style="margin-bottom:14px">${[['new', 'Newest releases'], ['old', 'Oldest releases'], ['popular', 'Most popular'], ['played', 'Most played'], ['recent', 'Recently played']].map(([k, n]) => `<a class="pill xs ${so === k ? 'on' : ''}" href="#/mlib?tab=songs&sort=${k}">${n}</a>`).join('')}</div>`;
    body = sorts + fbar('songs', `<div data-from="Your songs">${songList(l)}</div>`, 'filter songs…') + `${l.length === 500 ? '<button class="pill sm more" type="button" id="ml-more" data-off="500">load more</button>' : ''}`;
  } else if (tab === 'albums' || tab === 'recent') {
    const type = tab === 'recent' ? 'newest' : (sort || 'alphabeticalByName');
    const l = await albumList(type, 120);
    const sorts = tab === 'albums' ? `<div class="chips">${[['alphabeticalByName', 'A–Z'], ['newest', 'Recently added'], ['frequent', 'Most played'], ['recent', 'Recently played'], ['byYear', 'Year']].map(([k, n]) => `<a class="pill xs ${type === k ? 'on' : ''}" href="#/mlib?tab=albums&sort=${k}">${n}</a>`).join('')}</div>` : '';
    body = sorts + fbar('grid', type === 'byYear' ? albumGrid(await albumList('byYear', 120, { fromYear: new Date().getFullYear(), toYear: 1950 })) : albumGrid(l), 'filter albums or artists…');
  } else if (tab === 'artists') {
    const idx = await nd('getArtists').then((j) => ((j.artists || {}).index || []).flatMap((x) => x.artist || [])).catch(() => []);
    body = fbar('grid', `<div class="grid six">${idx.map(artistCard).join('')}</div>`, 'filter artists…');
  } else if (tab === 'playlists') {
    const pls = await nd('getPlaylists').then((j) => ndList(j, 'playlists', 'playlist')).catch(() => []);
    const yts = (await myPlaylists().catch(() => [])).filter((x) => x.videoCount > 0);
    body = (pls.length ? fbar('grid', `<div class="grid six">${pls.map(ndPlCard).join('')}</div>`, 'filter playlists…') : empty('No music playlists yet.')) +
      (yts.length ? `<section class="ms-row" style="margin-top:34px"><div class="ms-h"><h2>From YouTube</h2><span class="small sub">your YouTube playlists · play here like YouTube Music, with your library copy when you have it</span></div><div class="grid six">${yts.map((x) => ytPlCard(x, 'YouTube')).join('')}</div></section>` : '');
  } else if (tab === 'saves') {
    const l = saves(), k = ctxOf(l);
    body = l.length ? `<div class="sec-head"><h2 style="font-size:17px">${l.length} saved for later</h2>${ctxButtons(k)}</div><div class="songs" data-ctx="${k}" data-from="Saved for later">${l.map((v, i) => songRow(v, i)).join('')}</div>` : empty('Nothing saved yet. Use “Save for later” in any song’s menu, or the bookmark in Discover.');
  } else if (tab === 'history') {
    const log = LS.get('plays', []).filter((x) => !x.v).slice().reverse().slice(0, 300), fm = (t) => new Date(t).toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    body = log.length ? `<div class="sec-head"><h2 style="font-size:17px">${log.length} recent plays · phone and web</h2></div><div class="hist-list">${log.map((x) => { const nds = String(x.id).startsWith('nd:'); return `<button type="button" class="hrow" data-hplay="${esc(x.id)}" ${nds ? '' : 'disabled'}><img loading="lazy" alt="" src="${nds ? esc(ndCover(String(x.id).slice(3), 96)) : ''}"><span class="tt"><b>${esc(x.t)}</b><small>${esc(x.a || '')}</small></span><span class="mono small">${fm(x.at)}</span></button>`; }).join('')}</div>` : empty('Songs you play show up here.');
  } else if (tab === 'smart') {
    const l = smarts();
    body = `<div class="chips" style="margin-bottom:18px"><button type="button" class="pill sm on" data-smartnew>+ New smart playlist</button><span class="small sub">rules instead of lists — they refill themselves from your library</span></div>` + (l.length ? `<div class="grid six">${l.map((sp, i) => `<div class="card" data-href="#/smart?i=${i}"><div class="thumb sq"><div class="smart-art" style="--tc:${tileColor(sp.name)}"><b>${esc(sp.name)}</b></div></div><div class="info"><div class="txt"><div class="t">${esc(sp.name)}</div><div class="m"><span>${esc([(sp.genres || []).slice(0, 2).join(', '), sp.artists, sp.decade ? sp.decade + 's' : ''].filter(Boolean).join(' · ') || 'whole library')}</span></div></div></div></div>`).join('')}</div>` : empty('No smart playlists yet.'));
  } else if (tab === 'loved') {
    const [s, al] = await Promise.all([lovedSongs(), nd('getStarred2').then((j) => (j.starred2 || {}).album || []).catch(() => [])]); const k = ctxOf(s);
    body = (s.length ? `<div class="sec-head"><h2 style="font-size:17px">${s.length} liked songs</h2>${ctxButtons(k)}</div>${fbar('songs', `<div class="songs" data-ctx="${k}" data-from="Liked songs">${s.map((v, i) => songRow(v, i)).join('')}</div>`, 'filter liked songs…')}` : empty('Press the ⊕ on any song to add it here.')) + (al.length ? section('ls --loved-albums', 'Loved albums', albumGrid(al)) : '');
  }
  if (['songs', 'albums', 'artists'].includes(tab)) {
    body += '<div id="h-octo-lib"></div>';
    setTimeout(async () => { const o = await octoSongs().catch(() => []), el = $('#h-octo-lib'); if (!el || !o.length) return;
      if (tab === 'songs') { const k = ctxOf(o); el.innerHTML = octoSection('Songs from Octo · ' + o.length, `<div class="songs" data-ctx="${k}" data-from="Octo">${o.map((v, i) => songRow(v, i)).join('')}</div>`); }
      else if (tab === 'albums') { const al = dedupe(o.filter((x) => x.albumId).map((x) => ({ videoId: x.albumId, id: x.albumId, name: x.album, artist: x.author, coverArt: x.coverArt }))); if (al.length) el.innerHTML = octoSection('Albums from Octo · ' + al.length, `<div class="grid six">${al.map(albumCard).join('')}</div>`); }
      else { const ar = dedupe(o.filter((x) => x.artistId).map((x) => ({ videoId: x.artistId, id: x.artistId, name: String(x.author || '').split(/,|&/)[0].trim(), coverArt: 'ar-' + x.artistId }))); if (ar.length) el.innerHTML = octoSection('Artists from Octo · ' + ar.length, `<div class="grid six">${ar.map(artistCard).join('')}</div>`); } }, 0);
  }
  return section('ls ~/music/' + tab, 'Library', body, `<div class="chips">${tabs}</div>`);
};
views.radio = async () => {
  const [freq, genres] = await Promise.all([albumList('frequent', 40), nd('getGenres').then((j) => ((j.genres || {}).genre || [])).catch(() => [])]);
  const artists = [...new Map(freq.filter((a) => a.artistId).map((a) => [a.artistId, a])).values()].slice(0, 12);
  const topG = genres.sort((a, b) => b.songCount - a.songCount).slice(0, 18);
  const station = (attrs, title, sub, cover) => `<button type="button" class="station" ${attrs}>${cover ? `<img alt="" loading="lazy" src="${esc(cover)}">` : '<span class="st-ic">∞</span>'}<b>${esc(title)}</b><span class="small sub">${esc(sub)}</span></button>`;
  return section('ls ~/radio', 'Radio', `<div class="stations">${station('id="nd-radio"', 'Library shuffle', 'everything you own', '')}${station('data-lovedradio="1"', 'Loved radio', 'your ♥ songs and what sounds like them', '')}</div>`) +
    (artists.length ? section('ls ~/radio/artists', 'Artist radio', `<div class="stations">${artists.map((a) => station(`data-arradio="${esc(a.artistId)}" data-name="${esc(a.artist)}"`, a.artist, 'artist + similar + Octo', ndCover('ar-' + a.artistId, 200))).join('')}</div>`) : '') +
    (topG.length ? section('ls ~/radio/genres', 'Genre radio', `<div class="chips">${topG.map((g) => `<button class="pill sm" type="button" data-genre="${esc(g.value)}">${esc(g.value)} <span class="sub">${g.songCount}</span></button>`).join('')}</div>`) : '');
};
views.mexplore = async () => {
  const [genres, tr, fresh, hits] = await Promise.all([nd('getGenres').then((j) => ((j.genres || {}).genre || [])).catch(() => []), trending('music'), search2('new song official audio', { date: 'week', sort_by: 'view_count' }), search2('official music video', { date: 'month', sort_by: 'view_count' })]);
  const clean = (l) => dedupe((Array.isArray(l) ? l : []).filter(looksLikeMusic)).filter((v) => !isShort(v)).slice(0, 18);
  const g = genres.sort((a, b) => b.songCount - a.songCount).slice(0, 24);
  const moods = ['sangeet songs', 'punjabi hits', 'desi hip hop', 'bollywood party', 'haryanvi songs', 'english pop hits', 'lofi hindi', 'road trip songs'];
  const cpls = await pool(moods, (q) => api('/api/v1/search?' + new URLSearchParams({ q, type: 'playlist', region: 'IN' }), { auth: false }).then((l) => l.filter((x) => x.type === 'playlist' && x.videoCount > 5).slice(0, 2)).catch(() => []), 4);
  const cplHtml = cpls.flat().length ? section('ls ~/community', 'Community playlists', `<div class="grid six">${dedupe(cpls.flat().map((x) => ({ ...x, videoId: x.playlistId }))).map(ytPlCard).join('')}</div>`) : '';
  return cplHtml + section('ls ~/music/explore', 'Explore music', '<div class="sub small">From YouTube — playing one uses your library copy when you have it.</div>') +
    (g.length ? section('ls ~/genres', 'Your genres', `<div class="chips">${g.map((x) => `<button class="pill sm" type="button" data-genre="${esc(x.value)}">${esc(x.value)}</button>`).join('')}</div>`) : '') +
    [['ls --trending', 'Trending music', tr], ['ls --new', 'New this week', fresh], ['ls --month', 'Big this month', hits]].map(([c, t, l]) => (clean(l).length ? section(c, t, `<div class="grid" data-mplay="1">${clean(l).map((v) => card(v, { prompt: false })).join('')}</div>`) : '')).join('');
};
const statTile = (n, l) => `<div class="stat"><b>${n}</b><span class="small sub">${l}</span></div>`;
views.stats = async () => {
  flushListening();
  const L = LS.get('listen', {}), dnow = new Date(), dayKey = (d) => d.toISOString().slice(0, 10);
  const sum = (from, keys = ['library', 'octo', 'ytmusic', 'app']) => Object.entries(L).filter(([d]) => d >= from).reduce((a, [, r]) => a + keys.reduce((x, kk) => x + (r[kk] || 0), 0), 0);
  const wk = new Date(dnow); wk.setDate(wk.getDate() - 6);
  const fmtH = (s) => (s >= 3600 ? (s / 3600).toFixed(s >= 36000 ? 0 : 1) + ' h' : Math.round(s / 60) + ' min');
  const yStart = dnow.getFullYear() + '-01-01', mStart = dayKey(new Date(dnow.getFullYear(), dnow.getMonth(), 1));
  const split = ['library', 'octo', 'ytmusic', 'app', 'video'].map((kk) => [kk, sum('0000', kk === 'video' ? ['video', 'appv'] : [kk])]); const smax = Math.max(1, ...split.map((x) => x[1]));
  const names = { library: 'Your library (FLAC)', octo: 'Streamed by Octo', ytmusic: 'Music on YouTube', app: 'Phone app', video: 'Videos' };
  const log = LS.get('plays', []), yr = dnow.getFullYear(), yl = log.filter((x) => new Date(x.at).getFullYear() === yr);
  const ym = new Map(); yl.forEach((x) => ym.set(x.a, (ym.get(x.a) || 0) + 1)); const yTop = [...ym.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
  setTimeout(fillLibraryStats, 0);
  return section('du -h ~/listening', 'Listening time', `<div class="stats">${statTile(fmtH(sum(dayKey(dnow))), 'today')}${statTile(fmtH(sum(dayKey(wk))), 'last 7 days')}${statTile(fmtH(sum(mStart)), 'this month')}${statTile(fmtH(sum(yStart)), 'this year')}</div>
    <div class="bars" style="margin-top:14px">${split.map(([kk, s2]) => `<div class="barrow"><span>${names[kk]}</span><i style="width:${Math.max(2, (s2 / smax) * 100)}%"></i><span class="mono small sub">${fmtH(s2)}</span></div>`).join('')}</div>
    <div class="small sub">The seconds you actually listen in adi@yt on this browser. Music totals = your library + Octo + YouTube music; videos are separate.</div>`) +
    `<div class="recap"><div class="mono small">adi@yt:~$ recap --year ${yr}</div><h2>Your ${yr} so far</h2><div class="sub small">${yl.length ? `${yl.length} songs · ${Math.round(yl.reduce((x, y) => x + y.d, 0) / 3600)} hours in adi@yt` : 'Counting starts now — plays in adi@yt build your recap.'}</div>${yTop.length ? `<ol>${yTop.map(([a2, n]) => `<li><b>${esc(a2)}</b> <span class="sub">${n} plays</span></li>`).join('')}</ol>` : ''}</div>
    <div id="st-lib"><div class="prompt mono">adi@yt:~$ <span>reading your library…</span></div><div class="skel" style="height:120px;margin-top:12px"></div></div>`;
};
async function fillLibraryStats() {
  const pages = await Promise.all([0, 500, 1000, 1500, 2000, 2500, 3000, 3500].map((off) => nd('search3', { query: '', songCount: 500, songOffset: off, albumCount: 0, artistCount: 0 }).then((j) => ndList(j, 'searchResult3', 'song')).catch(() => [])));
  const songs = dedupe(pages.flat().map((s) => ({ ...s, videoId: s.id }))), el = document.getElementById('st-lib'); if (!el) return;
  const playedS = songs.filter((s) => s.playCount > 0), hours = playedS.reduce((x, s) => x + s.playCount * (s.duration || 0), 0) / 3600;
  const topSongs = playedS.slice().sort((a, b) => b.playCount - a.playCount).slice(0, 10).map(fromSong);
  const agg = (key) => { const m = new Map(); playedS.forEach((s) => { const k = key(s); if (k) m.set(k, (m.get(k) || 0) + s.playCount); }); return [...m.entries()].sort((a, b) => b[1] - a[1]); };
  const topArtists = agg((s) => s.displayArtist || s.artist).slice(0, 10), topGenres = agg((s) => s.genre).slice(0, 8), max = topArtists[0] ? topArtists[0][1] : 1;
  const lossless = songs.filter((s) => /flac|alac|wav/i.test(s.suffix || '')).length, k = ctxOf(topSongs);
  el.innerHTML = section('cat ~/.listening-stats', 'Your library, all time', `<div class="stats">${statTile(Math.round(hours).toLocaleString(), 'hours in Navidrome')}${statTile(playedS.reduce((x, s) => x + s.playCount, 0).toLocaleString(), 'plays')}${statTile(songs.length.toLocaleString(), 'songs in library')}${statTile(songs.length ? Math.round((lossless / songs.length) * 100) + '%' : '—', 'lossless')}</div>`) +
    (topSongs.length ? section('sort -n plays | head', 'Top songs, all time', `<div data-from="Your top songs">${songList(topSongs)}</div>`, ctxButtons(k)) : '') +
    (topArtists.length ? section('top --artists', 'Top artists', `<div class="bars">${topArtists.map(([a, n]) => `<div class="barrow"><span>${esc(a)}</span><i style="width:${Math.max(4, (n / max) * 100)}%"></i><span class="mono small sub">${n}</span></div>`).join('')}</div>`) : '') +
    (topGenres.length ? section('top --genres', 'Top genres', `<div class="chips">${topGenres.map(([g, n]) => `<button class="pill sm" type="button" data-genre="${esc(g)}">${esc(g)} <span class="sub">${n}</span></button>`).join('')}</div>`) : '');
}

/* hover a song for a moment and its first second of audio is already on the way */
let hoverWarmT;
document.addEventListener('mouseover', (e) => {
  const row = e.target.closest('.song[data-id], .qi[data-id]'); if (!row) return;
  clearTimeout(hoverWarmT); hoverWarmT = setTimeout(() => { const v = vstore.get(row.dataset.id) || Q.list().find((x) => x.videoId === row.dataset.id); if (v && v.streamUrl && v.external) P().warm(v.streamUrl); }, 120);
});

/* music-mode clicks */
document.addEventListener('click', async (e) => {
  const t = e.target;
  const mp = t.closest('[data-mixplay]'); if (mp) { e.stopPropagation(); const m = (await dailyMixes())[+mp.dataset.mixplay]; return playList(m.songs.map((x) => ({ ...x, nd: true })), 0, m.name); }
  if (t.closest('#mix-refresh')) { const b = t.closest('#mix-refresh'); b.textContent = 'mixing…'; const ms = await dailyMixes(true); npEl('h-mixes').innerHTML = `<div class="grid six">${ms.map(mixCard).join('')}</div>`; b.textContent = '↻ new mixes'; return; }
  const gr = t.closest('[data-genre]'); if (gr) { const l = await nd('getRandomSongs', { size: 60, genre: gr.dataset.genre }).then((j) => ndList(j, 'randomSongs', 'song').map(fromSong)).catch(() => []); return l.length ? playList(l, 0, gr.dataset.genre + ' radio') : toast('no songs in that genre'); }
  if (t.closest('[data-lovedradio]')) { const l = await lovedSongs(); if (!l.length) return toast('love some songs first'); const sim = await similar(l[0].ndId, 30); return playList(dedupe(shuffle([...l, ...sim])), 0, 'Loved radio'); }
  const ym = t.closest('[data-mplay] .card'); if (ym && !t.closest('a,button')) { e.preventDefault(); e.stopPropagation(); return playMusic(cardVideo(ym), { from: 'Explore music' }); }
  const mm = t.closest('#ml-more'); if (mm) { mm.disabled = true; const off = +mm.dataset.off; const l = await nd('search3', { query: '', songCount: 300, songOffset: off, albumCount: 0, artistCount: 0 }).then((j) => ndList(j, 'searchResult3', 'song').map(fromSong)).catch(() => []); const box = mm.previousElementSibling.querySelector('.songs'); const list = songCtx.get(box.dataset.ctx); const base = list.length; list.push(...l); box.insertAdjacentHTML('beforeend', l.map((v, i) => songRow(v, base + i)).join('')); if (l.length === 300) { mm.dataset.off = off + 300; mm.disabled = false; } else mm.remove(); return; }
}, true);

/* =================== liked songs (a playlist — liking never downloads) =================== */
const LIKED_NAME = 'Liked songs';
let likedPl = null, likedEntries = [], likedIds = new Set();
const SVG = {
  like: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8" stroke-linecap="round"/></svg>',
  liked: '<svg viewBox="0 0 24 24" width="20" height="20"><circle cx="12" cy="12" r="10" fill="currentColor"/><path d="M7.5 12.3l3 3 6-6.3" fill="none" stroke="#0B0C10" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  lyrics: '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 5h11a3 3 0 0 1 3 3v5a3 3 0 0 1-3 3H9l-4 3v-3.2A3 3 0 0 1 4 13z"/><path d="M8 9.5h6M8 12.5h4"/></svg>',
  queue: '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 6h12M4 11h12M4 16h7"/><path d="M16 14v7l5-3.5z" fill="currentColor" stroke="none"/></svg>',
  mini: '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="5" width="18" height="14" rx="2.5"/><rect x="12" y="11" width="7" height="6" rx="1.2" fill="currentColor" stroke="none"/></svg>',
  video: '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="6" width="13" height="12" rx="2.5"/><path d="M16 10l5-3v10l-5-3z" fill="currentColor" stroke="none"/></svg>',
  full: '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>',
  more: '<svg viewBox="0 0 24 24" width="19" height="19" fill="currentColor"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg>',
  shuffle: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M16 4h4v4M4 20l16-16M20 16v4h-4M15 15l5 5M4 4l5 5"/></svg>',
  repeat: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M17 2l4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14M7 22l-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/></svg>',
  prev: '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M18 5.5v13l-9-6.5z"/><rect x="5.5" y="5" width="2.5" height="14" rx="1"/></svg>',
  next: '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M6 5.5v13l9-6.5z"/><rect x="16" y="5" width="2.5" height="14" rx="1"/></svg>',
  play: '<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><path d="M8 5.5v13l11-6.5z"/></svg>',
  pause: '<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>',
  radio: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9h16v11H4zM8 9l9-5"/><path d="M8 15h.01M13 14h4M13 17h4"/></svg>',
  plist: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h12a1 1 0 0 1 1 1v17l-7-4-7 4V4a1 1 0 0 1 1-1z"/><path d="M12 7v6M9 10h6"/></svg>',
  flac: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v11M7 10l5 5 5-5M5 20h14"/></svg>',
  album: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2.5"/></svg>',
  artist: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>',
  share: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v13M7 8l5-5 5 5"/><path d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/></svg>',
};
const likeIcon = (on) => (on ? SVG.liked : SVG.like);
const isLiked = (v) => !!v && (likedIds.has(v.videoId) || (v.ndId && likedIds.has('nd:' + v.ndId)));
async function likedPlaylist(create) {
  if (likedPl) return likedPl;
  const find = async () => (await nd('getPlaylists').then((j) => ndList(j, 'playlists', 'playlist')).catch(() => [])).find((p) => p.name === LIKED_NAME && !p.readonly);
  likedPl = await find();
  if (!likedPl && create) { await nd('createPlaylist', { name: LIKED_NAME }); likedPl = await find(); }
  return likedPl;
}
async function loadLiked() {
  const p = await likedPlaylist(false).catch(() => null); if (!p) return [];
  likedEntries = ((await nd('getPlaylist', { id: p.id }).catch(() => ({}))).playlist || {}).entry || [];
  likedIds = new Set(likedEntries.map((x) => 'nd:' + x.id)); return likedEntries;
}
async function setLiked(v, on) {
  if (!v) return false;
  if (!v.nd) { const alt = await findLibraryFor(v).catch(() => null); if (!alt) { toast('not on your music server — can’t like it'); return false; } v = alt; }
  try {
    const p = await likedPlaylist(true); if (!p) throw new Error('no liked playlist');
    if (on) await nd('updatePlaylist', { playlistId: p.id, songIdToAdd: v.ndId });
    else { await loadLiked(); const idx = likedEntries.findIndex((x) => x.id === v.ndId); if (idx >= 0) await nd('updatePlaylist', { playlistId: p.id, songIndexToRemove: idx }); }
    if (!v.external) nd(on ? 'star' : 'unstar', { id: v.ndId }).catch(() => {});
    if (on) likedIds.add(v.videoId); else likedIds.delete(v.videoId);
    toast(on ? 'added to Liked songs' : 'removed from Liked songs'); syncLikeButtons(); return true;
  } catch { toast('could not update Liked songs'); return false; }
}
const toggleLike = (v) => setLiked(v, !isLiked(v));
async function copyText(txt) {
  try { await navigator.clipboard.writeText(txt); return true; } catch {}
  try { const ta = document.createElement('textarea'); ta.value = txt; ta.style.cssText = 'position:fixed;opacity:0'; document.body.appendChild(ta); ta.select(); const ok = document.execCommand('copy'); ta.remove(); return ok; } catch { return false; }
}
/* share panel: adi@yt or YouTube link, optionally at the current time */
let shareCtx = null;
function shareUrl(v, kind, t) {
  const ytId = !v.nd ? v.videoId : (pairs[v.videoId] && !String(pairs[v.videoId]).startsWith('nd:') ? pairs[v.videoId] : null);
  if (kind === 'yt' && ytId) return 'https://youtu.be/' + ytId + (t ? '?t=' + t : '');
  return location.origin + '/adi/#/watch?v=' + encodeURIComponent(v.videoId) + (t ? '&t=' + t : '');
}
function renderShare() {
  const { v, t } = shareCtx, pop = $('#pl-pop'), canYt = !v.nd || (pairs[v.videoId] && !String(pairs[v.videoId]).startsWith('nd:'));
  const kind = canYt ? LS.get('shareKind', 'adi') : 'adi', at = shareCtx.at && t > 5, url = shareUrl(v, kind, at ? t : 0);
  pop.innerHTML = `<div class="prompt mono" style="padding:6px 12px 8px">share → <span>${esc(v.title || '')}</span></div>
    <div class="share-seg"><button type="button" data-shk="adi" class="${kind === 'adi' ? 'on' : ''}">adi@yt link<span>your server</span></button><button type="button" data-shk="yt" class="${kind === 'yt' ? 'on' : ''}" ${canYt ? '' : 'disabled title="No YouTube video paired with this song yet"'}>YouTube link<span>youtu.be — works for anyone</span></button></div>
    ${t > 5 ? `<label class="share-at"><input type="checkbox" data-shat ${at ? 'checked' : ''}> Start at <b class="mono">${fmtDur(t)}</b></label>` : ''}
    <input class="share-url mono" readonly value="${esc(url)}" aria-label="Link">
    <div class="chips" style="padding:8px 4px 2px"><button class="pill sm on" type="button" data-shcopy>Copy link</button><button class="pill sm" type="button" data-shtv>📺 Play on a device</button>${navigator.share ? '<button class="pill sm" type="button" data-shnative>Share…</button>' : ''}</div>`;
}
function openShare(v, anchor) {
  if (!v) return; const pl = P(), cur = pl.current;
  const t = cur && cur.videoId === v.videoId && pl.video ? Math.floor(pl.video.currentTime) : 0;
  shareCtx = { v, t, at: true };
  const pop = $('#pl-pop'), r = anchor ? anchor.getBoundingClientRect() : { right: innerWidth / 2 + 170, bottom: innerHeight / 3 };
  pop.style.left = Math.max(12, Math.min(innerWidth - 352, r.right - 340)) + 'px'; pop.style.top = Math.min(innerHeight - 300, r.bottom + 8) + 'px';
  pop.dataset.nd = ''; pop.classList.add('share'); pop.hidden = false; renderShare();
}
$('#pl-pop').addEventListener('click', async (e) => {
  if (!shareCtx || !$('#pl-pop').classList.contains('share')) return;
  const k = e.target.closest('[data-shk]'); if (k && !k.disabled) { LS.set('shareKind', k.dataset.shk); return renderShare(); }
  if (e.target.closest('[data-shat]')) { shareCtx.at = e.target.closest('[data-shat]').checked; return renderShare(); }
  const url = $('#pl-pop .share-url') && $('#pl-pop .share-url').value;
  if (e.target.closest('[data-shcopy]')) { toast((await copyText(url)) ? 'link copied' + (url.includes('t=') ? ' at ' + fmtDur(shareCtx.t) : '') : 'copy failed'); $('#pl-pop').hidden = true; }
  if (e.target.closest('[data-shnative]')) { navigator.share({ title: shareCtx.v.title, url }).catch(() => {}); $('#pl-pop').hidden = true; }
});
$('#pl-pop').addEventListener('focusin', (e) => { if (e.target.classList.contains('share-url')) e.target.select(); });
function shareSong(v, anchor) { openShare(v, anchor); }
async function getFlac(v) { if (!v || !v.nd) return; if (!v.external) return toast('already in your library · ' + ((v.qualityText || '').split(' · ')[0] || 'FLAC')); await ndStar(v.ndId, true, true); }
function syncLikeButtons() {
  $$('[data-sstar]').forEach((b) => { const v = vstore.get(b.closest('[data-id]') && b.closest('[data-id]').dataset.id); if (v) { b.innerHTML = likeIcon(isLiked(v)); b.classList.toggle('liked', isLiked(v)); } });
  const v = P().current; const lv = npEl('npb-love'); if (lv && v) { lv.innerHTML = likeIcon(isLiked(v)); lv.classList.toggle('liked', isLiked(v)); }
  const nb = document.querySelector('#npfull [data-na=like]'); if (nb && v) { nb.innerHTML = likeIcon(isLiked(v)); nb.classList.toggle('liked', isLiked(v)); }
  const ws = $('#ndstar'); if (ws && v) { ws.innerHTML = likeIcon(isLiked(v)) + (isLiked(v) ? ' Liked' : ' Like'); }
}
lovedSongs = async () => { const [lk, st] = await Promise.all([loadLiked(), nd('getStarred2').then((j) => (j.starred2 || {}).song || []).catch(() => [])]); return dedupe([...lk.map(fromSong), ...st.map(fromSong)]); };

/* =================== Now Playing: actions, light show =================== */
function musicQueue() {
  if (npEl('npfull').hidden) { const open = $('#queue').hidden; toggleQueue(open); if (open) { if (npsOn()) { LS.set('npsOn', false); npsApply(); } qToNow('#queue-list'); } return; }
  const on = !LS.get('npSide2', true); LS.set('npSide2', on); if (on && npsOn()) { LS.set('npsOn', false); npsApply(); } applyNPSide(); if (on) qToNow('#npf-queue');
}
function qToNow(sel) { setTimeout(() => { const n = document.querySelector(sel + ' .qi.now'); if (n) n.scrollIntoView({ block: 'start', behavior: 'smooth' }); }, 90); }
function applyNPSide() { setTimeout(() => Q.render(), 0); const on = LS.get('npSide2', true); npbar.querySelector('[data-np=queue]').classList.toggle('on', on && !npEl('npfull').hidden); npEl('npfull').classList.toggle('noside', !on); }
function npActions() {
  applyNPSide();
  const v = P().current, box = document.getElementById('npf-actions'); if (!box || !v) return;
  const b = (a, icon, label, cls = '') => `<button type="button" class="na ${cls}" data-na="${a}" title="${label}" aria-label="${label}">${icon}</button>`;
  box.innerHTML = b('playlist', SVG.plist, 'Add to playlist (s)') + b('radio', SVG.radio, 'Start radio (shift+R)') + b('automix', '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="9" cy="12" r="5"/><circle cx="15" cy="12" r="5"/></svg>', 'Automix: blend songs into each other', +LS.get('xfade', 0) > 0 ? 'on' : '') +
    (v.nd && v.external ? b('flac', SVG.flac, 'Get in FLAC') : '') + (v.nd && v.albumId ? b('album', SVG.album, 'Go to album (g a)') : '') + (v.nd ? b('artist', SVG.artist, 'Go to artist (g t)') : '') + b('share', SVG.share, 'Share');
}
document.getElementById('npfull').addEventListener('click', (e) => {
  const v = P().current; if (!v) return;
  const meta = e.target.closest('.npf-stage .art-meta'); if (meta) { if (v.nd && v.albumId) go('#/album?id=' + v.albumId); else if (!v.nd) go('#/channel?id=' + v.authorId); return; }
  const b = e.target.closest('[data-na]'); if (!b) return;
  ({ like: () => toggleLike(v), playlist: () => openSave(v, b), radio: () => startRadio(v), automix: () => { LS.set('xfade', +LS.get('xfade', 0) > 0 ? 0 : 6); toast(+LS.get('xfade', 0) > 0 ? 'automix on · songs blend into each other' : 'automix off'); npActions(); }, flac: () => getFlac(v), album: () => go('#/album?id=' + v.albumId), artist: () => go('#/artist?id=' + v.artistId),
     video: () => switchSource(), share: () => shareSong(v, b), side: () => { LS.set('npSide2', !LS.get('npSide2', true)); applyNPSide(); npActions(); } })[b.dataset.na]?.();
});

/* Now Playing background: the album art, heavily blurred, drifting slowly and breathing with the beat (Apple Music style) */
const viz = { raf: 0, env: 0, avg: 0, beat: 0, data: null, src: '' };
function setNPArt(v) {
  const bg = document.getElementById('npf-bg'); if (!bg || !v) return;
  const src = thumbOf(v, v.nd ? 'hqdefault' : 'maxresdefault');
  if (viz.src === src) return; viz.src = src;
  const imgs = bg.querySelectorAll('img'); bg.classList.add('swap');
  setTimeout(() => { imgs.forEach((i) => { i.src = src; }); bg.classList.remove('swap'); }, 350);
}
function startViz() {
  cancelAnimationFrame(viz.raf);
  const bg = document.getElementById('npf-bg'); if (!bg) return;
  let mode_ = LS.get('viz', 'live'); if (mode_ === 'lights' || mode_ === 'calm') mode_ = 'live';
  bg.className = 'npf-bg ' + mode_; setNPArt(P().current);
  if (mode_ !== 'live' || matchMedia('(prefers-reduced-motion: reduce)').matches) { bg.style.setProperty('--beat', 0); return; }
  const an = P().getAnalyser(); if (an) viz.data = new Uint8Array(an.frequencyBinCount);
  const frame = () => {
    if (npEl('npfull').hidden) return;
    const vd = P().video, playing = vd && !vd.paused;
    bg.classList.toggle('paused', !playing);
    let lvl = 0;
    if (an && playing) { an.getByteFrequencyData(viz.data); let s = 0; for (let i = 1; i < 6; i++) s += viz.data[i]; lvl = s / 5 / 255; }
    // beat = how far the bass jumps above its own running average; fast attack, slow release
    viz.avg += (lvl - viz.avg) * 0.04;
    const hit = Math.max(0, lvl - viz.avg * 1.08) * 4;
    viz.beat = hit > viz.beat ? viz.beat + (hit - viz.beat) * 0.6 : viz.beat * 0.9;
    viz.env += (lvl - viz.env) * 0.08;
    bg.style.setProperty('--beat', Math.min(1, viz.beat).toFixed(3));
    bg.style.setProperty('--level', Math.min(1, viz.env * 1.4).toFixed(3));
    viz.raf = requestAnimationFrame(frame);
  };
  viz.raf = requestAnimationFrame(frame);
}

/* =================== new releases (MusicBrainz) =================== */
async function newReleases() {
  const c = LS.get('newrel2', null); if (c && c.day === today()) return c.list;
  const [freq, recent] = await Promise.all([albumList('frequent', 40), albumList('recent', 40)]);
  const artists = [...new Map([...freq, ...recent].filter((a) => a.artistId && a.artist && !/various/i.test(a.artist)).map((a) => [a.artistId, { id: a.artistId, name: a.artist }])).values()].slice(0, 10);
  const since = new Date(Date.now() - 400 * 864e5).toISOString().slice(0, 10), out = [];
  for (const ar of artists) {
    const owned = await nd('getArtist', { id: ar.id }).then((j) => (j.artist.album || []).map((x) => normT(x.name))).catch(() => []);
    const q = `artistname:"${ar.name.replace(/"/g, '')}" AND firstreleasedate:[${since} TO *] AND (primarytype:album OR primarytype:ep OR primarytype:single)`;
    const r = await fetch('/mb/ws/2/release-group?' + new URLSearchParams({ query: q, fmt: 'json', limit: 8 })).then((x) => (x.ok ? x.json() : {})).catch(() => ({}));
    (r['release-groups'] || []).filter((g) => normT((g['artist-credit'] || [{}])[0].name || '').includes(normT(ar.name).slice(0, 12)) && !owned.includes(normT(g.title)) && g.score >= 80)
      .forEach((g) => out.push({ mbid: g.id, title: g.title, date: g['first-release-date'] || '', type: g['primary-type'] || '', artist: ar.name, artistId: ar.id }));
    await new Promise((res) => setTimeout(res, 1100));
  }
  const list = [...new Map(out.map((x) => [normT(x.artist + x.title), x])).values()].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 18);
  LS.set('newrel2', { day: today(), list }); return list;
}
const relCard = (r) => `<div class="card" data-href="#/release?${esc(new URLSearchParams({ mbid: r.mbid, artist: r.artist, artistId: r.artistId, title: r.title, date: r.date, type: r.type }))}"><div class="thumb sq rel"><img loading="lazy" alt="" src="${esc(ndCover('ar-' + r.artistId, 300))}"><span class="rel-t">${esc(r.title)}</span><span class="src-tag">${esc((r.type || 'release').toLowerCase())}</span></div><div class="info"><div class="txt"><div class="t">${esc(r.title)}</div><div class="m"><span>${esc(r.artist)} · ${esc(r.date)}</span></div></div></div></div>`;
async function resolveTrack(artist, title, len = 0) {
  const songs = await nd('search3', { query: title + ' ' + artist, songCount: 12, albumCount: 0, artistCount: 0 }).then((j) => ndList(j, 'searchResult3', 'song').map(fromSong)).catch(() => []);
  let m = songs.filter((s) => normT(s.title) === normT(title) && artistOk(artist, s.author));
  if (!m.length) m = songs.filter((s) => normT(s.title).startsWith(normT(title).slice(0, 14)) && artistOk(artist, s.author));
  m.sort((a, b) => (a.external - b.external) || (len ? Math.abs(a.lengthSeconds - len) - Math.abs(b.lengthSeconds - len) : 0));
  return m[0] || null;
}
views.release = async (p) => {
  const mbid = p.get('mbid'), artist = p.get('artist'), artistId = p.get('artistId');
  const r = await fetch('/mb/ws/2/release?' + new URLSearchParams({ 'release-group': mbid, inc: 'recordings', fmt: 'json', limit: 1 })).then((x) => x.json()).catch(() => ({}));
  const rel = (r.releases || [])[0] || {}, tracks = (rel.media || []).flatMap((m) => m.tracks || []).map((t) => ({ title: t.title, len: Math.round((t.length || 0) / 1000) }));
  relCtx = { artist, tracks };
  ambLater(ndCover('ar-' + artistId, 300));
  return `<div class="alb-head"><img loading="lazy" decoding="async" alt="" src="${esc(ndCover('ar-' + artistId, 600))}"><div class="alb-meta"><div class="mono small sub">${esc((p.get('type') || 'release').toLowerCase())} · ${esc(p.get('date') || '')} · new</div><h1>${esc(p.get('title'))}</h1><a class="alb-artist" href="#/artist?id=${esc(artistId)}">${esc(artist)}</a>
      <div class="sub small">${tracks.length} tracks · not in your library yet — Octo streams it</div>
      <div class="chips" style="margin-top:12px"><button class="pill on" type="button" data-relplay="0">▶ Play</button><button class="pill" type="button" id="rel-flac">${SVG.flac} Get it in FLAC</button></div></div></div>
    <div class="songs rel-list">${tracks.map((t, i) => `<div class="song" data-relplay="${i}"><span class="n mono">${i + 1}</span><div class="st"><div class="t">${esc(t.title)}</div><div class="m">${esc(artist)}</div></div><span></span><span class="d mono">${t.len ? fmtDur(t.len) : ''}</span><span></span><span></span></div>`).join('') || empty('MusicBrainz has no tracklist yet.')}</div>`;
};
let relCtx = { artist: '', tracks: [] };
async function playRelease(i) {
  const { artist, tracks } = relCtx; toast('finding it on Octo…');
  const first = await resolveTrack(artist, tracks[i].title, tracks[i].len);
  if (!first) { const y = (await search(artist + ' ' + tracks[i].title + ' audio')).find((x) => !isShort(x)); if (y) return playMusic(y, { from: 'New release' }); return toast('not found on Octo or YouTube'); }
  Q.save([]); playMusic(first, { from: 'New release' });
  const rest = await pool(tracks.slice(i + 1), (t) => resolveTrack(artist, t.title, t.len), 3);
  Q.save(rest.map(mini_));
}

/* =================== playlist import (Spotify / Apple Music) =================== */
views.import = async () => section('import --from spotify|apple|youtube', 'Import a playlist', `<div class="sub small">Paste a Spotify, Apple Music, YouTube or YouTube Music playlist or album link. Songs you own are matched to your library, the rest play through Octo — nothing downloads unless you ask.</div>
  <form id="imp-form" class="chips" style="margin-top:10px"><input class="field" name="u" style="height:40px;flex:1 1 420px;color:var(--text)" placeholder="https://open.spotify.com/playlist/…  or  https://music.apple.com/…/playlist/…" required><button class="pill on" type="submit">Look up</button></form>
  <div id="imp-out"></div>`);
async function importLookup(u) {
  const out = $('#imp-out'); out.innerHTML = '<div class="small sub" style="margin-top:14px">reading the playlist…</div>';
  let name = 'Imported', tracks = [];
  const deep = (o, f, acc = []) => { if (Array.isArray(o)) o.forEach((x) => deep(x, f, acc)); else if (o && typeof o === 'object') { if (f(o)) acc.push(o); Object.values(o).forEach((x) => deep(x, f, acc)); } return acc; };
  try {
    if (/spotify\.com/.test(u)) {
      const m = u.match(/(playlist|album)\/([A-Za-z0-9]+)/); if (!m) throw new Error('not a Spotify playlist or album link');
      const html = await fetch(`/spembed/embed/${m[1]}/${m[2]}`).then((r) => r.text());
      const nd_ = JSON.parse(new DOMParser().parseFromString(html, 'text/html').getElementById('__NEXT_DATA__').textContent);
      const ent = deep(nd_, (o) => Array.isArray(o.trackList) && o.name)[0] || {}; name = ent.name || name;
      tracks = (ent.trackList || []).map((t) => ({ title: t.title, artist: (t.subtitle || '').split(/,\s*/)[0], len: Math.round((t.duration || 0) / 1000) }));
    } else if (/music\.apple\.com/.test(u)) {
      const path = new URL(u).pathname, html = await fetch('/applemusic' + path).then((r) => r.text());
      const doc = new DOMParser().parseFromString(html, 'text/html');
      const data = JSON.parse(doc.getElementById('serialized-server-data').textContent);
      name = (doc.querySelector('meta[property="og:title"]') || {}).content || doc.title || name; name = name.replace(/ (by|on) Apple Music.*$/i, '').replace(/ - Apple Music$/i, '');
      tracks = deep(data, (o) => typeof o.title === 'string' && typeof o.artistName === 'string' && (o.duration || o.contentDescriptor)).map((t) => ({ title: t.title, artist: t.artistName.split(/,\s*|\s&\s/)[0], len: Math.round((t.duration || 0) / 1000) }));
      tracks = [...new Map(tracks.map((t) => [normT(t.title + t.artist), t])).values()];
    } else if (/youtube\.com|youtu\.be/.test(u)) {
      const list = new URL(u).searchParams.get('list'); if (!list) throw new Error('that YouTube link has no playlist (list=…) in it');
      const pl = await api('/api/v1/playlists/' + encodeURIComponent(list), { auth: false }); name = pl.title || name;
      tracks = (pl.videos || []).filter((v) => v.title && !/^\[(deleted|private)/i.test(v.title)).map((v) => { const c = P().cleanTitle(v); return { title: c.t || v.title, artist: (c.a || v.author || '').replace(/ - Topic$/, '').split(/,\s*|\s&\s/)[0], len: v.lengthSeconds || 0 }; });
    } else throw new Error('paste a Spotify, Apple Music, YouTube or YouTube Music playlist link');
  } catch (e) { out.innerHTML = empty('Could not read that playlist: ' + esc(e.message)); return; }
  if (!tracks.length) { out.innerHTML = empty('That playlist looks empty, or is private.'); return; }
  out.innerHTML = `<div class="sec-head" style="margin-top:18px"><h2>${esc(name)}</h2><span class="small sub" id="imp-stat">matching 0 / ${tracks.length}…</span></div><div class="songs" id="imp-list">${tracks.map((t, i) => `<div class="song" data-imp="${i}"><span class="n mono">${i + 1}</span><div class="st"><div class="t">${esc(t.title)}</div><div class="m">${esc(t.artist)}</div></div><span class="badges"><span class="badge">…</span></span><span class="d mono">${t.len ? fmtDur(t.len) : ''}</span><span></span><span></span></div>`).join('')}</div>`;
  let done = 0; const found = new Array(tracks.length).fill(null);
  await pool(tracks.map((t, i) => [t, i]), async ([t, i]) => {
    const s = await resolveTrack(t.artist, t.title, t.len).catch(() => null); found[i] = s; done++;
    const row = $(`[data-imp="${i}"]`); if (row) row.querySelector('.badges').innerHTML = s ? (s.external ? '<span class="badge octo">◐ octo</span>' : `<span class="badge">● ${esc((s.qualityText || '').split(' · ')[0] || 'library')}</span>`) : '<span class="badge" style="background:rgba(255,90,90,.15);color:#FF8A80">✕ not found</span>';
    const st = $('#imp-stat'); if (st) st.textContent = `matching ${done} / ${tracks.length}…`;
    return 1;
  }, 3);
  const ok = found.filter(Boolean), own = ok.filter((s) => !s.external).length;
  impCtx = { name, songs: ok };
  $('#imp-stat').innerHTML = `${own} in your library · ${ok.length - own} via Octo · ${tracks.length - ok.length} not found`;
  out.insertAdjacentHTML('beforeend', `<div class="chips" style="margin-top:16px"><button class="pill on" type="button" id="imp-save">＋ Save as “${esc(name)}”</button><button class="pill" type="button" id="imp-play">▶ Play now</button></div>`);
}
let impCtx = null;

/* =================== community playlists from YouTube, in music mode =================== */
const ytPlCard = (p, tag = 'community') => { const th = p.playlistThumbnail ? ggpht(p.playlistThumbnail) : (p.videos && p.videos[0]) ? thumbOf(p.videos[0], 'hqdefault') : '';
  return `<div class="card" data-href="#/ytpl?id=${esc(p.playlistId)}" ${th ? `data-thumb="${esc(th)}"` : ''}><div class="thumb sq">${th ? `<img loading="lazy" alt="" src="${esc(th)}">` : ''}<span class="src-tag">▶ ${tag}</span><span class="dur mono">${p.videoCount} songs</span></div><div class="info"><div class="txt"><div class="t">${esc(p.title)}</div><div class="m"><span>by ${esc(p.author || 'someone')}</span></div></div></div></div>`; };
views.ytpl = async (p) => {
  const id = p.get('id');
  const pl = await api('/api/v1/playlists/' + id, { auth: false });
  const vids = (pl.videos || []).filter((v) => v.videoId && !/^\[(Deleted|Private) video\]$/.test(v.title));
  const songs = vids.map((v) => { const c = P().cleanTitle(v); const o = { ...v, title: c.t, author: c.a || v.author, ytTitle: v.title, authorId: v.authorId }; vstore.set(v.videoId, o); return o; });
  const k = ctxOf(songs); ytplCtx = { name: pl.title, songs };
  if (songs[0]) ambLater(thumbOf(songs[0], 'hqdefault'));
  const th = songs[0] ? thumbOf(songs[0], 'hqdefault') : '';
  return `<div class="alb-head">${th ? `<img loading="lazy" decoding="async" alt="" src="${esc(th)}">` : ''}<div class="alb-meta"><div class="mono small sub">community playlist · YouTube</div><h1>${esc(pl.title)}</h1><div class="alb-artist">by ${esc(pl.author || 'someone')}</div>
      <div class="sub small">${songs.length} songs · each one plays from your library or Octo when it can, otherwise from YouTube</div>
      <div class="chips" style="margin-top:12px"><button class="pill on" type="button" data-cplay="${k}">▶ Play</button><button class="pill" type="button" data-cshuf="${k}">⤮ Shuffle</button><button class="pill" type="button" data-cq="${k}">+ Queue</button><button class="pill" type="button" id="ytpl-save">＋ Save to my music</button></div></div></div>
    <div data-from="${esc(pl.title)}">${fbar('songs', songList(songs), 'filter this playlist…')}</div>`;
};
let ytplCtx = null;
document.addEventListener('click', async (e) => {
  const b = e.target.closest('#ytpl-save'); if (!b || !ytplCtx) return;
  b.disabled = true; b.textContent = 'matching songs…';
  const found = await pool(ytplCtx.songs, (s) => resolveTrack(s.author, s.title, s.lengthSeconds).catch(() => null), 3);
  if (!found.length) { b.textContent = 'nothing matched'; return; }
  try { await nd('createPlaylist', { name: ytplCtx.name, songId: found.map((x) => x.ndId) }); b.textContent = `✓ saved · ${found.length} of ${ytplCtx.songs.length} songs`; } catch { b.disabled = false; b.textContent = '＋ Save to my music'; toast('could not save'); }
}, true);

/* =================== filters (every list page) =================== */
let fbN = 0;
const FB_ICON = '<svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 6h16M7 12h10M10 18h4"/></svg>';
function fbar(kind, inner, ph = 'filter…') {
  const id = 'fb' + ++fbN, chip = (attr, k, n, on) => `<button type="button" class="pill xs ${on ? 'on' : ''}" ${attr}="${k}">${n}</button>`;
  let ctl = '';
  if (kind === 'songs') ctl = `<div class="chips"><span class="lbl mono">sort</span>${[['', 'Default'], ['title', 'Title'], ['artist', 'Artist'], ['album', 'Album'], ['dur', 'Length']].map(([k, n], i) => chip('data-fbs', k, n, !i)).join('')}<span class="lbl mono">show</span>${[['', 'All'], ['library', 'Library'], ['octo', 'Octo'], ['yt', 'YouTube']].map(([k, n], i) => chip('data-fbsrc', k, n, !i)).join('')}</div>`;
  if (kind === 'grid') ctl = `<div class="chips"><span class="lbl mono">sort</span>${chip('data-fbs', '', 'Default', 1)}${chip('data-fbs', 'name', 'A–Z', 0)}${chip('data-fbs', 'namerev', 'Z–A', 0)}</div>`;
  return `<div class="fbar" data-fb="${id}" data-kind="${kind}"><label class="field fb-q">${FB_ICON}<input data-fbq placeholder="${esc(ph)}" aria-label="Filter this list"><span class="fb-n mono small sub"></span></label>${ctl}</div><div id="${id}">${inner}</div>`;
}
function applyFb(bar) {
  const box = document.getElementById(bar.dataset.fb); if (!box) return;
  const q = normT(bar.querySelector('[data-fbq]').value), src = ((bar.querySelector('[data-fbsrc].on') || {}).dataset || {}).fbsrc || '';
  let shown = 0, total = 0;
  box.querySelectorAll('.song,.card,.chan,.station,.cw').forEach((el) => { total++; const ok = (!q || normT(el.textContent).includes(q)) && (!src || el.dataset.src === src); el.style.display = ok ? '' : 'none'; if (ok) shown++; });
  bar.querySelector('.fb-n').textContent = q || src ? `${shown}/${total}` : '';
}
function sortFb(bar, key) {
  const box = document.getElementById(bar.dataset.fb); if (!box) return;
  const songsEl = box.querySelector('.songs[data-ctx]');
  if (songsEl) {
    const ctx = songsEl.dataset.ctx; songsEl._orig = songsEl._orig || (songCtx.get(ctx) || []).slice();
    const cmp = { title: (a, b) => a.title.localeCompare(b.title), artist: (a, b) => (a.author || '').localeCompare(b.author || '') || a.title.localeCompare(b.title), album: (a, b) => (a.album || '').localeCompare(b.album || '') || (a.track || 0) - (b.track || 0), dur: (a, b) => (a.lengthSeconds || 0) - (b.lengthSeconds || 0) }[key];
    const list = cmp ? songsEl._orig.slice().sort(cmp) : songsEl._orig.slice(); songCtx.set(ctx, list);
    songsEl.innerHTML = list.map((v, i) => songRow(v, i)).join('');
  } else {
    box.querySelectorAll('.grid').forEach((g) => { g._orig = g._orig || [...g.children]; const items = g._orig.slice(); if (key) items.sort((a, b) => ((a.querySelector('.t') || a).textContent.trim()).localeCompare((b.querySelector('.t') || b).textContent.trim()) * (key === 'namerev' ? -1 : 1)); items.forEach((x) => g.appendChild(x)); });
  }
  applyFb(bar);
}
document.addEventListener('input', (e) => { const i = e.target.closest('[data-fbq]'); if (i) applyFb(i.closest('.fbar')); });
document.addEventListener('click', (e) => {
  const ms = e.target.closest('[data-mode-music-search]'); if (ms) { e.preventDefault(); setMode('music'); return go(ms.getAttribute('href')); }
  const s2 = e.target.closest('[data-fbs]'); if (s2) { const bar = s2.closest('.fbar'); bar.querySelectorAll('[data-fbs]').forEach((x) => x.classList.toggle('on', x === s2)); return sortFb(bar, s2.dataset.fbs); }
  const sr = e.target.closest('[data-fbsrc]'); if (sr) { const bar = sr.closest('.fbar'); bar.querySelectorAll('[data-fbsrc]').forEach((x) => x.classList.toggle('on', x === sr)); return applyFb(bar); }
  const st = e.target.closest('[data-sect-show]'); if (st) { const box = st.closest('.sec') || document; st.parentNode.querySelectorAll('[data-sect-show]').forEach((x) => x.classList.toggle('on', x === st)); box.querySelectorAll('[data-sect]').forEach((x) => { x.style.display = !st.dataset.sectShow || x.dataset.sect === st.dataset.sectShow ? '' : 'none'; }); }
});

/* =================== redesign (Juxtopposed-inspired) =================== */
const ic = (d, fill) => `<svg class="i" viewBox="0 0 24 24" width="18" height="18" fill="${fill ? 'currentColor' : 'none'}" stroke="${fill ? 'none' : 'currentColor'}" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const IC = {
  queue: ic('<path d="M4 6h11M4 11h11M4 16h6"/><path d="M15 14.5v6l5-3z" fill="currentColor" stroke="none"/>'), save: ic('<path d="M6 3h12a1 1 0 0 1 1 1v17l-7-4-7 4V4a1 1 0 0 1 1-1z"/><path d="M12 7v6M9 10h6"/>'), later: ic('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
  like: ic('<path d="M7 11v9H4v-9zM7 11l4-7a2 2 0 0 1 3 2l-1 4h5a2 2 0 0 1 2 2.3l-1.2 6A2 2 0 0 1 16.8 20H7"/>'), dislike: ic('<path d="M17 13V4h3v9zM17 13l-4 7a2 2 0 0 1-3-2l1-4H6a2 2 0 0 1-2-2.3l1.2-6A2 2 0 0 1 7.2 4H17"/>'),
  share: ic('<path d="M12 3v13M7 8l5-5 5 5"/><path d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/>'), mix: ic('<path d="M3 7h3a5 5 0 0 1 4 2l4 6a5 5 0 0 0 4 2h3M3 17h3a5 5 0 0 0 4-2M14 9a5 5 0 0 1 4-2h3M18 4l3 3-3 3M18 14l3 3-3 3"/>'),
  theatre: ic('<rect x="2.5" y="6" width="19" height="12" rx="2"/>'), pin: ic('<path d="M9 4h6l-1 6 4 3v2H6v-2l4-3zM12 15v6"/>'), radio: ic('<path d="M4 9h16v11H4zM8 9l9-5M8 15h.01M13 14h4M13 17h4"/>'),
  next: ic('<path d="M6 5v14l9-7z"/><path d="M18 5v14"/>'), channel: ic('<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>'), album: ic('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2.5"/>'),
  heart: ic('<path d="M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.5-7 10-7 10z"/>'), flac: ic('<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>'), x: ic('<path d="M6 6l12 12M18 6L6 18"/>'),
  trend: ic('<path d="M3 17l6-6 4 4 8-8M15 7h6v6"/>'), music: ic('<circle cx="7" cy="17" r="3"/><circle cx="18" cy="15" r="3"/><path d="M10 17V5l11-2v12"/>'), game: ic('<rect x="2.5" y="7" width="19" height="11" rx="5"/><path d="M7 11v3M5.5 12.5h3M15.5 12h.01M18 14h.01"/>'),
  news: ic('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 8h10M7 12h10M7 16h6"/>'), sports: ic('<circle cx="12" cy="12" r="9"/><path d="M3.5 9h17M3.5 15h17M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>'), learn: ic('<path d="M2 9l10-5 10 5-10 5z"/><path d="M6 11v5c3 2 9 2 12 0v-5"/>'),
  tech: ic('<rect x="4" y="4" width="16" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>'), tv: ic('<rect x="2.5" y="6" width="19" height="13" rx="2"/><path d="M8 2l4 4 4-4"/>'), coll: ic('<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>'),
  edit: ic('<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M14 6l4 4"/>'), drag: ic('<path d="M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01" stroke-width="3"/>'), plus: ic('<path d="M12 5v14M5 12h14"/>'), check: ic('<path d="M5 12.5l4.5 4.5L19 7"/>'), grid: ic('<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>'), list: ic('<path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01"/>'),
  chev: ic('<path d="M6 9l6 6 6-6"/>'), mute: ic('<path d="M4 4l16 16M9 9H4v6h4l5 4v-6M13 5v3"/>'), search: ic('<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>'), select: ic('<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M8 12l3 3 5-6"/>'),
};

/* ---- channel "seen" markers → new-video counts ---- */
const chanSeen = () => LS.get('chanSeen', {});
const markChanSeen = (id) => { const s = chanSeen(); s[id] = Math.floor(Date.now() / 1000); LS.set('chanSeen', s); };
async function feedCached() {
  const hit = SS.get('feed80'); if (hit) return hit;
  const f = await api('/api/v1/auth/feed?max_results=150').catch(() => ({ videos: [] }));
  const vids = dedupe([...(f.notifications || []), ...(f.videos || [])]); SS.set('feed80', vids, 2); return vids;
}
function newCounts(vids) {
  const seen = chanSeen(), now = Date.now() / 1000, m = {};
  vids.forEach((v) => { const since = seen[v.authorId] || now - 3 * 86400; if ((v.published || 0) > since && !histSet.has(v.videoId) && !isShort(v)) m[v.authorId] = (m[v.authorId] || 0) + 1; });
  return m;
}

/* ---- sidebar: subscriptions, playlists, collections dropdowns ---- */
const colls = () => LS.get('colls', {});
async function renderSide() {
  const box = document.getElementById('side-dyn'); if (!box) return;
  const open = LS.get('sideOpen', { explore: false, subs: true, pls: false, colls: false });
  const grp = (k, title, inner, count, href, icon) => `<div class="sgrp ${open[k] ? 'open' : ''}" data-sg="${k}"><div class="sgh dir" data-route="${k === 'subs' ? 'subscriptions' : k === 'pls' ? 'playlists' : k}"><a href="${href}" class="sgl">${icon}<span>${title}</span></a>${count ? `<b class="cnt">${count}</b>` : ''}<button type="button" class="sgx" aria-label="Expand ${title}">${IC.chev}</button></div><div class="sgb">${inner}</div></div>`;
  const cl = colls(), clHtml = Object.keys(cl).map((n) => `<a class="dir sub" href="#/coll?name=${encodeURIComponent(n)}">${IC.coll}<span>${esc(n)}</span><b class="cnt dim">${cl[n].length}</b></a>`).join('') + '<a class="dir sub dim" href="#/subscriptions?tab=collections">' + IC.plus + '<span>new collection</span></a>';
  let subsHtml = '<div class="small sub" style="padding:6px 12px">log in to see them</div>', total = 0;
  if (token) {
    const [s, vids] = await Promise.all([subs(), feedCached()]); const c = newCounts(vids);
    const list = s.slice().sort((a, b) => (c[b.authorId] || 0) - (c[a.authorId] || 0) || a.author.localeCompare(b.author));
    total = Object.values(c).reduce((a, b) => a + b, 0);
    subsHtml = list.map((x) => `<a class="dir sub" href="#/channel?id=${esc(x.authorId)}" title="${esc(x.author)}">${avImg(x.authorId, 'sav')}<span>${esc(x.author)}</span>${c[x.authorId] ? `<b class="cnt">${c[x.authorId]}</b>` : ''}</a>`).join('');
  }
  const pls = token ? await myPlaylists().catch(() => []) : [];
  const wl = LS.get('wlId', null);
  const plHtml = pls.map((p) => `<a class="dir sub" href="#/playlist?id=${esc(p.playlistId)}">${p.playlistId === wl ? IC.later : IC.list}<span>${esc(p.title)}</span><b class="cnt dim">${p.videoCount}</b></a>`).join('') || '<div class="small sub" style="padding:6px 12px">none yet</div>';
  const exHtml = Object.entries(CATS).map(([k, v]) => `<a class="dir sub" data-cat="${k}" href="#/explore?tab=${k}">${v[1]}<span>${v[0].toLowerCase()}</span></a>`).join('') + `<a class="dir sub" href="#/tvch">${IC.tv}<span>tv channels</span></a>`;
  box.innerHTML = grp('explore', 'Explore', exHtml, 0, '#/explore', IC.trend) + grp('subs', 'Subscriptions', subsHtml, total, '#/subscriptions', IC.channel) + grp('colls', 'Collections', clHtml, 0, '#/subscriptions?tab=collections', IC.coll) + grp('pls', 'Playlists', plHtml, 0, '#/playlists', IC.list);
  const nm = curRoute(); box.querySelectorAll('.sgh').forEach((h) => h.classList.toggle('on', h.dataset.route === nm));
  fillAvatars(box);
}
document.addEventListener('click', (e) => { const h = e.target.closest('.sgx'); if (!h) return; const g = h.closest('.sgrp'), o = LS.get('sideOpen', { subs: true, pls: false, colls: true }); o[g.dataset.sg] = !g.classList.contains('open'); LS.set('sideOpen', o); g.classList.toggle('open'); });

/* ---- explore categories ---- */
const CATS = { trending: ['Trending', IC.trend, 'trending india', { date: 'week', sort_by: 'view_count' }], music: ['Music', IC.music, null], gaming: ['Gaming', IC.game, 'gaming', { date: 'week', sort_by: 'view_count' }],
  news: ['News', IC.news, 'news today india', { date: 'today', sort_by: 'view_count' }], sports: ['Sports', IC.sports, 'sports highlights', { date: 'week', sort_by: 'view_count' }],
  learning: ['Learning', IC.learn, 'explained', { date: 'month', sort_by: 'view_count' }], tech: ['Tech', IC.tech, 'tech review', { date: 'week', sort_by: 'view_count' }] };
const catVideos = (k) => { const hit = SS.get('cat.' + k); if (hit) return Promise.resolve(hit); return catVideosRaw(k).then((l) => { SS.set('cat.' + k, l.slice(0, 24), 15); return l; }); };
const catVideosRaw = (k) => (k === 'music' ? trending('music') : search2(CATS[k][2], CATS[k][3])).then((l) => dedupe((Array.isArray(l) ? l : []).filter((v) => v.type === 'video' && !v.liveNow)).filter((v) => !isShort(v)));

/* ---- home: tags you control + boxes ---- */
const ftags = () => LS.get('feedTags', { inc: [], mute: [] });
const tagMatch = (t, v) => !!v && (t.c ? v.authorId === t.c : normT((v.title || '') + ' ' + (v.author || '')).includes(normT(t.k)));
function tagBar(b) {
  const T = ftags(), act = SS.get('ftag') || '';
  const chip = (t, i, cls = '') => `<button type="button" class="tag ${cls} ${act === 'i' + i ? 'on' : ''}" data-tag="i${i}" title="click to filter · right-click to mute">${t.c ? avImg(t.c, 'tav') : '#'}${esc(t.n || t.k)}</button>`;
  const sugg = (b ? [...b.topAuthors.slice(0, 4).map((a) => ({ c: a.authorId, n: a.author })), ...[...new Set(b.genres.filter(Boolean))].slice(0, 3).map((g) => ({ k: g.split(' ')[0], n: g }))] : [])
    .filter((s) => !T.inc.some((x) => (x.c && x.c === s.c) || (x.k && x.k === s.k)) && !T.mute.some((x) => (x.c && x.c === s.c) || (x.k && x.k === s.k)));
  return `<div class="tagbar"><button type="button" class="tag ${act ? '' : 'on'}" data-tag="">All</button>${T.inc.map((t, i) => chip(t, i)).join('')}
    <button type="button" class="tag ${LS.get('shortsInFeed', true) ? '' : 'muted'}" data-tag="shorts" title="Shorts on the home page">${LS.get('shortsInFeed', true) ? 'Shorts' : 'no Shorts'}</button>
    ${sugg.map((s) => `<button type="button" class="tag sugg" data-sugg='${esc(JSON.stringify(s))}' title="suggested — click to add">${IC.plus}${esc(s.n)}</button>`).join('')}
    <button type="button" class="tag add" data-tagadd title="add a topic, or @channel">${IC.plus} tag</button>
    ${T.mute.map((t, i) => `<button type="button" class="tag muted" data-unmute="${i}" title="muted — click to unmute">${IC.mute}${esc(t.n || t.k)}</button>`).join('')}</div>`;
}
function applyFeedTags() {
  const T = ftags(), act = SS.get('ftag') || '', t = act.startsWith('i') ? T.inc[+act.slice(1)] : null;
  $$('.view .card[data-id]').forEach((c) => { if (c.closest('.boxes')) return; const v = vstore.get(c.dataset.id); const muted = T.mute.some((m) => tagMatch(m, v)); c.style.display = muted || (t && !tagMatch(t, v)) ? 'none' : ''; });
}
document.addEventListener('click', (e) => {
  const tg = e.target.closest('[data-tag]');
  if (tg) { const k = tg.dataset.tag; if (k === 'shorts') { const on = !LS.get('shortsInFeed', true); LS.set('shortsInFeed', on); setHideShorts(!on); return route(); } SS.set('ftag', k, 600); $$('.tagbar [data-tag]').forEach((x) => x.classList.toggle('on', x === tg)); return applyFeedTags(); }
  const sg = e.target.closest('[data-sugg]'); if (sg) { const T = ftags(); T.inc.push(JSON.parse(sg.dataset.sugg)); LS.set('feedTags', T); return route(); }
  const um = e.target.closest('[data-unmute]'); if (um) { const T = ftags(); T.mute.splice(+um.dataset.unmute, 1); LS.set('feedTags', T); return route(); }
  if (e.target.closest('[data-tagadd]')) { const v = (window.prompt('Add a tag: a topic (e.g. formula 1) or @channel name') || '').trim(); if (!v) return; const T = ftags(); if (v.startsWith('@')) { const nm = v.slice(1).toLowerCase(); subs().then((s) => { const m = s.find((x) => x.author.toLowerCase().includes(nm)); if (!m) return toast('no subscribed channel called ' + v); T.inc.push({ c: m.authorId, n: m.author }); LS.set('feedTags', T); route(); }); } else { T.inc.push({ k: v, n: v }); LS.set('feedTags', T); route(); } return; }
  const ni = e.target.closest('[data-notint]'); if (ni) { const T = ftags(); T.mute.push({ c: ni.dataset.notint, n: ni.dataset.name }); LS.set('feedTags', T); toast('you won’t see ' + ni.dataset.name + ' in your feed'); SS.set('brain', null, 0); return route(); }
});
document.addEventListener('contextmenu', (e) => { const tg = e.target.closest('.tagbar [data-tag^="i"]'); if (!tg) return; e.preventDefault(); const T = ftags(), i = +tg.dataset.tag.slice(1), t = T.inc.splice(i, 1)[0]; T.mute.push(t); LS.set('feedTags', T); SS.set('ftag', '', 1); toast('muted ' + (t.n || t.k)); route(); });
async function feedBoxes(b, vids) {
  const now = Date.now() / 1000;
  const missed = vids.filter((v) => (v.published || 0) < now - 86400 && (v.published || 0) > now - 8 * 86400 && !histSet.has(v.videoId) && !isShort(v)).slice(0, 4);
  let seed = null; for (const id of histList.slice(0, 6)) { const x = await full(id); if (x && notMusic(x)) { seed = x; break; } }
  const recent = seed ? (seed.recommendedVideos || []).filter((r) => !histSet.has(r.videoId) && !isShort(r) && notMusic(r)).slice(0, 4) : [];
  const box = (cls, title, sub, vs, foot) => `<div class="box ${cls}"><div class="box-h"><b>${title}</b><span class="small sub">${sub}</span></div><div class="grid" style="--cols:4">${vs.map((v) => card(v, { prompt: false })).join('')}</div><div class="box-f">${foot}</div></div>`;
  let h = '';
  if (missed.length) h += box('', 'You might have missed', 'from your subscriptions this week', missed, '<a class="pill xs" href="#/subscriptions?tab=timeline">see the timeline</a>');
  if (recent.length && seed) h += box('alt', 'Because you watched ' + esc(seed.title.slice(0, 48)), 'based on what you watched recently', recent, `<a class="pill xs" href="#/explore?tab=foryou">more like this</a><button class="pill xs" type="button" data-notint="${esc(seed.authorId)}" data-name="${esc(seed.author)}">not interested in ${esc(seed.author)}</button>`);
  return h ? `<div class="boxes">${h}</div>` : '';
}

/* ---- watch page extras ---- */
const fullDate = (v) => (v.published ? new Date(v.published * 1000).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
async function dislikes(id) { try { const r = await fetch('/ryd/votes?videoId=' + id); if (!r.ok) return null; return await r.json(); } catch { return null; } }
let wlIds = null;
async function inWatchLater(id) {
  if (!token) return false; const wl = LS.get('wlId', null); if (!wl) return false;
  if (!wlIds) wlIds = await api('/api/v1/auth/playlists/' + wl).then((p) => new Map((p.videos || []).map((v) => [v.videoId, v.indexId]))).catch(() => new Map());
  return wlIds.has(id);
}
async function wlRemind(v) {
  if (!(await inWatchLater(v.videoId))) return; const host = $('#watch .winfo'); if (!host || $('#wl-remind')) return;
  host.insertAdjacentHTML('afterbegin', `<div class="wl-remind" id="wl-remind">${IC.later}<div><b>Finished “${esc(v.title.slice(0, 60))}”</b><div class="small sub">It’s still in Watch later — remove it so the list doesn’t pile up?</div></div><button class="pill sm on" type="button" data-wlrm="${esc(v.videoId)}">Remove</button><button class="pill sm" type="button" data-wlkeep>Keep</button></div>`);
}
document.addEventListener('click', async (e) => {
  const r = e.target.closest('[data-wlrm]'); if (r) { const id = r.dataset.wlrm, wl = LS.get('wlId', null), idx = wlIds && wlIds.get(id); if (wl && idx) await api(`/api/v1/auth/playlists/${wl}/videos/${idx}`, { method: 'DELETE' }).then(() => { wlIds.delete(id); toast('removed from Watch later'); }).catch(() => toast('could not remove')); $('#wl-remind')?.remove(); return; }
  if (e.target.closest('[data-wlkeep]')) return $('#wl-remind')?.remove();
  if (e.target.closest('#sticky-btn')) { const on = !LS.get('stickyVideo', false); LS.set('stickyVideo', on); $('#watch')?.classList.toggle('sticky', on); e.target.closest('#sticky-btn').classList.toggle('on', on); return toast(on ? 'video stays pinned while you scroll' : 'sticky video off'); }
});
/* comments: search across many pages, timestamps filter, threads */
async function commentSearch(id, q) {
  const box = $('#clist'); if (!box) return; q = normT(q);
  if (!q) { $$('.cmt', box).forEach((c) => (c.style.display = '')); return; }
  let cont = $('#cmore') ? $('#cmore').dataset.cont : '', pages = 0;
  const filter = () => { let n = 0; $$('#clist > .cmt').forEach((c) => { const ok = normT(c.textContent).includes(q); c.style.display = ok ? '' : 'none'; if (ok) n++; }); $('#csn').textContent = n + ' found' + (cont ? ' · searching…' : ''); };
  filter();
  while (cont && pages < 12 && $('#csearch') && normT($('#csearch').value) === q) {
    const r = await api(`/api/v1/comments/${id}?continuation=${encodeURIComponent(cont)}`, { auth: false }).catch(() => null); if (!r) break;
    box.insertAdjacentHTML('beforeend', (r.comments || []).map(cmt).join('')); cont = r.continuation || ''; pages++;
    if ($('#cmore')) { if (cont) $('#cmore').dataset.cont = cont; else $('#cmore').remove(); }
    filter();
  }
  if ($('#csn')) $('#csn').textContent = $('#csn').textContent.replace(' · searching…', '');
}
document.addEventListener('input', (e) => { if (e.target.id !== 'csearch') return; clearTimeout(e.target._t); e.target._t = setTimeout(() => commentSearch(hashParams().get('v'), e.target.value), 350); });
async function creatorReplies(id, comments) {
  const withR = comments.filter((c) => c.replies && c.replies.replyCount && (c.creatorHeart || c.replies.replyCount < 60)).slice(0, 6);
  await pool(withR, async (c) => {
    const r = await api(`/api/v1/comments/${id}?continuation=${encodeURIComponent(c.replies.continuation)}`, { auth: false }).catch(() => null);
    const own = r && (r.comments || []).find((x) => x.authorIsChannelOwner); if (!own) return 1;
    const el = document.querySelector(`.cmt[data-cid="${CSS.escape(c.commentId)}"] .replies`); if (el && !el.children.length) el.innerHTML = `<div class="creator-reply">${cmt(own)}</div>`;
    return 1;
  }, 3);
}

/* ---- channel: posts + about ---- */
async function channelPosts(id) { const r = await api(`/api/v1/channels/${id}/community`, { auth: false }).catch(() => null); return (r && (r.comments || r.posts)) || []; }
const postCard = (p) => { const att = p.attachment || {}, img = att.imageThumbnails ? att.imageThumbnails : (att.image && att.image.imageThumbnails) || null; const im = img && img.length ? ggpht(img[img.length - 1].url) : '';
  return `<div class="post"><div class="small sub">${esc(p.publishedText || '')}</div><div class="ptxt">${p.contentHtml || esc(p.content || '')}</div>${String(p.content || p.contentHtml || '').length > 280 ? '<button type="button" class="pmore">View more</button>' : ''}${im ? `<img loading="lazy" alt="" src="${esc(im)}">` : ''}${att.type === 'video' && att.videoId ? card({ ...att, author: p.author, authorId: p.authorId }, { prompt: false }) : ''}<div class="small sub">${IC.like} ${fmtNum(p.likeCount)} · ${fmtNum(p.replyCount || 0)} replies</div></div>`; };
const linksOf = (desc) => [...new Set((desc || '').match(/https?:\/\/[^\s<]+/g) || [])].slice(0, 12);
const linkLabel = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return u; } };

/* ---- subscriptions: timeline + collections ---- */
const dayLabel = (ts) => { const d = new Date(ts * 1000), t = new Date(); const k = (x) => x.toDateString(); const y = new Date(t); y.setDate(t.getDate() - 1); return k(d) === k(t) ? 'Today' : k(d) === k(y) ? 'Yesterday' : d.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'short' }); };
function timeline(vids) {
  const groups = new Map(); vids.filter((v) => !isShort(v)).sort((a, b) => (b.published || 0) - (a.published || 0)).forEach((v) => { const k = v.published ? dayLabel(v.published) : 'Earlier'; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(v); });
  return [...groups.entries()].map(([k, vs]) => `<div class="tl-day"><div class="tl-h mono">${esc(k)} <span class="sub">· ${vs.length}</span></div>${grid(vs)}</div>`).join('') || empty('Nothing new.');
}
views.coll = async (p) => {
  const name = p.get('name'), list = colls()[name] || [];
  const vids = (await pool(list, (c) => chanVideos(c.id, 8).then((l) => l.map((v) => ({ author: c.name, authorId: c.id, ...v }))), 4)).flat();
  return section('ls ~/collections/' + name, name, `<div class="chips" style="margin-bottom:10px">${list.map((c) => `<a class="pill xs" href="#/channel?id=${esc(c.id)}">${esc(c.name)}</a>`).join('')}<a class="pill xs" href="#/subscriptions?tab=collections">manage</a></div>` + (list.length ? timeline(vids) : empty('This collection is empty — add channels from Subscriptions.')));
};
async function pickCollection(ch, anchor) {
  const pop = $('#pl-pop'), r = anchor.getBoundingClientRect(); pop.classList.remove('share'); shareCtx = null; pop.dataset.nd = '';
  pop.style.left = Math.max(12, Math.min(innerWidth - 312, r.right - 300)) + 'px'; pop.style.top = Math.min(innerHeight - 300, r.bottom + 8) + 'px';
  const C = colls();
  pop.innerHTML = `<div class="prompt mono" style="padding:6px 12px 8px">collection → <span>${esc(ch.name)}</span></div>` + Object.keys(C).map((n) => `<button type="button" data-collput="${esc(n)}"><span>${C[n].some((x) => x.id === ch.id) ? '✓' : '○'} ${esc(n)}</span><span class="sub small" style="margin-left:auto">${C[n].length}</span></button>`).join('') + `<form id="coll-new"><input name="t" placeholder="new collection (gaming, tech…)" required><button class="pill xs on" type="submit">Create</button></form>`;
  pop.dataset.ch = JSON.stringify(ch); pop.hidden = false;
}
$('#pl-pop').addEventListener('click', (e) => { const b = e.target.closest('[data-collput]'); if (!b) return; const C = colls(), ch = JSON.parse($('#pl-pop').dataset.ch), n = b.dataset.collput, l = C[n] || []; C[n] = l.some((x) => x.id === ch.id) ? l.filter((x) => x.id !== ch.id) : [...l, ch]; LS.set('colls', C); $('#pl-pop').hidden = true; toast('updated ' + n); renderSide(); });
$('#pl-pop').addEventListener('submit', (e) => { if (e.target.id !== 'coll-new') return; e.preventDefault(); e.stopImmediatePropagation(); const C = colls(), n = e.target.t.value.trim(), ch = JSON.parse($('#pl-pop').dataset.ch); if (!n) return; C[n] = [...(C[n] || []), ch]; LS.set('colls', C); $('#pl-pop').hidden = true; toast('created ' + n); renderSide(); }, true);
document.addEventListener('click', async (e) => {
  const cb = e.target.closest('[data-chcoll]'); if (cb) { e.preventDefault(); e.stopPropagation(); return pickCollection(JSON.parse(cb.dataset.chcoll), cb); }
  const ex = e.target.closest('[data-subexp]'); if (ex) { const row = ex.closest('.subrow'), box = row.querySelector('.subrow-v'); row.classList.toggle('open'); if (row.classList.contains('open') && !box.dataset.done) { box.dataset.done = 1; box.innerHTML = '<div class="small sub">loading…</div>'; const l = await chanVideos(ex.dataset.subexp, 4); box.innerHTML = grid(l.map((v) => ({ authorId: ex.dataset.subexp, ...v })), { chan: false, prompt: false }); } return; }
  const cd = e.target.closest('[data-colldel]'); if (cd) { const C = colls(); delete C[cd.dataset.colldel]; LS.set('colls', C); renderSide(); return route(); }
});

/* ---- playlists: select & bulk actions ---- */
document.addEventListener('click', async (e) => {
  if (e.target.closest('#sel-toggle')) { const g = $('.view [data-pl]') || $('#hist-grid'); if (!g) return; const on = !g.classList.contains('selecting'); g.classList.toggle('selecting', on); $$('.card.sel', g).forEach((c) => c.classList.remove('sel')); $('#bulkbar').hidden = !on; return updBulk(); }
  const c = e.target.closest('.selecting .card'); if (c && !e.target.closest('.tbtns')) { e.preventDefault(); e.stopPropagation(); c.classList.toggle('sel'); return updBulk(); }
  const ba = e.target.closest('[data-bulk]'); if (!ba) return; const sel = $$('.selecting .card.sel'); if (!sel.length) return toast('select some videos first');
  const vs = sel.map((x) => vstore.get(x.dataset.id) || { videoId: x.dataset.id });
  if (ba.dataset.bulk === 'queue') { Q.addMany(vs); }
  if (ba.dataset.bulk === 'remove') { const plId = (sel[0].closest('[data-pl]') || {}).dataset?.pl; for (const x of sel) { const b = x.querySelector('[data-plrm]'), h = x.querySelector('[data-hrm]'); if (b && plId) await api(`/api/v1/auth/playlists/${plId}/videos/${b.dataset.plrm}`, { method: 'DELETE' }).catch(() => {}); else if (h) await api('/api/v1/auth/history/' + x.dataset.id, { method: 'DELETE' }).catch(() => {}); x.remove(); } myPls = null; toast('removed ' + sel.length); }
  if (ba.dataset.bulk === 'copy') { const pls = await myPlaylists(); const pop = $('#pl-pop'), r = ba.getBoundingClientRect(); pop.classList.remove('share'); pop.dataset.nd = ''; pop.style.left = Math.max(12, r.left) + 'px'; pop.style.top = (r.bottom + 8) + 'px'; pop.innerHTML = `<div class="prompt mono" style="padding:6px 12px 8px">copy ${vs.length} → </div>` + pls.map((p) => `<button type="button" data-bulkto="${esc(p.playlistId)}"><span>${esc(p.title)}</span></button>`).join(''); pop.hidden = false; pop._bulk = vs; }
  updBulk();
});
$('#pl-pop').addEventListener('click', async (e) => { const b = e.target.closest('[data-bulkto]'); if (!b) return; const vs = $('#pl-pop')._bulk || []; for (const v of vs) await addToPlaylist(b.dataset.bulkto, v.videoId).catch(() => {}); $('#pl-pop').hidden = true; toast('copied ' + vs.length + ' videos'); });
function updBulk() { const n = $$('.selecting .card.sel').length, bb = $('#bulkbar'); if (bb) bb.querySelector('.bn').textContent = n + ' selected'; }
const bulkBar = (owned) => `<div class="bulkbar" id="bulkbar" hidden><span class="bn mono small">0 selected</span><button class="pill xs" type="button" data-bulk="queue">${IC.queue} Add to queue</button>${token ? `<button class="pill xs" type="button" data-bulk="copy">${IC.save} Copy to…</button>` : ''}${owned ? `<button class="pill xs warn" type="button" data-bulk="remove">${IC.x} Remove</button>` : ''}</div>`;

/* ---- TV channels: lean back, videos back to back ---- */
const TVCH = [['tech', 'Tech', 'tech review', IC.tech], ['gaming', 'Gaming', 'gaming video', IC.game], ['vlogs', 'Vlogs', 'travel vlog', IC.tv], ['cooking', 'Cooking', 'cooking recipe', IC.later], ['science', 'Science', 'science explained', IC.learn], ['comedy', 'Comedy', 'stand up comedy', IC.heart], ['cars', 'Cars & F1', 'formula 1 highlights', IC.sports], ['subs', 'Your subscriptions', null, IC.channel], ['foryou', 'For you', null, IC.trend]];
views.tvch = async () => section('tune --channel', 'TV channels', `<div class="sub small">Pick a channel and adi@yt plays videos back to back, like flipping on the TV. <kbd>n</kbd> skips, <kbd>x</kbd> turns it off.</div><div class="stations" style="margin-top:14px">${TVCH.map(([k, n, , i], idx) => `<button type="button" class="station tvch" data-tvch="${k}"><span class="st-ic">${i}</span><b>CH ${idx + 1} · ${esc(n)}</b><span class="small sub">${k === 'subs' ? 'latest from your channels' : k === 'foryou' ? 'from your recommendations' : 'random picks, 5–30 min'}</span></button>`).join('')}</div>`);
async function tuneTV(k) {
  const ch = TVCH.find((x) => x[0] === k); toast('📺 tuning to ' + ch[1] + '…'); let l = [];
  if (k === 'subs') l = (await feedCached()).filter((v) => !isShort(v) && !histSet.has(v.videoId));
  else if (k === 'foryou') { const b = await brain().catch(() => null); l = b ? b.forYou : []; }
  else l = (await Promise.all([search(ch[2], { date: 'month', sort_by: 'view_count' }), search(ch[2], { date: 'year', sort_by: 'view_count' })])).flat();
  l = shuffle(dedupe(l).filter((v) => !v.liveNow && (!v.lengthSeconds || (v.lengthSeconds > 240 && v.lengthSeconds < 1900)) && !histSet.has(v.videoId))).slice(0, 40);
  if (!l.length) return toast('nothing on this channel right now');
  LS.set('tvch', ch[1]); setMode('video'); Q.save(l.slice(1).map(mini_)); LS.set('autoplay', true); go('#/watch?v=' + l[0].videoId);
}
document.addEventListener('click', (e) => { const t = e.target.closest('[data-tvch]'); if (t) tuneTV(t.dataset.tvch); if (e.target.closest('[data-tvoff]')) { LS.del('tvch'); $('.tv-bug')?.remove(); toast('TV channel off'); } });

/* ---- rewind: your year on adi@yt ---- */
function rewindHtml() {
  const yr = new Date().getFullYear(), L = LS.get('listen', {}), secs = Object.entries(L).filter(([d]) => d >= yr + '-01-01').reduce((a, [, r]) => a + (r.video || 0), 0);
  const log = LS.get('plays', []).filter((x) => new Date(x.at).getFullYear() === yr && x.v), m = new Map(); log.forEach((x) => m.set(x.a, (m.get(x.a) || 0) + 1));
  const top = [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
  return `<div class="recap"><div class="mono small">adi@yt:~$ rewind --year ${yr}</div><h2>Your ${yr} on adi@yt</h2><div class="sub small">${Math.round(secs / 3600)} hours of video · ${log.length} videos · ${histList.length} in your history</div>${top.length ? `<ol>${top.map(([a, n]) => `<li><b>${esc(a)}</b> <span class="sub">${n} videos</span></li>`).join('')}</ol>` : '<div class="small sub" style="margin-top:8px">Your top channels appear here as you watch.</div>'}</div>`;
}

document.addEventListener('click', (e) => { if (e.target.closest('#pf-emo')) { $('#pf-emos').hidden = !$('#pf-emos').hidden; return; } const em = e.target.closest('[data-emo]'); if (em) { LS.set('emoji', em.dataset.emo); renderWho(); $('#pf-emo').textContent = em.dataset.emo; $('#pf-emos').hidden = true; return; } const lo = e.target.closest('.pf-act [data-acct=logout]'); if (lo) logout(); });
document.addEventListener('click', (e) => { const sv = e.target.closest('[data-subview]'); if (sv) { LS.set('subView', sv.dataset.subview); route(); } });
document.addEventListener('submit', (e) => { const f = e.target.closest('[data-drange]'); if (!f) return; e.preventDefault(); const n = hashParams(); ['after', 'before'].forEach((k) => (f[k].value ? n.set(k, f[k].value) : n.delete(k))); n.delete('page'); go('#/search?' + n); });
/* progressive page filling — each slow row appears when it's ready */
async function lazyFill(id, fn) { const el = document.getElementById(id); if (!el) return; let h = ''; try { h = await fn(); } catch {} const el2 = document.getElementById(id); if (!el2) return; el2.innerHTML = h || ''; el2.classList.remove('lazy'); fillAvatars(el2); applyFeedTags(); }
function fillFeed() {
  lazyFill('f-cont', async () => {
    const local = Object.keys(localStorage).filter((k) => k.startsWith('adiyt.pos.')).map((k) => { try { return { id: k.slice(10), ...JSON.parse(localStorage.getItem(k)) }; } catch { return null; } }).filter(Boolean).sort((a, b) => b.at - a.at).map((x) => x.id);
    const ids = [...new Set([...local, ...histList.slice(0, 6)])].slice(0, 3);
    let cont = ids.map((id) => vmeta[id]).filter(Boolean).length === ids.length ? ids.map((id) => vmeta[id]) : await pool(ids, full);
    cont = cont.filter(notMusic);
    return cont.length ? section('ls --continue-watching', 'Continue watching', `<div class="row3">${cont.map(cwCard).join('')}</div>`) : '';
  });
  const bp = brain().catch(() => null);
  lazyFill('f-rec', async () => { const b = await bp; const t = document.getElementById('f-tags'); if (t && b) t.innerHTML = tagBar(b);
    const rf = `<button class="pill sm" type="button" id="feed-refresh">Refresh</button>`;
    if (b && b.forYou.length) { const fy = b.forYou, n = LS.get('vNonce', 0), st = fy.length > 8 ? (n * 8) % (fy.length - 7) : 0; return section('ls --recommended', 'Recommended for you', grid(fy.slice(st, st + 8)), rf + ` <a class="pill sm" href="#/explore?tab=foryou">more in explore</a>`); }
    // a brand-new account has nothing to go on yet: what's trending in India, no live streams or Shorts
    const parts = await Promise.all(['', 'music', 'gaming', 'movies'].map((t) => api('/api/v1/trending?region=IN' + (t ? '&type=' + t : ''), { auth: false }).catch(() => [])));
    const mix = []; for (let i = 0; mix.length < 24 && parts.some((p) => i < p.length); i++) parts.forEach((p) => { const v = p[i]; if (v && v.lengthSeconds > 60 && v.lengthSeconds <= 4200 && !v.liveNow && !isShort(v) && !mix.some((x) => x.videoId === v.videoId)) mix.push(v); });
    return mix.length ? section('ls --trending', 'Trending in India', `<p class="sub small" style="margin:-6px 0 14px">New here? Bring your subscriptions, playlists and history over from the phone app: Profile, then Import from YouTube.</p>` + grid(mix), rf) : ''; });
  lazyFill('f-boxes', async () => feedBoxes(await bp, await feedCached()));
  lazyFill('f-pop', async () => { const pop = await api('/api/v1/popular', { auth: false }).catch(() => []); return pop.length ? section('ls --popular', 'Popular on this server', grid(pop.filter((v) => !isShort(v)).slice(0, 16))) : ''; });
  if (LS.get('shortsInFeed', true)) lazyFill('f-shorts', async () => { const sh = await shortsIndex().catch(() => []); return sh.length ? section('ls --shorts --subscribed', 'Shorts', shortsGrid(sh.slice(0, 12)), `<a class="pill sm" href="#/shorts">open shorts</a>`) : ''; });
}

/* ===================== your data, on your own server (yt.adi.arpa/store) ===================== */
const Cloud = (() => {
  const hdr = () => ({ Authorization: 'Bearer ' + token, 'X-User': userName() }); const T = {};
  return {
    async get(k) { if (!token) return null; try { const r = await fetch('/store/kv/' + k, { headers: hdr() }); return r.ok ? await r.json() : null; } catch { return null; } },
    set(k, v, wait = 1500) { if (!token) return; clearTimeout(T[k]); T[k] = setTimeout(() => fetch('/store/kv/' + k, { method: 'PUT', headers: { ...hdr(), 'Content-Type': 'application/json' }, body: JSON.stringify(v) }).catch(() => {}), wait); },
    async img(name, blob) { const r = await fetch('/store/img/' + name, { method: 'PUT', headers: { ...hdr(), 'Content-Type': blob.type }, body: blob }); if (!r.ok) throw new Error('upload failed'); return (await r.json()).url; },
  };
})();
const plMeta = LS.get('plmeta', {});
const savePlMeta = () => { LS.set('plmeta', plMeta); Cloud.set('plmeta', plMeta, 300); };
async function cloudSync() {
  if (!token) return;
  const [pm, plays, listen, skips] = await Promise.all(['plmeta', 'plays', 'listen', 'skips'].map((k) => Cloud.get(k)));
  if (pm && typeof pm === 'object') { for (const [k, v] of Object.entries(pm)) if (!plMeta[k] || (v.at || 0) > (plMeta[k].at || 0)) plMeta[k] = v; LS.set('plmeta', plMeta); }
  const mergeLog = (key, remote, cap) => { const m = new Map(); [...(Array.isArray(remote) ? remote : []), ...LS.get(key, [])].forEach((x) => x && m.set(x.at + '|' + (x.id || x.t), x)); const out = [...m.values()].sort((a, b) => a.at - b.at).slice(-cap); LS.set(key, out); return out; };
  Cloud.set('plays', mergeLog('plays', plays, 6000), 0); Cloud.set('skips', mergeLog('skips', skips, 3000), 0);
  const L = LS.get('listen', {});
  if (listen && typeof listen === 'object') for (const [d, r] of Object.entries(listen)) { L[d] = L[d] || {}; for (const [f, s] of Object.entries(r || {})) L[d][f] = Math.max(L[d][f] || 0, s || 0); }
  LS.set('listen', L); Cloud.set('listen', L, 0); Cloud.set('plmeta', plMeta, 0);
}
setTimeout(cloudSync, 1500);

/* ===================== songs: identity, no repeats, taste ===================== */
const songKey = (v) => { if (!v) return ''; const c = v.nd ? { t: v.title, a: v.author } : P().cleanTitle(v); return normT(c.t || v.title) + '|' + firstArtist(c.a || v.author); };
function uniqSongs(list) { const seen = new Set(); return list.filter((v) => { if (!v) return false; const k = songKey(v); if (seen.has(k)) return false; seen.add(k); return true; }); }
const kbpsOf = (v) => +(((v.qualityText || '').match(/(\d+) kbps/) || [])[1] || 0);
const qScore = (v) => (v.external ? 0 : 100) + (/^(FLAC|ALAC|WAV|AIFF)/.test(v.qualityText || '') ? 50 : 0) + Math.min(kbpsOf(v), 3000) / 100;
/* an album sometimes holds the same song twice (Octo copy + download, remaster + original): keep the best copy */
function albumUnique(songs) {
  const best = new Map();
  songs.forEach((s) => { const k = (s.disc || 1) + '|' + normT(s.title); const b = best.get(k); if (!b || qScore(s) > qScore(b)) best.set(k, s); });
  const keep = new Set([...best.values()]); return songs.filter((s) => keep.has(s));
}
/* never two songs in a row from the same artist or album when there's a choice */
function spread(list, keepFirst = true) {
  const out = keepFirst && list.length ? [list[0]] : [], rest = list.slice(out.length);
  while (rest.length) { const last = out[out.length - 1]; let i = last ? rest.findIndex((x) => firstArtist(x.author) !== firstArtist(last.author) && (!x.albumId || x.albumId !== last.albumId)) : 0; if (i < 0) i = 0; out.push(rest.splice(i, 1)[0]); }
  return out;
}
const hiddenSongs = () => new Set(LS.get('hiddenSongs', []));
function recentKeys(hours = 8) { const since = Date.now() - hours * 3600e3; return new Set(LS.get('plays', []).filter((p) => !p.v && p.at > since).map((p) => normT(p.nd ? p.t : P().cleanTitle({ title: p.t, author: p.a }).t) + '|' + firstArtist(p.a))); }
let tasteC = null;
function taste() {
  if (tasteC && tasteC.at > Date.now() - 120e3) return tasteC;
  const now = Date.now(), art = new Map(), gen = new Map(), add = (m, k, w) => { k = (k || '').trim(); if (k) m.set(k, (m.get(k) || 0) + w); };
  LS.get('plays', []).filter((p) => !p.v).forEach((p) => { const w = Math.exp(-(now - p.at) / 864e5 / 12); add(art, firstArtist(p.a), w); add(gen, p.g, w * 0.5); });
  LS.get('skips', []).forEach((s) => add(art, firstArtist(s.a), -1.2 * Math.exp(-(now - s.at) / 864e5 / 12)));
  (LS.get('lessLike', [])).forEach((a) => add(art, a, -6)); (LS.get('moreLike', [])).forEach((a) => add(art, a, 3));
  (typeof likedEntries !== 'undefined' && likedEntries || []).forEach((s) => add(art, firstArtist(s.displayArtist || s.artist), 1.5));
  tasteC = { at: now, art, gen, score: (v) => (art.get(firstArtist(v.author)) || 0) + (gen.get(v.genre) || 0) };
  return tasteC;
}
/* every mix, radio and up-next goes through this: one copy of each song, nothing hidden, nothing you just heard, ranked by your taste, artists spread out */
function musicPipeline(list, { keepFirst = true, rank = true, limit = 100 } = {}) {
  const hid = hiddenSongs(), rec = recentKeys(), T = taste(), first = keepFirst ? list[0] : null;
  let l = uniqSongs(list).filter((v) => v === first || (!hid.has(songKey(v)) && T.score(v) > -4));
  const fresh = l.filter((v) => v === first || !rec.has(songKey(v))), heard = l.filter((v) => v !== first && rec.has(songKey(v)));
  let body = fresh.filter((v) => v !== first);
  if (rank) body = body.map((v, i) => ({ v, k: T.score(v) * 0.35 - i * 0.02 + Math.random() * 0.9 })).sort((a, b) => b.k - a.k).map((x) => x.v);
  return spread([...(first ? [first] : []), ...body, ...heard], !!first).slice(0, limit);
}
/* skips teach the taste engine: a song you leave in its first 30 seconds counts against its artist */
function noteSkip(v, at) { if (!v || !(v.nd || P().isMusic(v)) || !(at > 0) || at > 30) return; const l = LS.get('skips', []); l.push({ id: v.videoId, t: v.title, a: v.author, at: Date.now() }); LS.set('skips', l.slice(-3000)); Cloud.set('skips', LS.get('skips', []), 20000); tasteC = null; }

/* video side: only videos. Music you play never steers your video recommendations. */
const notMusic = (v) => !!v && !(P().isMusic(v) || looksLikeMusic(v));

/* ===================== playlist covers, names, descriptions ===================== */
const plKey = (kind, id) => kind + ':' + id;
const plCover = (kind, id) => (plMeta[plKey(kind, id)] || {}).cover || '';
const plDesc = (kind, id, fallback = '') => { const m = plMeta[plKey(kind, id)]; return m && m.desc != null ? m.desc : fallback; };
const plCollage = (urls) => { const u = [...new Set(urls.filter(Boolean))]; return u.length >= 4 ? `<div class="collage">${u.slice(0, 4).map((x) => `<img loading="lazy" alt="" src="${esc(x)}">`).join('')}</div>` : u[0] ? `<img loading="lazy" alt="" src="${esc(u[0])}">` : '<div class="pl-blank">♫</div>'; };
function plHead({ kind, id, name, desc, sub, covers, chips }) {
  const c = plCover(kind, id);
  return `<div class="pl-head"><button type="button" class="pl-cover" data-pledit title="Change cover, name and description">${c ? `<img alt="" src="${esc(c)}">` : plCollage(covers)}<span class="pl-cov-edit">${IC.edit} Edit</span></button>
    <div class="pl-meta2"><div class="mono small sub">${kind === 'nd' ? 'music playlist' : 'video playlist'}</div><h1>${esc(name)}</h1>${desc ? `<p class="pl-desc">${esc(desc)}</p>` : `<button type="button" class="linkish small" data-pledit>+ add a description</button>`}<div class="sub small">${sub}</div>${chips || ''}</div></div>`;
}
let plEdit = null;
async function openPlEditor(ctx) {
  plEdit = { ...ctx, cover: plCover(ctx.kind, ctx.id) };
  let d = $('#pl-edit'); if (!d) { d = document.createElement('dialog'); d.id = 'pl-edit'; d.className = 'pl-edit'; document.body.appendChild(d); }
  const picks = [...new Set(ctx.covers.filter(Boolean))].slice(0, 24);
  d.innerHTML = `<form method="dialog" id="ple-form"><div class="ple-top"><div class="ple-cov" id="ple-cov">${plEdit.cover ? `<img alt="" src="${esc(plEdit.cover)}">` : plCollage(ctx.covers)}</div>
    <div class="ple-fields"><div class="mono small" style="color:var(--accent)">adi@yt:~$ edit playlist</div>
      <label class="small sub">Name<input class="field" name="name" value="${esc(ctx.name)}" maxlength="120" required></label>
      <label class="small sub">Description<textarea class="field" name="desc" rows="3" maxlength="600" placeholder="What's this playlist for?">${esc(ctx.desc || '')}</textarea></label>
      ${ctx.kind === 'yt' ? `<label class="small sub">Who can see it<select class="field" name="privacy">${['private', 'unlisted', 'public'].map((p) => `<option ${ctx.privacy === p ? 'selected' : ''}>${p}</option>`).join('')}</select></label>` : ''}
    </div></div>
    <div class="ple-sec"><b class="small">Cover</b><div class="chips"><label class="pill xs">${IC.plus} Upload image<input type="file" accept="image/*" id="ple-file" hidden></label><button type="button" class="pill xs" data-plecov="">Automatic</button></div>
      ${picks.length ? `<div class="ple-picks">${picks.map((u) => `<button type="button" data-plecov="${esc(u)}"><img loading="lazy" alt="" src="${esc(u)}"></button>`).join('')}</div>` : ''}</div>
    <div class="ple-foot"><button type="button" class="pill sm warn" id="ple-del">${IC.x} Delete playlist</button><span style="flex:1"></span><button type="button" class="pill sm" id="ple-cancel">Cancel</button><button class="pill sm on" type="submit">Save</button></div></form>`;
  d.showModal();
}
const squareJpeg = (file, size = 640) => new Promise((res, rej) => { const img = new Image(); img.onload = () => { const c = document.createElement('canvas'); c.width = c.height = size; const s = Math.min(img.width, img.height); c.getContext('2d').drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, size, size); c.toBlob((b) => (b ? res(b) : rej(new Error('image'))), 'image/jpeg', 0.88); URL.revokeObjectURL(img.src); }; img.onerror = rej; img.src = URL.createObjectURL(file); });
document.addEventListener('change', async (e) => {
  if (e.target.id !== 'ple-file' || !plEdit) return; const f = e.target.files[0]; if (!f) return;
  try { const blob = await squareJpeg(f); let url;
    try { url = await Cloud.img('pl-' + plEdit.kind + '-' + String(plEdit.id).replace(/[^A-Za-z0-9_.-]/g, '_'), blob); }
    catch { url = await new Promise((r) => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(blob); }); toast('saved on this device only — the server store is not reachable'); }
    plEdit.cover = url; $('#ple-cov').innerHTML = `<img alt="" src="${esc(url)}">`;
  } catch { toast('could not read that image'); }
});
document.addEventListener('click', async (e) => {
  if (e.target.closest('[data-pledit]')) { e.preventDefault(); const c = window.__plCtx; if (c) openPlEditor(c); return; }
  const d = $('#pl-edit'); if (!d || !d.open) return;
  const pc = e.target.closest('[data-plecov]'); if (pc) { plEdit.cover = pc.dataset.plecov; $('#ple-cov').innerHTML = plEdit.cover ? `<img alt="" src="${esc(plEdit.cover)}">` : plCollage(plEdit.covers); return; }
  if (e.target.id === 'ple-cancel' || e.target === d) return d.close();
  const del = e.target.closest('#ple-del'); if (del) {
    if (!del.dataset.sure) { del.dataset.sure = 1; del.innerHTML = 'Click again to delete for good'; return; }
    try { if (plEdit.kind === 'nd') await nd('deletePlaylist', { id: plEdit.id }); else await api('/api/v1/auth/playlists/' + plEdit.id, { method: 'DELETE' }); delete plMeta[plKey(plEdit.kind, plEdit.id)]; savePlMeta(); myPls = null; d.close(); toast('playlist deleted'); go(plEdit.kind === 'nd' ? '#/mlib?tab=playlists' : '#/playlists'); renderSide(); }
    catch { toast('could not delete it'); }
  }
});
document.addEventListener('submit', async (e) => {
  if (e.target.id !== 'ple-form' || !plEdit) return; e.preventDefault();
  const f = e.target, name = f.name.value.trim(), desc = f.desc.value.trim(), k = plKey(plEdit.kind, plEdit.id);
  try {
    if (plEdit.kind === 'nd') await nd('updatePlaylist', { playlistId: plEdit.id, name, comment: desc });
    else await api('/api/v1/auth/playlists/' + plEdit.id, { method: 'PATCH', json: { title: name, description: desc, privacy: f.privacy.value } });
  } catch { toast('name and description could not be saved on the server — kept here'); }
  plMeta[k] = { ...(plMeta[k] || {}), cover: plEdit.cover || '', desc, at: Date.now() }; savePlMeta(); myPls = null;
  $('#pl-edit').close(); toast('playlist updated'); route(); renderSide();
});

/* ===================== music playlist page: edit, reorder, remove, select, sort ===================== */
const SORTS = [['custom', 'Custom order'], ['title', 'Title'], ['artist', 'Artist'], ['album', 'Album'], ['dur', 'Duration'], ['added', 'Recently added']];
function sortSongs(songs, by) {
  const l = songs.slice(), s = (f) => (a, b) => String(f(a) || '').localeCompare(String(f(b) || ''), undefined, { numeric: true, sensitivity: 'base' });
  if (by === 'title') l.sort(s((x) => x.title)); else if (by === 'artist') l.sort(s((x) => x.author + ' ' + x.album)); else if (by === 'album') l.sort(s((x) => x.album + ' ' + String(x.track).padStart(3, '0')));
  else if (by === 'dur') l.sort((a, b) => a.lengthSeconds - b.lengthSeconds); else if (by === 'added') l.reverse();
  return l;
}
views.ndpl = async (p) => {
  const id = p.get('id'), by = p.get('sort') || 'custom';
  const pl = (await nd('getPlaylist', { id })).playlist, all = (pl.entry || []).map(fromSong);
  all.forEach((v, i) => { v.plIndex = i; });
  const songs = sortSongs(all, by), k = ctxOf(songs), covers = all.map((s) => ndCover(s.coverArt, 300));
  const desc = plDesc('nd', id, pl.comment || '');
  window.__plCtx = { kind: 'nd', id, name: pl.name, desc, covers };
  const cov = plCover('nd', id) || covers[0]; if (cov) ambLater(cov);
  const chips = `<div class="chips" style="margin-top:14px"><button class="pill on" type="button" data-cplay="${k}">▶ Play</button><button class="pill" type="button" data-cshuf="${k}">⤮ Shuffle</button><button class="pill" type="button" data-cq="${k}">${IC.queue} Queue</button><button class="pill" type="button" data-pledit>${IC.edit} Edit</button><button class="pill" type="button" id="ssel">${IC.select} Select</button></div>`;
  const rows = songs.map((v, i) => songRow(v, i, { rm: true, drag: by === 'custom' })).join('');
  return plHead({ kind: 'nd', id, name: pl.name, desc, covers, sub: `${all.length} songs · ${fmtDur(pl.duration || all.reduce((a, s) => a + s.lengthSeconds, 0))}${pl.owner ? ' · ' + esc(pl.owner) : ''}`, chips }) +
    songBulkBar(true) + (songs.length ? fbar('songs', `<div class="songs" data-ctx="${k}" data-from="${esc(pl.name)}" data-ndpl="${esc(id)}">${rows}</div>`, 'search this playlist…') : empty('Empty playlist. Add songs with the bookmark button on any song.'));
};
const songBulkBar = (inPl) => `<div class="bulkbar" id="sbulk" hidden><span class="bn mono small">0 selected</span><button class="pill xs" type="button" data-sbulk="play">▶ Play</button><button class="pill xs" type="button" data-sbulk="queue">${IC.queue} Add to queue</button><button class="pill xs" type="button" data-sbulk="save">${IC.save} Add to playlist</button><button class="pill xs" type="button" data-sbulk="like">${IC.heart} Like</button>${inPl ? `<button class="pill xs warn" type="button" data-sbulk="remove">${IC.x} Remove</button>` : ''}<button class="pill xs" type="button" data-sbulk="all">Select all</button><button class="pill xs" type="button" data-sbulk="done">Done</button></div>`;
const selSongs = () => { const box = $('.songs.selecting'); if (!box) return []; const list = songCtx.get(box.dataset.ctx) || []; return $$('.song.sel', box).map((r) => list[+r.dataset.i]).filter(Boolean); };
const updSBulk = () => { const b = $('#sbulk'); if (b) b.querySelector('.bn').textContent = selSongs().length + ' selected'; };
async function ndPlSetOrder(id, songs) { await nd('createPlaylist', { playlistId: id, songId: songs.map((s) => s.ndId) }); }
async function ndPlRemove(id, idxs) { await nd('updatePlaylist', { playlistId: id, songIndexToRemove: [...idxs].sort((a, b) => b - a) }); }
document.addEventListener('click', async (e) => {
  const t = e.target; if (!view.contains(t)) return;
  if (t.closest('#ssel')) { const box = $('.songs'); if (!box) return; const on = box.classList.toggle('selecting'); $('#sbulk').hidden = !on; $$('.song.sel', box).forEach((r) => r.classList.remove('sel')); updSBulk(); return; }
  const sel = t.closest('.songs.selecting .song'); if (sel && !t.closest('a')) { e.preventDefault(); e.stopImmediatePropagation(); sel.classList.toggle('sel'); updSBulk(); return; }
  const sb = t.closest('[data-sbulk]'); if (sb) {
    const a = sb.dataset.sbulk, l = selSongs(), box = $('.songs.selecting');
    if (a === 'done') { box && box.classList.remove('selecting'); $('#sbulk').hidden = true; return; }
    if (!l.length) return toast('select some songs first');
    if (a === 'play') playList(l, 0); if (a === 'queue') askQueue(l);
    if (a === 'like') { for (const s of l) if (!isLiked(s)) await setLiked(s, true).catch(() => {}); toast('liked ' + l.length + ' songs'); }
    if (a === 'save') ndOpenSave(l, sb);
    if (a === 'remove') { const id = box && box.dataset.ndpl; if (!id) return; try { await ndPlRemove(id, l.map((s) => s.plIndex)); toast('removed ' + l.length); route(); } catch { toast('could not remove'); } }
    return;
  }
  const rm = t.closest('[data-ndrm]'); if (rm) { e.stopPropagation(); const box = rm.closest('[data-ndpl]'), v = vstore.get(rm.closest('[data-id]').dataset.id); try { await ndPlRemove(box.dataset.ndpl, [v.plIndex]); rm.closest('.song').remove(); toast('removed from playlist'); } catch { toast('could not remove'); } return; }
  if (t.closest('#pl-keeporder')) { const box = $('[data-ndpl]'); try { await ndPlSetOrder(box.dataset.ndpl, songCtx.get(box.dataset.ctx)); toast('order saved'); go('#/ndpl?id=' + box.dataset.ndpl); } catch { toast('could not save the order'); } }
}, true);
view.addEventListener('change', (e) => { if (e.target.id !== 'pl-sort') return; const n = hashParams(); n.set('sort', e.target.value); go('#/' + curRoute() + '?' + n); });
/* drag to reorder (custom order only) */
let dragRow = null;
view.addEventListener('dragstart', (e) => { const r = e.target.closest('.song[draggable]'); if (!r) return; dragRow = r; r.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; });
view.addEventListener('dragover', (e) => { const r = e.target.closest('.song[draggable]'); if (!dragRow || !r || r === dragRow) return; e.preventDefault(); const b = r.getBoundingClientRect(); r.parentNode.insertBefore(dragRow, e.clientY < b.top + b.height / 2 ? r : r.nextSibling); });
view.addEventListener('dragend', async () => {
  if (!dragRow) return; const box = dragRow.closest('[data-ndpl]'); dragRow.classList.remove('dragging'); dragRow = null; if (!box) return;
  const list = songCtx.get(box.dataset.ctx) || [], order = $$('.song', box).map((r) => list[+r.dataset.i]).filter(Boolean);
  try { await ndPlSetOrder(box.dataset.ndpl, order); toast('order saved'); } catch { toast('could not save the order'); route(); }
});


/* page memory: pages you've seen open instantly from their last copy, then refresh quietly */
const SWR_ROUTES = new Set(['music', 'mexplore', 'mlib', 'radio', 'stats', 'feed', 'subscriptions', 'playlists', 'library', 'profile']);
const swrMem = new Map();
document.addEventListener('click', (e) => {
  const m = e.target.closest('#home-refresh'), v = e.target.closest('#feed-refresh'); if (!m && !v) return;
  if (m) { LS.set('recNonce', LS.get('recNonce', 0) + 1); window.__rec = null; swrMem.delete('#/music'); LS.del('swr#/music'); }
  else { LS.set('vNonce', LS.get('vNonce', 0) + 1); swrMem.delete('#/feed'); LS.del('swr#/feed'); }
  toast('Fresh picks'); route();
});
const swrGet = (k) => swrMem.get(k) || (k === '#/music' || k === '#/feed' ? LS.get('swr' + k, null) : null);
const swrSet = (k, h) => { swrMem.set(k, h); if (swrMem.size > 30) swrMem.delete(swrMem.keys().next().value); if ((k === '#/music' || k === '#/feed') && h.length < 400000) LS.set('swr' + k, h); };
/* quietly bring every album cover onto this device once (kept by the service worker), so the library feels local */
async function warmCovers() {
  if (!navigator.serviceWorker || !navigator.serviceWorker.controller || Date.now() - LS.get('coverWarmAt', 0) < 3 * 864e5) return;
  LS.set('coverWarmAt', Date.now());
  const types = ['newest', 'frequent', 'recent', 'alphabeticalByName'], seen = new Set(), urls = [];
  for (const t of types) (await albumList(t, t === 'alphabeticalByName' ? 500 : 60)).forEach((a) => { const u = ndCover(a.coverArt || a.id); if (!seen.has(u)) { seen.add(u); urls.push(u); } });
  let i = 0; const worker = async () => { while (i < urls.length) { const u = urls[i++]; if (P().playing) await new Promise((r) => setTimeout(r, 500)); await fetch(u, { priority: 'low' }).then((r) => r.blob()).catch(() => {}); } };
  await Promise.all([worker(), worker()]);
}
setTimeout(() => { if (mode === 'music') warmCovers().catch(() => {}); else document.addEventListener('click', function once() { if (mode === 'music') { document.removeEventListener('click', once); setTimeout(() => warmCovers().catch(() => {}), 8000); } }); }, 12000);

/* ===================== autoplay queue: play one song, the queue fills with songs that belong after it ===================== */
const NOT_A_SONG = /\b(slowed|reverb|8d|lo-?fi|nightcore|sped up|speed up|bass boosted|jukebox|nonstop|non-stop|mashup|full album|all songs|top \d+|best of|status|whatsapp|ringtone|karaoke|instrumental|cover by|reaction|dance cover|tutorial|lesson|live stream|episode|serial|drama|trailer|teaser)\b/i;
let autoForKey = null;
async function autoQueue(seed, { append = false } = {}) {
  if (!seed || !seed.title) return;
  const key = songKey(seed); autoForKey = key;
  const seedArtist = firstArtist(seed.author);
  // 1. YouTube's own "related" for this song's video — the same signal YouTube Music's radio uses
  const ytP = (async () => {
    let y = seed.nd ? await findYouTubeFor(seed).catch(() => null) : seed;
    if (!y) return [];
    if (!y.recommendedVideos) y = await full(y.videoId).catch(() => null);
    const rel = ((y && y.recommendedVideos) || []).filter((r) => !isShort(r) && looksLikeMusic(r) && (r.lengthSeconds || 200) >= 90 && (r.lengthSeconds || 200) <= 600 && !NOT_A_SONG.test(r.title || ''));
    const more = rel[0] ? await full(rel[0].videoId).then((x) => ((x && x.recommendedVideos) || []).filter((r) => !isShort(r) && looksLikeMusic(r) && !NOT_A_SONG.test(r.title || ''))).catch(() => []) : [];
    return interleave([rel, more]);
  })();
  // 2. last.fm "similar tracks" through Octo — great for staying in the same lane
  const base = seed.nd ? seed : await findLibraryFor(seed).catch(() => null);
  const simP = base ? similar(base.ndId, 40, 9000) : Promise.resolve([]);
  // 3. a couple of the artist's own top songs
  const topP = nd('getTopSongs', { artist: (seed.author || '').split(/,|&| x /)[0].trim(), count: 8 }).then((j) => ndList(j, 'topSongs', 'song').map(fromSong)).catch(() => []);
  const [yt, sim, top] = await Promise.all([ytP, simP, topP]);
  if (autoForKey !== key) return;
  let list = interleave([yt.slice(0, 30), sim.filter((s) => !s.external || true).slice(0, 30), top.slice(0, 4)]).filter((x) => songKey(x) !== key);
  // keep it varied: no more than two songs by the seed's artist and two by anyone else in the first twenty
  const per = new Map(); list = list.filter((x, i) => { const a = firstArtist(x.author || ''); const n = (per.get(a) || 0) + 1; per.set(a, n); return i > 20 || n <= (a === seedArtist ? 2 : 2); });
  list = musicPipeline(list, { keepFirst: false, rank: false, limit: 40 });
  if (!list.length || autoForKey !== key) return;
  const keep = Q.list().filter((x) => !x.auto), have = new Set([...keep, ...played.list().slice(-30)].map(songKey)), ids = new Set([seed.videoId, ...keep.map((x) => x.videoId)]), add = list.filter((x) => !have.has(songKey(x)) && !ids.has(x.videoId)).map((x) => ({ ...mini_(x), auto: 1, src: 'Autoplay' }));
  Q.save(append ? [...Q.list(), ...add.filter((a) => !Q.list().some((q) => songKey(q) === songKey(a)))] : [...keep, ...add]);
}

/* ===================== the context menu: anchored where you clicked, real icons, grouped ===================== */
let lastPtr = { x: innerWidth / 2, y: innerHeight / 2 };
document.addEventListener('pointerdown', (e) => { lastPtr = { x: e.clientX, y: e.clientY }; }, true);
const MI = {
  next: ic('<path d="M5 5v14l9-7z"/><path d="M17 6v12M21 6v12"/>'), queue: IC.queue, save: IC.save, like: SVG.like, liked: SVG.liked, radio: IC.radio,
  album: IC.album, artist: IC.channel, info: ic('<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5h.01"/>'), share: IC.share, flac: ic('<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>'),
  hide: ic('<path d="M3 3l18 18"/><path d="M10.6 6.1A9.8 9.8 0 0 1 12 6c5 0 8.5 4.2 9.5 6-.4.8-1.3 2-2.6 3.2M6.4 6.4C4.3 7.8 2.9 9.9 2.5 12c1 1.8 4.5 6 9.5 6 1.6 0 3-.4 4.3-1"/>'),
  later: IC.later, channel: IC.channel, mix: IC.mix, x: IC.x,
};
function openSheet(v, el) {
  if (!v) return; sheetCtx = { v, el };
  const yt = !v.nd, mob = matchMedia('(max-width: 760px)').matches;
  const groups = [
    [['next', 'Play next', 'next'], ['queue', 'Add to queue', 'queue']],
    [[isLiked(v) ? 'liked' : 'like', isLiked(v) ? 'Remove from Liked songs' : 'Add to Liked songs', 'love'], ['save', 'Add to playlist…', 'save'], ...(v.nd || P().isMusic(v) ? [['later', isSaved(v) ? 'Remove from Saves' : 'Save for later', 'savelater']] : []), ...(yt && token && !P().isMusic(v) ? [['later', 'Watch later', 'wl']] : [])],
    [['radio', 'Start radio', 'radio'], ...((v.nd && v.albumId) || mode === 'music' || P().isMusic(v) ? [['album', 'Go to album', 'album']] : []), ...(v.nd ? [['artist', 'Go to artist', 'artist']] : [['channel', 'Go to channel', 'channel']])],
    [['info', v.nd || P().isMusic(v) ? 'Song details' : 'Video details', 'info'], ['share', 'Share…', 'share'], ...(v.nd && v.external ? [['flac', 'Download in FLAC', 'flac']] : []), ...(v.nd || P().isMusic(v) ? [['hide', 'Don’t play this song', 'hide']] : []), ...(el && el.closest('#hist-grid') ? [['x', 'Remove from history', 'hrm']] : [])],
  ];
  const card = $('.sheet-card', sheet);
  card.innerHTML = `${mob ? '<div class="sheet-grab"></div>' : ''}<div class="sheet-head"><img alt="" src="${esc(thumbOf(v, 'small'))}" class="${v.nd ? 'sq' : ''}"><div><div class="t">${esc(v.title || '')}</div><div class="small sub">${esc(v.author || '')}</div></div></div>` +
    groups.map((g) => `<div class="mgrp">${g.map(([i, n, a]) => `<button type="button" data-sa="${a}"><span class="ic">${MI[i] || ''}</span>${esc(n)}</button>`).join('')}</div>`).join('');
  sheet.classList.toggle('as-menu', !mob); sheet.hidden = false;
  if (!mob) { const r = card.getBoundingClientRect(), x = Math.min(lastPtr.x, innerWidth - r.width - 12), y = lastPtr.y + r.height > innerHeight - 12 ? Math.max(12, lastPtr.y - r.height) : lastPtr.y; card.style.left = Math.max(12, x) + 'px'; card.style.top = y + 'px'; }
  else { card.style.left = ''; card.style.top = ''; }
}
sheet.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-sa]'); if (!b) return; const { v } = sheetCtx || {}; if (!v) return;
  if (b.dataset.sa === 'info') { closeSheet(); return openDetails(v); }
  if (b.dataset.sa === 'savelater') { closeSheet(); return toggleSave(v); }
  if (b.dataset.sa === 'hide') { closeSheet(); const h = LS.get('hiddenSongs', []); h.push(songKey(v)); LS.set('hiddenSongs', [...new Set(h)].slice(-2000)); Q.save(Q.list().filter((x) => songKey(x) !== songKey(v))); tasteC = null; return toast('won’t be played in radio, mixes or autoplay'); }
}, true);
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !sheet.hidden) closeSheet(); });

/* ===================== song details ===================== */
async function openDetails(v) {
  let d = $('#det'); if (!d) { d = document.createElement('dialog'); d.id = 'det'; d.className = 'pl-edit det'; document.body.appendChild(d); d.addEventListener('click', (e) => { if (e.target === d || e.target.closest('[data-detclose]')) d.close(); }); }
  d.innerHTML = '<div class="det-body"><div class="small sub">loading…</div></div>'; d.showModal();
  const rows = [], add = (k, val) => { if (val !== undefined && val !== null && val !== '' && val !== 0) rows.push([k, val]); };
  let head = { title: v.title, sub: v.author, img: thumbOf(v, 'hqdefault'), sq: !!v.nd };
  if (v.nd) {
    const s = await nd('getSong', { id: v.ndId || String(v.videoId).slice(3) }).then((j) => j.song).catch(() => null);
    if (s) {
      const roles = {}; (s.contributors || []).forEach((c) => { const r = (c.role || '').replace(/^\w/, (x) => x.toUpperCase()) + (c.subRole ? ' (' + c.subRole + ')' : ''); (roles[r] = roles[r] || []).push(c.artist && c.artist.name); });
      add('Artists', (s.artists || []).map((a) => a.name).join(', ') || s.artist); add('Album', s.album); add('Album artist', s.albumArtists && s.albumArtists.map((a) => a.name).join(', ') !== s.artist ? s.albumArtists.map((a) => a.name).join(', ') : '');
      Object.entries(roles).forEach(([r, n]) => { if (!/^(Artist|Albumartist)$/i.test(r)) add(r, n.filter(Boolean).join(', ')); });
      add('Year', s.year); add('Genre', (s.genres || []).map((g) => g.name).join(', ') || s.genre); add('Track', s.track ? s.track + (s.discNumber > 1 ? ' · disc ' + s.discNumber : '') : '');
      add('Length', fmtDur(s.duration)); add('BPM', s.bpm); add('Format', [s.suffix && s.suffix.toUpperCase(), s.bitDepth && s.bitDepth + '-bit', s.samplingRate && s.samplingRate / 1000 + ' kHz', s.channelCount === 1 ? 'mono' : s.channelCount === 2 ? 'stereo' : '', s.bitRate && s.bitRate + ' kbps'].filter(Boolean).join(' · '));
      add('File size', s.size ? (s.size / 1048576).toFixed(1) + ' MB' : ''); add('Source', s.isExternal ? 'Streamed by Octo (not downloaded yet)' : 'Your library'); add('Plays', s.playCount); add('Last played', s.played ? new Date(s.played).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '');
      add('Added', s.created ? new Date(s.created).toLocaleDateString('en-IN', { dateStyle: 'medium' }) : ''); add('Loudness', s.replayGain && s.replayGain.trackGain != null ? (s.replayGain.trackGain > 0 ? '+' : '') + s.replayGain.trackGain.toFixed(1) + ' dB ReplayGain' : '');
      add('Label', s.recordLabels && s.recordLabels.map((l) => l.name).join(', ')); add('Comment', s.comment); add('File', s.path ? s.path.split('/').pop() : '');
      head = { title: s.title, sub: s.displayArtist || s.artist, img: ndCover(s.coverArt || s.id, 600), sq: true };
    }
  } else {
    const f = (await full(v.videoId)) || v;
    add('Channel', f.author); add('Published', fullDate(f) || f.publishedText); add('Length', fmtDur(f.lengthSeconds)); add('Views', f.viewCount ? fmtNum(f.viewCount) : ''); add('Likes', f.likeCount ? fmtNum(f.likeCount) : ''); add('Category', f.genre);
    add('Captions', (f.captions || []).length ? f.captions.map((c) => c.label).slice(0, 4).join(', ') + (f.captions.length > 4 ? '…' : '') : ''); add('Keywords', (f.keywords || []).slice(0, 8).join(', '));
    const lib = P().isMusic(f) ? await findLibraryFor(f).catch(() => null) : null; add('In your library', lib ? lib.title + ' · ' + (lib.qualityText || '') : '');
  }
  d.innerHTML = `<div class="det-body"><div class="det-head"><img alt="" class="${head.sq ? 'sq' : ''}" src="${esc(head.img)}"><div><div class="mono small sub">${v.nd || P().isMusic(v) ? 'song details' : 'video details'}</div><h2>${esc(head.title || '')}</h2><div class="sub">${esc(head.sub || '')}</div></div><button type="button" class="icon-btn" data-detclose aria-label="Close">${IC.x}</button></div>
    <dl class="det-grid">${rows.map(([k, val]) => `<dt>${esc(k)}</dt><dd>${esc(String(val))}</dd>`).join('')}</dl></div>`;
}

/* ===================== music search: top result, songs, artists, albums (library and Octo only) ===================== */
async function musicSearchView(q, qs) {
  const tab = hashParams().get('tab') || '';
  const sr = await Promise.race([nd('search3', { query: q, songCount: 30, albumCount: 18, artistCount: 12 }).then((j) => j.searchResult3 || {}).catch(() => ({})), new Promise((r) => setTimeout(() => r(null), 7000))]) || {};
  const songs = uniqSongs((sr.song || []).map(fromSong)), albums = sr.album || [], artists = (sr.artist || []).filter((a) => a.name);
  const nq = normT(q), exact = artists.find((a) => normT(a.name) === nq);
  const tabs = [['', 'All'], ['songs', 'Songs'], ['albums', 'Albums'], ['artists', 'Artists'], ['videos', 'Videos']].map(([k, n]) => `<a class="ms-tab ${k === tab ? 'on' : ''}" href="#/search?${new URLSearchParams({ q, ...(k ? { tab: k } : {}) })}">${n}</a>`).join('');
  let h = `<div class="ms-head"><h1>${esc(q)}</h1><nav class="ms-tabs">${tabs}</nav></div>`;
  const kS = ctxOf(songs);
  const songRows = (l, n) => `<div class="songs ms-songs" data-ctx="${kS}" data-solo="1" data-from="Search">${l.slice(0, n).map((v, i) => songRow(v, i, { album: true })).join('')}</div>`;
  if (tab === 'videos') {
    h += `<div id="ms-yt"><div class="skel" style="height:260px"></div></div>`;
    setTimeout(async () => { const res = await api('/api/v1/search?' + qs, { auth: false }).catch(() => []); const el = $('#ms-yt'); if (!el) return; const vids = res.filter((r) => r.type === 'video' && !isShort(r) && !NOT_A_SONG.test(r.title || ''));
      el.innerHTML = vids.length ? `<div class="grid" data-mplay="1" id="sgrid">${vids.map((v) => card(v, { prompt: false })).join('')}</div><div class="sentinel mono small sub" data-qs="${esc(qs.toString())}" data-music="1">loading more…</div>` : empty('No music videos found.'); setupInfinite(); }, 0);
    return h;
  }
  if (!songs.length && !albums.length && !artists.length) return h + empty('Nothing in your library or Octo for “' + esc(q) + '”. Try the Videos tab.');
  if (tab === 'songs') return h + songRows(songs, 30);
  if (tab === 'albums') return h + albumGrid(albums);
  if (tab === 'artists') return h + `<div class="grid six">${artists.map(artistCard).join('')}</div>`;
  const top = exact ? { kind: 'Artist', title: exact.name, href: '#/artist?id=' + exact.id, img: ndCover(exact.coverArt || 'ar-' + exact.id, 300), round: true, sub: exact.albumCount ? exact.albumCount + ' albums' : '' }
    : songs[0] ? { kind: 'Song', title: songs[0].title, sub: songs[0].author, img: thumbOf(songs[0], 'hqdefault'), song: songs[0] } : albums[0] ? { kind: 'Album', title: albums[0].name, sub: albums[0].artist, href: '#/album?id=' + albums[0].id, img: ndCover(albums[0].coverArt || albums[0].id, 300) } : null;
  h += `<div class="ms-top">${top ? `<section class="ms-best"><h2>Top result</h2><div class="best-card" ${top.href ? `data-href="${esc(top.href)}"` : `data-ctx="${kS}"`}>
      <img alt="" class="${top.round ? 'round' : ''}" src="${esc(top.img)}"><div class="best-t">${esc(top.title)}</div><div class="best-m"><span class="kind">${top.kind}</span>${esc(top.sub || '')}</div>
      <button type="button" class="best-play" ${top.song ? `data-cplay="${kS}"` : top.kind === 'Artist' ? `data-arradio="${esc(exact.id)}" data-name="${esc(exact.name)}"` : `data-alplay="${esc(albums[0].id)}"`} aria-label="Play">${SVG.play}</button></div></section>` : ''}
    ${songs.length ? `<section class="ms-songsec"><div class="ms-h"><h2>Songs</h2>${songs.length > 5 ? `<a class="ms-more" href="#/search?${new URLSearchParams({ q, tab: 'songs' })}">See all</a>` : ''}</div>${songRows(songs, 5)}</section>` : ''}</div>`;
  if (artists.length) h += `<section class="ms-row"><div class="ms-h"><h2>Artists</h2></div><div class="hrow">${artists.slice(0, 12).map(artistCard).join('')}</div></section>`;
  if (albums.length) h += `<section class="ms-row"><div class="ms-h"><h2>Albums</h2>${albums.length > 6 ? `<a class="ms-more" href="#/search?${new URLSearchParams({ q, tab: 'albums' })}">See all</a>` : ''}</div><div class="hrow">${albums.slice(0, 12).map(albumCard).join('')}</div></section>`;
  return h;
}
view.addEventListener('click', (e) => { const b = e.target.closest('.best-card[data-ctx]'); if (!b || e.target.closest('button,a')) return; const l = songCtx.get(b.dataset.ctx) || []; if (l[0]) playMusic(l[0], { from: 'Search' }); });


/* ===================== playlist covers: the first four album covers inside, made automatically ===================== */
const plCov = LS.get('plCov', {});
async function fillPlCovers(root = document) {
  const cards = $$('[data-plcov]', root); if (!cards.length) return;
  await pool(cards, async (c) => {
    const id = c.dataset.plcov, n = +c.dataset.n || 0; if (plCover('nd', id)) return;
    let e = plCov[id];
    if (!e || e.n !== n) { const pl = await nd('getPlaylist', { id }).then((j) => j.playlist).catch(() => null); if (!pl) return; const seen = new Set(), cs = []; for (const s of pl.entry || []) { const k = s.albumId || s.coverArt; if (k && !seen.has(k)) { seen.add(k); cs.push(s.coverArt || s.id); } if (cs.length >= 4) break; } e = plCov[id] = { n, c: cs }; LS.set('plCov', plCov); }
    const th = c.querySelector('.thumb'); if (!th || !e.c.length) return; const dur = th.querySelector('.dur');
    const tb = th.querySelector('.tbtns'); th.innerHTML = plCollage(e.c.map((x) => ndCover(x, 300))) + (dur ? dur.outerHTML : '') + (tb ? tb.outerHTML : '');
  }, 4);
}

/* ===================== artist page ===================== */
const relKind = (a) => (a.songCount && a.songCount <= 3 ? 'Single' : a.songCount && a.songCount <= 6 ? 'EP' : 'Album');
const relCardA = (a) => albumCard({ ...a, year: [relKind(a), a.year].filter(Boolean).join(' · ') });
function artistPlays(name) {
  const fa = firstArtist(name), m = new Map();
  LS.get('plays', []).filter((p) => !p.v && firstArtist(p.a) === fa).forEach((p) => { const k = normT(p.t); const e = m.get(k) || { n: 0, p }; e.n++; e.p = p; m.set(k, e); });
  return [...m.values()].sort((a, b) => b.n - a.n).map(({ n, p }) => ({ videoId: p.id, nd: String(p.id).startsWith('nd:'), ndId: String(p.id).startsWith('nd:') ? String(p.id).slice(3) : undefined, coverArt: String(p.id).startsWith('nd:') ? String(p.id).slice(3) : undefined, title: p.t, author: p.a, lengthSeconds: p.d, plays: n }));
}
views.artist = async (p) => {
  const id = p.get('id'), tab = p.get('tab') || '';
  const infoP = nd('getArtistInfo2', { id, count: 20 }).then((j) => j.artistInfo2 || {}).catch(() => ({}));
  const ar = (await nd('getArtist', { id })).artist;
  const all = (ar.album || []).slice().sort((a, b) => (b.year || 0) - (a.year || 0) || String(b.created || '').localeCompare(String(a.created || '')));
  const albums = all.filter((a) => relKind(a) === 'Album'), singles = all.filter((a) => relKind(a) !== 'Album');
  let top = await Promise.race([nd('getTopSongs', { artist: ar.name, count: 20 }).then((j) => ndList(j, 'topSongs', 'song').map(fromSong)).catch(() => []), new Promise((r) => setTimeout(() => r([]), 3000))]);
  if (!top.length && all[0]) top = (await albumSongs(all[0].id).catch(() => [])).slice(0, 10);
  top = uniqSongs(top); const mine = artistPlays(ar.name).slice(0, 5), myN = mine.reduce((a, x) => a + x.plays, 0);
  const songsN = all.reduce((a, x) => a + (x.songCount || 0), 0), cov = ndCover(ar.coverArt || 'ar-' + id, 600); ambLater(cov);
  const kT = ctxOf(top), kM = ctxOf(mine), link = (t) => '#/artist?' + new URLSearchParams({ id, ...(t ? { tab: t } : {}) });
  const tabs = [['', 'Overview'], ['albums', 'Albums'], ['singles', 'Singles & EPs'], ['videos', 'Videos'], ['about', 'About']].map(([k, n]) => `<a class="ms-tab ${k === tab ? 'on' : ''}" href="${link(k)}">${n}</a>`).join('');
  let h = `<div class="hero ar-hero"><div class="hero-bg" style="background-image:url('${esc(cov)}')"></div>
    <div class="hero-in"><img class="hero-cover round" alt="" src="${esc(cov)}"><div class="hero-meta"><div class="eyebrow">Artist</div><h1>${esc(ar.name)}</h1>
      <div class="hero-sub">${[all.length + (all.length === 1 ? ' release' : ' releases'), songsN ? songsN + ' songs in your library' : '', myN ? `you’ve played them ${myN} time${myN > 1 ? 's' : ''}` : ''].filter(Boolean).join(' · ')}</div></div></div>
    <div class="act-row">${actBtn(`data-cplay="${kT}"`, SVG.play, 'Play', 'big')}${actBtn(`data-cshuf="${kT}"`, SVG.shuffle, 'Shuffle')}${actBtn(`data-arradio="${esc(id)}" data-name="${esc(ar.name)}"`, IC.radio, 'Artist radio')}${actBtn(`data-cq="${kT}"`, IC.queue, 'Add top songs to queue')}
      <div class="ar-find"><span>${IC.search}</span><input type="search" placeholder="Search in ${esc(ar.name)}" aria-label="Search in this artist" data-arfind></div></div></div>
    <nav class="ms-tabs ar-tabs">${tabs}</nav>`;
  const vids = () => setTimeout(async () => {
    const el = $('#ar-vids'); if (!el) return;
    const r = (await search(`${ar.name} official music video`).catch(() => [])).filter((v) => !isShort(v) && artistOk(v.author + ' ' + v.title, ar.name) && !NOT_A_SONG.test(v.title || ''));
    el.innerHTML = r.length ? (tab === 'videos' ? `<div class="grid" data-mplay="1">${r.map((v) => card(v, { prompt: false })).join('')}</div>` : `<section class="ms-row"><div class="ms-h"><h2>Music videos</h2><a class="ms-more" href="${link('videos')}">See all</a></div><div class="hrow wide" data-mplay="1">${r.slice(0, 10).map((v) => card(v, { prompt: false })).join('')}</div></section>`) : (tab === 'videos' ? empty('No music videos found.') : '');
  }, 0);
  const about = (full) => infoP.then((inf) => {
    const el = $('#ar-about'); if (!el) return; const bio = (inf.biography || '').replace(/<a [^>]*>.*?<\/a>/gi, '').replace(/<[^>]+>/g, '').trim(); const sim = (inf.similarArtist || []).filter((x) => x.id);
    const img = inf.largeImageUrl || inf.mediumImageUrl || cov;
    el.innerHTML = (bio || full ? `<section class="ar-about ${full ? 'full' : ''}" ${full ? '' : `data-href="${esc(link('about'))}"`}><div class="ar-about-img" style="background-image:url('${esc(img)}')"></div><div class="ar-about-tx"><h2>About</h2>${bio ? `<p>${esc(full ? bio : bio.slice(0, 420) + (bio.length > 420 ? '…' : ''))}</p>` : '<p class="sub">No biography yet.</p>'}
      <div class="ar-stats">${[[all.length, 'releases'], [songsN, 'songs here'], [myN, 'your plays']].filter((x) => x[0]).map(([n, l]) => `<div><b>${n}</b><span>${l}</span></div>`).join('')}</div>${inf.lastFmUrl && full ? `<a class="ms-more" href="${esc(inf.lastFmUrl)}" target="_blank" rel="noopener">More on last.fm ↗</a>` : ''}</div></section>` : '') +
      (sim.length ? `<section class="ms-row"><div class="ms-h"><h2>Fans also like</h2></div><div class="hrow">${sim.map(artistCard).join('')}</div></section>` : '');
  });
  if (tab === 'albums') { h += `<div class="ar-list">${albums.concat(all.filter((a) => a.isCompilation && relKind(a) === 'Album' && !albums.includes(a))).map((a) => `<div class="ar-rel" data-f="${esc(a.name)}"><button type="button" class="ar-rel-h" data-relopen="${esc(a.id)}"><img alt="" loading="lazy" src="${esc(ndCover(a.coverArt || a.id, 300))}"><div><div class="t">${esc(a.name)}</div><div class="m sub">${[a.year, a.songCount + ' songs', fmtDur(a.duration || 0)].filter(Boolean).join(' · ')}</div></div><span class="chev">${IC.chev}</span></button><div class="ar-rel-b"></div></div>`).join('') || empty('No full albums yet.')}</div>`; return h; }
  if (tab === 'singles') return h + (singles.length ? `<div class="grid six">${singles.map(relCardA).join('')}</div>` : empty('No singles or EPs yet.'));
  if (tab === 'videos') { vids(); return h + '<div id="ar-vids"><div class="skel" style="height:300px"></div></div>'; }
  if (tab === 'about') { about(true); return h + '<div id="ar-about"><div class="skel" style="height:300px"></div></div>'; }
  h += `<div class="ar-over"><section class="ar-pop"><div class="ms-h"><h2>Popular</h2>${top.length > 5 ? '<button type="button" class="ms-more" data-popmore>Show more</button>' : ''}</div><div class="songs tl popl" data-ctx="${kT}" data-from="${esc(ar.name)}">${top.slice(0, 10).map((v, i) => songRow(v, i, { numArt: true, album: true, hideArtist: firstArtist(v.author) === firstArtist(ar.name) })).join('')}</div></section>
    <aside class="ar-side">${all[0] ? `<section><div class="ms-h"><h2>Latest release</h2></div><div class="latest" data-href="#/album?id=${esc(all[0].id)}"><img alt="" src="${esc(ndCover(all[0].coverArt || all[0].id, 300))}"><div><div class="t">${esc(all[0].name)}</div><div class="m sub">${[relKind(all[0]), all[0].year, all[0].songCount + ' songs'].filter(Boolean).join(' · ')}</div></div></div></section>` : ''}
      ${mine.length ? `<section><div class="ms-h"><h2>Your most played</h2></div><div class="songs mine" data-ctx="${kM}" data-from="${esc(ar.name)}">${mine.map((v, i) => songRow(v, i, { album: false, hideArtist: true })).join('')}</div></section>` : ''}</aside></div>`;
  if (albums.length) h += `<section class="ms-row"><div class="ms-h"><h2>Albums</h2>${albums.length > 6 ? `<a class="ms-more" href="${link('albums')}">See all</a>` : ''}</div><div class="hrow">${albums.map(relCardA).join('')}</div></section>`;
  if (singles.length) h += `<section class="ms-row"><div class="ms-h"><h2>Singles & EPs</h2>${singles.length > 6 ? `<a class="ms-more" href="${link('singles')}">See all</a>` : ''}</div><div class="hrow">${singles.map(relCardA).join('')}</div></section>`;
  h += '<div id="ar-vids"></div><div id="ar-about"></div>'; vids(); about(false);
  return h;
};
view.addEventListener('click', async (e) => {
  const pm = e.target.closest('[data-popmore]'); if (pm) { pm.closest('.ar-pop').classList.toggle('open'); pm.textContent = pm.closest('.ar-pop').classList.contains('open') ? 'Show less' : 'Show more'; return; }
  const ro = e.target.closest('[data-relopen]'); if (ro) { const rel = ro.closest('.ar-rel'), b = rel.querySelector('.ar-rel-b'); const open = rel.classList.toggle('open');
    if (open && !b.innerHTML) { b.innerHTML = '<div class="small sub" style="padding:10px 12px">loading…</div>'; const s = albumUnique(await albumSongs(ro.dataset.relopen).catch(() => [])), k = ctxOf(s); b.innerHTML = `<div class="songs tl" data-ctx="${k}" data-from="${esc(ro.querySelector('.t').textContent)}">${s.map((v, i) => songRow(v, i, { num: true, album: false, hideArtist: true })).join('')}</div>`; } }
});
view.addEventListener('input', (e) => {
  if (!e.target.matches('[data-arfind]')) return; const q = e.target.value.trim().toLowerCase();
  $$('.song, .card, .ar-rel, .chan', view).forEach((el) => { if (el.closest('.hero')) return; const t = (el.dataset.f || el.textContent || '').toLowerCase(); el.style.display = !q || t.includes(q) ? '' : 'none'; });
  const pop = $('.ar-pop'); if (pop && q) pop.classList.add('open');
});

/* ===================== small shared pieces ===================== */
const actBtn = (attrs, icon, label, cls = '') => `<button type="button" class="act ${cls}" ${attrs} title="${label}" aria-label="${label}">${icon}</button>`;
const songTile = (v, k, i) => `<div class="card stile" data-tplay="${k}" data-i="${i}" data-id="${esc(v.videoId)}" data-thumb="${esc(thumbOf(v))}"><div class="thumb sq"><img loading="lazy" decoding="async" alt="" src="${esc(thumbOf(v))}"><div class="tbtns"><button type="button" aria-label="More" title="More" data-tmore="${k}" data-i="${i}">⋯</button><button type="button" aria-label="Play" data-tplay="${k}" data-i="${i}">▶</button></div></div><div class="info"><div class="txt"><div class="t">${esc(v.title)}</div><div class="m"><span>${esc(v.author || '')}</span></div></div></div></div>`;
const tileRow = (list, from) => { const k = ctxOf(list); songCtxFrom.set(k, from); return `<div class="hrow">${list.map((v, i) => songTile(v, k, i)).join('')}</div>`; };
const songCtxFrom = new Map();
view.addEventListener('click', (e) => { const t = e.target.closest('[data-tplay]'); if (!t || e.target.closest('a') || t.closest('.tbtns') && !e.target.closest('button')) return; e.stopPropagation(); const l = songCtx.get(t.dataset.tplay) || []; playList(l, +t.dataset.i, songCtxFrom.get(t.dataset.tplay) || ''); }, true);

/* ===================== Saves: “listen to this later”, kept apart from your likes ===================== */
let lastSaveAt = 0; const saves = () => LS.get('saves', []);
const isSaved = (v) => saves().some((x) => songKey(x) === songKey(v));
function toggleSave(v) { if (!v) return; let l = saves(); const on = !isSaved(v); l = on ? [{ ...mini_(v), savedAt: Date.now() }, ...l] : l.filter((x) => songKey(x) !== songKey(v)); LS.set('saves', l.slice(0, 1000)); lastSaveAt = Date.now(); Cloud.set('saves', l.slice(0, 1000)); toast(on ? 'saved for later · Library → Saves' : 'removed from Saves'); return on; }
const syncSaves = () => { if (Date.now() - lastSaveAt < 8000) return; return Cloud.get('saves').then((r) => { if (Array.isArray(r) && Date.now() - lastSaveAt >= 8000) LS.set('saves', r); }).catch(() => {}); };
syncSaves(); document.addEventListener('visibilitychange', () => { if (!document.hidden) syncSaves(); }); setInterval(syncSaves, 90e3);
/* a visible remove button on every saved song */
new MutationObserver(() => { const l = document.querySelector('.songs[data-from="Saved for later"]:not([data-sx])'); if (!l) return; l.dataset.sx = 1;
  [...l.children].forEach((r, i) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'sv-x'; b.dataset.unsave = i; b.title = 'Remove from Saved for later'; b.setAttribute('aria-label', 'Remove from Saved for later'); b.textContent = '✕'; r.appendChild(b); }); }).observe($('#view'), { childList: true, subtree: true });
document.addEventListener('click', (e) => { const b = e.target.closest('[data-unsave]'); if (!b) return; e.preventDefault(); e.stopPropagation(); const v = saves()[+b.dataset.unsave]; if (!v) return; const par = b.parentElement.parentElement; toggleSave(v); b.parentElement.remove(); par.querySelectorAll('[data-unsave]').forEach((x, i) => { x.dataset.unsave = i; }); }, true);

/* ===================== customisable home ===================== */
const HOME_DEF = [['mixes', 'Made for you', 1], ['recent', 'Jump back in', 0], ['picked', 'Picked for you', 1], ['because', 'Because you keep playing', 1], ['morelike', 'More like your plays', 1], ['discover', 'Discover something new', 1], ['recalbums', 'Albums for you', 1], ['newrel', 'New from your artists', 1], ['repeat', 'On repeat', 0], ['liked', 'Liked songs', 0], ['saves', 'Saved for later', 0], ['added', 'Recently added', 0], ['playlists', 'Your playlists', 0]];
function homeLayout() {
  const saved = LS.get('homeRows', null), rows = Array.isArray(saved) ? saved.filter((r) => r && r.id) : [];
  HOME_DEF.forEach(([id]) => { if (!rows.some((r) => r.id === id)) { const bi = rows.findIndex((r) => r.id === 'because'); if (id === 'picked' && bi >= 0) rows.splice(bi, 0, { id }); else if (id === 'morelike' && bi >= 0) rows.splice(bi + 1, 0, { id }); else if ((id === 'discover' || id === 'recalbums') && rows.some((r) => r.id === 'morelike')) rows.splice(rows.findIndex((r) => r.id === 'morelike') + (id === 'discover' ? 1 : 2), 0, { id }); else rows.push({ id }); } });
  return rows;
}
const saveHome = (rows) => { LS.set('homeRows', rows); Cloud.set('homeRows', rows); };
Cloud.get('homeRows').then((r) => { if (Array.isArray(r) && r.length && JSON.stringify(r) !== JSON.stringify(LS.get('homeRows', null))) { LS.set('homeRows', r); if (curRoute() === 'music') route(); } }).catch(() => {});
const rowTitle = (r) => r.title || (HOME_DEF.find((d) => d[0] === r.id) || [, r.id])[1];
const isDyn = (r) => !!(HOME_DEF.find((d) => d[0] === r.id) || [])[2];
async function homeRowHtml(r) {
  const id = r.id;
  if (id === 'mixes') { const ms = await dailyMixes(); return ms.length ? `<div class="hrow">${ms.map(mixCard).join('')}</div>` : ''; }
  if (id === 'recent') { const l = await albumList('recent', 20); return l.length ? `<div class="hrow">${l.map(albumCard).join('')}</div>` : ''; }
  if (id === 'repeat') { const l = await albumList('frequent', 20); return l.length ? `<div class="hrow">${l.map(albumCard).join('')}</div>` : ''; }
  if (id === 'added') { const l = await albumList('newest', 20); return l.length ? `<div class="hrow">${l.map(albumCard).join('')}</div>` : ''; }
  if (id === 'recalbums') {
    // real albums (7+ songs) by artists you like and artists you were just shown; none behind "Picked for you"
    if (!window.__rec || Date.now() - window.__rec.t > 30 * 60000) window.__rec = { t: Date.now(), p: recRowsWeb().catch(() => []) }; const rr = await window.__rec.p;
    const picked = new Set(((rr[0] || [])[1] || []).map((v) => v.albumId)), plays = new Map(); LS.get('plays', []).forEach((o) => { const k = String(o.a || '').split(',')[0].trim().toLowerCase(); if (k) plays.set(k, (plays.get(k) || 0) + 1); });
    const arts = []; const za = new Set(); rr.flatMap(([, l]) => l).forEach((v) => { if (v.artistId && !za.has(v.artistId)) { za.add(v.artistId); arts.push(v); } });
    const liked = arts.slice().sort((a, b) => (plays.get(firstArtist(b.author).toLowerCase()) || 0) - (plays.get(firstArtist(a.author).toLowerCase()) || 0)).slice(0, 6), fresh = arts.filter((v) => !plays.has(firstArtist(v.author).toLowerCase())).sort(() => Math.random() - 0.5).slice(0, 4);
    const pages = await Promise.all([...new Set([...liked, ...fresh].map((v) => v.artistId))].map((aid) => nd('getArtist', { id: aid }).then((j) => (j.artist && j.artist.album) || []).catch(() => [])));
    const per = new Map(); const al = pages.flatMap((l) => l.filter((a) => (a.songCount || 0) >= 7 && !picked.has(a.id)).sort(() => Math.random() - 0.5).slice(0, 2))
      .filter((a) => { const k = String(a.artist || '').toLowerCase(); const n = per.get(k) || 0; per.set(k, n + 1); return n < 2; }).sort(() => Math.random() - 0.5).slice(0, 14);
    return al.length >= 3 ? `<div class="hrow">${al.map(albumCard).join('')}</div>` : ''; }
  if (id === 'picked' || id === 'because' || id === 'morelike' || id === 'discover') { if (!window.__rec || Date.now() - window.__rec.t > 30 * 60000) window.__rec = { t: Date.now(), p: recRowsWeb().catch(() => []) }; const rr = await window.__rec.p, hit = rr[{ picked: 0, because: 1, morelike: 2, discover: 3 }[id]]; if (!hit || hit[1].length < 4) return ''; const h2 = document.querySelector('[data-row="' + id + '"] h2'); if (h2) h2.textContent = hit[0]; return tileRow(hit[1].slice(0, 24), hit[0]); }
  if (id === 'newrel') { const rs = await newReleases(); return rs.length ? `<div class="hrow">${rs.slice(0, 16).map(relCard).join('')}</div>` : ''; }
  if (id === 'liked') { const l = await lovedSongs(); return l.length ? tileRow(l.slice(0, 24), 'Liked songs') : ''; }
  if (id === 'saves') { const l = saves(); return l.length ? tileRow(l.slice(0, 24), 'Saved for later') : ''; }
  if (id === 'playlists') { const l = await nd('getPlaylists').then((j) => ndList(j, 'playlists', 'playlist')).catch(() => []); return l.length ? `<div class="hrow">${l.map(ndPlCard).join('')}</div>` : ''; }
  const [kind, x] = [id.slice(0, 2), id.slice(3)];
  if (kind === 'pl') { const pl = await nd('getPlaylist', { id: x }).then((j) => j.playlist).catch(() => null); return pl ? tileRow((pl.entry || []).map(fromSong).slice(0, 30), pl.name) : ''; }
  if (kind === 'al') { const l = await albumSongs(x).catch(() => []); return l.length ? tileRow(l, r.title) : ''; }
  if (kind === 'ar') { const a = await nd('getArtist', { id: x }).then((j) => j.artist).catch(() => null); return a ? `<div class="hrow">${(a.album || []).sort((p, q) => (q.year || 0) - (p.year || 0)).map(albumCard).join('')}</div>` : ''; }
  return '';
}
views.music = async () => {
  const rows = homeLayout(), dyn = LS.get('homeDyn', true);
  const shown = [...rows.filter((r) => r.pinned), ...rows.filter((r) => !r.pinned)].filter((r) => !r.hidden && (dyn || !isDyn(r)));
  setTimeout(() => shown.forEach((r) => { const el = document.getElementById('h-row-' + r.id); if (!el || !el.classList.contains('lazy')) return; homeRowHtml(r).then((h) => { const e2 = document.getElementById('h-row-' + r.id); if (!e2) return; if (!h) { e2.closest('section').remove(); return; } e2.innerHTML = h; e2.classList.remove('lazy'); fillPlCovers(e2).catch(() => {}); }).catch(() => { const e2 = document.getElementById('h-row-' + r.id); e2 && e2.closest('section').remove(); }); }), 0);
  return `<div class="m-hero home-hero"><div><div class="prompt mono">adi@yt:~/music$ <span>whoami</span></div><h1>${hello()}</h1></div>
      <div class="chips"><button class="pill sm on" type="button" id="nd-radio">∞ Shuffle my library</button><a class="pill sm" href="#/browse">Browse</a><button class="pill sm" type="button" id="home-edit">${IC.edit} Edit home</button><button class="pill sm" type="button" id="home-refresh">Refresh</button></div></div>` +
    shown.map((r) => `<section class="ms-row home-row" data-row="${esc(r.id)}"><div class="ms-h"><h2>${r.pinned ? '<span class="pin" title="Pinned">●</span>' : ''}${esc(rowTitle(r))}</h2><div class="row-tools"><button type="button" class="icon-btn" data-rowpin="${esc(r.id)}" title="${r.pinned ? 'Unpin' : 'Pin to the top'}">${r.pinned ? '◉' : '○'}</button><button type="button" class="icon-btn" data-rowhide="${esc(r.id)}" title="Hide this row">${IC.x}</button></div></div><div id="h-row-${esc(r.id)}" class="lazy"><div class="hrow">${'<div class="skel hskel"></div>'.repeat(6)}</div></div></section>`).join('') +
    `<div class="home-foot"><button class="pill sm" type="button" id="home-edit2">${IC.edit} Edit home · add a row from your library</button></div>`;
};
function openHomeEditor() {
  let d = $('#home-ed'); if (!d) { d = document.createElement('dialog'); d.id = 'home-ed'; d.className = 'pl-edit'; document.body.appendChild(d); }
  const rows = homeLayout(), dyn = LS.get('homeDyn', true);
  d.innerHTML = `<div class="he-body"><div class="det-head"><div><div class="mono small sub">adi@yt:~$ edit home</div><h2>Your home, your rules</h2><div class="sub small">Drag to reorder · pin to keep a row on top · hide what you don’t want</div></div><button type="button" class="icon-btn" data-heclose aria-label="Close">${IC.x}</button></div>
    <label class="he-dyn"><span><b>Recommendation rows</b><span class="sub small">Made for you, Because you played, New releases</span></span><button type="button" class="switch ${dyn ? 'on' : ''}" data-hedyn><i></i></button></label>
    <div class="he-list">${rows.map((r, i) => `<div class="he-row ${r.hidden ? 'off' : ''}" draggable="true" data-hi="${i}"><span class="grip">⠿</span><span class="he-t">${esc(rowTitle(r))}${isDyn(r) ? ' <span class="sub small">· recommendation</span>' : ''}</span><button type="button" class="pill xs ${r.pinned ? 'on' : ''}" data-hepin="${i}">${r.pinned ? 'Pinned' : 'Pin'}</button><button type="button" class="pill xs" data-hehide="${i}">${r.hidden ? 'Show' : 'Hide'}</button>${HOME_DEF.some((x) => x[0] === r.id) ? '' : `<button type="button" class="pill xs warn" data-herm="${i}">Remove</button>`}</div>`).join('')}</div>
    <div class="he-add"><b class="small">Add a row from your library</b><input class="field" type="search" placeholder="search a playlist, album or artist…" data-hefind><div class="he-res"></div></div></div>`;
  if (!d.open) d.showModal();
}
let heDrag = null;
document.addEventListener('click', async (e) => {
  const t = e.target;
  if (t.closest('#home-edit,#home-edit2')) return openHomeEditor();
  const rp = t.closest('[data-rowpin]'), rh = t.closest('[data-rowhide]');
  if (rp || rh) { const rows = homeLayout(), r = rows.find((x) => x.id === (rp || rh).dataset[rp ? 'rowpin' : 'rowhide']); if (!r) return; if (rp) r.pinned = !r.pinned; else { r.hidden = true; toast('row hidden · bring it back with Edit home'); } saveHome(rows); swrMem.delete('#/music'); return route(); }
  const d = $('#home-ed'); if (!d || !d.open) return;
  if (t.closest('[data-heclose]') || t === d) { d.close(); swrMem.delete('#/music'); return route(); }
  const rows = homeLayout();
  if (t.closest('[data-hedyn]')) { LS.set('homeDyn', !LS.get('homeDyn', true)); return openHomeEditor(); }
  const pi = t.closest('[data-hepin]'), hi = t.closest('[data-hehide]'), rm = t.closest('[data-herm]');
  if (pi) { rows[+pi.dataset.hepin].pinned = !rows[+pi.dataset.hepin].pinned; saveHome(rows); return openHomeEditor(); }
  if (hi) { rows[+hi.dataset.hehide].hidden = !rows[+hi.dataset.hehide].hidden; saveHome(rows); return openHomeEditor(); }
  if (rm) { rows.splice(+rm.dataset.herm, 1); saveHome(rows); return openHomeEditor(); }
  const ad = t.closest('[data-headd]'); if (ad) { if (!rows.some((r) => r.id === ad.dataset.headd)) rows.unshift({ id: ad.dataset.headd, title: ad.dataset.title }); saveHome(rows); toast('added to your home'); return openHomeEditor(); }
});
document.addEventListener('input', async (e) => {
  if (!e.target.matches('[data-hefind]')) return; const q = e.target.value.trim(), box = e.target.nextElementSibling; if (q.length < 2) { box.innerHTML = ''; return; }
  const [sr, pls] = await Promise.all([nd('search3', { query: q, songCount: 0, albumCount: 5, artistCount: 4 }).then((j) => j.searchResult3 || {}).catch(() => ({})), nd('getPlaylists').then((j) => ndList(j, 'playlists', 'playlist')).catch(() => [])]);
  if (e.target.value.trim() !== q) return;
  const item = (id, title, sub, img) => `<button type="button" data-headd="${esc(id)}" data-title="${esc(title)}"><img alt="" src="${esc(img)}"><span><b>${esc(title)}</b><span class="sub small">${esc(sub)}</span></span><span class="pill xs">Add</span></button>`;
  box.innerHTML = pls.filter((p) => p.name.toLowerCase().includes(q.toLowerCase())).slice(0, 4).map((p) => item('pl:' + p.id, p.name, 'Playlist · ' + p.songCount + ' songs', plCover('nd', p.id) || ndCover(p.coverArt || p.id, 96))).join('') +
    (sr.album || []).map((a) => item('al:' + a.id, a.name, 'Album · ' + (a.artist || ''), ndCover(a.coverArt || a.id, 96))).join('') + (sr.artist || []).map((a) => item('ar:' + a.id, a.name, 'Artist · their albums', ndCover(a.coverArt || 'ar-' + a.id, 96))).join('') || '<div class="small sub">Nothing found.</div>';
});
document.addEventListener('dragstart', (e) => { const r = e.target.closest && e.target.closest('.he-row'); if (r) { heDrag = r; r.classList.add('dragging'); } });
document.addEventListener('dragover', (e) => { const r = e.target.closest && e.target.closest('.he-row'); if (!heDrag || !r || r === heDrag) return; e.preventDefault(); const b = r.getBoundingClientRect(); r.parentNode.insertBefore(heDrag, e.clientY < b.top + b.height / 2 ? r : r.nextSibling); });
document.addEventListener('dragend', () => { if (!heDrag) return; const rows = homeLayout(), order = $$('.he-row', $('#home-ed')).map((r) => rows[+r.dataset.hi]); heDrag = null; saveHome(order); openHomeEditor(); });

/* ===================== Discover: swipe through previews, save what you like for later ===================== */
const disc = { list: [], i: 0, audio: null, genre: '', t: null };
async function discoverLoad(genre) {
  disc.genre = genre; disc.i = 0;
  let l = [];
  if (genre) l = await nd('getRandomSongs', { size: 40, genre }).then((j) => ndList(j, 'randomSongs', 'song').map(fromSong)).catch(() => []);
  else { const T = taste(), seeds = played.list().filter((x) => x.nd).slice(-4), gs = [...T.gen.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map((x) => x[0]);
    const parts = await Promise.all([...seeds.map((s) => similar(s.ndId, 15, 6000)), ...gs.map((g) => nd('getRandomSongs', { size: 15, genre: g }).then((j) => ndList(j, 'randomSongs', 'song').map(fromSong)).catch(() => [])), nd('getRandomSongs', { size: 20 }).then((j) => ndList(j, 'randomSongs', 'song').map(fromSong)).catch(() => [])]);
    l = interleave(parts); }
  const liked = new Set([...likedIds]), heard = recentKeys(72);
  disc.list = musicPipeline(l.filter((v) => !liked.has(v.videoId) && !isSaved(v) && !heard.has(songKey(v))), { keepFirst: false, limit: 60 });
}
function discoverCard() {
  const v = disc.list[disc.i], el = $('#disc-card'); if (!el) return;
  if (!v) { el.innerHTML = empty('That’s everything for now. Pick another genre.'); return; }
  const big = thumbOf(v, 'hqdefault');
  el.innerHTML = `<div class="dc-bg" style="background-image:url('${esc(big)}')"></div><img class="dc-cover" alt="" src="${esc(big)}"><div class="dc-meta"><div class="dc-t">${esc(v.title)}</div><a class="dc-a" href="#/artist?id=${esc(v.artistId || '')}">${esc(v.author || '')}</a><div class="dc-sub small">${[v.album, v.year].filter(Boolean).map(esc).join(' · ')}</div><div class="dc-prog"><i></i></div></div>
    <div class="dc-acts"><button type="button" class="act" data-dc="prev" title="Previous (←)">${SVG.prev}</button><button type="button" class="act" data-dc="skip" title="Not for me (→)">${IC.x}</button><button type="button" class="act big" data-dc="play" title="Play the whole song">${SVG.play}</button><button type="button" class="act ${isSaved(v) ? 'on' : ''}" data-dc="save" title="Save for later (s)">${IC.save}</button><button type="button" class="act ${isLiked(v) ? 'on' : ''}" data-dc="like" title="Like (l)">${isLiked(v) ? SVG.liked : SVG.like}</button><button type="button" class="act" data-dc="queue" title="Add to queue (q)">${IC.queue}</button></div>
    <div class="dc-count small sub">${disc.i + 1} / ${disc.list.length} · ${saves().length} saved</div>`;
  previewStart(v);
}
function previewStop() { clearInterval(disc.t); if (disc.audio) { disc.audio.pause(); disc.audio.removeAttribute('src'); disc.audio.load(); } }
function previewStart(v) {
  previewStop(); if (!v || !v.streamUrl) return;
  if (P().playing) P().pause();
  const a = disc.audio || (disc.audio = new Audio()); const from = Math.max(0, Math.floor((v.lengthSeconds || 120) * 0.33));
  a.src = v.streamUrl + '#t=' + from; a.volume = 0; a.play().then(() => { let k = 0; const fade = setInterval(() => { a.volume = Math.min(0.9, (k += 0.1)); if (k >= 0.9) clearInterval(fade); }, 60); }).catch(() => { const el = $('#disc-card .dc-sub'); if (el) el.textContent = 'press ▶ or any key to start previews'; });
  const t0 = Date.now(); disc.t = setInterval(() => { const f = (Date.now() - t0) / 30000, bar = $('#disc-card .dc-prog i'); if (bar) bar.style.width = Math.min(100, f * 100) + '%'; if (!$('#disc-card')) return previewStop(); if (f >= 1) { disc.i++; discoverCard(); } }, 200);
}
views.discover = async (p) => {
  const g = p.get('g') || '';
  const genres = await nd('getGenres').then((j) => ((j.genres || {}).genre || []).filter((x) => x.songCount > 4).sort((a, b) => b.songCount - a.songCount).slice(0, 14)).catch(() => []);
  await discoverLoad(g); setTimeout(discoverCard, 0);
  return `<div class="ms-head"><h1>Discover</h1><nav class="ms-tabs">${[['', 'For you'], ...genres.map((x) => [x.value, x.value])].map(([k, n]) => `<a class="ms-tab ${k === g ? 'on' : ''}" href="#/discover${k ? '?g=' + encodeURIComponent(k) : ''}">${esc(n)}</a>`).join('')}</nav></div>
    <div class="disc-wrap"><div id="disc-card" class="disc-card"></div><div class="disc-help small sub">30-second previews · <kbd>→</kbd> next · <kbd>←</kbd> back · <kbd>s</kbd> save for later · <kbd>l</kbd> like · <kbd>enter</kbd> play it all</div></div>`;
};
function discAct(a) {
  const v = disc.list[disc.i]; if (!v) return;
  if (a === 'skip') { disc.i++; return discoverCard(); }
  if (a === 'prev') { disc.i = Math.max(0, disc.i - 1); return discoverCard(); }
  if (a === 'play') { previewStop(); return playMusic(v, { from: 'Discover' }); }
  if (a === 'save') { toggleSave(v); const b = $('[data-dc=save]'); b && b.classList.toggle('on', isSaved(v)); const c = $('.dc-count'); if (c) c.textContent = `${disc.i + 1} / ${disc.list.length} · ${saves().length} saved`; return; }
  if (a === 'like') { toggleLike(v).then(() => { const b = $('[data-dc=like]'); if (b) { b.classList.toggle('on', isLiked(v)); b.innerHTML = isLiked(v) ? SVG.liked : SVG.like; } }); return; }
  if (a === 'queue') return Q.add(v);
}
view.addEventListener('click', (e) => { const b = e.target.closest('[data-dc]'); if (b) discAct(b.dataset.dc); });
document.addEventListener('keydown', (e) => { if (curRoute() !== 'discover' || e.target.closest('input,textarea') || e.metaKey || e.ctrlKey) return; const m = { ArrowRight: 'skip', ArrowLeft: 'prev', s: 'save', l: 'like', Enter: 'play', q: 'queue' }[e.key]; if (m) { e.preventDefault(); e.stopImmediatePropagation(); if (disc.audio && disc.audio.paused && m !== 'play') previewStart(disc.list[disc.i]); discAct(m); } }, true);
window.addEventListener('hashchange', () => { if (curRoute() !== 'discover') previewStop(); });

/* ===================== Browse: genres, moods, decades ===================== */
const MOODS = [['Chill', ['lofi', 'chill', 'ambient', 'acoustic', 'indie', 'downtempo'], '#3B82F6'], ['Workout', ['hip-hop', 'hip hop', 'rap', 'edm', 'electronic', 'punjabi', 'trap'], '#EF4444'], ['Party', ['dance', 'pop', 'edm', 'bollywood', 'punjabi', 'house'], '#EC4899'], ['Focus', ['classical', 'instrumental', 'ambient', 'lofi', 'piano', 'jazz'], '#14B8A6'], ['Romance', ['romantic', 'r&b', 'rnb', 'soul', 'ghazal', 'bollywood'], '#F43F5E'], ['Late night', ['r&b', 'soul', 'jazz', 'lofi', 'indie'], '#6366F1'], ['Road trip', ['rock', 'pop', 'indie', 'punjabi', 'alternative'], '#F59E0B'], ['Devotional', ['devotional', 'bhajan', 'spiritual', 'religious', 'sufi'], '#A855F7']];
const tileColor = (s) => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 360; return `hsl(${h} 55% 38%)`; };
views.browse = async () => {
  const genres = await nd('getGenres').then((j) => ((j.genres || {}).genre || []).filter((x) => x.songCount > 2).sort((a, b) => b.songCount - a.songCount).slice(0, 30)).catch(() => []);
  const tile = (href, name, sub, col) => `<a class="btile" href="${href}" style="--tc:${col}"><b>${esc(name)}</b><span>${esc(sub || '')}</span></a>`;
  const yr = new Date().getFullYear(), decades = [2020, 2010, 2000, 1990, 1980, 1970];
  return `<div class="ms-head"><h1>Browse all</h1></div>
    <section class="ms-row"><div class="ms-h"><h2>Mood & activity</h2></div><div class="btiles">${MOODS.map(([n, , c]) => tile('#/mood?m=' + encodeURIComponent(n), n, '', c)).join('')}</div></section>
    ${genres.length ? `<section class="ms-row"><div class="ms-h"><h2>Genres</h2></div><div class="btiles">${genres.map((g) => tile('#/genre?g=' + encodeURIComponent(g.value), g.value, g.songCount + ' songs', tileColor(g.value))).join('')}</div></section>` : ''}
    <section class="ms-row"><div class="ms-h"><h2>Decades</h2></div><div class="btiles">${decades.map((d) => tile('#/decade?d=' + d, d === 2020 ? '2020s' : String(d).slice(2) + 's', d + '–' + Math.min(d + 9, yr), tileColor('dec' + d))).join('')}</div></section>
    <section class="ms-row"><div class="ms-h"><h2>Your library</h2></div><div class="btiles">${tile('#/mlib?tab=saves', 'Saved for later', saves().length + ' songs', '#0EA5E9')}${tile('#/mlib?tab=smart', 'Smart playlists', 'build your own', '#22C55E')}</div></section>`;
};
const listPage = (title, eyebrow, songs, albums, from) => { const k = ctxOf(songs); return `<div class="ms-head"><div><div class="eyebrow">${eyebrow}</div><h1>${esc(title)}</h1></div></div>
  ${songs.length ? `<div class="act-row" style="margin:0 0 18px">${actBtn(`data-cplay="${k}"`, SVG.play, 'Play', 'big')}${actBtn(`data-cshuf="${k}"`, SVG.shuffle, 'Shuffle')}${actBtn(`data-cq="${k}"`, IC.queue, 'Add all to queue')}</div><div class="songs" data-ctx="${k}" data-from="${esc(from)}">${songs.map((v, i) => songRow(v, i)).join('')}</div>` : ''}
  ${albums.length ? `<section class="ms-row" style="margin-top:30px"><div class="ms-h"><h2>Albums</h2></div><div class="hrow">${albums.map(albumCard).join('')}</div></section>` : ''}${!songs.length && !albums.length ? empty('Nothing here yet.') : ''}`; };
views.genre = async (p) => { const g = p.get('g') || ''; const [s, a] = await Promise.all([nd('getRandomSongs', { size: 50, genre: g }).then((j) => ndList(j, 'randomSongs', 'song').map(fromSong)).catch(() => []), albumList('byGenre', 30, { genre: g })]); return listPage(g, 'Genre', musicPipeline(s, { keepFirst: false, limit: 50 }), a, g); };
views.decade = async (p) => { const d = +p.get('d') || 2010, to = d + 9; const [s, a] = await Promise.all([nd('getRandomSongs', { size: 50, fromYear: d, toYear: to }).then((j) => ndList(j, 'randomSongs', 'song').map(fromSong)).catch(() => []), albumList('byYear', 30, { fromYear: d, toYear: to })]); return listPage(d + 's', 'Decade', musicPipeline(s, { keepFirst: false, limit: 50 }), a, d + 's'); };
views.mood = async (p) => {
  const m = MOODS.find((x) => x[0] === p.get('m')) || MOODS[0];
  const gs = await nd('getGenres').then((j) => ((j.genres || {}).genre || []).map((x) => x.value)).catch(() => []);
  const pick = gs.filter((g) => m[1].some((k) => g.toLowerCase().includes(k))).slice(0, 6);
  const parts = await Promise.all(pick.map((g) => nd('getRandomSongs', { size: 20, genre: g }).then((j) => ndList(j, 'randomSongs', 'song').map(fromSong)).catch(() => [])));
  return listPage(m[0], 'Mood · ' + (pick.join(', ') || 'no matching genres in your library yet'), musicPipeline(interleave(parts), { keepFirst: false, limit: 60 }), [], m[0]);
};

/* ===================== smart playlists: rules, not lists — they update themselves ===================== */
const smarts = () => LS.get('smart', []);
const saveSmarts = (l) => { LS.set('smart', l); Cloud.set('smart', l); };
Cloud.get('smart').then((r) => { if (Array.isArray(r) && r.length && !smarts().length) LS.set('smart', r); }).catch(() => {});
async function smartSongs(sp) {
  let base = [];
  const gs = (sp.genres || []).filter(Boolean), ars = (sp.artists || '').split(',').map((x) => x.trim()).filter(Boolean);
  if (gs.length) base.push(...(await Promise.all(gs.map((g) => nd('getSongsByGenre', { genre: g, count: 500 }).then((j) => ndList(j, 'songsByGenre', 'song').map(fromSong)).catch(() => [])))).flat());
  if (ars.length) base.push(...(await Promise.all(ars.map((a) => nd('search3', { query: a, songCount: 300, albumCount: 0, artistCount: 0 }).then((j) => ndList(j, 'searchResult3', 'song').map(fromSong).filter((s) => firstArtist(s.author).includes(firstArtist(a)))).catch(() => [])))).flat());
  if (!gs.length && !ars.length) base = await nd('getRandomSongs', { size: 500 }).then((j) => ndList(j, 'randomSongs', 'song').map(fromSong)).catch(() => []);
  let l = uniqSongs(base);
  if (sp.decade) l = l.filter((s) => s.year >= +sp.decade && s.year <= +sp.decade + 9);
  if (sp.liked) l = l.filter((s) => isLiked(s));
  if (sp.local) l = l.filter((s) => !s.external);
  if (sp.sort === 'new') l.sort((a, b) => (b.year || 0) - (a.year || 0)); else if (sp.sort === 'title') l.sort((a, b) => a.title.localeCompare(b.title)); else l = shuffle(l);
  return l.slice(0, +sp.limit || 100);
}
views.smart = async (p) => {
  const i = +p.get('i'), sp = smarts()[i]; if (!sp) return empty('That smart playlist no longer exists.');
  const songs = await smartSongs(sp), k = ctxOf(songs);
  const rules = [sp.genres && sp.genres.length ? 'genres: ' + sp.genres.join(', ') : '', sp.artists ? 'artists: ' + sp.artists : '', sp.decade ? 'the ' + sp.decade + 's' : '', sp.liked ? 'liked only' : '', sp.local ? 'downloaded only' : ''].filter(Boolean).join(' · ') || 'your whole library';
  return `<div class="ms-head"><div><div class="eyebrow">Smart playlist · updates itself</div><h1>${esc(sp.name)}</h1><div class="sub small">${esc(rules)} · ${songs.length} songs</div></div></div>
    <div class="act-row" style="margin:0 0 18px">${actBtn(`data-cplay="${k}"`, SVG.play, 'Play', 'big')}${actBtn(`data-cshuf="${k}"`, SVG.shuffle, 'Shuffle')}${actBtn(`data-cq="${k}"`, IC.queue, 'Add all to queue')}${actBtn(`data-smartedit="${i}"`, IC.edit, 'Edit rules')}${actBtn(`data-smartdel="${i}"`, IC.x, 'Delete')}</div>
    <div class="songs" data-ctx="${k}" data-from="${esc(sp.name)}">${songs.map((v, j) => songRow(v, j)).join('')}</div>`;
};
async function openSmartEditor(i) {
  const sp = i >= 0 ? smarts()[i] : { name: '', genres: [], artists: '', decade: '', liked: false, local: false, sort: 'shuffle', limit: 100 };
  const genres = await nd('getGenres').then((j) => ((j.genres || {}).genre || []).filter((x) => x.songCount > 2).sort((a, b) => b.songCount - a.songCount).slice(0, 40).map((x) => x.value)).catch(() => []);
  let d = $('#smart-ed'); if (!d) { d = document.createElement('dialog'); d.id = 'smart-ed'; d.className = 'pl-edit'; document.body.appendChild(d); }
  d.innerHTML = `<form class="he-body" id="smart-form" data-i="${i}"><div class="det-head"><div><div class="mono small sub">adi@yt:~$ smart playlist</div><h2>${i >= 0 ? 'Edit rules' : 'New smart playlist'}</h2><div class="sub small">Pick genres and/or artists, narrow it down, and it refills itself every time you open it.</div></div></div>
    <label class="small sub">Name<input class="field" name="name" required value="${esc(sp.name)}" placeholder="e.g. 2010s Punjabi bangers"></label>
    <div class="small sub">Genres</div><div class="eq-presets">${genres.map((g) => `<button type="button" data-sg="${esc(g)}" class="${(sp.genres || []).includes(g) ? 'sel' : ''}">${esc(g)}</button>`).join('')}</div>
    <label class="small sub">Artists (comma separated)<input class="field" name="artists" value="${esc(sp.artists || '')}" placeholder="e.g. Diljit Dosanjh, AP Dhillon"></label>
    <div class="sm-row"><label class="small sub">Decade<select class="field" name="decade"><option value="">Any</option>${[2020, 2010, 2000, 1990, 1980, 1970].map((x) => `<option value="${x}" ${String(sp.decade) === String(x) ? 'selected' : ''}>${x}s</option>`).join('')}</select></label>
      <label class="small sub">Order<select class="field" name="sort">${[['shuffle', 'Shuffle'], ['new', 'Newest first'], ['title', 'A–Z']].map(([v, n]) => `<option value="${v}" ${sp.sort === v ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
      <label class="small sub">Up to<select class="field" name="limit">${[50, 100, 200, 500].map((x) => `<option ${+sp.limit === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label></div>
    <label class="he-dyn"><span><b>Only songs I’ve liked</b></span><input type="checkbox" name="liked" ${sp.liked ? 'checked' : ''}></label>
    <label class="he-dyn"><span><b>Only downloaded songs</b><span class="sub small">skip Octo streams</span></span><input type="checkbox" name="local" ${sp.local ? 'checked' : ''}></label>
    <div class="ple-foot"><span style="flex:1"></span><button type="button" class="pill sm" data-smclose>Cancel</button><button class="pill sm on" type="submit">Save</button></div></form>`;
  if (!d.open) d.showModal();
}
document.addEventListener('click', (e) => {
  const sg = e.target.closest('#smart-ed [data-sg]'); if (sg) { sg.classList.toggle('sel'); return; }
  if (e.target.closest('[data-smclose]')) return $('#smart-ed').close();
  const se = e.target.closest('[data-smartedit]'); if (se) return openSmartEditor(+se.dataset.smartedit);
  if (e.target.closest('[data-smartnew]')) return openSmartEditor(-1);
  const sd = e.target.closest('[data-smartdel]'); if (sd) { if (!sd.dataset.sure) { sd.dataset.sure = 1; return toast('click delete again to remove this smart playlist'); } const l = smarts(); l.splice(+sd.dataset.smartdel, 1); saveSmarts(l); go('#/mlib?tab=smart'); }
});
document.addEventListener('submit', (e) => {
  if (e.target.id !== 'smart-form') return; e.preventDefault(); const f = e.target, i = +f.dataset.i, l = smarts();
  const sp = { name: f.name.value.trim(), genres: $$('[data-sg].sel', f).map((b) => b.dataset.sg), artists: f.artists.value.trim(), decade: f.decade.value, sort: f.sort.value, limit: +f.limit.value, liked: f.liked.checked, local: f.local.checked };
  if (i >= 0) l[i] = sp; else l.unshift(sp); saveSmarts(l); $('#smart-ed').close(); go('#/smart?i=' + (i >= 0 ? i : 0) + '&t=' + Date.now());
});

/* ===================== the queue, grouped by where songs came from, with radio controls ===================== */
function queueExtras(l) {
  const autoN = l.filter((x) => x.auto).length, cur = P() && P().current;
  const radio = autoN ? `<div class="radio-bar"><div><b>∞ Autoplay radio</b><span class="small sub">${cur ? 'based on ' + esc(cur.title) : ''} · ${autoN} songs lined up</span></div><div class="rb-acts"><button type="button" class="pill xs" data-rb="more" title="More songs like this one">More like this</button><button type="button" class="pill xs" data-rb="less" title="Fewer songs by this artist">Less like this</button><button type="button" class="pill xs" data-rb="skip">Skip</button><button type="button" class="pill xs" data-rb="off">Turn off</button></div></div>` : '';
  return radio;
}
document.addEventListener('click', (e) => {
  const rb = e.target.closest('[data-rb]'); if (rb) { const cur = P().current, a = rb.dataset.rb;
    if (a === 'skip') return P().next();
    if (a === 'off') { LS.set('autoRadio', false); Q.save(Q.list().filter((x) => !x.auto)); return toast('autoplay radio off · turn it back on in Settings'); }
    if (!cur) return;
    if (a === 'more') { const m = LS.get('moreLike', []); m.push(firstArtist(cur.author)); LS.set('moreLike', [...new Set(m)].slice(-200)); tasteC = null; toast('more like ' + cur.title); return autoQueue(cur).catch(() => {}); }
    if (a === 'less') { const fa = firstArtist(cur.author), m = LS.get('lessLike', []); m.push(fa); LS.set('lessLike', [...new Set(m)].slice(-200)); tasteC = null; Q.save(Q.list().filter((x) => !(x.auto && firstArtist(x.author) === fa))); toast('fewer songs by ' + cur.author); return P().next(); }
  }
  const gr = e.target.closest('[data-qgrm],[data-qgshuf]'); if (gr) { const l = Q.list(), s = +gr.dataset.gs, n = +gr.dataset.gn; const block = l.splice(s, n); if (gr.dataset.qgshuf !== undefined) l.splice(s, 0, ...shuffle(block)); Q.save(l); }
});

/* ===================== album page, laid out like the redesign: tracks left, cover · tags · artists right ===================== */
views.album = async (p) => {
  const a = (await nd('getAlbum', { id: p.get('id') })).album, raw = (a.song || []).map(fromSong), songs = albumUnique(raw), k = ctxOf(songs), dupN = raw.length - songs.length;
  if (a.artistId) nd('getArtist', { id: a.artistId }).then((j) => { const more = (j.artist.album || []).filter((x) => x.id !== a.id).sort((x, y) => (y.year || 0) - (x.year || 0)); const el = $('#al-more'); if (el && more.length) el.innerHTML = `<section class="ms-row"><div class="ms-h"><h2>More by ${esc(a.artist)}</h2><a class="ms-more" href="#/artist?id=${esc(a.artistId)}">Discography</a></div><div class="hrow">${more.map(relCardA).join('')}</div></section>`; }).catch(() => {});
  const cov = ndCover(a.coverArt || a.id, 600); ambLater(cov);
  const dur = songs.reduce((x, s) => x + s.lengthSeconds, 0), q = (songs[0] && songs[0].qualityText || '').split(' · ').slice(0, 3).join(' · ');
  const genres = [...new Set(((a.genres || []).map((g) => g.name).concat(String(a.genre || '').split(/[;,/]/))).map((x) => x.trim()).filter(Boolean))].slice(0, 8);
  const people = new Map(); const addP = (id, name) => { if (!name) return; const parts = String(name).split(/,|&| feat\.? | ft\.? | x /i).map((x) => x.trim()).filter(Boolean);
    if (parts.length > 1) { parts.forEach((n) => { if (!people.has(n)) people.set(n, firstArtist(n) === firstArtist(a.artist || '') ? (a.artistId || '') : ''); }); return; }
    if (!people.has(name)) people.set(name, id || ''); };
  (a.artists || []).forEach((x) => addP(x.id, x.name)); addP(a.artistId, a.artist);
  (a.song || []).forEach((s) => (s.artists || []).forEach((x) => addP(x.id, x.name)));
  if (people.size < 2) (a.song || []).forEach((s) => String(s.displayArtist || s.artist || '').split(/,|&| feat\.? | ft\.? | x /i).forEach((n) => addP('', n.trim())));
  const multi = new Set(songs.map((x) => x.disc)).size > 1, aart = firstArtist(a.artist), kind = a.isCompilation ? 'Compilation' : relKind({ songCount: songs.length });
  const rows = songs.map((v, i) => (multi && (i === 0 || songs[i - 1].disc !== v.disc) ? `<div class="disc">Disc ${v.disc}</div>` : '') + songRow(v, i, { num: true, album: false, hideArtist: firstArtist(v.author) === aart })).join('');
  return `<div class="alb2"><div class="alb2-main">
      <div class="eyebrow">${kind}</div><h1 class="alb2-t">${esc(a.name)}</h1>
      <div class="alb2-meta"><a class="hero-artist" href="#/artist?id=${esc(a.artistId || '')}"><i class="ini" style="--tc:${tileColor(a.artist || '')}">${esc(String(a.artist || '?').trim().charAt(0).toUpperCase())}</i>${esc(a.artist || '')}</a><span>${[a.year, songs.length + (songs.length === 1 ? ' song' : ' songs'), fmtDur(dur)].filter(Boolean).join(' · ')}</span>${q ? `<span class="qtag">${esc(q)}</span>` : ''}${dupN ? `<span class="sub small">${dupN} duplicate${dupN > 1 ? 's' : ''} hidden</span>` : ''}</div>
      <div class="act-row">${actBtn(`data-cplay="${k}"`, SVG.play, 'Play', 'big')}${actBtn(`data-cshuf="${k}"`, SVG.shuffle, 'Shuffle')}${actBtn(`data-alstar="${esc(a.id)}" data-on="${a.starred ? 1 : ''}"`, a.starred ? SVG.liked : SVG.like, a.starred ? 'Remove from loved albums' : 'Love this album', a.starred ? 'on' : '')}${actBtn(`data-cq="${k}"`, IC.queue, 'Add all to queue')}${actBtn('id="ssel"', IC.select, 'Select songs')}${actBtn(`data-arradio="${esc(a.artistId || '')}" data-name="${esc(a.artist || '')}"`, IC.radio, 'Artist radio')}
        <div class="ar-find"><span>${IC.search}</span><input type="search" placeholder="Search in album" aria-label="Search in this album" data-arfind></div></div>
      ${songBulkBar(false)}
      <div class="tl-head"><span>#</span><span>Title</span><span></span><span>${IC.later}</span></div>
      <div class="songs tl" data-ctx="${k}" data-from="${esc(a.name)}">${rows}</div>
      ${a.year || (a.recordLabels && a.recordLabels.length) ? `<div class="alb-foot small sub">${a.year ? '℗ ' + a.year : ''}${a.recordLabels && a.recordLabels.length ? ' ' + esc(a.recordLabels.map((l) => l.name).join(', ')) : ''}</div>` : ''}
    </div>
    <aside class="alb2-side"><img class="alb2-cover" alt="" src="${esc(cov)}">
      ${genres.length ? `<div class="alb2-tags">${genres.map((g) => `<a class="gtag" href="#/genre?g=${encodeURIComponent(g)}">${esc(g)}</a>`).join('')}</div>` : ''}
      <div class="alb2-people">${[...people].slice(0, 10).map(([name, id]) => `<a class="person" ${id ? `href="#/artist?id=${esc(id)}"` : `href="#/search?q=${encodeURIComponent(name)}"`}><i class="ini" style="--tc:${tileColor(name)}">${esc(name.trim().charAt(0).toUpperCase())}</i><span>${esc(name)}</span></a>`).join('')}</div>
    </aside></div>
    <div id="al-more"></div>`;
};

/* ===================== waveform progress ===================== */
function waveSvg(seed, color) {
  let h = 2166136261; for (const c of String(seed)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  const rnd = () => ((h = Math.imul(h ^ (h >>> 15), 2246822507) ^ Math.imul(h ^ (h >>> 13), 3266489909)) >>> 0) / 4294967296;
  const N = 110, chorus = [0.28 + rnd() * 0.06, 0.55 + rnd() * 0.06, 0.8 + rnd() * 0.05];
  let prev = 0.5, bars = '';
  for (let i = 0; i < N; i++) {
    const x = i / N, intro = Math.min(1, x / 0.07), outro = Math.min(1, (1 - x) / 0.06), lift = chorus.reduce((a, c) => a + Math.exp(-((x - c) ** 2) / 0.004) * 0.35, 0);
    let a = (0.38 + lift + rnd() * 0.42) * intro * outro; a = prev * 0.35 + a * 0.65; prev = a;
    const hh = Math.max(2, Math.min(28, a * 30)); bars += `<rect x="${i * 3}" y="${(30 - hh) / 2}" width="2" height="${hh}" rx="1"/>`;
  }
  return `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 ${N * 3} 30' preserveAspectRatio='none' fill='${color}'>${bars}</svg>`)}")`;
}
function setWave(v) {
  const tr = npEl('npb-track'); if (!tr || !v || tr.dataset.w === v.videoId) return; tr.dataset.w = v.videoId;
  tr.style.setProperty('--wave-off', waveSvg(v.videoId, 'rgba(255,255,255,0.22)')); tr.style.setProperty('--wave-on', waveSvg(v.videoId, '#ffffff'));
}
try { new ResizeObserver(([e]) => npEl('npb-track').style.setProperty('--tw', e.contentRect.width + 'px')).observe(npEl('npb-track')); } catch {}

/* ===================== music sidebar: your library as covers, filterable ===================== */
async function renderSideLib(filter) {
  const box = document.getElementById('side-lib'); if (!box) return;
  filter = filter || LS.get('sideLibF', 'playlists'); LS.set('sideLibF', filter);
  const chips = [['playlists', 'Playlists'], ['albums', 'Albums'], ['artists', 'Artists']].map(([k, n]) => `<button type="button" class="slf ${k === filter ? 'on' : ''}" data-slf="${k}">${n}</button>`).join('');
  const item = (href, img, t, sub, round) => `<a class="sli" href="${href}"><img alt="" loading="lazy" src="${esc(img)}" class="${round ? 'round' : ''}"><span><b>${esc(t)}</b><span>${esc(sub)}</span></span></a>`;
  let rows = '';
  if (filter === 'playlists') {
    const pls = await nd('getPlaylists').then((j) => ndList(j, 'playlists', 'playlist')).catch(() => []);
    rows = item('#/mlib?tab=saves', 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 40 40'><rect width='40' height='40' rx='6' fill='#0EA5E9'/><path d='M14 11h12v19l-6-4-6 4z' fill='white'/></svg>`), 'Saved for later', saves().length + ' songs') +
      pls.map((p) => { const c = plCover('nd', p.id) || ((plCov[p.id] || {}).c || [])[0]; return item('#/ndpl?id=' + p.id, c ? (c.startsWith('/') || c.startsWith('http') || c.startsWith('data:') ? c : ndCover(c, 96)) : ndCover(p.coverArt || p.id, 96), p.name, 'Playlist · ' + p.songCount); }).join('') +
      smarts().map((sp, i) => item('#/smart?i=' + i, 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 40 40'><rect width='40' height='40' rx='6' fill='${tileColor(sp.name)}'/></svg>`), sp.name, 'Smart playlist')).join('');
  } else if (filter === 'albums') {
    const [st, rec] = await Promise.all([nd('getStarred2').then((j) => (j.starred2 || {}).album || []).catch(() => []), albumList('recent', 25)]);
    rows = dedupe([...st, ...rec].map((a) => ({ ...a, videoId: a.id }))).map((a) => item('#/album?id=' + a.id, ndCover(a.coverArt || a.id, 96), a.name, 'Album · ' + (a.artist || ''))).join('');
  } else {
    const names = new Map(); LS.get('plays', []).filter((p) => !p.v && p.a).slice(-1500).forEach((p) => { const n = p.a.split(/,|&| x | feat/i)[0].trim(); names.set(n, (names.get(n) || 0) + 1); });
    const top = [...names.entries()].sort((a, b) => b[1] - a[1]).slice(0, 25);
    const found = await pool(top, ([n]) => nd('search3', { query: n, artistCount: 1, songCount: 0, albumCount: 0 }).then((j) => ndList(j, 'searchResult3', 'artist')[0]).catch(() => null), 4);
    rows = found.filter(Boolean).map((a) => item('#/artist?id=' + a.id, ndCover(a.coverArt || 'ar-' + a.id, 96), a.name, 'Artist', true)).join('') || '<div class="small sub" style="padding:8px">Play some music and your artists show up here.</div>';
  }
  box.innerHTML = `<div class="sl-head"><a href="#/mlib?tab=playlists"><b>Your library</b></a><a class="icon-btn" href="#/mlib?tab=smart" title="New smart playlist">${IC.plus}</a></div><div class="sl-chips">${chips}</div><div class="sl-list">${rows}</div>`;
}
document.addEventListener('click', (e) => { const f = e.target.closest('[data-slf]'); if (f) renderSideLib(f.dataset.slf); });
setTimeout(() => renderSideLib().catch(() => {}), 1500);

/* ===================== Explore: built from what you actually listen to ===================== */
function topArtistNames(days = 90, n = 6) {
  const since = Date.now() - days * 864e5, m = new Map();
  LS.get('plays', []).filter((p) => !p.v && p.a && p.at > since).forEach((p) => { const name = p.a.split(/,|&| x | feat/i)[0].trim(); m.set(name, (m.get(name) || 0) + 1); });
  (typeof likedEntries !== 'undefined' ? likedEntries : []).forEach((s) => { const name = String(s.artist || '').split(/,|&| x | feat/i)[0].trim(); if (name) m.set(name, (m.get(name) || 0) + 0.5); });
  return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map((x) => x[0]);
}
views.mexplore = async () => {
  const names = topArtistNames();
  if (!names.length) return `<div class="ms-head"><h1>Explore</h1></div>` + empty('Play a few songs and Explore fills with music like yours.');
  const arts = (await pool(names, (n) => nd('search3', { query: n, artistCount: 1, songCount: 0, albumCount: 0 }).then((j) => ndList(j, 'searchResult3', 'artist')[0]).catch(() => null), 4)).filter(Boolean);
  const infos = await pool(arts.slice(0, 4), (a) => Promise.race([nd('getArtistInfo2', { id: a.id, count: 12 }).then((j) => ({ a, inf: j.artistInfo2 || {} })).catch(() => ({ a, inf: {} })), new Promise((r) => setTimeout(() => r({ a, inf: {} }), 6000))]), 4);
  const mine = new Set(names.map((n) => firstArtist(n)));
  const sim = dedupe(infos.flatMap((x) => (x.inf.similarArtist || []).filter((s) => s.id && !mine.has(firstArtist(s.name)))).map((s) => ({ ...s, videoId: s.id })));
  let h = `<div class="ms-head"><div><div class="eyebrow">Made from your listening</div><h1>Explore</h1></div></div>`;
  const becauseRows = await pool(infos.slice(0, 3), async ({ a, inf }) => {
    const pick = (inf.similarArtist || []).filter((s) => s.id).slice(0, 4);
    const lists = await pool(pick, (s) => nd('getTopSongs', { artist: s.name, count: 6 }).then((j) => ndList(j, 'topSongs', 'song').map(fromSong)).catch(() => []), 4);
    const songs = musicPipeline(interleave(lists), { keepFirst: false, limit: 20 });
    return songs.length ? `<section class="ms-row"><div class="ms-h"><h2>Because you listen to ${esc(a.name)}</h2><a class="ms-more" href="#/artist?id=${esc(a.id)}">${esc(a.name)}</a></div>${tileRow(songs, 'Because you listen to ' + a.name)}</section>` : '';
  }, 3);
  h += becauseRows.join('');
  if (sim.length) h += `<section class="ms-row"><div class="ms-h"><h2>Artists you might like</h2></div><div class="hrow">${sim.slice(0, 16).map(artistCard).join('')}</div></section>`;
  h += `<div id="h-x-new"></div><div id="h-x-forgot"></div><div id="h-x-genre"></div>`;
  setTimeout(async () => {
    newReleases().then((rs) => { const el = $('#h-x-new'); if (el && rs.length) el.innerHTML = `<section class="ms-row"><div class="ms-h"><h2>New from artists you play</h2></div><div class="hrow">${rs.slice(0, 16).map(relCard).join('')}</div></section>`; }).catch(() => {});
    const old = new Map(), recent = recentKeys(24 * 30); LS.get('plays', []).filter((p) => !p.v && p.at < Date.now() - 30 * 864e5 && String(p.id).startsWith('nd:')).forEach((p) => { const k = normT(p.t) + '|' + firstArtist(p.a); if (recent.has(k)) return; const e = old.get(k) || { n: 0, p }; e.n++; old.set(k, e); });
    const fav = [...old.values()].filter((x) => x.n >= 2).sort((a, b) => b.n - a.n).slice(0, 20).map(({ p }) => ({ videoId: p.id, nd: true, ndId: String(p.id).slice(3), coverArt: String(p.id).slice(3), title: p.t, author: p.a, lengthSeconds: p.d }));
    const ef = $('#h-x-forgot'); if (ef && fav.length) ef.innerHTML = `<section class="ms-row"><div class="ms-h"><h2>Forgotten favourites</h2><span class="small sub">you loved these, then stopped</span></div>${tileRow(fav, 'Forgotten favourites')}</section>`;
    const g = [...taste().gen.entries()].sort((a, b) => b[1] - a[1])[0];
    if (g) { const [lib, octo] = await Promise.all([albumList('byGenre', 20, { genre: g[0] }), nd('search3', { query: g[0], songCount: 0, albumCount: 20, artistCount: 0 }).then((j) => ndList(j, 'searchResult3', 'album')).catch(() => [])]);
      const al = dedupe([...octo, ...lib].map((a) => ({ ...a, videoId: a.id }))); const eg = $('#h-x-genre'); if (eg && al.length) eg.innerHTML = `<section class="ms-row"><div class="ms-h"><h2>More ${esc(g[0])}</h2><a class="ms-more" href="#/genre?g=${encodeURIComponent(g[0])}">See all</a></div><div class="hrow">${al.map(albumCard).join('')}</div></section>`; }
  }, 0);
  return h;
};

/* ===================== Octo (not downloaded) songs, gathered from your playlists, likes and saves ===================== */
let octoC = null;
async function octoSongs() {
  if (octoC && octoC.at > Date.now() - 300e3) return octoC.l;
  const pls = await nd('getPlaylists').then((j) => ndList(j, 'playlists', 'playlist')).catch(() => []);
  const lists = await pool(pls, (p) => nd('getPlaylist', { id: p.id }).then((j) => (j.playlist.entry || [])).catch(() => []), 4);
  const st = await nd('getStarred2').then((j) => (j.starred2 || {}).song || []).catch(() => []);
  const all = uniqSongs([...lists.flat(), ...st].filter((s) => s.isExternal).map(fromSong).concat(saves().filter((s) => s.external)));
  octoC = { at: Date.now(), l: all }; return all;
}
const octoSection = (title, inner) => `<section class="ms-row octo-sec" style="margin-top:34px"><div class="ms-h"><h2><span class="octo-dot"></span>${title}</h2><span class="small sub">streamed by Octo · ♥ one to download it in FLAC</span></div>${inner}</section>`;
async function octoBrowse(q, n = 20) {
  const r = await nd('search3', { query: q, songCount: n, albumCount: 12, artistCount: 0 }).then((j) => j.searchResult3 || {}).catch(() => ({}));
  const songs = uniqSongs((r.song || []).filter((s) => s.isExternal).map(fromSong)), albums = (r.album || []).filter((a) => a.isExternal || /^ext|^dz|^yt/i.test(a.id || '') || true);
  return { songs, albums };
}

/* ===================== artist page: a banner, your story with them, their discography as a timeline ===================== */
const _artistView = views.artist;
views.artist = async (p) => {
  const id = p.get('id');
  const html = await _artistView(p);
  if (p.get('tab')) return html;
  const ar = await nd('getArtist', { id }).then((j) => j.artist).catch(() => null); if (!ar) return html;
  const info = await Promise.race([nd('getArtistInfo2', { id, count: 20 }).then((j) => j.artistInfo2 || {}).catch(() => ({})), new Promise((r) => setTimeout(() => r({}), 1500))]);
  const img = info.largeImageUrl || ndCover(ar.coverArt || 'ar-' + id, 1200);
  const fa = firstArtist(ar.name), pl = LS.get('plays', []).filter((x) => !x.v && firstArtist(x.a) === fa);
  const mins = Math.round(pl.reduce((a, x) => a + (x.d || 0), 0) / 60), byT = new Map(); pl.forEach((x) => byT.set(x.t, (byT.get(x.t) || 0) + 1));
  const fav = [...byT.entries()].sort((a, b) => b[1] - a[1])[0], first = pl[0], last = pl[pl.length - 1];
  const d = (t) => new Date(t).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  const story = pl.length ? `<section class="ar-story"><div class="eyebrow">Your story with ${esc(ar.name)}</div><div class="st-grid">
      <div><b>${pl.length}</b><span>plays</span></div><div><b>${mins >= 120 ? Math.round(mins / 60) + ' h' : mins + ' min'}</b><span>listened</span></div>
      <div><b>${esc(fav ? fav[0] : '—')}</b><span>your favourite · ${fav ? fav[1] : 0} plays</span></div><div><b>${first ? d(first.at) : '—'}</b><span>first listen here</span></div><div><b>${last ? d(last.at) : '—'}</b><span>last listen</span></div></div></section>` : '';
  const rel = (ar.album || []).slice().sort((a, b) => (a.year || 0) - (b.year || 0)), years = [...new Set(rel.map((a) => a.year || 0))];
  const timeline = rel.length > 1 ? `<section class="ms-row"><div class="ms-h"><h2>Discography timeline</h2><span class="small sub">${rel.length} releases${years[0] ? ' · ' + (years[0] || '') + '–' + (years[years.length - 1] || '') : ''}</span><button type="button" class="pill xs tl-ord" data-tlrev>${LS.get('tlNewest', true) ? 'Newest first ↓' : 'Oldest first ↓'}</button></div><div class="tline">${(LS.get('tlNewest', true) ? years.slice().reverse() : years).map((y) => `<div class="tl-yr"><div class="tl-y">${y || '—'}</div><div class="tl-items">${rel.filter((a) => (a.year || 0) === y).map((a) => `<a class="tl-it" href="#/album?id=${esc(a.id)}" title="${esc(a.name)}"><img alt="" loading="lazy" src="${esc(ndCover(a.coverArt || a.id, 300))}"><span>${esc(a.name)}</span><em>${relKind(a)}</em></a>`).join('')}</div></div>`).join('')}</div></section>` : '';
  return html.replace(/<div class="hero ar-hero">[\s\S]*?<div class="hero-in">[\s\S]*?<\/div><\/div>/, `<div class="hero ar-hero banner"><div class="ar-banner" style="background-image:url('${esc(img)}')"></div><div class="hero-in"><div class="hero-meta"><div class="eyebrow">Artist${(ar.album || []).length ? ' · in your library' : ''}</div><h1>${esc(ar.name)}</h1><div class="hero-sub">${[(ar.album || []).length + ' releases', pl.length ? 'you’ve played them ' + pl.length + ' times' : ''].filter(Boolean).join(' · ')}</div></div>`)
    .replace('<nav class="ms-tabs ar-tabs">', story + '<nav class="ms-tabs ar-tabs">').replace('<div id="ar-vids"></div>', timeline + '<div id="ar-vids"></div>');
};

/* Octo inside Browse pages */
for (const k of ['genre', 'mood', 'decade']) {
  const base = views[k];
  views[k] = async (p) => {
    const q = k === 'genre' ? p.get('g') : k === 'mood' ? p.get('m') : (p.get('d') || '') + 's';
    setTimeout(async () => { const { songs, albums } = await octoBrowse(q); const el = $('#h-octo-b'); if (!el || (!songs.length && !albums.length)) return; const kk = ctxOf(songs);
      el.innerHTML = octoSection('From Octo', (songs.length ? `<div class="songs" data-ctx="${kk}" data-from="${esc(q)}">${songs.map((v, i) => songRow(v, i)).join('')}</div>` : '') + (albums.length ? `<div class="hrow" style="margin-top:18px">${albums.map(albumCard).join('')}</div>` : '')); }, 0);
    return (await base(p)) + '<div id="h-octo-b"></div>';
  };
}
views.discover = async () => views.browse();

/* ===================== hearts, not plus signs ===================== */
SVG.like = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M12 20.5s-7.5-4.6-9.2-9.4C1.6 7.6 3.9 4.5 7.2 4.5c2 0 3.6 1.1 4.8 2.8 1.2-1.7 2.8-2.8 4.8-2.8 3.3 0 5.6 3.1 4.4 6.6-1.7 4.8-9.2 9.4-9.2 9.4z"/></svg>';
SVG.liked = '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M12 20.5s-7.5-4.6-9.2-9.4C1.6 7.6 3.9 4.5 7.2 4.5c2 0 3.6 1.1 4.8 2.8 1.2-1.7 2.8-2.8 4.8-2.8 3.3 0 5.6 3.1 4.4 6.6-1.7 4.8-9.2 9.4-9.2 9.4z"/></svg>';
MI.like = SVG.like; MI.liked = SVG.liked;

/* ===================== the glow belongs to the song ===================== */
let songColor = null;
function songGlow(v) { if (!v) return; colorOf(thumbOf(v, 'small')).then((c) => { songColor = c; if (mode === 'music' && !document.documentElement.classList.contains('np-open')) { ambCur = undefined; setAmbient(c); } }); }
const _hoverAmbient = hoverAmbient, _restAmbient = restAmbient, _ambLater = ambLater;
hoverAmbient = (src) => { if (mode !== 'music') _hoverAmbient(src); };
restAmbient = () => { if (mode === 'music') { clearTimeout(ambTimer); ambTimer = setTimeout(() => { ambCur = undefined; setAmbient(songColor); }, 120); } else _restAmbient(); };
ambLater = (src) => { if (mode === 'music') { ambPending = true; restAmbient(); return; } _ambLater(src); };

/* ===================== Esc closes whatever is open ===================== */
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  let closed = false; const shut = (c, f) => { if (c) { f(); closed = true; } };
  document.querySelectorAll('dialog[open]').forEach((d) => shut(true, () => d.close()));
  shut(!$('#pl-pop').hidden, () => { $('#pl-pop').hidden = true; });
  shut(sheet && !sheet.hidden, closeSheet);
  shut(!acctMenu.hidden, closePops);
  shut(!sug.hidden, () => { sug.hidden = true; });
  shut($('#qask') && !$('#qask').hidden, () => { $('#qask').hidden = true; });
  shut($('#peek') && !$('#peek').hidden, () => { $('#peek').hidden = true; });
  const pm = document.querySelector('.ply-menu.open'); shut(pm, () => pm.classList.remove('open'));
  shut(!$('#queue').hidden, () => { $('#queue').hidden = true; });
  if (closed) { e.preventDefault(); e.stopImmediatePropagation(); }
}, true);

/* ===================== queue: play next, or at the end? ===================== */
function askQueue(list) {
  list = (Array.isArray(list) ? list : [list]).filter(Boolean); if (!list.length) return;
  let box = $('#qask'); if (!box) { box = document.createElement('div'); box.id = 'qask'; box.className = 'qask'; box.hidden = true; document.body.appendChild(box); }
  box.innerHTML = `<div class="small sub">${list.length > 1 ? list.length + ' songs' : esc(list[0].title)}</div><button type="button" data-qa="next">${MI.next}<span>Play next</span></button><button type="button" data-qa="end">${IC.queue}<span>Add to the end of the queue</span></button>`;
  box.hidden = false; const r = box.getBoundingClientRect(); box.style.left = Math.max(10, Math.min(lastPtr.x - 20, innerWidth - r.width - 10)) + 'px'; box.style.top = Math.max(10, Math.min(lastPtr.y + 10, innerHeight - r.height - 10)) + 'px';
  box.onclick = (e) => { const b = e.target.closest('[data-qa]'); if (!b) return; box.hidden = true;
    if (b.dataset.qa === 'next') { const l = Q.list().filter((x) => !list.some((v) => v.videoId === x.videoId)); Q.save([...list.map(mini_), ...l]); toast(list.length > 1 ? list.length + ' songs play next' : 'plays next'); } else Q.addMany ? Q.addMany(list) : list.forEach((v) => Q.add(v)); };
}
document.addEventListener('pointerdown', (e) => { const b = $('#qask'); if (b && !b.hidden && !e.target.closest('#qask')) b.hidden = true; });

/* ===================== bulk select: real checkboxes, select all ===================== */
document.addEventListener('click', (e) => { const a = e.target.closest('[data-sbulk="all"]'); if (!a) return; e.stopImmediatePropagation(); const box = $('.songs.selecting'); if (!box) return; const rows = $$('.song', box), all = rows.every((r) => r.classList.contains('sel')); rows.forEach((r) => r.classList.toggle('sel', !all)); updSBulk(); a.textContent = all ? 'Select all' : 'Select none'; }, true);

/* ===================== music sidebar: grouped like the video side, music's own look ===================== */
async function renderSideLib() {
  const box = document.getElementById('side-lib'); if (!box) return;
  const open = LS.get('sideOpen', {}), isOpen = (k, d) => (open[k] ?? d);
  const grp = (k, title, icon, inner, count, href, def) => `<div class="sgrp m ${isOpen(k, def) ? 'open' : ''}" data-sg="${k}"><div class="sgh dir"><a href="${href}" class="sgl">${icon}<span>${title}</span></a>${count ? `<b class="cnt">${count}</b>` : ''}<button type="button" class="sgx" aria-label="Expand ${title}">${IC.chev}</button></div><div class="sgb">${inner}</div></div>`;
  const sub = (href, img, t, round) => `<a class="dir sub" href="${href}"><img alt="" loading="lazy" class="sb-img ${round ? 'round' : ''}" src="${esc(img)}"><span>${esc(t)}</span></a>`;
  const lib = [['#/mlib?tab=songs', IC.music, 'Songs'], ['#/mlib?tab=albums', IC.album, 'Albums'], ['#/mlib?tab=artists', IC.channel, 'Artists'], ['#/mlib?tab=loved', SVG.like, 'Liked songs'], ['#/mlib?tab=saves', IC.save, 'Saved for later'], ['#/mlib?tab=smart', IC.list, 'Smart playlists'], ['#/mlib?tab=recent', IC.later, 'Recently added']].map(([h, i, t]) => `<a class="dir sub" href="${h}">${i}<span>${t}</span></a>`).join('');
  const pls = await nd('getPlaylists').then((j) => ndList(j, 'playlists', 'playlist')).catch(() => []);
  const plHtml = pls.map((p) => { const c = plCover('nd', p.id) || ((plCov[p.id] || {}).c || [])[0]; return sub('#/ndpl?id=' + p.id, c ? (/^(\/|http|data:)/.test(c) ? c : ndCover(c, 96)) : ndCover(p.coverArt || p.id, 96), p.name); }).join('');
  const names = topArtistNames(120, 8);
  const arts = (await pool(names, (n) => nd('search3', { query: n, artistCount: 1, songCount: 0, albumCount: 0 }).then((j) => ndList(j, 'searchResult3', 'artist')[0]).catch(() => null), 4)).filter(Boolean);
  box.innerHTML = grp('mlib', 'Library', IC.music, lib, 0, '#/mlib?tab=songs', true) + grp('mpl', 'Playlists', IC.list, plHtml || '<div class="small sub" style="padding:6px 12px">No playlists yet</div>', pls.length, '#/mlib?tab=playlists', true) + (arts.length ? grp('mart', 'Your artists', IC.channel, arts.map((a) => sub('#/artist?id=' + a.id, ndCover(a.coverArt || 'ar-' + a.id, 96), a.name, true)).join(''), 0, '#/mlib?tab=artists', false) : '');
}

/* ===================== search: the best match on top, artists + related, playlists ===================== */
const simQ = (q, s) => { q = normT(q); s = normT(s); if (!q || !s) return 0; if (q === s) return 3; if (s.startsWith(q)) return 2.2; if (s.includes(q)) return 1.6; if (q.includes(s) && s.length > 3) return 1.4; const w = String(q).match(/.{1,3}/g) || []; return w.filter((x) => s.includes(x)).length / Math.max(1, w.length); };
async function musicSearchView(q, qs) {
  const tab = hashParams().get('tab') || '';
  const sr = await Promise.race([nd('search3', { query: q, songCount: 30, albumCount: 18, artistCount: 12 }).then((j) => j.searchResult3 || {}).catch(() => ({})), new Promise((r) => setTimeout(() => r(null), 7000))]) || {};
  // spelling aside: when the exact words find little, each longer word is searched on its own too
  if ((sr.song || []).filter((x) => soundsLike(x.title, q)).length < 4) {
    const words = q.toLowerCase().split(/\s+/).filter((w) => w.length >= 3).sort((a, b) => b.length - a.length).slice(0, 2);
    const more = await Promise.all(words.map((w) => nd('search3', { query: w, songCount: 40, albumCount: 6, artistCount: 4 }).then((j) => j.searchResult3 || {}).catch(() => ({}))));
    const mg = (k) => { const z = new Set(); return [...(sr[k] || []), ...more.flatMap((m) => m[k] || [])].filter((x) => !z.has(x.id) && z.add(x.id)); };
    sr.song = mg('song'); sr.album = mg('album'); sr.artist = mg('artist');
  }
  const { songs, albums, artists } = rankSearchWeb(q, uniqSongs((sr.song || []).map(fromSong)), sr.album || [], (sr.artist || []).filter((a) => a.name));
  const tabs = [['', 'All'], ['songs', 'Songs'], ['albums', 'Albums'], ['artists', 'Artists'], ['playlists', 'Playlists'], ['videos', 'Videos']].map(([k, n]) => `<a class="ms-tab ${k === tab ? 'on' : ''}" href="#/search?${new URLSearchParams({ q, ...(k ? { tab: k } : {}) })}">${n}</a>`).join('');
  let h = `<div class="ms-head"><h1>${esc(q)}</h1><nav class="ms-tabs">${tabs}</nav></div>`;
  const kS = ctxOf(songs), songRows = (l, n) => `<div class="songs ms-songs" data-ctx="${kS}" data-solo="1" data-from="Search">${l.slice(0, n).map((v, i) => songRow(v, i, { album: true })).join('')}</div>`;
  const plSlot = '<div id="h-ms-pl"></div>';
  setTimeout(() => fillSearchPlaylists(q, tab === 'playlists'), 0);
  if (tab === 'videos') { h += `<div id="ms-yt"><div class="skel" style="height:260px"></div></div>`; setTimeout(async () => { const res = await api('/api/v1/search?' + qs, { auth: false }).catch(() => []); const el = $('#ms-yt'); if (!el) return; const vids = res.filter((r) => r.type === 'video' && !isShort(r) && !NOT_A_SONG.test(r.title || '')); el.innerHTML = vids.length ? `<div class="grid" data-mplay="1" id="sgrid">${vids.map((v) => card(v, { prompt: false })).join('')}</div><div class="sentinel mono small sub" data-qs="${esc(qs.toString())}" data-music="1">loading more…</div>` : empty('No music videos found.'); setupInfinite(); }, 0); return h; }
  if (tab === 'playlists') return h + plSlot;
  if (!songs.length && !albums.length && !artists.length) return h + empty('Nothing in your library or Octo for “' + esc(q) + '”. Try the Videos tab.') + plSlot;
  if (tab === 'songs') return h + songRows(songs, 30);
  if (tab === 'albums') return h + albumGrid(albums);
  if (tab === 'artists') return h + `<div class="grid six">${artists.map(artistCard).join('')}</div>`;
  // which kind of thing did you most likely mean?
  const cand = [];
  songs.slice(0, 5).forEach((s, i) => cand.push({ k: 'song', s: Math.max(simQ(q, s.title), simQ(q, s.title + ' ' + s.author) * 0.95) - i * 0.05 + 0.05, v: s }));
  artists.slice(0, 3).forEach((a, i) => cand.push({ k: 'artist', s: simQ(q, a.name) - i * 0.05, v: a }));
  albums.slice(0, 3).forEach((a, i) => cand.push({ k: 'album', s: simQ(q, a.name) - i * 0.05 - 0.02, v: a }));
  const best0 = cand.sort((a, b) => b.s - a.s)[0], best = best0 && best0.s >= 0.75 ? best0 : null;
  let top = '';
  if (best && best.k === 'song') { const s = best.v, i = songs.indexOf(s);
    top = `<div class="best-card song" data-ctx="${kS}" data-bi="${i}"><img alt="" src="${esc(thumbOf(s, 'hqdefault'))}" class="best-glow-src"><div class="best-body"><div class="best-m"><span class="kind">Song</span>${s.external ? '<span class="kind octo">Octo</span>' : ''}</div><div class="best-t">${esc(s.title)}</div><div class="best-sub"><a href="#/artist?id=${esc(s.artistId || '')}">${esc(s.author)}</a>${s.album ? ` · <a href="#/album?id=${esc(s.albumId)}">${esc(s.album)}</a>` : ''}${s.year ? ' · ' + s.year : ''}</div><div class="best-sub small">${esc(fmtDur(s.lengthSeconds))}${s.qualityText ? ' · ' + esc(s.qualityText.split(' · ').slice(0, 2).join(' · ')) : ''}</div>
      <div class="best-acts"><button type="button" class="act big" data-bplay="${kS}" data-bi="${i}" aria-label="Play">${SVG.play}</button><button type="button" class="act" data-bq="${kS}" data-bi="${i}" title="Add to queue">${IC.queue}</button><button type="button" class="act" data-blike="${esc(s.videoId)}" title="Like">${isLiked(s) ? SVG.liked : SVG.like}</button></div></div></div>`; }
  else if (best && best.k === 'artist') { const a = best.v; top = `<div class="best-card" data-href="#/artist?id=${esc(a.id)}"><img alt="" class="round best-glow-src" src="${esc(ndCover(a.coverArt || 'ar-' + a.id, 300))}"><div class="best-body"><div class="best-m"><span class="kind">Artist</span></div><div class="best-t">${esc(a.name)}</div>${a.albumCount ? `<div class="best-sub">${a.albumCount} albums</div>` : ''}<div class="best-acts"><button type="button" class="act big" data-arradio="${esc(a.id)}" data-name="${esc(a.name)}" aria-label="Artist radio">${SVG.play}</button></div></div></div>`; }
  else if (best) { const a = best.v; top = `<div class="best-card" data-href="#/album?id=${esc(a.id)}"><img alt="" class="best-glow-src" src="${esc(ndCover(a.coverArt || a.id, 300))}"><div class="best-body"><div class="best-m"><span class="kind">Album</span></div><div class="best-t">${esc(a.name)}</div><div class="best-sub">${esc(a.artist || '')}${a.year ? ' · ' + a.year : ''}</div><div class="best-acts"><button type="button" class="act big" data-alplay="${esc(a.id)}" aria-label="Play">${SVG.play}</button></div></div></div>`; }
  h += `<div class="ms-top">${top ? `<section class="ms-best"><h2>Top result</h2>${top}</section>` : ''}${songs.length ? `<section class="ms-songsec"><div class="ms-h"><h2>Songs</h2>${songs.length > 5 ? `<a class="ms-more" href="#/search?${new URLSearchParams({ q, tab: 'songs' })}">See all</a>` : ''}</div>${songRows(songs, 5)}</section>` : ''}</div>`;
  // artists: the ones you searched, the artist of the song you found, and people like them
  const seen = new Set(), artRow = [];
  const pushA = (a) => { if (a && a.id && !seen.has(a.id)) { seen.add(a.id); artRow.push(a); } };
  artists.forEach(pushA); songs.slice(0, 3).forEach((s) => s.artistId && pushA({ id: s.artistId, name: String(s.author).split(/,|&/)[0].trim(), coverArt: 'ar-' + s.artistId }));
  const artSec = artRow.length ? `<section class="ms-row"><div class="ms-h"><h2>Artists</h2></div><div class="hrow" id="ms-arts">${artRow.map(artistCard).join('')}</div></section>` : '';
  const seedA = (best && best.k === 'artist' && best.v.id) || (songs[0] && songs[0].artistId) || (artists[0] && artists[0].id);
  if (seedA) nd('getArtistInfo2', { id: seedA, count: 10 }).then((j) => { const el = $('#ms-arts'); if (!el) return; const more = ((j.artistInfo2 || {}).similarArtist || []).filter((a) => a.id && !seen.has(a.id)); if (more.length) el.closest('section').insertAdjacentHTML('afterend', `<section class="ms-row"><div class="ms-h"><h2>Related artists</h2></div><div class="hrow">${more.map(artistCard).join('')}</div></section>`); }).catch(() => {});
  const albSec = albums.length ? `<section class="ms-row"><div class="ms-h"><h2>Albums</h2>${albums.length > 6 ? `<a class="ms-more" href="#/search?${new URLSearchParams({ q, tab: 'albums' })}">See all</a>` : ''}</div><div class="hrow">${albums.slice(0, 12).map(albumCard).join('')}</div></section>` : '';
  h += best && best.k === 'album' ? albSec + artSec : artSec + albSec;
  setTimeout(() => { const img = $('.best-glow-src'); if (img) colorOf(img.src).then((c) => { const b = $('.best-card'); if (b && c) b.style.setProperty('--bg-c', `rgb(${c})`); }); }, 0);
  return h + plSlot;
}
/* search ranking: relevance tier first (exact > strong > partial), then a modest lift from what you actually do —
   artists you play, songs you played or liked, results you picked before — and a push down for what you keep skipping */
/* how a word sounds, so Hinglish spellings meet: aaja = ajaa, shaam = sham, pyaar = pyar */
function phon(w) { let x = String(w || '').toLowerCase().replace(/ph/g, 'f').replace(/w/g, 'v').replace(/z/g, 'j').replace(/q/g, 'k').replace(/ck/g, 'k').replace(/sh/g, 's').replace(/ee/g, 'i').replace(/oo/g, 'u');
  return x.replace(/([bcdgjkpt])h/g, '$1').replace(/(.)\1+/g, '$1').replace(/y$/, 'i').replace(/ya/g, 'a'); }
function near1(a, b) { if (Math.abs(a.length - b.length) > 1) return false; let i = 0, j = 0, e = 0;
  while (i < a.length && j < b.length) { if (a[i] === b[j]) { i++; j++; continue; } if (++e > 1) return false; if (a.length > b.length) i++; else if (a.length < b.length) j++; else { i++; j++; } }
  return e + (a.length - i) + (b.length - j) <= 1; }
function soundsLike(title, q) { const tw = String(title || '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean).map(phon), qw = String(q || '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((x) => x.length > 1).map(phon);
  return qw.length > 0 && qw.every((t) => tw.some((w) => w === t || w.startsWith(t) || (t.length >= 4 && near1(w, t)))); }
function rankSearchWeb(q, songs, albums, artists) {
  const norm = (x) => String(x || '').toLowerCase().replace(/[^\p{L}\p{N} ]/gu, ' ').split(' ').filter(Boolean);
  let qt = norm(q).filter((t) => t.length > 1); if (!qt.length) qt = norm(q); const qj = qt.join(' ');
  const plays = new Map(), songPlays = new Map();
  LS.get('plays', []).forEach((o) => { songPlays.set(o.id, (songPlays.get(o.id) || 0) + 1); String(o.a || '').split(',').forEach((n) => { const k = n.trim().toLowerCase(); if (k) plays.set(k, (plays.get(k) || 0) + 1); }); });
  const picked = new Set((LS.get('shistItems', []) || []).map((x) => x.id));
  const qp = qt.map(phon), qpj = qp.join(' ');
  const rel = (title, other) => { if (!qt.length) return 1; const tw = norm(title), ow = norm(other), tp = tw.map(phon), op = ow.map(phon); let h = 0;
    qt.forEach((t, n) => { const pq = qp[n]; h += tw.includes(t) ? 1 : tw.some((w) => w.startsWith(t)) ? 0.85 : tp.includes(pq) ? 0.8 : (pq.length >= 3 && tp.some((w) => w.startsWith(pq))) ? 0.7
      : (pq.length >= 4 && tp.some((w) => near1(w, pq))) ? 0.65 : ow.some((w) => w.startsWith(t)) ? 0.6 : op.includes(pq) ? 0.5 : 0; });
    if (tp.join(' ') === qpj) h += 0.3 * qt.length; const tj = tw.join(' '); return h / qt.length + (tj === qj ? 0.4 : tj.startsWith(qj) ? 0.2 : 0); };
  const fan = (names) => Math.max(0, ...String(names || '').split(/,|&/).map((n) => Math.min(1, (plays.get(n.trim().toLowerCase()) || 0) / 6)));
  const tier = (r) => (r >= 1.3 ? 3 : r >= 1 ? 2 : r >= 0.8 ? 1 : 0);
  const pick = (l, f) => { const sc = l.map((x) => [x, ...f(x)]), good = sc.filter((s) => s[1] >= 0.6); return (good.length ? good : sc.slice(0, 3)).sort((a, b) => tier(b[1]) - tier(a[1]) || (b[1] + b[2]) - (a[1] + a[2])).map((s) => s[0]); };
  return {
    songs: pick(songs, (v) => [rel(v.title, (v.author || '') + ' ' + (v.album || '')), 0.3 * fan(v.author) + 0.15 * Math.min(1, (songPlays.get(v.videoId) || 0) / 4) + (isLiked(v) ? 0.15 : 0) + (picked.has(v.videoId) || picked.has(String(v.videoId).slice(3)) ? 0.12 : 0) - 0.3 * skipPen(v)]),
    albums: pick(albums, (a) => [rel(a.name, a.artist), 0.3 * fan(a.artist)]),
    artists: pick(artists, (a) => [rel(a.name, ''), 0.3 * fan(a.name)]),
  };
}
/* skips (a song left within 30 s), one list with the phone (server key "skips") */
var skipsW = LS.get('skipsW', { ids: {}, artists: {} }); Cloud.get('skips').then((s) => { if (s && s.ids) { skipsW = s; LS.set('skipsW', s); } }).catch(() => {});
function skipKey(v) { return String((v && v.author) || '').split(/,|&/)[0].trim().toLowerCase(); }
function skipPen(v) { if (!skipsW) return 0; return Math.min(1, ((skipsW.ids || {})[v.videoId] || 0) * 0.35 + Math.max(0, ((skipsW.artists || {})[skipKey(v)] || 0) - 2) * 0.06); }
document.addEventListener('click', (e) => { if (!e.target.closest('[data-np="next"]')) return; try { const pl = P(), v = pl && pl.current; if (!v || !v.nd || !(pl.currentTime > 0 && pl.currentTime < 30) || !(pl.duration > 60)) return;
  skipsW.ids = skipsW.ids || {}; skipsW.artists = skipsW.artists || {}; skipsW.ids[v.videoId] = (skipsW.ids[v.videoId] || 0) + 1; const k = skipKey(v); if (k) skipsW.artists[k] = (skipsW.artists[k] || 0) + 1; LS.set('skipsW', skipsW); Cloud.set('skips', skipsW, 1500); } catch {} }, true);
/* "Not interested" from the phone or here: shared server list "vblock" */
function setHideShorts(h) {
  hideShortsW = !!h; LS.set('shortsInFeed', !h); document.documentElement.classList.toggle('no-shorts', !!h);
  if (h) shortsIndex().catch(() => {});   // knows every subscribed channel's Shorts, so longer ones are caught too
  if (token) Cloud.get('appprefs').then((o) => { o = o && typeof o === 'object' ? o : {}; if (o.hs !== !!h) { o.hs = !!h; Cloud.set('appprefs', o, 500); } }).catch(() => {});
}
document.documentElement.classList.toggle('no-shorts', hideShortsW);
if (token) Cloud.get('appprefs').then((o) => { if (o && typeof o.hs === 'boolean' && o.hs !== hideShortsW) { hideShortsW = o.hs; LS.set('shortsInFeed', !o.hs); document.documentElement.classList.toggle('no-shorts', o.hs); if (o.hs) shortsIndex().catch(() => {}); route(); } else if (hideShortsW) shortsIndex().catch(() => {}); }).catch(() => {});
var vblock = LS.get('vblockW', { ids: [], chans: [] }); Cloud.get('vblock').then((b) => { if (b && (b.ids || b.chans)) { vblock = b; LS.set('vblockW', b); } }).catch(() => {});
function vBlocked(v) { return !!v && !!vblock && (((vblock.ids || []).includes(v.videoId)) || !!(v.authorId && (vblock.chans || []).includes(v.authorId))); }
async function fillSearchPlaylists(q, all) {
  const [nds, yts, comm] = await Promise.all([nd('getPlaylists').then((j) => ndList(j, 'playlists', 'playlist')).catch(() => []), myPlaylists().catch(() => []), api('/api/v1/search?' + new URLSearchParams({ q, type: 'playlist', region: 'IN' }), { auth: false }).catch(() => [])]);
  const mineN = nds.filter((p) => simQ(q, p.name) >= 1), mineY = yts.filter((p) => simQ(q, p.title) >= 1);
  const c = (comm || []).filter((p) => p.type === 'playlist' && p.videoCount >= 5 && p.videoCount <= 300 && !NOT_A_SONG.test(p.title || '')).slice(0, all ? 30 : 10);
  const el = $('#h-ms-pl'); if (!el || (!mineN.length && !mineY.length && !c.length)) { if (el && all) el.innerHTML = empty('No playlists found.'); return; }
  el.innerHTML = `<section class="ms-row"><div class="ms-h"><h2>Playlists</h2></div><div class="${all ? 'grid six' : 'hrow'}">${mineN.map(ndPlCard).join('')}${mineY.map((p) => ytPlCard(p, 'yours')).join('')}${c.map((p) => ytPlCard(p, 'community')).join('')}</div></section>`;
  fillPlCovers(el).catch(() => {});
}
view.addEventListener('click', (e) => {
  const t = e.target;
  const bp = t.closest('[data-bplay]'); if (bp) { e.stopPropagation(); const l = songCtx.get(bp.dataset.bplay) || []; return playMusic(l[+bp.dataset.bi], { from: 'Search' }); }
  const bq = t.closest('[data-bq]'); if (bq) { e.stopPropagation(); return askQueue((songCtx.get(bq.dataset.bq) || [])[+bq.dataset.bi]); }
  const bl = t.closest('[data-blike]'); if (bl) { e.stopPropagation(); const v = vstore.get(bl.dataset.blike); return toggleLike(v).then(() => { bl.innerHTML = isLiked(v) ? SVG.liked : SVG.like; }); }
  const bc = t.closest('.best-card.song'); if (bc && !t.closest('a,button')) { e.stopPropagation(); const l = songCtx.get(bc.dataset.ctx) || []; return playMusic(l[+bc.dataset.bi], { from: 'Search' }); }
}, true);

/* ===================== home: a personal banner, a featured pick, your numbers ===================== */
function weekStats() {
  const now = Date.now(), wk = LS.get('plays', []).filter((p) => !p.v && p.at > now - 7 * 864e5);
  const L = LS.get('listen', {}), day = (d) => new Date(now - d * 864e5).toISOString().slice(0, 10);
  let secs = 0; for (let d = 0; d < 7; d++) { const r = L[day(d)] || {}; secs += (r.library || 0) + (r.octo || 0) + (r.ytmusic || 0); }
  const art = new Map(); wk.forEach((p) => { const n = String(p.a || '').split(/,|&| x | feat/i)[0].trim(); if (n) art.set(n, (art.get(n) || 0) + 1); });
  const topA = [...art.entries()].sort((a, b) => b[1] - a[1])[0];
  let streak = 0; for (let d = 0; d < 60; d++) { const r = L[day(d)] || {}; if ((r.library || 0) + (r.octo || 0) + (r.ytmusic || 0) > 60) streak++; else if (d > 0) break; }
  return { hours: secs / 3600, songs: wk.length, artists: art.size, topA, streak };
}
function homeLine(st) {
  const hr = new Date().getHours(), day = new Date().toLocaleDateString('en-IN', { weekday: 'long' }), name = LS.get('dispName', '') || userName();
  const greet = hr < 4 ? `Still up, ${name}?` : hr < 12 ? `Morning, ${name}.` : hr < 17 ? `Afternoon, ${name}.` : hr < 21 ? `Evening, ${name}.` : `Late ${day} night, ${name}.`;
  const sub = st.topA && st.topA[1] >= 3 ? `You’ve had ${st.topA[0]} on repeat this week — ${st.topA[1]} plays.` : st.songs ? `${st.songs} songs this week. Here’s where to pick up.` : 'Fresh week. Let’s find something good.';
  return { greet, sub };
}
async function homeFeature() {
  const names = topArtistNames(60, 5);
  const rel = await Promise.race([newReleases().catch(() => []), new Promise((r) => setTimeout(() => r([]), 2500))]);
  const fresh = (rel || []).find((r) => names.some((n) => firstArtist(n) === firstArtist(r.artist || '')));
  if (fresh) return { kind: 'New from ' + fresh.artist, html: relCard(fresh), title: fresh.title || fresh.name, sub: fresh.artist, img: (fresh.cover || ''), rel: fresh };
  for (const n of names) {
    const a = await nd('search3', { query: n, artistCount: 1, songCount: 0, albumCount: 0 }).then((j) => ndList(j, 'searchResult3', 'artist')[0]).catch(() => null); if (!a) continue;
    const ar = await nd('getArtist', { id: a.id }).then((j) => j.artist).catch(() => null); const al = ar && (ar.album || []).sort((x, y) => (y.year || 0) - (x.year || 0))[0];
    if (al) return { kind: 'Because you play ' + a.name, title: al.name, sub: [a.name, al.year].filter(Boolean).join(' · '), img: ndCover(al.coverArt || al.id, 600), href: '#/album?id=' + al.id, alId: al.id };
  }
  return null;
}
const _musicHome = views.music;
views.music = async (p) => {
  const html = await _musicHome(p), st = weekStats(), ln = homeLine(st);
  setTimeout(async () => { const f = await homeFeature().catch(() => null), el = $('#h-feature'); if (!el) return; if (!f) { el.remove(); return; }
    el.innerHTML = f.rel ? `<div class="hf-tag">${esc(f.kind)}</div>${f.html}` : `<a class="hf-card" href="${f.href}"><img alt="" src="${esc(f.img)}"><div><div class="hf-tag">${esc(f.kind)}</div><div class="hf-t">${esc(f.title)}</div><div class="hf-s">${esc(f.sub)}</div></div><button type="button" class="act big" data-alplay="${esc(f.alId)}" aria-label="Play">${SVG.play}</button></a>`;
    const img = el.querySelector('img'); if (img) colorOf(img.src).then((c) => { const b = $('.home-banner'); if (b && c) b.style.setProperty('--hb', `rgb(${c})`); }); }, 0);
  const banner = `<section class="home-banner"><div class="hb-glow"></div><div class="hb-main"><div class="mono small hb-prompt">adi@yt:~/music$ <span>whoami</span></div><h1>${esc(ln.greet)}</h1><p>${esc(ln.sub)}</p>
      <div class="chips"><button class="pill sm on" type="button" id="nd-radio">∞ Shuffle my library</button><a class="pill sm" href="#/browse">Browse</a><button class="pill sm" type="button" id="home-edit">${IC.edit} Edit home</button></div></div>
    <div class="hb-feature" id="h-feature"><div class="skel" style="height:150px;border-radius:12px"></div></div>
    <div class="hb-stats"><div><b>${st.hours >= 10 ? Math.round(st.hours) : st.hours.toFixed(1)}h</b><span>listened this week</span></div><div><b>${st.songs}</b><span>songs played</span></div><div><b>${st.artists}</b><span>artists</span></div><div><b>${st.streak}</b><span>day streak</span></div></div></section>`;
  return html.replace(/<div class="m-hero home-hero">[\s\S]*?<\/div><\/div>/, banner);
};

/* ===================== jump back in: what you actually played, library or Octo ===================== */
const _homeRowHtml = homeRowHtml;
homeRowHtml = async (r) => {
  if (r.id !== 'recent') return _homeRowHtml(r);
  const seen = new Set(), l = [];
  for (const p of LS.get('plays', []).slice().reverse()) { if (p.v || !p.id) continue; const k = normT(p.t) + '|' + firstArtist(p.a); if (seen.has(k)) continue; seen.add(k);
    const v = vstore.get(p.id) || (String(p.id).startsWith('nd:') ? { videoId: p.id, nd: true, ndId: String(p.id).slice(3), coverArt: String(p.id).slice(3), title: p.t, author: p.a, lengthSeconds: p.d } : { videoId: p.id, title: p.t, author: p.a, lengthSeconds: p.d });
    l.push(v); if (l.length >= 24) break; }
  return l.length ? tileRow(l, 'Jump back in') : _homeRowHtml(r);
};

/* ===================== Now Playing art: the small (already cached) cover first, the sharp one when it lands ===================== */
const _setNPArt = setNPArt;
setNPArt = (v) => {
  const bg = document.getElementById('npf-bg'); if (!bg || !v) return;
  const big = thumbOf(v, v.nd ? 'hqdefault' : 'maxresdefault'); if (viz.src === big) return; viz.src = big;
  const small = thumbOf(v, 'mqdefault'); bg.querySelectorAll('img').forEach((i) => { i.src = small; });
  const im = new Image(); im.onload = () => { if (viz.src === big) bg.querySelectorAll('img').forEach((i) => { i.src = big; }); }; im.src = big;
};

/* ===================== player bar: add-to-playlist, the next song on top and clickable ===================== */
npbar.addEventListener('click', (e) => {
  const sv = e.target.closest('[data-np="save"]'); if (sv) { e.stopPropagation(); const v = P().current; if (v) openSave(v, sv); return; }
  if (e.target.closest('#npb-next')) { e.stopPropagation(); P().next(); }
}, true);

/* ===================== palette from an image (for the artist banner) ===================== */
function paletteOf(src) {
  return new Promise((res) => { const img = new Image(); img.crossOrigin = 'anonymous'; img.onload = () => { try {
    const c = document.createElement('canvas'); c.width = c.height = 24; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0, 24, 24); const d = x.getImageData(0, 0, 24, 24).data, px = [];
    for (let i = 0; i < d.length; i += 16) { const r = d[i], g = d[i + 1], b = d[i + 2], mx = Math.max(r, g, b), mn = Math.min(r, g, b); px.push({ r, g, b, s: mx ? (mx - mn) / mx : 0, l: mx }); }
    px.sort((a, b) => b.s * (b.l > 40) - a.s * (a.l > 40)); const out = [];
    for (const p of px) { if (out.every((q) => Math.abs(q.r - p.r) + Math.abs(q.g - p.g) + Math.abs(q.b - p.b) > 90)) out.push(p); if (out.length === 3) break; }
    while (out.length < 3) out.push(out[0] || { r: 90, g: 60, b: 160 });
    res(out.map((p) => { const k = Math.min(1.6, 220 / Math.max(p.r, p.g, p.b, 1)); return `rgb(${Math.round(p.r * k)},${Math.round(p.g * k)},${Math.round(p.b * k)})`; }));
  } catch { res(null); } }; img.onerror = () => res(null); img.src = src; });
}

/* ===================== artist banner: the artist's own colours, glowing; their photo in the corner ===================== */
const _artistV2 = views.artist;
views.artist = async (p) => {
  let html = await _artistV2(p); if (p.get('tab')) return html;
  const id = p.get('id'), ar = await nd('getArtist', { id }).then((j) => j.artist).catch(() => null); if (!ar) return html;
  const photo = ndCover(ar.coverArt || 'ar-' + id, 600);
  setTimeout(async () => {
    const alb = (ar.album || [])[0], cov = alb ? ndCover(alb.coverArt || alb.id, 300) : '';
    const grey = (c) => { const s = String(c); let v; if (s[0] === '#') { const h = s.slice(1); v = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)); } else v = (s.match(/\d+(\.\d+)?/g) || []).slice(0, 3).map(Number); return v.length < 3 || Math.max(...v) - Math.min(...v) < 18; };
    const raw = '/nd/rest/getCoverArt?' + ndQ() + 'id=' + encodeURIComponent(ar.coverArt || 'ar-' + id);
    const ph = await fetch(raw).then(async (r) => { const b = await r.blob(); return !r.ok || !String(b.type).startsWith('image') || b.size < 600 || b.size === 11824; }).catch(() => false);
    let pal = ph ? null : await paletteOf(photo); const noPhoto = ph || !pal || !pal.length || pal.every(grey);
    if (noPhoto && cov) { pal = await paletteOf(cov); const im = $('.ar-photo'); if (im) { const d = document.createElement('div'); d.className = 'ar-photo ar-grad'; d.style.setProperty('--cov', `url("${cov}")`); d.innerHTML = `<span>${esc((ar.name || '?').trim().charAt(0).toUpperCase())}</span>`; im.replaceWith(d); } }
    const b = $('.ar-art'); if (b && pal) pal.forEach((c, i) => b.style.setProperty('--p' + (i + 1), c)); }, 0);
  html = html.replace(/<div class="hero ar-hero banner">[\s\S]*?<div class="hero-in">([\s\S]*?)<\/div><\/div>/, (m, inner) => `<div class="hero ar-hero banner v2"><div class="ar-art"><i></i><i></i><i></i><b></b></div><div class="hero-in"><img class="ar-photo" alt="" src="${esc(photo)}">${inner}</div></div>`);
  setTimeout(() => $$('.ar-rel').forEach(async (el) => { const m = el.querySelector('.m'); if (!m || !/\b0 songs\b/.test(m.textContent)) return; const a = await nd('getAlbum', { id: el.querySelector('[data-relopen]').dataset.relopen }).then((j) => j.album).catch(() => null); if (!a) return; const n = (a.song || []).length, d = (a.song || []).reduce((x, s) => x + (s.duration || 0), 0); m.textContent = [a.year, n + (n === 1 ? ' song' : ' songs'), fmtDur(d)].filter(Boolean).join(' · '); }), 0);
  return html.replace(/\b0 songs · 0:00/g, '').replace(/ · 0 songs/g, '');
};

/* search inside an artist: their whole catalogue, not just what's on screen */
let arFindT = null;
view.addEventListener('input', (e) => {
  if (!e.target.matches('[data-arfind]') || curRoute() !== 'artist' || hashParams().get('tab')) return; e.stopImmediatePropagation();
  const q = e.target.value.trim(), id = hashParams().get('id'); clearTimeout(arFindT);
  const rest = $$('.ar-over, .ms-row, #ar-about, #ar-vids, .ar-story', view), out = $('#ar-results') || (() => { const d = document.createElement('div'); d.id = 'ar-results'; $('.ar-tabs').after(d); return d; })();
  if (!q) { rest.forEach((x) => (x.style.display = '')); out.innerHTML = ''; return; }
  rest.forEach((x) => (x.style.display = 'none')); out.innerHTML = '<div class="small sub" style="padding:10px 0">searching…</div>';
  arFindT = setTimeout(async () => {
    const name = ($('.ar-hero h1') || {}).textContent || '';
    const r = await nd('search3', { query: q, songCount: 60, albumCount: 20, artistCount: 0 }).then((j) => j.searchResult3 || {}).catch(() => ({}));
    const fa = firstArtist(name), songs = uniqSongs((r.song || []).map(fromSong).filter((s) => s.artistId === id || normT(s.author).includes(fa))), albums = (r.album || []).filter((a) => a.artistId === id || normT(a.artist || '').includes(fa)), k = ctxOf(songs);
    out.innerHTML = (songs.length ? `<section class="ms-row"><div class="ms-h"><h2>Songs by ${esc(name)} matching “${esc(q)}”</h2></div><div class="songs" data-ctx="${k}" data-from="${esc(name)}">${songs.map((v, i) => songRow(v, i)).join('')}</div></section>` : '') + (albums.length ? `<section class="ms-row"><div class="ms-h"><h2>Albums</h2></div><div class="hrow">${albums.map(albumCard).join('')}</div></section>` : '') || empty(`Nothing by ${esc(name)} matches “${esc(q)}”.`);
  }, 250);
}, true);

/* ===================== album: “About this album” under the artwork ===================== */
const _albumV2 = views.album;
views.album = async (p) => {
  const html = await _albumV2(p), id = p.get('id');
  setTimeout(async () => { const inf = await nd('getAlbumInfo2', { id }).then((j) => j.albumInfo || {}).catch(() => ({})); const el = $('#al-about'); if (!el) return;
    const notes = (inf.notes || '').replace(/<a [^>]*>.*?<\/a>/gi, '').replace(/<[^>]+>/g, '').replace(/\s*Read more on Last\.fm\.?/i, '').trim();
    if (notes) el.innerHTML = `<h3>About this album</h3><p class="clamp">${esc(notes)}</p>${notes.length > 300 ? '<button type="button" class="linkish small" data-more-about>Read more</button>' : ''}${inf.lastFmUrl ? `<a class="ms-more" href="${esc(inf.lastFmUrl)}" target="_blank" rel="noopener">last.fm ↗</a>` : ''}`; else el.remove(); }, 0);
  return html.replace('<div class="alb2-people">', '<div class="alb2-about" id="al-about"></div><div class="alb2-people">');
};
view.addEventListener('click', (e) => { const m = e.target.closest('[data-more-about]'); if (m) { const p = m.previousElementSibling; p.classList.toggle('clamp'); m.textContent = p.classList.contains('clamp') ? 'Read more' : 'Show less'; } });

/* ===================== playlist page in the album layout ===================== */
views.ndpl = async (p) => {
  const id = p.get('id'), pl = (await nd('getPlaylist', { id })).playlist, all = (pl.entry || []).map(fromSong);
  all.forEach((v, i) => { v.plIndex = i; });
  const k = ctxOf(all), covers = all.map((s) => ndCover(s.coverArt, 300)), desc = plDesc('nd', id, pl.comment || ''), dur = all.reduce((a, s) => a + s.lengthSeconds, 0);
  window.__plCtx = { kind: 'nd', id, name: pl.name, desc, covers };
  const people = new Map(); all.forEach((s) => { const n = String(s.author || '').split(/,|&/)[0].trim(); if (n) { const e = people.get(n) || { n: 0, id: s.artistId }; e.n++; people.set(n, e); } });
  const topP = [...people.entries()].sort((a, b) => b[1].n - a[1].n).slice(0, 8);
  const cov = plCover('nd', id);
  return `<div class="alb2"><div class="alb2-main">
      <div class="eyebrow">Playlist${all.some((s) => s.external) ? ' · with Octo songs' : ''}</div><h1 class="alb2-t">${esc(pl.name)}</h1>
      ${desc ? `<p class="pl-desc">${esc(desc)}</p>` : ''}
      <div class="alb2-meta"><span>${[all.length + (all.length === 1 ? ' song' : ' songs'), fmtDur(dur), people.size + ' artists'].join(' · ')}</span>${pl.owner ? `<span class="sub small">by ${esc(pl.owner)}</span>` : ''}</div>
      <div class="act-row">${actBtn(`data-cplay="${k}"`, SVG.play, 'Play', 'big')}${actBtn(`data-cshuf="${k}"`, SVG.shuffle, 'Shuffle')}${actBtn(`data-cq="${k}"`, IC.queue, 'Add all to queue')}${actBtn('data-pledit', IC.edit, 'Edit cover, name, description')}${actBtn('id="ssel"', IC.select, 'Select songs')}${actBtn(`data-export="nd:${esc(id)}"`, IC.share, 'Export or share this playlist')}
        <div class="ar-find"><span>${IC.search}</span><input type="search" placeholder="Search in playlist" aria-label="Search in this playlist" data-arfind></div></div>
      ${songBulkBar(true)}
      <div class="tl-head pl"><span>#</span><span>Title</span><span></span><span>${IC.later}</span></div>
      ${all.length ? `<div class="songs tl plv" data-ctx="${k}" data-from="${esc(pl.name)}" data-ndpl="${esc(id)}">${all.map((v, i) => songRow(v, i, { rm: true, drag: true, numArt: true })).join('')}</div>` : empty('Empty playlist. Add songs with the bookmark button on any song.')}
    </div>
    <aside class="alb2-side"><button type="button" class="alb2-cover pl-cover2" data-pledit title="Change cover">${cov ? `<img alt="" src="${esc(cov)}">` : plCollage(covers)}</button>
      ${desc ? `<div class="alb2-about"><h3>About this playlist</h3><p>${esc(desc)}</p></div>` : '<button type="button" class="linkish small" data-pledit>+ add a description</button>'}
      <div class="alb2-people">${topP.map(([n, e]) => `<a class="person" href="${e.id ? '#/artist?id=' + esc(e.id) : '#/search?q=' + encodeURIComponent(n)}"><i class="ini" style="--tc:${tileColor(n)}">${esc(n.trim().charAt(0).toUpperCase())}</i><span>${esc(n)}</span><em>${e.n}</em></a>`).join('')}</div></aside></div>`;
};

/* ===================== peek: look inside a playlist or album without leaving the page ===================== */
async function openPeek(kind, id) {
  let d = $('#peek'); if (!d) { d = document.createElement('aside'); d.id = 'peek'; d.className = 'peek'; d.hidden = true; document.body.appendChild(d); d.addEventListener('click', (e) => { if (e.target.closest('[data-peekclose]')) d.hidden = true; }); }
  d.hidden = false; d.innerHTML = '<div class="small sub" style="padding:20px">loading…</div>';
  let title = '', sub = '', cover = '', songs = [], href = '';
  if (kind === 'al') { const a = (await nd('getAlbum', { id })).album; title = a.name; sub = [a.artist, a.year].filter(Boolean).join(' · '); cover = ndCover(a.coverArt || id, 300); songs = albumUnique((a.song || []).map(fromSong)); href = '#/album?id=' + id; }
  else if (kind === 'pl') { const pl = (await nd('getPlaylist', { id })).playlist; title = pl.name; sub = (pl.entry || []).length + ' songs'; songs = (pl.entry || []).map(fromSong); cover = plCover('nd', id) || (songs[0] ? thumbOf(songs[0]) : ''); href = '#/ndpl?id=' + id; }
  const k = ctxOf(songs);
  d.innerHTML = `<div class="pk-head"><img alt="" src="${esc(cover)}"><div><div class="eyebrow">${kind === 'al' ? 'Album' : 'Playlist'}</div><b>${esc(title)}</b><span class="small sub">${esc(sub)}</span></div><button type="button" class="icon-btn" data-peekclose aria-label="Close">${IC.x}</button></div>
    <div class="pk-acts">${actBtn(`data-cplay="${k}"`, SVG.play, 'Play', 'big')}${actBtn(`data-cshuf="${k}"`, SVG.shuffle, 'Shuffle')}${actBtn(`data-cq="${k}"`, IC.queue, 'Add to queue')}<a class="pill sm" href="${href}">Open</a></div>
    <div class="songs pk-list" data-ctx="${k}" data-from="${esc(title)}">${songs.map((v, i) => songRow(v, i, { album: kind !== 'al' })).join('')}</div>`;
}
document.addEventListener('click', (e) => { const p = e.target.closest('[data-peek]'); if (!p) return; e.preventDefault(); e.stopPropagation(); const [k, id] = p.dataset.peek.split(':'); openPeek(k, id).catch(() => toast('could not open it')); }, true);
document.addEventListener('click', (e) => { const d = $('#peek'); if (!d || d.hidden) return; if (e.target.closest('#peek,[data-peek]')) return; if (e.target.closest('a[href]')) d.hidden = true; });
document.addEventListener('click', (e) => { const d = $('#peek'); if (!d || d.hidden || !d.contains(e.target)) return; const c = e.target.closest('[data-cplay],[data-cshuf],[data-cq]'); if (!c) return; const l = songCtx.get(c.dataset.cplay || c.dataset.cshuf || c.dataset.cq) || []; if (c.dataset.cplay) playList(l, 0); else if (c.dataset.cshuf) playList(shuffle(l), 0); else askQueue(l); e.stopPropagation(); }, true);
document.addEventListener('click', (e) => { const d = $('#peek'); if (!d || d.hidden) return; const row = e.target.closest('#peek .song'); if (!row || e.target.closest('a,button')) return; e.stopPropagation(); const l = songCtx.get(row.closest('[data-ctx]').dataset.ctx) || []; playList(l, +row.dataset.i, d.querySelector('b').textContent); }, true);

/* ===================== export: text, CSV for Spotify/Apple importers, or a real YouTube playlist ===================== */
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-export]'); if (!b) return; e.stopPropagation();
  let box = $('#xp'); if (!box) { box = document.createElement('div'); box.id = 'xp'; box.className = 'qask'; document.body.appendChild(box); }
  box.dataset.src = b.dataset.export; box.hidden = false;
  box.innerHTML = `<div class="small sub">Export this playlist</div><button type="button" data-xp="text">${IC.share}<span>Copy as a list (Title – Artist)</span></button><button type="button" data-xp="csv">${IC.save}<span>Download CSV · for Spotify / Apple Music importers</span></button><button type="button" data-xp="yt">${IC.mix}<span>Create a YouTube playlist from it</span></button><div class="small sub" style="padding:6px 8px 2px">Spotify and Apple Music don’t accept files directly — import the CSV with TuneMyMusic or Soundiiz.</div>`;
  const r = b.getBoundingClientRect(); box.style.left = Math.max(10, Math.min(r.left, innerWidth - 300)) + 'px'; box.style.top = Math.min(r.bottom + 8, innerHeight - 260) + 'px'; box.style.width = '290px';
  box.onclick = async (ev) => { const x = ev.target.closest('[data-xp]'); if (!x) return; box.hidden = true;
    const [, id] = box.dataset.src.split(':'); const pl = (await nd('getPlaylist', { id })).playlist, songs = (pl.entry || []).map(fromSong);
    if (x.dataset.xp === 'text') { await copyText(songs.map((s) => `${s.title} – ${s.author}`).join('\n')); return toast('copied ' + songs.length + ' songs'); }
    if (x.dataset.xp === 'csv') { const q = (v) => '"' + String(v || '').replace(/"/g, '""') + '"'; const csv = 'Track Name,Artist Name,Album,Duration (s)\n' + songs.map((s) => [s.title, s.author, s.album, s.lengthSeconds].map(q).join(',')).join('\n'); const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = pl.name.replace(/[^\w\- ]+/g, '') + '.csv'; a.click(); return toast('CSV downloaded'); }
    if (x.dataset.xp === 'yt') { if (!token) return toast('log in to YouTube (Invidious) first'); toast('matching ' + songs.length + ' songs on YouTube…'); const ytId = await createPlaylist(pl.name); let n = 0;
      for (const s of songs) { const y = await findYouTubeFor(s).catch(() => null); if (y) { await addToPlaylist(ytId, y.videoId).catch(() => {}); n++; } }
      toast(`YouTube playlist “${pl.name}” created · ${n}/${songs.length} songs`); }
  };
});
document.addEventListener('pointerdown', (e) => { const b = $('#xp'); if (b && !b.hidden && !e.target.closest('#xp,[data-export]')) b.hidden = true; });

/* ===================== the top switch keeps each side's own thing: music pauses where it was, video waits where it was ===================== */
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-mode]'); if (!b || b.closest('#npbar,.ply,#npfull')) return;
  const m = b.dataset.mode; if (m === mode && !location.hash.startsWith('#/watch')) return;
  e.preventDefault(); e.stopImmediatePropagation(); switchModeKeep(m).catch(() => { setMode(m); go(m === 'music' ? '#/music' : '#/feed'); });
}, true);
async function switchModeKeep(m) {
  modeSwitchAt = Date.now();
  const pl = P(), cur = pl.current;
  if (cur) {
    const kind = mode === 'video' && isMusicPlayback() ? 'music' : mode;
    if (kind !== m) {
      const t = Math.floor(pl.currentTime || 0), q = Q.list(), keepMusic = kind === 'music' && m === 'video'; if (!keepMusic) Q.save([]);
      LS.set('modeLast.' + kind, { v: mini_(cur), t, from: playingFrom, q, at: Date.now() });
      if (kind === 'video' && t > 5) LS.set('pos.' + cur.videoId, { t, len: cur.lengthSeconds || 0, at: Date.now() });
      if (kind === 'music' && !npEl('npfull').hidden) openNP(false);
      if (!keepMusic) { await pl.stop(); updateNP(true); const st = LS.get('modeLast.' + m, null); Q.save((st && st.q) || []); }
    }
  }
  setMode(m); go(m === 'music' ? '#/music' : '#/feed');
  setTimeout(() => restoreMode(m), 700);
}
let modeSwitchAt = 0;
function restoreMode(m) {
  if (mode !== m || CN.tv) return;   // connected to a TV: never resume anything by itself (it would replace what the TV plays)
  const st = LS.get('modeLast.' + m, null); if (!st || !st.v || Date.now() - st.at > 14 * 864e5) return;
  const c = P().current; if (m === 'music' && c && isMusicPlayback()) return; if (c && (c.videoId === st.v.videoId || Date.now() - modeSwitchAt > 6000)) return;
  if (m === 'music') { playingFrom = st.from || ''; playMusic(st.v, { start: st.t, paused: true, restore: true }).catch(() => {}); }
  else showResume(st);
}
function showResume(st) {
  let r = $('#mresume');
  if (!r) {
    r = document.createElement('div'); r.id = 'mresume'; r.className = 'mresume'; r.hidden = true; document.body.appendChild(r);
    r.addEventListener('click', (e) => { if (e.target.closest('[data-mr="x"]')) { r.hidden = true; return; } const s = r._st; if (!s) return; r.hidden = true; Q.save(s.q || []); go('#/watch?v=' + encodeURIComponent(s.v.videoId) + (s.t > 5 ? '&t=' + s.t : '')); });
  }
  r._st = st;
  r.innerHTML = `<img alt="" src="${esc(thumbOf(st.v))}"><div class="mr-m"><span class="mono">where you left it · ${fmtDur(st.t)}</span><b>${esc(st.v.title)}</b><span>${esc(st.v.author || '')}</span></div><button type="button" class="mr-play" aria-label="Resume">${SVG.play}</button><button type="button" class="mr-x" data-mr="x" aria-label="Dismiss">✕</button>`;
  r.hidden = false;
}
addEventListener('hashchange', () => { const r = $('#mresume'); if (r && (mode === 'music' || location.hash.startsWith('#/watch') || P().current)) r.hidden = true; });

/* ===================== menus on everything on home: songs and albums (⋯ or right-click) ===================== */
function placeMenu(card) {
  const mob = matchMedia('(max-width: 760px)').matches; sheet.classList.toggle('as-menu', !mob); sheet.hidden = false;
  if (!mob) { const r = card.getBoundingClientRect(), x = Math.min(lastPtr.x, innerWidth - r.width - 12), y = lastPtr.y + r.height > innerHeight - 12 ? Math.max(12, lastPtr.y - r.height) : lastPtr.y; card.style.left = Math.max(12, x) + 'px'; card.style.top = y + 'px'; }
  else { card.style.left = ''; card.style.top = ''; }
}
function openAlbumMenu(btn) {
  const { almore: id, arid, name, artist } = btn.dataset, card = $('.sheet-card', sheet); sheetCtx = null;
  const starred = LS.get('likedAlbums', []).includes(id), it = (a, i, n) => `<button type="button" data-am="${a}"><span class="ic">${MI[i] || ''}</span>${esc(n)}</button>`;
  card.innerHTML = `<div class="sheet-head"><img alt="" class="sq" src="${esc(ndCover(id, 96))}"><div><div class="t">${esc(name || 'Album')}</div><div class="small sub">${esc(artist || '')}</div></div></div>` +
    `<div class="mgrp">${it('play', 'next', 'Play')}${it('shuf', 'mix', 'Shuffle')}${it('next', 'next', 'Play next')}${it('queue', 'queue', 'Add to the end of the queue')}</div>` +
    `<div class="mgrp">${it('like', starred ? 'liked' : 'like', starred ? 'Unlike album' : 'Like album')}${it('nope', 'hide', 'Not interested')}</div>` +
    `<div class="mgrp">${it('peek', 'info', 'Look inside')}${it('album', 'album', 'Go to album')}${arid ? it('artist', 'artist', 'Go to artist') : ''}</div>`;
  card._am = { id, arid, el: btn.closest('.card') }; placeMenu(card);
}
sheet.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-am]'); if (!b) return; e.stopPropagation();
  const card = $('.sheet-card', sheet), { id, arid, el } = card._am || {}; if (!id) return; closeSheet();
  const a = b.dataset.am;
  if (a === 'album') return go('#/album?id=' + encodeURIComponent(id));
  if (a === 'artist') return go('#/artist?id=' + encodeURIComponent(arid));
  if (a === 'peek') return openPeek('al', id).catch(() => {});
  if (a === 'nope') { LS.set('hiddenAlbums', [...new Set([...LS.get('hiddenAlbums', []), id])].slice(-500)); if (el) el.remove(); return toast('got it — less like this'); }
  if (a === 'like') { const l = LS.get('likedAlbums', []), on = !l.includes(id); LS.set('likedAlbums', on ? [...l, id] : l.filter((x) => x !== id)); nd(on ? 'star' : 'unstar', { albumId: id }).catch(() => {}); return toast(on ? '♥ album liked' : 'album unliked'); }
  const songs = await albumSongs(id).catch(() => []); if (!songs.length) return toast('could not load the album');
  if (a === 'play') return playList(songs, 0, 'album');
  if (a === 'shuf') return playList(shuffle(songs.slice()), 0, 'album');
  if (a === 'next') { Q.save([...songs.map(mini_), ...Q.list().filter((x) => !songs.some((s) => s.videoId === x.videoId))]); return toast('playing next · ' + songs.length + ' songs'); }
  if (a === 'queue') return Q.addMany(songs);
}, true);
document.addEventListener('click', (e) => {
  const tm = e.target.closest('[data-tmore]'); if (tm) { e.preventDefault(); e.stopPropagation(); const v = (songCtx.get(tm.dataset.tmore) || [])[+tm.dataset.i]; if (v) openSheet(v, tm); return; }
  const am = e.target.closest('[data-almore]'); if (am) { e.preventDefault(); e.stopPropagation(); openAlbumMenu(am); }
}, true);
document.addEventListener('contextmenu', (e) => {
  if (mode !== 'music' || e.target.closest('input,textarea')) return;
  const tile = e.target.closest('.stile'); if (tile) { const b = tile.querySelector('[data-tmore]'); if (b) { e.preventDefault(); lastPtr = { x: e.clientX, y: e.clientY }; const v = (songCtx.get(b.dataset.tmore) || [])[+b.dataset.i]; if (v) openSheet(v, b); } return; }
  const al = e.target.closest('.card'); const b = al && al.querySelector('[data-almore]'); if (b) { e.preventDefault(); lastPtr = { x: e.clientX, y: e.clientY }; openAlbumMenu(b); }
});

/* ===================== home banner: several picks and a strip of songs for right now ===================== */
async function homePicks() {
  const names = topArtistNames(60, 6), out = [];
  const rel = await Promise.race([newReleases().catch(() => []), new Promise((r) => setTimeout(() => r([]), 2500))]);
  (rel || []).filter((r) => names.some((n) => firstArtist(n) === firstArtist(r.artist || ''))).slice(0, 2).forEach((r) => out.push({ kind: 'New from ' + r.artist, title: r.title, sub: [r.artist, r.date].filter(Boolean).join(' · '), img: ndCover('ar-' + r.artistId, 300), href: '#/release?' + new URLSearchParams({ mbid: r.mbid, artist: r.artist, artistId: r.artistId, title: r.title, date: r.date, type: r.type }) }));
  const hid = new Set(LS.get('hiddenAlbums', []));
  const al = await Promise.all(names.slice(0, 6).map(async (n) => {
    const a = await nd('search3', { query: n, artistCount: 1, songCount: 0, albumCount: 0 }).then((j) => ndList(j, 'searchResult3', 'artist')[0]).catch(() => null); if (!a) return null;
    const ar = await nd('getArtist', { id: a.id }).then((j) => j.artist).catch(() => null);
    const l = ((ar && ar.album) || []).filter((x) => !hid.has(x.id)).sort((x, y) => (y.year || 0) - (x.year || 0)); const x = l[Math.floor(Math.random() * Math.min(3, l.length))];
    return x ? { kind: 'Because you play ' + a.name, title: x.name, sub: [a.name, x.year].filter(Boolean).join(' · '), img: ndCover(x.coverArt || x.id, 500), href: '#/album?id=' + x.id, alId: x.id } : null;
  }));
  out.push(...al.filter(Boolean));
  if (out.length < 3) (await albumList('newest', 6).catch(() => [])).forEach((x) => out.push({ kind: 'Recently added', title: x.name, sub: x.artist || '', img: ndCover(x.coverArt || x.id, 500), href: '#/album?id=' + x.id, alId: x.id }));
  const seen = new Set(); return out.filter((p) => !seen.has(p.href) && seen.add(p.href)).slice(0, 5);
}
async function homeSongs() {
  const last = played.list().filter((x) => x.nd).pop() || (LS.get('npState', null) || {}).v;
  let l = last && last.ndId ? await similar(last.ndId, 30, 5000) : [];
  if (l.length < 8) l = l.concat(await nd('getRandomSongs', { size: 30 }).then((j) => ndList(j, 'randomSongs', 'song').map(fromSong)).catch(() => []));
  return musicPipeline(l, { keepFirst: false, limit: 12 });
}
const _musicHome2 = views.music;
views.music = async (p) => {
  const html = await _musicHome2(p), st = weekStats(), ln = homeLine(st);
  const banner = `<section class="home-banner hb2"><div class="hb-glow"></div>
    <div class="hb-main"><div class="mono small hb-prompt">adi@yt:~/music$ <span>whoami</span></div><h1>${esc(ln.greet)}</h1><p>${esc(ln.sub)}</p>
      <div class="hb-nums"><span><b>${st.hours >= 10 ? Math.round(st.hours) : st.hours.toFixed(1)}h</b> this week</span><span><b>${st.songs}</b> songs</span><span><b>${st.artists}</b> artists</span><span><b>${st.streak}</b> day streak</span></div>
      <div class="chips"><button class="pill sm on" type="button" id="nd-radio">∞ Shuffle my library</button><a class="pill sm" href="#/browse">Browse</a><button class="pill sm" type="button" id="home-edit">${IC.edit} Edit home</button></div></div>
    <div class="hb-picks" id="h-picks"><div class="skel" style="height:100%;min-height:200px;border-radius:16px"></div></div>
    <div class="hb-strip"><div class="hb-sh"><span class="mono small">for you right now</span><button type="button" class="pill xs" id="hb-all" hidden>${SVG.play} play all</button></div><div class="hb-songs" id="h-songs">${'<div class="skel" style="height:56px;border-radius:12px"></div>'.repeat(6)}</div></div></section>`;
  setTimeout(async () => {
    homePicks().then((ps) => { const el = $('#h-picks'); if (!el) return; if (!ps.length) { el.remove(); return; }
      const [b0, ...rest] = ps;
      el.innerHTML = `<a class="hp-big" href="${esc(b0.href)}"><img alt="" src="${esc(b0.img)}"><div class="hp-bt"><span class="hf-tag">${esc(b0.kind)}</span><b>${esc(b0.title)}</b><span>${esc(b0.sub)}</span></div>${b0.alId ? `<button type="button" class="act big" data-alplay="${esc(b0.alId)}" aria-label="Play">${SVG.play}</button>` : ''}</a>
        <div class="hp-list">${rest.map((x) => `<a class="hp-row" href="${esc(x.href)}"><img alt="" loading="lazy" src="${esc(x.img)}"><div><span class="hf-tag">${esc(x.kind)}</span><b>${esc(x.title)}</b><span>${esc(x.sub)}</span></div>${x.alId ? `<button type="button" class="hp-play" data-alplay="${esc(x.alId)}" aria-label="Play">${SVG.play}</button>` : ''}</a>`).join('')}</div>`;
      colorOf(b0.img).then((c) => { const bn = $('.home-banner'); if (bn && c) bn.style.setProperty('--hb', `rgb(${c})`); });
    }).catch(() => { const el = $('#h-picks'); if (el) el.remove(); });
    homeSongs().then((l) => { const el = $('#h-songs'); if (!el) return; if (!l.length) { el.closest('.hb-strip').remove(); return; }
      const k = ctxOf(l); songCtxFrom.set(k, 'for you right now');
      el.innerHTML = l.map((v, i) => `<div class="hb-song" data-tplay="${k}" data-i="${i}"><img alt="" loading="lazy" src="${esc(thumbOf(v))}"><div><b>${esc(v.title)}</b><span>${esc(v.author || '')}</span></div><button type="button" class="hb-more" data-tmore="${k}" data-i="${i}" aria-label="More">⋯</button></div>`).join('');
      const all = $('#hb-all'); if (all) { all.hidden = false; all.onclick = () => playList(l, 0, 'for you right now'); }
    }).catch(() => {});
  }, 0);
  return html.replace(/<section class="home-banner">[\s\S]*?<\/section>/, banner);
};

/* ===================== Browse: our own glow tiles ===================== */
views.browse = async () => {
  const genres = await nd('getGenres').then((j) => ((j.genres || {}).genre || []).filter((x) => x.songCount > 2).sort((a, b) => b.songCount - a.songCount).slice(0, 30)).catch(() => []);
  const yr = new Date().getFullYear(), decades = [2020, 2010, 2000, 1990, 1980, 1970];
  const tile = (href, k, name, sub, col, extra = '', cls = '') => `<a class="bx-tile ${cls}" href="${href}" style="--tc:${col}" ${extra}><i class="bx-glow"></i><span class="bx-k mono">${k}</span><b>${esc(name)}</b><span class="bx-s">${esc(sub || '')}</span><div class="bx-covers"></div></a>`;
  const sec = (id, t, sub, inner) => `<section class="bx-sec" id="${id}"><div class="bx-h"><h2>${t}</h2><span class="small sub">${sub}</span></div>${inner}</section>`;
  setTimeout(() => {
    $$('.bx-tile[data-bxg]').slice(0, 16).forEach((t) => albumList('byGenre', 3, { genre: t.dataset.bxg }).then((l) => { const c = t.querySelector('.bx-covers'); if (c && l.length) c.innerHTML = l.slice(0, 3).map((a) => `<img alt="" loading="lazy" src="${esc(ndCover(a.coverArt || a.id, 200))}">`).join(''); }).catch(() => {}));
    $$('.bx-tile[data-bxd]').forEach((t) => albumList('byYear', 3, { fromYear: +t.dataset.bxd, toYear: +t.dataset.bxd + 9 }).then((l) => { const c = t.querySelector('.bx-covers'); if (c && l.length) c.innerHTML = l.slice(0, 3).map((a) => `<img alt="" loading="lazy" src="${esc(ndCover(a.coverArt || a.id, 200))}">`).join(''); }).catch(() => {}));
  }, 0);
  return `<div class="bx-head"><div class="mono small hb-prompt">adi@yt:~/music$ <span>ls ./browse</span></div><h1>Browse</h1>
      <div class="chips">${[['bx-mood', 'Moods'], ['bx-gen', 'Genres'], ['bx-dec', 'Decades'], ['bx-lib', 'Your library']].map(([i, n]) => `<button type="button" class="pill sm" data-bxjump="${i}">${n}</button>`).join('')}</div></div>
    ${sec('bx-mood', 'Mood & activity', 'mixed from the genres you own', `<div class="bx-grid mood">${MOODS.map(([n, ks, c]) => tile('#/mood?m=' + encodeURIComponent(n), 'mood', n, ks.slice(0, 3).join(' · '), c)).join('')}</div>`)}
    ${genres.length ? sec('bx-gen', 'Genres', genres.length + ' in your library', `<div class="bx-grid">${genres.map((g) => tile('#/genre?g=' + encodeURIComponent(g.value), 'genre', g.value, g.songCount + ' songs', tileColor(g.value), `data-bxg="${esc(g.value)}"`, 'cov')).join('')}</div>`) : ''}
    ${sec('bx-dec', 'Decades', 'by release year', `<div class="bx-grid dec">${decades.map((d) => tile('#/decade?d=' + d, 'decade', d === 2020 ? '2020s' : '’' + String(d).slice(2) + 's', d + '–' + Math.min(d + 9, yr), tileColor('dec' + d), `data-bxd="${d}"`, 'cov')).join('')}</div>`)}
    ${sec('bx-lib', 'Your library', 'yours, sorted your way', `<div class="bx-grid lib">${tile('#/mlib?tab=loved', 'library', 'Liked songs', 'everything you hearted', '#EC4899')}${tile('#/mlib?tab=saves', 'library', 'Saved for later', saves().length + ' songs', '#0EA5E9')}${tile('#/mlib?tab=smart', 'library', 'Smart playlists', 'rules that update themselves', '#22C55E')}${tile('#/mlib?tab=songs', 'library', 'All songs', 'newest, oldest, most played', '#F59E0B')}</div>`)}`;
};
document.addEventListener('click', (e) => { const j = e.target.closest('[data-bxjump]'); if (!j) return; const s = document.getElementById(j.dataset.bxjump); if (s) s.scrollIntoView({ behavior: 'smooth', block: 'start' }); });

/* ===================== go to album, for any song (library, Octo or YouTube) ===================== */
async function goAlbumFor(v) {
  if (v.albumId) return go('#/album?id=' + encodeURIComponent(v.albumId));
  const alt = await findLibraryFor(v).catch(() => null); if (alt && alt.albumId) return go('#/album?id=' + encodeURIComponent(alt.albumId));
  const ct = P().cleanTitle ? P().cleanTitle(v) : { t: v.title, a: v.author }, art = firstArtist(ct.a || v.author || '');
  const r = await nd('search3', { query: ct.t, songCount: 10, albumCount: 5, artistCount: 0 }).then((j) => j.searchResult3 || {}).catch(() => ({}));
  const s = (r.song || []).find((x) => firstArtist(x.artist || '') === art) || (r.song || [])[0];
  if (s && s.albumId) return go('#/album?id=' + encodeURIComponent(s.albumId));
  const al = (r.album || [])[0]; if (al) return go('#/album?id=' + encodeURIComponent(al.id));
  toast('album not found — searching'); go('#/search?q=' + encodeURIComponent(ct.t + ' ' + (ct.a || '')));
}

/* ===================== music glow follows what you point at; back to the playing song when you point at nothing ===================== */
const HOVER_SEL = '.song,.stile,.card,.hb-song,.hp-row,.hp-big,.best-card,.qi,.bx-tile,.sli,.sgrp a,[data-thumb]';
let mRestT = null;
const imgOf = (el) => { if (el.dataset.thumb) return el.dataset.thumb; const i = el.querySelector('img'); return i && (i.currentSrc || i.src); };
hoverAmbient = (src) => { if (src) _hoverAmbient(src); };
restAmbient = () => { clearTimeout(ambTimer); ambTimer = setTimeout(() => { ambCur = undefined; setAmbient(mode === 'music' ? (P().current ? songColor : pageAmb) || pageAmb : pageAmb); }, mode === 'music' ? 160 : 300); };
document.addEventListener('mouseover', (e) => {
  if (mode !== 'music' || document.documentElement.classList.contains('np-open') || onWatchish()) return;
  const el = e.target.closest(HOVER_SEL);
  if (el && !el.closest('#npbar,.top,#sheet')) { const src = imgOf(el); if (src) { clearTimeout(mRestT); return hoverAmbient(src); } }
  clearTimeout(mRestT); mRestT = setTimeout(restAmbient, 120);
}, { passive: true });
document.documentElement.addEventListener('mouseleave', () => { if (mode === 'music') restAmbient(); });
/* the glow tile behind a page (album / playlist / artist) when nothing is playing */
const _ambLater2 = ambLater;
ambLater = (src) => { if (mode === 'music' && P().current && songColor) { if (!src) return; colorOf(src).then((c) => { if (c) pageAmb = c; }); return; } _ambLater2(src); };

/* ===================== real waveform for library songs (decoded once from a tiny transcode, then cached) ===================== */
function waveFromAmps(amps, color) {
  let bars = ''; amps.forEach((a, i) => { const hh = Math.max(2, Math.min(28, a * 28)); bars += `<rect x="${i * 3}" y="${(30 - hh) / 2}" width="2" height="${hh}" rx="1"/>`; });
  return `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 ${amps.length * 3} 30' preserveAspectRatio='none' fill='${color}'>${bars}</svg>`)}")`;
}
let waveCtx = null; const waveBusy = new Set();
async function realWave(v) {
  if (!v || !v.nd) return null; const id = v.ndId || String(v.videoId).slice(3), key = 'wave.' + id;
  const c = LS.get(key, null); if (c) return c.split('').map((x) => (x.charCodeAt(0) - 48) / 40);
  if (waveBusy.has(id)) return null; waveBusy.add(id);
  try {
    const buf = await fetch('/nd/rest/stream?' + ndQ() + new URLSearchParams({ id, format: 'mp3', maxBitRate: 32 })).then((r) => (r.ok ? r.arrayBuffer() : null)); if (!buf) return null;
    waveCtx = waveCtx || new (window.AudioContext || window.webkitAudioContext)();
    const ab = await waveCtx.decodeAudioData(buf), d = ab.getChannelData(0), N = 110, step = Math.floor(d.length / N), out = [];
    for (let i = 0; i < N; i++) { let sum = 0; for (let j = i * step, e = j + step; j < e; j += 16) sum += d[j] * d[j]; out.push(Math.sqrt(sum / (step / 16))); }
    const mx = Math.max(...out) || 1, amps = out.map((x) => Math.pow(x / mx, 0.8));
    LS.set(key, amps.map((a) => String.fromCharCode(48 + Math.round(a * 40))).join(''));
    return amps;
  } catch { return null; } finally { waveBusy.delete(id); }
}
const _setWave = setWave;
setWave = (v) => {
  const tr = npEl('npb-track'); if (!tr || !v || tr.dataset.w === v.videoId) return; _setWave(v);
  realWave(v).then((amps) => { if (!amps || tr.dataset.w !== v.videoId) return; tr.style.setProperty('--wave-off', waveFromAmps(amps, 'rgba(255,255,255,0.22)')); tr.style.setProperty('--wave-on', waveFromAmps(amps, '#ffffff')); });
};

/* ===================== music keeps playing on the video side; its latest state is kept so coming back is exact ===================== */
setInterval(() => {
  const pl = P(), c = pl && pl.current; if (!c) return;
  if (isMusicPlayback()) { LS.set('modeLast.music', { v: mini_(c), t: Math.floor(pl.currentTime || 0), from: playingFrom, q: Q.list(), at: Date.now() }); return; }
  if (mode === 'video') { const st = LS.get('modeLast.music', null), q = Q.list(); if (st && q.length && st.q && st.q.length && q[0].videoId === st.q[0].videoId) Q.save([]); }
}, 3000);

/* ===================== Now Playing side panel (music): the song, the artist, credits, what's next ===================== */
const nps = document.createElement('aside'); nps.id = 'nps'; nps.className = 'nps'; nps.setAttribute('aria-label', 'Now playing'); $('#shell').appendChild(nps);
const npsOn = () => LS.get('npsOn', true);
function npsApply() { if (npsOn()) { try { if (!$('#queue').hidden) toggleQueue(false); if (LS.get('npSide2', true)) { LS.set('npSide2', false); applyNPSide(); } } catch {} } document.documentElement.classList.toggle('nps-on', npsOn()); const b = npbar.querySelector('[data-np="side"]'); if (b) b.classList.toggle('on', npsOn()); }
{ const lb = npbar.querySelector('[data-np="lyrics"]'); if (lb) lb.insertAdjacentHTML('beforebegin', `<button type="button" class="npb-btn" data-np="side" aria-label="Now playing panel" title="Now playing panel"><svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M15 4v16"/></svg></button>`); }
npbar.addEventListener('click', (e) => { if (!e.target.closest('[data-np="side"]')) return; e.stopPropagation(); LS.set('npsOn', !npsOn()); npsApply(); npsRender(true); }, true);
nps.addEventListener('click', (e) => {
  if (e.target.closest('[data-nps="x"]')) { LS.set('npsOn', false); return npsApply(); }
  if (e.target.closest('[data-np="queue"]')) { const b = npbar.querySelector('[data-np="queue"]'); if (b) b.click(); return; }
  if (e.target.closest('[data-nps="like"]')) { toggleLike(P().current); return setTimeout(() => npsRender(true), 300); }
  const qi = e.target.closest('[data-npsq]'); if (qi) { const l = Q.list(), i = +qi.dataset.npsq, v = l[i]; if (!v) return; Q.save(l.slice(i + 1)); return playMusic(v, {}); }
});
const stripHtml = (h) => { try { return new DOMParser().parseFromString(String(h || ''), 'text/html').body.textContent.replace(/\s*Read more on Last\.fm\.?/i, '').trim(); } catch { return ''; } };
let npsKey = '';
async function npsRender(force) {
  const v = P().current; if (!npsOn()) return;
  if (!v) { if (npsKey !== 'none') { npsKey = 'none'; nps.innerHTML = '<div class="nps-h"><span class="mono small">now playing</span><button type="button" class="nps-x" data-nps="x" aria-label="Close panel">✕</button></div><section class="nps-card"><div class="nps-st"><span>Nothing playing yet</span></div></section>'; } return; }
  const qk = Q.list().slice(0, 4).map((x) => x.videoId).join(',');
  if (!force && npsKey === v.videoId + '|' + qk) return; const songChanged = !npsKey.startsWith(v.videoId + '|'); npsKey = v.videoId + '|' + qk;
  const next = Q.list().slice(0, 4);
  const nextHtml = next.length ? next.map((x, i) => `<button type="button" class="nps-q" data-npsq="${i}"><img alt="" loading="lazy" src="${esc(thumbOf(x, 'small'))}"><span><b>${esc(x.title)}</b><span>${esc(x.author || '')}</span></span></button>`).join('') : '<div class="small sub">Nothing queued — radio will keep it going.</div>';
  if (!songChanged && nps.querySelector('#nps-next')) { nps.querySelector('#nps-next').innerHTML = nextHtml; return; }
  nps.innerHTML = `<div class="nps-h"><span class="mono small">now playing</span><button type="button" class="nps-x" data-nps="x" aria-label="Close panel">✕</button></div>
    <div class="nps-art"><img alt="" src="${esc(thumbOf(v, 'hqdefault'))}"></div>
    <div class="nps-tt"><div><b>${esc(v.title)}</b><span>${v.artistId ? `<a href="#/artist?id=${esc(v.artistId)}">${esc(v.author || '')}</a>` : esc(v.author || '')}${v.album ? ' · ' + (v.albumId ? `<a href="#/album?id=${esc(v.albumId)}">${esc(v.album)}</a>` : esc(v.album)) : ''}</span></div><button type="button" class="nps-like ${isLiked(v) ? 'on' : ''}" data-nps="like" aria-label="Like">${isLiked(v) ? SVG.liked : SVG.like}</button></div>
    <section class="nps-card" id="nps-about" hidden></section>
    <section class="nps-card" id="nps-cred" hidden></section>
    <section class="nps-card"><div class="nps-st"><span>Next in queue</span><button type="button" class="pill xs" data-np="queue">open queue</button></div><div id="nps-next">${nextHtml}</div></section>`;
  const id = v.videoId;
  if (v.nd) {
    const sid = v.ndId || String(v.videoId).slice(3);
    nd('getSong', { id: sid }).then(async (j) => { const s = j.song; if (!s || P().current?.videoId !== id) return;
      const roles = {}; (s.contributors || []).forEach((c) => { const r = (c.role || '').replace(/^\w/, (x) => x.toUpperCase()) + (c.subRole ? ' · ' + c.subRole : ''); if (/^(Artist|Albumartist)$/i.test(r)) return; (roles[r] = roles[r] || []).push(c.artist && c.artist.name); });
      const ars = (s.artists || []).map((a) => `<a href="#/artist?id=${esc(a.id)}">${esc(a.name)}</a>`).join(', ') || esc(s.artist || '');
      const rows = [['Artists', ars], ...Object.entries(roles).map(([r, n]) => [esc(r), esc(n.filter(Boolean).join(', '))]), ['Released', esc(s.year || '')], ['Genre', esc((s.genres || []).map((g) => g.name).join(', ') || s.genre || '')], ['Quality', esc([s.suffix && s.suffix.toUpperCase(), s.bitDepth && s.bitDepth + '-bit', s.samplingRate && (s.samplingRate / 1000) + ' kHz', s.bitRate && s.bitRate + ' kbps'].filter(Boolean).join(' · '))]].filter((r) => r[1]);
      const c = nps.querySelector('#nps-cred'); if (c) { c.innerHTML = `<div class="nps-st"><span>Credits</span></div>${rows.map(([k, val]) => `<div class="nps-cr"><span>${k}</span><b>${val}</b></div>`).join('')}`; c.hidden = false; }
      const aid = (s.artists && s.artists[0] && s.artists[0].id) || s.artistId; if (!aid) return;
      const [info, ar] = await Promise.all([nd('getArtistInfo2', { id: aid, count: 0 }).then((x) => x.artistInfo2 || {}).catch(() => ({})), nd('getArtist', { id: aid }).then((x) => x.artist).catch(() => null)]);
      if (P().current?.videoId !== id) return; const bio = stripHtml(info.biography), a = nps.querySelector('#nps-about'); if (!a) return;
      a.innerHTML = `<div class="nps-ab-img" style="background-image:url('${esc(ndCover('ar-' + aid, 600))}')"><span class="mono small">about the artist</span></div><div class="nps-ab"><a class="nps-an" href="#/artist?id=${esc(aid)}">${esc((ar && ar.name) || s.artist || '')}</a><div class="small sub">${ar ? (ar.albumCount || (ar.album || []).length) + ' releases in your library' : ''}</div>${bio ? `<p>${esc(bio.length > 320 ? bio.slice(0, 320).replace(/\s+\S*$/, '') + '…' : bio)}</p>` : ''}</div>`;
      a.hidden = false;
    }).catch(() => {});
  } else {
    const c = nps.querySelector('#nps-cred'); if (c) { c.innerHTML = `<div class="nps-st"><span>Credits</span></div><div class="nps-cr"><span>Channel</span><b><a href="#/channel?id=${esc(v.authorId || '')}">${esc(v.author || '')}</a></b></div><div class="nps-cr"><span>Source</span><b>YouTube</b></div>`; c.hidden = false; }
  }
}
setInterval(() => { if (npsOn()) npsRender(false); }, 1200); npsApply();
npsApply();

document.addEventListener('click', (e) => { const b = e.target.closest('[data-tlrev]'); if (!b) return; const on = !LS.get('tlNewest', true); LS.set('tlNewest', on); b.textContent = on ? 'Newest first ↓' : 'Oldest first ↓'; const t = b.closest('section').querySelector('.tline'); if (t) [...t.children].reverse().forEach((c) => t.appendChild(c)); });
/* range sliders: paint the filled part (Chrome/Safari; Firefox does it natively) */
const rangeFill = (r) => { const mn = +r.min || 0, mx = +r.max || 100, v = +r.value; r.style.setProperty('--fill', ((v - mn) / (mx - mn || 1)) * 100 + '%'); };
document.addEventListener('input', (e) => { if (e.target.matches && e.target.matches('input[type=range]')) rangeFill(e.target); }, true);
setInterval(() => document.querySelectorAll('input[type=range]').forEach(rangeFill), 1000);

/* ===================== new playlist: name it, search your library and Octo, add, done ===================== */
MUSIC_ROUTES.push('newpl');
const NPL = { songs: [] };
views.newpl = async () => {
  NPL.songs = [];
  setTimeout(() => { nplSource('suggest'); $('#npl-name') && $('#npl-name').focus(); }, 0);
  return `<div class="newpl"><div class="npl-l"><div class="eyebrow">New playlist · your library + Octo</div>
    <input id="npl-name" class="field npl-name" placeholder="Name your playlist" maxlength="80" autocomplete="off">
    <input id="npl-desc" class="field npl-desc" placeholder="Add a description (optional)" maxlength="300" autocomplete="off">
    <div class="npl-search">${IC.search || ''}<input id="npl-q" class="field" placeholder="Search songs, artists, albums — your library and Octo" autocomplete="off"></div>
    <div class="chips" id="npl-src"><button type="button" class="pill sm on" data-npls="suggest">Suggested</button><button type="button" class="pill sm" data-npls="liked">Liked songs</button><button type="button" class="pill sm" data-npls="recent">Recently played</button><button type="button" class="pill sm" data-npls="saves">Saved for later</button></div>
    <div id="npl-res" class="npl-res"></div></div>
    <aside class="npl-r"><div class="npl-cover" id="npl-cover"><span>${SVG.play}</span></div><div class="npl-h"><b id="npl-count">0 songs</b><span id="npl-dur" class="small sub"></span></div>
      <div id="npl-list" class="npl-list"><div class="small sub npl-empty">Add songs from the left — Octo songs are welcome too.</div></div>
      <button type="button" class="pill on npl-go" id="npl-create" disabled>Create playlist</button></aside></div>`;
};
const nplRow = (v, i, inList) => `<div class="npl-row${!inList && NPL.songs.some((x) => x.videoId === v.videoId) ? ' added' : ''}"><img alt="" loading="lazy" src="${esc(thumbOf(v, 'small'))}"><div class="nt"><b>${esc(v.title)}</b><span>${esc(v.author || '')}${v.album ? ' · ' + esc(v.album) : ''}</span></div>${v.external ? '<span class="badge octo">◐ octo</span>' : '<span class="badge">● library</span>'}<span class="d mono">${fmtDur(v.lengthSeconds)}</span>${inList ? `<button type="button" data-nplup="${i}" aria-label="Move up">↑</button><button type="button" data-npldn="${i}" aria-label="Move down">↓</button><button type="button" data-nplrm="${i}" aria-label="Remove">✕</button>` : `<button type="button" class="npl-add" data-npladd="${i}" aria-label="Add">${NPL.songs.some((x) => x.videoId === v.videoId) ? '✓' : '+'}</button>`}</div>`;
let nplRes = [];
function nplShow(list, albums = []) {
  nplRes = list; const el = $('#npl-res'); if (!el) return;
  el.innerHTML = (albums.length ? `<div class="npl-als">${albums.slice(0, 8).map((a) => `<button type="button" class="npl-al" data-nplal="${esc(a.id)}"><img alt="" loading="lazy" src="${esc(ndCover(a.coverArt || a.id, 120))}"><span><b>${esc(a.name)}</b><small>${esc(a.artist || '')} · add all</small></span></button>`).join('')}</div>` : '') +
    (list.length ? list.map((v, i) => nplRow(v, i, false)).join('') : '<div class="small sub" style="padding:14px">Nothing here.</div>');
}
async function nplSource(k) {
  $$('#npl-src .pill').forEach((b) => b.classList.toggle('on', b.dataset.npls === k)); const el = $('#npl-res'); if (el) el.innerHTML = '<div class="skel" style="height:300px;border-radius:12px"></div>';
  let l = [];
  if (k === 'liked') l = await nd('getStarred2').then((j) => ndList(j, 'starred2', 'song').map(fromSong)).catch(() => []);
  else if (k === 'recent') { const seen = new Set(); l = LS.get('plays', []).slice().reverse().filter((p) => !p.v && String(p.id).startsWith('nd:') && !seen.has(p.id) && seen.add(p.id)).slice(0, 60).map((p) => ({ videoId: p.id, nd: true, ndId: String(p.id).slice(3), coverArt: String(p.id).slice(3), title: p.t, author: p.a, lengthSeconds: p.d })); }
  else if (k === 'saves') l = saves().filter((x) => x.nd);
  else { const last = played.list().filter((x) => x.nd).pop() || (LS.get('npState', null) || {}).v; l = last && last.ndId ? await similar(last.ndId, 40, 6000) : []; if (l.length < 10) l = l.concat(await nd('getRandomSongs', { size: 40 }).then((j) => ndList(j, 'randomSongs', 'song').map(fromSong)).catch(() => [])); l = uniqSongs(l); }
  nplShow(l);
}
let nplT;
document.addEventListener('input', (e) => {
  if (e.target.id !== 'npl-q') return; clearTimeout(nplT); const q = e.target.value.trim();
  nplT = setTimeout(async () => { if (!q) return nplSource('suggest'); const r = await nd('search3', { query: q, songCount: 60, albumCount: 8, artistCount: 0 }).then((j) => j.searchResult3 || {}).catch(() => ({})); if ($('#npl-q') && $('#npl-q').value.trim() === q) { $$('#npl-src .pill').forEach((b) => b.classList.remove('on')); nplShow(uniqSongs((r.song || []).map(fromSong)), r.album || []); } }, 280);
});
function nplRender() {
  const box = $('#npl-list'); if (!box) return; const l = NPL.songs;
  box.innerHTML = l.length ? l.map((v, i) => nplRow(v, i, true)).join('') : '<div class="small sub npl-empty">Add songs from the left — Octo songs are welcome too.</div>';
  $('#npl-count').textContent = l.length + (l.length === 1 ? ' song' : ' songs'); $('#npl-dur').textContent = l.length ? fmtDur(l.reduce((x, v) => x + (v.lengthSeconds || 0), 0)) : '';
  const c = $('#npl-cover'), imgs = [...new Set(l.map((v) => thumbOf(v, 'hqdefault')))].slice(0, 4);
  c.innerHTML = imgs.length ? `<div class="g${imgs.length >= 4 ? '4' : '1'}">${(imgs.length >= 4 ? imgs : imgs.slice(0, 1)).map((u) => `<img alt="" src="${esc(u)}">`).join('')}</div>` : `<span>${SVG.play}</span>`;
  $('#npl-create').disabled = !l.length;
  if (imgs[0]) colorOf(imgs[0]).then((x) => { if (x) $('.newpl') && $('.newpl').style.setProperty('--npc', `rgb(${x})`); });
  $$('#npl-res .npl-row').forEach((r, i) => { const v = nplRes[i]; if (!v) return; const on = l.some((x) => x.videoId === v.videoId); r.classList.toggle('added', on); const b = r.querySelector('.npl-add'); if (b) b.textContent = on ? '✓' : '+'; });
}
document.addEventListener('click', async (e) => {
  const t = e.target; if (!t.closest || !t.closest('.newpl')) return;
  const s = t.closest('[data-npls]'); if (s) return nplSource(s.dataset.npls);
  const a = t.closest('[data-npladd]'); if (a) { const v = nplRes[+a.dataset.npladd]; if (!v) return; const k = NPL.songs.findIndex((x) => x.videoId === v.videoId); if (k >= 0) NPL.songs.splice(k, 1); else NPL.songs.push(v); return nplRender(); }
  const al = t.closest('[data-nplal]'); if (al) { const l = await albumSongs(al.dataset.nplal).catch(() => []); l.forEach((v) => { if (!NPL.songs.some((x) => x.videoId === v.videoId)) NPL.songs.push(v); }); toast('added ' + l.length + ' songs'); return nplRender(); }
  const up = t.closest('[data-nplup]'), dn = t.closest('[data-npldn]'), rm = t.closest('[data-nplrm]');
  if (up || dn) { const i = +(up || dn).dataset[up ? 'nplup' : 'npldn'], j = up ? i - 1 : i + 1; if (j < 0 || j >= NPL.songs.length) return; [NPL.songs[i], NPL.songs[j]] = [NPL.songs[j], NPL.songs[i]]; return nplRender(); }
  if (rm) { NPL.songs.splice(+rm.dataset.nplrm, 1); return nplRender(); }
  if (t.closest('#npl-create')) {
    const name = ($('#npl-name').value || '').trim(); if (!name) { $('#npl-name').focus(); return toast('give it a name first'); }
    const b = t.closest('#npl-create'); b.disabled = true; b.textContent = 'creating…';
    try {
      const r = await nd('createPlaylist', { name, songId: NPL.songs.map((v) => v.ndId || String(v.videoId).slice(3)) });
      let id = r.playlist && r.playlist.id; if (!id) id = (await nd('getPlaylists').then((j) => ndList(j, 'playlists', 'playlist')).catch(() => [])).filter((p) => p.name === name).sort((x, y) => String(y.created).localeCompare(String(x.created)))[0]?.id;
      const desc = ($('#npl-desc').value || '').trim(); if (id && desc) await nd('updatePlaylist', { playlistId: id, comment: desc }).catch(() => {});
      toast('created “' + name + '” · ' + NPL.songs.length + ' songs'); renderSideLib().catch(() => {}); go(id ? '#/ndpl?id=' + id : '#/mlib?tab=playlists');
    } catch { b.disabled = false; b.textContent = 'Create playlist'; toast('could not create the playlist'); }
  }
});
document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.id === 'npl-name') { e.preventDefault(); $('#npl-q') && $('#npl-q').focus(); } });
/* the way in: top of the Playlists group in the sidebar, and on the playlists tab */
const _renderSideLib2 = renderSideLib;
renderSideLib = async (...a) => { await _renderSideLib2(...a); const b = document.querySelector('#side-lib [data-sg="mpl"] .sgb'); if (b && !b.querySelector('.npl-new')) b.insertAdjacentHTML('afterbegin', `<a class="dir sub npl-new" href="#/newpl"><span class="sb-img plus">+</span><span>New playlist</span></a>`); };
const _mlibView = views.mlib;
views.mlib = async (p) => { const h = await _mlibView(p); return (p.get('tab') || '') === 'playlists' ? `<div style="margin:0 0 16px"><a class="pill on" href="#/newpl">+ New playlist</a></div>` + h : h; };


/* =================== music14: JellsTrip Connect — Play on TV =================== */
async function playOnTv(anchor, other, otherT) {
  const pl = P(), v = other || pl.current; if (!v) return toast('nothing is playing');
  const tvs = ((await fetch('/store/tvs').then((r) => r.json()).catch(() => [])) || []).filter((t) => t.fresh);
  if (!tvs.length) return toast('no TV has checked in yet — open the home screen on the TV once');
  const media = pl.currentTime != null ? null : pl.video;
  const t = Math.floor(typeof pl.currentTime === 'function' ? pl.currentTime() : typeof pl.currentTime === 'number' ? pl.currentTime : media ? media.currentTime : 0) || 0;
  const isCur = !other || (pl.current && pl.current.videoId === v.videoId); const tt = other ? (otherT || 0) : t;
  const song = other ? !!v.nd || pl.isMusic(v) : isMusicPlayback(), id = v.nd ? 'nd:' + (v.ndId || String(v.videoId).replace(/^nd:/, '')) : String(v.videoId || '');
  const send = async (tv) => {
    const r = await fetch('/store/cast', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ip: tv.ip, kind: song ? 'song' : 'video', id, t: tt, title: v.title || '' }) }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    if (r && r.ok) { toast('▶ playing on ' + (j.tv || tv.name)); if (isCur) try { pl.pause(); } catch {} remoteChip(tv); } else toast(j.error || 'the TV didn’t answer');
  };
  if (tvs.length === 1) return send(tvs[0]);
  document.querySelectorAll('.tvpick').forEach((x) => x.remove());
  const m = document.createElement('div'); m.className = 'tvpick';
  m.innerHTML = '<div class="tvpick-h">Play on</div>' + tvs.map((x, i) => `<button type="button" data-i="${i}">📺 ${esc(x.name)}</button>`).join('');
  document.body.appendChild(m); const r = (anchor || document.body).getBoundingClientRect();
  m.style.left = Math.max(8, Math.min(innerWidth - 240, r.left)) + 'px'; m.style.top = (r.bottom + 8 + 220 > innerHeight ? r.top - 8 - m.offsetHeight : r.bottom + 8) + 'px';
  const close = (e) => { if (!m.contains(e.target)) { m.remove(); removeEventListener('pointerdown', close, true); } }; setTimeout(() => addEventListener('pointerdown', close, true), 0);
  m.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; m.remove(); send(tvs[+b.dataset.i]); });
}
{ const lb = npbar.querySelector('[data-np="side"]') || npbar.querySelector('[data-np="lyrics"]'); if (lb) lb.insertAdjacentHTML('beforebegin', '<button type="button" class="npb-btn" data-np="tv" aria-label="Play on a device" title="Play on a device (JellsTrip Connect)" style="font-size:17px">📺</button>'); }
addEventListener('click', (e) => { const sh = e.target.closest('[data-shtv]'); if (sh && shareCtx) { e.preventDefault(); e.stopPropagation(); const c = shareCtx; $('#pl-pop').hidden = true; return playOnTv(sh, c.v, c.at ? c.t : 0); }
  const b = e.target.closest('#tvcur, [data-np="tv"]'); if (!b) return; e.preventDefault(); e.stopPropagation(); playOnTv(b); }, true);


/* music15: what's playing goes to the server (the TV offers "Play here"), the TV remote page */
const devName = () => /Android/i.test(navigator.userAgent) ? 'phone' : /iPhone|iPad/i.test(navigator.userAgent) ? 'iPhone' : /Mac/i.test(navigator.userAgent) ? 'Mac' : 'browser';
let npRep = { id: '', playing: false, at: 0 };
setInterval(() => {
  const pl = P(); if (!pl) return; const v = pl.current, playing = !!(v && pl.playing);
  const id = v ? (v.nd ? 'nd:' + (v.ndId || String(v.videoId).replace(/^nd:/, '')) : String(v.videoId || '')) : '';
  const now = Date.now(), changed = id !== npRep.id || playing !== npRep.playing;
  if (!changed && !(playing && now - npRep.at > 30e3)) return;
  const ev = !playing ? 'pause' : id !== npRep.id || !npRep.playing ? 'start' : 'tick';
  npRep = { id, playing, at: now };
  if (!id) return;
  const t = Math.floor(typeof pl.currentTime === 'number' ? pl.currentTime : pl.video ? pl.video.currentTime : 0) || 0;
  const img = v.nd ? '/nd/rest/getCoverArt?' + ndQ() + 'id=' + encodeURIComponent(v.coverArt || v.ndId || String(v.videoId).replace(/^nd:/, '')) + '&size=300' : '/vi/' + v.videoId + '/mqdefault.jpg';
  try { navigator.sendBeacon('/store/nowplaying', JSON.stringify({ ev, kind: isMusicPlayback() ? 'song' : 'video', id, t, title: v.title || '', author: v.author || '', img, from: devName() })); } catch {}
}, 4000);
// "Play here" on the TV's pop-up: the TV picks up what this device is playing -> hand over, like Spotify Connect
let hoOff = 0;
setInterval(async () => {
  if (CN.tv || Date.now() < hoOff) return; const pl = P(); if (!pl || !pl.current || !pl.playing) return;
  const v = pl.current, my = String(v.nd ? v.ndId || v.videoId : v.videoId).replace(/^nd:/, '');
  for (const tv of await cnTvs()) {
    const r = await fetch(`/store/tvplay?ip=${encodeURIComponent(tv.ip)}&ver=-1&wait=0`, { cache: 'no-store' }).then((x) => x.json()).catch(() => null), s = r && r.state;
    if (!s || !s.playing || r.age > 8 || String(s.id || '').replace(/^nd:/, '') !== my || CN.tv) continue;
    try { pl.pause(); } catch {} await cnConnect(tv, false); toast('Now playing on ' + tv.name); return;
  }
}, 4000);
function remoteChip(tv) {
  document.querySelectorAll('.tvchip').forEach((x) => x.remove());
  const c = document.createElement('a'); c.className = 'tvchip'; c.href = '#/remote'; c.textContent = '🎛 ' + tv.name + ' remote';
  document.body.appendChild(c); setTimeout(() => c.remove(), 20000); c.addEventListener('click', () => c.remove());
}
views.remote = async () => {
  const tvs = await cnTvs();
  if (!tvs.length) return '<div class="empty">No TV has checked in yet. Open the home screen on the TV once.</div>';
  const cur = tvs.find((t) => t.ip === LS.get('remoteTv', '')) || (CN.tv && tvs.find((t) => t.ip === CN.tv.ip)) || tvs[0];
  const k = (cmd, label, extra = '', cls = '') => `<button type="button" class="rk ${cls}" data-rc="${cmd}" ${extra}>${label}</button>`;
  setTimeout(() => remoteVol(cur.ip), 0);
  return `<div class="remote"><div class="prompt mono">remote → <span>${esc(cur.name)}</span></div>
    ${tvs.length > 1 ? `<div class="chips">${tvs.map((t) => `<button type="button" class="pill sm ${t.ip === cur.ip ? 'on' : ''}" data-rtv="${esc(t.ip)}">${esc(t.name)}</button>`).join('')}</div>` : ''}
    <div class="rpad" data-ip="${esc(cur.ip)}">
      <div class="dpad">${k('key', '▲', 'data-k="up"', 'u')}${k('key', '◀', 'data-k="left"', 'l')}${k('key', 'OK', 'data-k="ok"', 'ok')}${k('key', '▶', 'data-k="right"', 'r')}${k('key', '▼', 'data-k="down"', 'd')}</div>
      <div class="rrow">${k('key', '↩ Back', 'data-k="back"')}${k('home', '⌂ Home')}${k('settings', '⚙ Settings')}</div>
      <div class="rrow">${k('prev', '⏮')}${k('toggle', '⏯', '', 'big')}${k('next', '⏭')}</div>
      <div class="rvol"><button type="button" class="rk sm" data-rc="voldown">−</button><input type="range" id="r-vol" min="0" max="15" step="1" aria-label="TV volume"><button type="button" class="rk sm" data-rc="volup">+</button><button type="button" class="rk sm" data-rc="mute">🔇</button></div>
      <form class="rtype" autocomplete="off"><input id="r-text" placeholder="Type or search on the TV…" aria-label="Text for the TV"><div class="rrow">
        <button type="submit" class="pill sm on" data-rs="video">Search videos</button><button type="button" class="pill sm" data-rs="music">Search music</button><button type="button" class="pill sm" data-rs="text">Type into the TV</button></div></form>
      ${LS.get('token', null) ? '<button type="button" class="pill sm rlogin" data-rc="login">Sign the TV in with my account</button>' : ''}
    </div><p class="hint">Arrows and OK work in adi@tv, the home screen and Android settings. Volume is the TV’s own.</p></div>`;
};
async function remoteVol(ip, v) {
  const r = await fetch('/store/tvcmd', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ip, cmd: v === undefined ? 'vol' : 'volset', v }) }).then((x) => x.json()).catch(() => null);
  const sl = $('#r-vol'); if (r && r.vol != null && sl) { sl.max = r.max || 15; sl.value = r.vol; }
}
const remoteIp = () => { const p = $('.rpad'); return p && p.dataset.ip; };
const rcPost = (body) => fetch('/store/tvcmd', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ip: remoteIp(), from: devName(), ...body }) }).then((r) => r.json().then((j) => { if (!r.ok) toast(j.error || 'the TV didn’t answer'); return j; })).catch(() => toast('the TV didn’t answer'));
addEventListener('click', async (e) => {
  const t = e.target.closest('[data-rtv]'); if (t) { LS.set('remoteTv', t.dataset.rtv); return route(); }
  const s2 = e.target.closest('[data-rs]'); if (s2 && s2.type !== 'submit') { e.preventDefault(); return remoteSend(s2.dataset.rs); }
  const b = e.target.closest('[data-rc]'); if (!b) return;
  b.classList.add('hit'); setTimeout(() => b.classList.remove('hit'), 160);
  const c = b.dataset.rc;
  if (c === 'login') { const r = await rcPost({ cmd: 'login', token: LS.get('token', null), user: LS.get('user', ''), name: LS.get('dispName', '') || LS.get('user', ''), emoji: LS.get('emoji', '') }); if (r && r.ok) toast('the TV is signing in with your account'); return; }
  const r = await rcPost(c === 'key' ? { cmd: 'key', key: b.dataset.k } : { cmd: c });
  if (r && r.vol != null) { const sl = $('#r-vol'); if (sl) { sl.max = r.max || 15; sl.value = r.vol; } }
});
function remoteSend(kind) {
  const inp = $('#r-text'); const q = inp && inp.value.trim(); if (!q) return toast('type something first');
  rcPost(kind === 'text' ? { cmd: 'text', text: q } : { cmd: 'search', q, music: kind === 'music' }).then((r) => { if (r && !r.error) { toast(kind === 'text' ? 'typed on the TV' : 'searching on the TV'); inp.value = ''; } });
}
addEventListener('submit', (e) => { if (!e.target.closest('.rtype')) return; e.preventDefault(); remoteSend('video'); });
addEventListener('input', (e) => { if (e.target.id !== 'r-vol') return; clearTimeout(remoteVol.t); remoteVol.t = setTimeout(() => remoteVol(remoteIp(), +e.target.value), 120); });
// keyboard on the remote page: arrows / Enter / Backspace drive the TV
addEventListener('keydown', (e) => {
  if (!location.hash.startsWith('#/remote') || e.target.closest('input')) return;
  const m = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', Enter: 'ok', Backspace: 'back', Escape: 'back' }[e.key];
  if (m) { e.preventDefault(); rcPost({ cmd: 'key', key: m }); }
});


/* =================== music16: JellsTrip Connect — Play on TV works like Spotify Connect =================== */
const IC_TV = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><rect x="2" y="4" width="20" height="13" rx="2"/><path d="M8 21h8M12 17v4"/></svg>';
const CB_PLAY = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 4v16l13-8z" fill="currentColor" stroke="none"/></svg>', CB_PAUSE = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 5h3v14H7zM14 5h3v14h-3z" fill="currentColor" stroke="none"/></svg>';
const CN = { tv: LS.get('connect', null), st: null, ver: -1, at: 0, run: 0, vol: null, max: 15 };
const idOf = (v) => (v.nd ? 'nd:' + (v.ndId || String(v.videoId).replace(/^nd:/, '')) : String(v.videoId || ''));
const cnPost = (body) => fetch('/store/tvcmd', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ip: CN.tv.ip, from: devName(), ...body }) }).then((r) => r.json().catch(() => ({})).then((j) => (r.ok ? j : Promise.reject(j)))).catch((e) => { toast((e && e.error) || 'the TV didn’t answer'); return null; });
async function cnTvs() { return ((await fetch('/store/tvs').then((r) => r.json()).catch(() => [])) || []).filter((t) => t.fresh); }
async function cnPlayNow(v, t) {
  const kind = v.nd || P().isMusic(v) || mode === 'music' ? 'song' : 'video';
  const r = await cnPost({ cmd: 'playnow', kind, id: idOf(v), t: Math.floor(t || 0), title: v.title || '' });
  if (r) toast('▶ on ' + CN.tv.name + ' · ' + (v.title || ''));
  const slot = $('#slot'); if (slot && !P().current) slot.innerHTML = `<div class="cn-slot"><div>${IC_TV}</div><b>Playing on ${esc(CN.tv.name)}</b><span>${esc(v.title || '')}</span></div>`;
}
async function cnQueue(vs, next) {
  for (const v of vs) await cnPost({ cmd: 'queue', kind: v.nd || P().isMusic(v) ? 'song' : 'video', id: idOf(v), title: v.title || '', next: !!next });
  toast(vs.length > 1 ? `${vs.length} added to ${CN.tv.name}’s queue` : 'added to ' + CN.tv.name + '’s queue');
}
async function cnConnect(tv, carry = true) {
  const pl = P(), v = pl.current, t = pl.currentTime || 0, was = !!pl.playing;
  CN.tv = tv; LS.set('connect', tv); cnUi(); cnLoop(); cnVol();
  if (carry && v) { try { pl.pause(); } catch {} if (was || true) await cnPlayNow(v, t); }
  else toast('connected to ' + tv.name);
}
async function cnDisconnect(pull = true) {
  hoOff = Date.now() + 60e3;
  const tv = CN.tv, st = CN.st && CN.st.state; CN.tv = null; LS.set('connect', null); CN.run++; cnUi();
  if (!pull || !st || !st.id) return;
  fetch('/store/tvcmd', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ip: tv.ip, cmd: 'pause' }) }).catch(() => {});
  const t = Math.floor(cnNowT()); const v = await full(st.id).catch(() => null); if (!v) return;
  if (st.kind === 'song') playMusic(v, { start: t }); else go('#/watch?v=' + encodeURIComponent(st.id) + '&t=' + t);
  toast('playing here');
}
function cnNowT() { const s = CN.st && CN.st.state; if (!s) return 0; return Math.min(s.dur || 1e9, (s.t || 0) + (s.playing ? (Date.now() - CN.at) / 1000 + (CN.st.age || 0) : 0)); }
async function cnLoop() {
  const me = ++CN.run; CN.ver = -1;
  while (CN.tv && me === CN.run) {
    const r = await fetch(`/store/tvplay?ip=${encodeURIComponent(CN.tv.ip)}&ver=${CN.ver}&wait=20`, { cache: 'no-store' }).then((x) => x.json()).catch(() => null);
    if (me !== CN.run) return;
    if (!r) { await new Promise((z) => setTimeout(z, 3000)); continue; }
    CN.st = r; CN.ver = r.ver; CN.at = Date.now(); cnRender();
  }
}
async function cnVol(d) {
  const r = await cnPost(d === undefined ? { cmd: 'vol' } : { cmd: 'volset', v: d });
  if (r && r.vol != null) { CN.vol = r.vol; CN.max = r.max || 15; const sl = $('#cb-vol'); if (sl) { sl.max = CN.max; sl.value = CN.vol; } }
}
function cnUi() {
  document.documentElement.classList.toggle('cn-on', !!CN.tv);
  let b = $('#cbar');
  if (!CN.tv) { if (b) b.hidden = true; return; }
  if (!b) {
    b = document.createElement('footer'); b.id = 'cbar'; document.body.appendChild(b);
    b.innerHTML = `<div class="cb-l"><img class="cb-art" alt=""><div class="cb-t"><b></b><span></span></div></div>
      <div class="cb-c"><div class="cb-btns"><button type="button" data-cb="prev" aria-label="Previous"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 20 9 12l10-8z" fill="currentColor"/><path d="M5 19V5"/></svg></button><button type="button" class="cb-pp" data-cb="toggle" aria-label="Play or pause"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 4v16l13-8z" fill="currentColor" stroke="none"/></svg></button><button type="button" data-cb="next" aria-label="Next"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m5 4 10 8-10 8z" fill="currentColor"/><path d="M19 5v14"/></svg></button></div>
        <div class="cb-prog"><span class="mono cb-tc">0:00</span><div class="cb-bar"><i></i></div><span class="mono cb-td">0:00</span></div></div>
      <div class="cb-r"><button type="button" data-cb="queue" aria-label="TV queue" title="Queue on the TV"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6h12M4 12h12M4 18h8"/><path d="M17 15v6l4-3z" fill="currentColor"/></svg></button><span class="cb-vi"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.5 5.5a9 9 0 0 1 0 13"/></svg></span><input id="cb-vol" type="range" min="0" max="15" step="1" aria-label="TV volume"><button type="button" class="cb-dev on" data-cb="dev">${IC_TV} <span></span></button><a class="cb-rem" href="#/remote" title="Remote" aria-label="Remote"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="7" y="2" width="10" height="20" rx="3"/><circle cx="12" cy="9" r="2.2"/><path d="M10 15h4M10 18h4"/></svg></a></div>`;
    b.addEventListener('click', (e) => {
      const x = e.target.closest('[data-cb]'); if (x) { const a = x.dataset.cb; if (a === 'dev') return cnPicker(x); if (a === 'queue') return cnQueuePop(x); return cnPost({ cmd: a }); }
      const bar = e.target.closest('.cb-bar'); if (bar && CN.st && CN.st.state) { const r = bar.getBoundingClientRect(); cnPost({ cmd: 'seek', t: ((e.clientX - r.left) / r.width) * (CN.st.state.dur || 0) }); }
    });
    $('#cb-vol', b).addEventListener('input', (e) => { clearTimeout(CN.vt); CN.vt = setTimeout(() => cnVol(+e.target.value), 120); });
    setInterval(cnTick, 500);
  }
  b.hidden = false; $('.cb-dev span', b).textContent = CN.tv.name; cnRender();
}
function cnRender() {
  const b = $('#cbar'); if (!b || !CN.tv) return; const s = CN.st && CN.st.state;
  $('.cb-t b', b).textContent = s && s.id ? s.title : CN.st && CN.st.adi === false ? CN.tv.name + ' · adi@tv is closed' : 'Nothing playing on ' + CN.tv.name;
  $('.cb-t span', b).textContent = s && s.id ? s.author || '' : 'pick anything here and it plays on the TV';
  const art = $('.cb-art', b); if (s && s.img) { if (art.getAttribute('src') !== s.img) art.src = s.img; art.hidden = false; } else art.hidden = true;
  $('.cb-pp', b).innerHTML = s && s.playing ? CB_PAUSE : CB_PLAY;
  cnTick(); if ($('.cnq')) cnQueueRender();
}
function cnTick() {
  const b = $('#cbar'); if (!b || b.hidden) return; const s = CN.st && CN.st.state; const t = cnNowT(), d = (s && s.dur) || 0;
  $('.cb-tc', b).textContent = fmtDur(t); $('.cb-td', b).textContent = fmtDur(d); $('.cb-bar i', b).style.width = d ? Math.min(100, (t / d) * 100) + '%' : '0';
}
function cnQueuePop(anchor) {
  document.querySelectorAll('.cnq').forEach((x) => x.remove());
  const m = document.createElement('div'); m.className = 'tvpick cnq'; document.body.appendChild(m); cnQueueRender();
  const r = anchor.getBoundingClientRect(); m.style.right = Math.max(8, innerWidth - r.right) + 'px'; m.style.bottom = innerHeight - r.top + 10 + 'px';
  const close = (e) => { if (!m.contains(e.target)) { m.remove(); removeEventListener('pointerdown', close, true); } }; setTimeout(() => addEventListener('pointerdown', close, true), 0);
  m.addEventListener('click', (e) => { const x = e.target.closest('[data-unq]'); if (x) cnPost({ cmd: 'unqueue', id: x.dataset.unq }); });
}
function cnQueueRender() {
  const m = $('.cnq'); if (!m) return; const q = (CN.st && CN.st.state && CN.st.state.queue) || [];
  m.innerHTML = `<div class="tvpick-h">Up next on ${esc(CN.tv.name)}</div>` + (q.length ? q.map((x) => `<div class="cnq-r"><img alt="" src="${esc(x.img || '')}"><div><b>${esc(x.title || '')}</b><span>${esc(x.author || '')}</span></div><button type="button" data-unq="${esc(x.id)}" title="Remove">×</button></div>`).join('') : '<div class="cnq-e">Add songs or videos from here — they go to the TV.</div>');
}
function cnPicker(anchor) {
  document.querySelectorAll('.tvpick').forEach((x) => x.remove());
  const m = document.createElement('div'); m.className = 'tvpick'; document.body.appendChild(m); cnPickerFill();
  const r = (anchor || document.body).getBoundingClientRect();
  m.style.left = Math.max(8, Math.min(innerWidth - 290, r.left)) + 'px'; m.style.top = Math.max(8, r.bottom + 8 + m.offsetHeight > innerHeight ? r.top - 8 - m.offsetHeight : r.bottom + 8) + 'px';
  const close = (e) => { if (!m.contains(e.target)) { m.remove(); removeEventListener('pointerdown', close, true); } }; setTimeout(() => addEventListener('pointerdown', close, true), 0);
  m.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-pick]'); if (!b) return; m.remove();
    const d = HUB.devs.find((x) => x.id === b.dataset.pick);
    if (b.dataset.pick === 'here') { if (CN.tv) cnDisconnect(true); return; }
    if (!d) return;
    if (d.kind === 'tv') { const tv = { ip: d.id.slice(3), name: d.name }; if (CN.tv && CN.tv.ip === tv.ip) return; return cnConnect(tv, true); }
    // another player (phone, another browser): hand over from the same moment, or take over what it plays
    const pl = P(), v = pl && pl.current;
    if (v && !CN.tv) { pl.pause(); const r = await hubSend(d.id, { type: 'play', kind: hubState().kind, id: idOf(v), t: Math.floor(pl.currentTime || 0), title: v.title || '' }); if (r && r.ok) toast('playing on ' + d.name); else { pl.play(); toast((r && r.error) || 'couldn’t reach ' + d.name); } return; }
    if (d.state && d.state.id) { hubSend(d.id, { type: 'ctl', cmd: 'pause' }); return hubPlayHere(d.state.kind, d.state.id, d.state.t); }
    toast('nothing is playing');
  });
}
function cnPickerFill() {
  const m = document.querySelector('.tvpick:not(.hubsend)'); if (!m) return;
  const eq = '<i class="eq"><b></b><b></b><b></b></i>', pl = P();
  const line = (st) => (st && st.title ? `<small>${st.playing ? '' : 'Paused · '}${esc(st.title).slice(0, 44)}${st.author ? ' · ' + esc(String(st.author).slice(0, 22)) : ''}</small>` : '');
  const players = HUB.devs.filter((d) => d.id !== HUB.id && (d.caps || []).includes('play') && d.kind !== 'web' && !(d.kind === 'mac' && !CN.tv));
  const hereOn = !CN.tv, hereSt = pl && pl.current ? { title: pl.current.title, author: pl.current.author, playing: pl.playing } : null;
  const curName = hereOn ? 'This ' + hubName() : (CN.tv ? CN.tv.name : '');
  const curPlaying = hereOn ? !!(pl && pl.playing) : !!(CN.st && CN.st.state && CN.st.state.playing);
  m.innerHTML = `<div class="tvpick-h">Connect to a device</div><div class="tvpick-cur">${curPlaying ? eq : '<i class="dot"></i>'}<span><b>${curPlaying ? 'Listening on' : 'Current device'}</b><em>${esc(curName)}</em></span></div>` +
    `<button type="button" data-pick="here" class="${hereOn ? 'on' : ''}"><span class="ic"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="5" width="16" height="11" rx="2"/><path d="M2.5 19h19"/></svg></span><span class="tt"><b>This ${esc(hubName())}</b>${line(hereSt)}</span>${hereOn && curPlaying ? eq : ''}</button>` +
    players.map((d) => { const on = CN.tv && d.id === 'tv:' + CN.tv.ip; const st = d.state || (on && CN.st && CN.st.state) || null;
      return `<button type="button" data-pick="${esc(d.id)}" class="${on ? 'on' : ''}${d.online || on ? '' : ' off'}"><span class="ic">${d.kind === 'tv' ? IC_TV : d.kind === 'phone' ? '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M11 18.5h2"/></svg>' : d.kind === 'mac' ? '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="5" width="16" height="11" rx="2"/><path d="M2.5 19h19"/></svg>' : (hubKindIcon[d.kind] || '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="5" width="16" height="11" rx="2"/><path d="M2.5 19h19"/></svg>')}</span><span class="tt"><b>${esc(d.name)}</b>${d.online || on ? line(st) : '<small>offline</small>'}</span>${on && curPlaying ? eq : ''}</button>`; }).join('') +
    (players.length ? '' : '<div class="cnq-e">No other device yet.</div>');
}
// "Play on TV" (under a video, in Share, the TV button in the player bar) = pick the TV and hand playback over
async function playOnTv(anchor, other, otherT) {
  if (other) {
    if (!CN.tv) { const tvs = await cnTvs(); if (!tvs.length) return toast('no TV has checked in yet'); if (tvs.length > 1) return cnPicker(anchor); await cnConnect(tvs[0], false); }
    return cnPlayNow(other, otherT || 0);
  }
  cnPicker(anchor);
}
{ const nb = npbar.querySelector('[data-np="tv"]'); if (nb) { nb.innerHTML = IC_TV; nb.title = 'Play on a device (Connect)'; } }
{ const tb = $('#to-tv'); if (tb) { tb.disabled = false; tb.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); playOnTv(tb); }); } }
const _cnUi = cnUi; cnUi = function () { _cnUi(); const tb = $('#to-tv'); if (tb) { tb.classList.toggle('on', !!CN.tv); const sp = tb.querySelector('span'); if (sp) sp.textContent = CN.tv ? 'On ' + CN.tv.name : 'Play on'; } };
if (CN.tv) { cnUi(); cnLoop(); cnVol(); }


/* music17: hover-scrub previews on queue thumbnails (video mode) — move across a thumbnail to see inside the video */
const sbCache = new Map();
async function sbFor(id) {
  if (sbCache.has(id)) return sbCache.get(id);
  const p = full(id).then((v) => {
    const list = ((v && v.storyboards) || []).filter((x) => x.templateUrl && x.count); if (!list.length) return null;
    const x = list.reduce((b, y) => (Math.abs(y.width - 176) < Math.abs(b.width - 176) ? y : b));
    return { url: x.templateUrl.replace(/^https?:\/\/[^/]+/, ''), w: x.width, h: x.height, cols: x.storyboardWidth || 5, rows: x.storyboardHeight || 5, count: x.count, len: v.lengthSeconds || 0, interval: x.interval || ((v.lengthSeconds * 1000) / x.count) };
  }).catch(() => null);
  sbCache.set(id, p); return p;
}
let scrubEl = null;
addEventListener('pointermove', async (e) => {
  if (mode === 'music') return;
  const img = e.target.closest && e.target.closest('.qi img, .cnq-r img'); if (!img) return;
  const host = img.closest('[data-id]') || img.closest('.cnq-r'); const id = host && (host.dataset.id || (host.querySelector('[data-unq]') || {}).dataset?.unq);
  if (!id || String(id).startsWith('nd:')) return;
  const sb = await sbFor(id); if (!sb || !img.isConnected) return;
  const r = img.getBoundingClientRect(), f = Math.max(0, Math.min(0.999, (e.clientX - r.left) / r.width));
  const i = Math.min(sb.count - 1, Math.floor(f * sb.count)), per = sb.cols * sb.rows, page = Math.floor(i / per), k = i % per;
  if (!scrubEl) { scrubEl = document.createElement('div'); scrubEl.className = 'scrub'; scrubEl.innerHTML = '<i></i><span class="mono"></span>'; document.body.appendChild(scrubEl); }
  const W = r.width, H = r.height;
  Object.assign(scrubEl.style, { left: r.left + 'px', top: r.top + 'px', width: W + 'px', height: H + 'px', display: 'block' });
  Object.assign(scrubEl.firstChild.style, { backgroundImage: `url("${sb.url.replace('$M', page)}")`, backgroundSize: `${sb.cols * W}px ${sb.rows * H}px`, backgroundPosition: `-${(k % sb.cols) * W}px -${Math.floor(k / sb.cols) * H}px`, width: f * 100 + '%' });
  scrubEl.firstChild.style.width = '100%';
  scrubEl.lastChild.textContent = fmtDur(f * sb.len);
  scrubEl._img = img;
});
addEventListener('pointerover', (e) => { if (scrubEl && scrubEl._img && !scrubEl._img.contains(e.target) && e.target !== scrubEl) scrubEl.style.display = 'none'; });
addEventListener('scroll', () => { if (scrubEl) scrubEl.style.display = 'none'; }, true);

/* =================== wiring =================== */
document.addEventListener('submit', (e) => { const f = e.target.closest('#imp-form'); if (!f) return; e.preventDefault(); importLookup(f.u.value.trim()); });
document.addEventListener('click', async (e) => {
  const t = e.target;
  const rp = t.closest('[data-relplay]'); if (rp) return playRelease(+rp.dataset.relplay);
  if (t.closest('#rel-flac')) { const b = t.closest('#rel-flac'); b.disabled = true; b.textContent = 'asking Octo…'; const l = await pool(relCtx.tracks, (x) => resolveTrack(relCtx.artist, x.title, x.len), 3); const ext = l.filter((s) => s.external); for (const s of ext) await nd('star', { id: s.ndId }).catch(() => {}); b.textContent = ext.length ? `Octo is fetching ${ext.length} songs` : 'nothing to fetch'; return; }
  if (t.closest('#imp-save') && impCtx) { const b = t.closest('#imp-save'); b.disabled = true; try { await nd('createPlaylist', { name: impCtx.name, songId: impCtx.songs.map((s) => s.ndId) }); b.textContent = '✓ saved to your playlists'; } catch { b.disabled = false; toast('could not save'); } return; }
  if (t.closest('#imp-play') && impCtx) return playList(impCtx.songs, 0, impCtx.name);
}, true);

/* ---------- router ---------- */
let routeSeq = 0, lastName = '';
const go = (h) => { if (location.hash === h) route(); else location.hash = h; };
async function route() {
  const seq = ++routeSeq;
  const h = location.hash.replace(/^#\/?/, '') || 'feed';
  const [name0, qs] = h.split('?'); const name = views[name0] ? name0 : 'feed'; const params = new URLSearchParams(qs || '');
  const pl = P();
  if (name === 'search' && params.get('m')) setMode(params.get('m') === 'music' ? 'music' : 'video');
  else if (MUSIC_ROUTES.includes(name)) setMode('music'); else if (VIDEO_ROUTES.includes(name) || (name === 'watch' && !String(params.get('v') || '').startsWith('nd:'))) setMode('video');
  if (keepNP) keepNP = false; else if (!npEl('npfull').hidden) openNP(false);
  if (lastName === 'shorts' && name !== 'shorts') await teardownShorts();
  if (name === 'shorts') {
    if (pl.current) { if (pl.playing) resumeMain = true; pl.pause(); if (isMusicPlayback()) parkPlayer(); else { pl.dock(); dockEl.classList.add('away'); } }
  } else {
    dockEl.classList.remove('away');
    if (name !== 'watch' && pl.current) { if (mode === 'music' || isMusicPlayback()) parkPlayer(); else if (!LS.get('mini', true) || !pl.dock()) { await pl.stop(); resumeMain = false; } }
    if (resumeMain && pl.current) pl.play();
    resumeMain = false;
  }
  lastName = name; pageAmb = null; ambPending = false; watchCtx = name === 'watch' || mode === 'music' ? watchCtx : null;
  closePops();
  $$('.dir').forEach((a) => a.classList.toggle('on', a.dataset.route === name));
  $$('.tab').forEach((a) => a.classList.toggle('on', a.dataset.tabs.split(',').includes(name)));
  $$('.dir[data-cat]').forEach((a) => a.classList.toggle('on', name === 'explore' && params.get('tab') === a.dataset.cat)); if (name === 'explore' && params.get('tab') && params.get('tab') !== 'all') $$('.dir[data-route=explore]:not([data-cat])').forEach((a) => a.classList.remove('on'));
  const rootPage = ['feed', 'shorts', 'music', 'subscriptions', 'library', 'around'].includes(name);
  $('#m-back').hidden = rootPage; document.documentElement.classList.toggle('subpage', !rootPage); document.documentElement.dataset.page = name;
  closeSheet();
  const swrK = SWR_ROUTES.has(name) ? '#/' + h : null, cached = swrK && swrGet(swrK);
  if (cached) { view.innerHTML = cached; view.scrollTop = 0; afterRender(name); updateNP(true); }
  else view.innerHTML = `<div class="prompt mono" style="padding:4px 0">adi@yt:~$ <span>loading…</span></div><div class="grid" style="margin-top:20px">${'<div class="skel"></div>'.repeat(8)}</div>`;
  try {
    const html = await views[name](params);
    if (seq !== routeSeq) return;
    if (swrK) swrSet(swrK, html);
    if (cached) { const y = view.scrollTop, keep = {}; $$('[id^="h-"],[id^="f-"],[id^="ex-"]', view).forEach((el) => { if (!el.classList.contains('lazy') && el.innerHTML.trim()) keep[el.id] = el.innerHTML; });
      view.innerHTML = html; Object.entries(keep).forEach(([id, inner]) => { const el = document.getElementById(id); if (el && !el.innerHTML.trim()) el.innerHTML = inner; }); view.scrollTop = y; }
    else { view.innerHTML = html; view.scrollTop = 0; }
    afterRender(name); updateNP(true);
    $$('.dir[data-tab]').forEach((a) => a.classList.toggle('on', name === 'mlib' && a.dataset.tab === (params.get('tab') || 'albums')));
  } catch (e) {
    if (seq !== routeSeq) return;
    view.innerHTML = section('error', 'Something went wrong', empty(esc(e.message) + '<br><br><button class="pill sm" type="button" onclick="location.reload()">Retry</button>'));
  }
}
/* endless scrolling for search results */
function setupInfinite() {
  const sen = $('.sentinel', view); if (!sen) return;
  const io = new IntersectionObserver(async (ents) => {
    if (!ents[0].isIntersecting || sen.dataset.busy) return; sen.dataset.busy = 1;
    const qs = new URLSearchParams(sen.dataset.qs); qs.set('page', +(qs.get('page') || 1) + 1);
    const res = await api('/api/v1/search?' + qs, { auth: false }).catch(() => []);
    const g = document.getElementById('sgrid'); if (!g || !sen.isConnected) return;
    const have = new Set([...g.querySelectorAll('[data-id]')].map((x) => x.dataset.id));
    const vids = res.filter((r) => r.type === 'video' && !have.has(r.videoId) && !isShort(r));
    if (vids.length) { g.insertAdjacentHTML('beforeend', vids.map((v) => card(v, sen.dataset.music ? { prompt: false } : undefined)).join('')); fillAvatars(g); }
    sen.dataset.qs = qs.toString(); delete sen.dataset.busy;
    if (!res.length) { io.disconnect(); sen.textContent = 'that’s everything'; }
    else if (sen.getBoundingClientRect().top < view.clientHeight + 800) { io.unobserve(sen); io.observe(sen); }
  }, { root: view, rootMargin: '900px 0px' });
  io.observe(sen);
}
function afterRender(name) {
  fillPlCovers(view).catch(() => {});
  if (name === 'search') setupInfinite();
  if (name === 'feed') applyFeedTags();
  fillAvatars(view);
  if (!pageAmb && !ambPending && !['watch', 'shorts'].includes(name)) { const first = $('[data-thumb]', view); if (first) colorOf(first.dataset.thumb).then((c) => { if (lastName === name && !pageAmb) { pageAmb = c; setAmbient(c); } }); else setAmbient(null); }
  else if (name !== 'shorts') setAmbient(pageAmb);
  const bio = $('#ch-bio'); if (bio && bio.scrollHeight > bio.clientHeight + 4) $('#bio-more').hidden = false;
  Q.render();
}
window.addEventListener('hashchange', route);

/* ---------- global ui events ---------- */
const cardVideo = (el) => { const c = el.closest('[data-id]'); if (!c) return null; const id = c.dataset.id; return vstore.get(id) || { videoId: id, title: id }; };
view.addEventListener('mouseover', (e) => { const c = e.target.closest('[data-thumb]'); if (c && !onWatchish()) hoverAmbient(c.dataset.thumb); });
/* hover intent: fetch a video's details before the click so the watch page opens instantly */
let mpfT = null;
view.addEventListener('mouseover', (e) => { const c = e.target.closest('[data-href^="#/album?id="],a[href^="#/album?id="],[data-href^="#/artist?id="],a[href^="#/artist?id="]'); clearTimeout(mpfT); if (!c) return;
  const href = c.dataset.href || c.getAttribute('href'), id = new URLSearchParams(href.split('?')[1]).get('id'); if (!id) return;
  mpfT = setTimeout(() => { if (href.startsWith('#/album')) nd('getAlbum', { id }).then((j) => { new Image().src = ndCover(j.album.coverArt || id, 600); }).catch(() => {}); else { nd('getArtist', { id }).then((j) => nd('getTopSongs', { artist: j.artist.name, count: 10 })).catch(() => {}); nd('getArtistInfo2', { id, count: 12 }).catch(() => {}); } }, 120); });
const warmed = new Set(); const warmManifest = (id) => { if (!id || warmed.has(id) || String(id).startsWith('nd:')) return; warmed.add(id); fetch('/companion/api/manifest/dash/id/' + id + '?local=true', { priority: 'low' }).catch(() => {}); };
let pfT = null; view.addEventListener('mouseover', (e) => { const a = e.target.closest('a[href^="#/watch?v="],.card[data-id]'); clearTimeout(pfT); if (!a) return; const id = a.dataset.id || new URLSearchParams((a.getAttribute('href') || '').split('?')[1]).get('v'); if (id && !id.startsWith('nd:')) pfT = setTimeout(() => { full(id).catch(() => {}); warmManifest(id); }, 150); });
view.addEventListener('mouseleave', () => { if (!onWatchish()) restAmbient(); });
view.addEventListener('focusin', (e) => { const c = e.target.closest('[data-thumb]'); if (c && !onWatchish()) hoverAmbient(c.dataset.thumb); });
view.addEventListener('click', async (e) => {
  const t = e.target;
  if (t.closest('#login-btn')) return login();
  if (t.closest('[data-qadd]')) { e.preventDefault(); e.stopPropagation(); return askQueue(vstore.get((t.closest('[data-id]') || {}).dataset?.id) || cardVideo(t)); }
  const sv = t.closest('[data-save]'); if (sv) { e.preventDefault(); e.stopPropagation(); return openSave(cardVideo(t), sv); }
  if (t.closest('[data-wl]')) { e.preventDefault(); e.stopPropagation(); return watchLater(cardVideo(t)); }
  const hrm = t.closest('[data-hrm]'); if (hrm) { e.preventDefault(); e.stopPropagation(); const c = hrm.closest('.card'), id = c.dataset.id; await api('/api/v1/auth/history/' + id, { method: 'DELETE' }).then(() => { histSet.delete(id); histList = histList.filter((x) => x !== id); c.remove(); toast('removed from history'); SS.set('brain', null, 0); }).catch(() => toast('could not remove')); return; }
  const prm = t.closest('[data-plrm]'); if (prm) { e.preventDefault(); e.stopPropagation(); const c = prm.closest('.card'), plId = prm.closest('[data-pl]').dataset.pl; await api(`/api/v1/auth/playlists/${plId}/videos/${prm.dataset.plrm}`, { method: 'DELETE' }).then(() => { c.remove(); myPls = null; toast('removed from playlist'); }).catch(() => toast('could not remove')); return; }
  const hc = t.closest('#hist-clear'); if (hc) {
    if (!hc.dataset.arm) { hc.dataset.arm = 1; hc.textContent = 'Click again to clear everything'; setTimeout(() => { if (hc.isConnected) { delete hc.dataset.arm; hc.textContent = 'Clear all history'; } }, 4000); return; }
    hc.disabled = true; hc.textContent = 'clearing…'; const ids = await getHistory(2000);
    await pool(ids, (id) => api('/api/v1/auth/history/' + id, { method: 'DELETE' }).then(() => 1).catch(() => 1), 6);
    histSet = new Set(); histList = []; SS.set('brain', null, 0); LS.del('shortsIdx'); toast('history cleared on every device'); return route();
  }
  const hm = t.closest('#hist-more'); if (hm) { hm.disabled = true; hm.textContent = 'loading…'; const off = +hm.dataset.off, vs = await histPage(histList, off); $('#hist-grid').insertAdjacentHTML('beforeend', vs.map((v) => card(v, { rm: HRM })).join('')); fillAvatars(view); if (off + 40 < histList.length) { hm.dataset.off = off + 40; hm.disabled = false; hm.textContent = 'load more'; } else hm.remove(); return; }
  const pp = t.closest('[data-plplay]'); if (pp && playlistCtx.length) {
    const mode = pp.dataset.plplay, list = mode === 'shuffle' ? shuffle(playlistCtx) : playlistCtx;
    if (mode === 'queue') return Q.addMany(list);
    Q.save(list.slice(1).map(mini_)); return go('#/watch?v=' + list[0].videoId);
  }
  const pd = t.closest('#pl-del'); if (pd) {
    if (!pd.dataset.arm) { pd.dataset.arm = 1; pd.textContent = 'Click again to delete'; return; }
    await api('/api/v1/auth/playlists/' + pd.dataset.id, { method: 'DELETE' }).then(() => { myPls = null; toast('playlist deleted'); go('#/playlists'); }).catch(() => toast('could not delete')); return;
  }
  const swb = t.closest('[data-sw]'); if (swb) {
    const k = swb.dataset.sw, d = swb.dataset.d === 'true';
    let on;
    if (k.startsWith('sb.')) { const s = LS.get('sb', {}), c = k.slice(3); on = !sbOn(c); s[c] = on; LS.set('sb', s); }
    else { on = !LS.get(k, d); LS.set(k, on); }
    if (k === 'shortsInFeed') setHideShorts(!on);
    swb.classList.toggle('on', on); swb.setAttribute('aria-pressed', on);
    if (k === 'shortsNav') applyShortsNav();
    if (k === 'autoplay') toast('autoplay ' + (on ? 'on' : 'off'));
    return;
  }
  const emb = t.closest('[data-emoji]'); if (emb) { LS.set('emoji', emb.dataset.emoji); renderWho(); $$('[data-emoji]').forEach((x) => x.classList.toggle('on', x === emb)); return; }
  const accm = t.closest('[data-accm]'); if (accm) { LS.set('accentMusic', accm.dataset.accm); applyAccent(); $$('[data-accm]').forEach((x) => x.classList.toggle('on', x === accm)); const c = $('[data-acccustom=accentMusic]')?.parentElement; if (c) { c.classList.remove('on'); c.style.background = ''; } return; }
  const accb = t.closest('[data-acc]'); if (accb) { LS.set('accent', accb.dataset.acc); applyAccent(); $$('[data-acc]').forEach((x) => x.classList.toggle('on', x === accb)); const c = $('[data-acccustom=accent]')?.parentElement; if (c) { c.classList.remove('on'); c.style.background = ''; } return; }
  const act = t.closest('[data-act]'); if (act) {
    const a = act.dataset.act;
    if (a === 'logout') return logout();
    if (a === 'shist') { LS.set('shist', []); return toast('search history cleared'); }
    if (a === 'pos') { Object.keys(localStorage).filter((k) => k.startsWith('adiyt.pos.')).forEach((k) => localStorage.removeItem(k)); return toast('resume positions forgotten'); }
    if (a === 'shorts') { act.disabled = true; act.textContent = 'refreshing…'; const l = await shortsIndex(true).catch(() => []); act.disabled = false; act.textContent = 'Refresh now'; return toast('shorts index · ' + l.length + ' shorts'); }
  }
  if (t.closest('#open-q')) return toggleQueue(true);
  const ts = t.closest('[data-ts]'); if (ts) { P().seekTo(+ts.dataset.ts); $('#slot')?.scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
  const sb = t.closest('#sub-btn');
  if (sb) { const on = !sb.dataset.sub; await api('/api/v1/auth/subscriptions/' + sb.dataset.id, { method: on ? 'POST' : 'DELETE' }).then(() => { subsCache = null; sb.dataset.sub = on ? 1 : ''; sb.textContent = on ? 'Subscribed ✓' : 'Subscribe'; sb.classList.toggle('on', !on); toast(on ? 'subscribed' : 'unsubscribed'); }).catch(() => toast('could not update subscription')); return; }
  if (t.closest('#like')) return toast('likes are saved with JellsTrip Connect — coming soon');
  if (t.closest('#share')) return openShare(P().current || (watchCtx && watchCtx.v), t.closest('#share'));
  if (t.closest('#qcur')) { const v = P().current; if (v) Q.add(v); return; }
  const scb = t.closest('#savecur'); if (scb) { const v = P().current || (watchCtx && watchCtx.v); if (v) openSave(v, scb); return; }
  if (t.closest('#wlcur')) { const v = P().current || (watchCtx && watchCtx.v); if (v) watchLater(v); return; }
  if (t.closest('#theatre')) return toggleTheatre();
  if (t.closest('#desc') && !t.closest('a,.ts')) return $('#desc').classList.toggle('open');
  if (t.closest('#bio-more')) { const b = $('#ch-bio'), on = !b.classList.contains('open'); b.classList.toggle('open', on); $('#bio-more').textContent = on ? 'less' : 'more'; return; }
  const cs = t.closest('[data-csort]'); if (cs) return loadComments(hashParams().get('v'), cs.dataset.csort);
  const cm = t.closest('#cmore'); if (cm) { cm.disabled = true; return loadComments(hashParams().get('v'), cm.dataset.csort2, cm.dataset.cont); }
  const rp = t.closest('[data-replies]'); if (rp) { const id = hashParams().get('v') || rp.closest('.short-item')?.dataset.id; const box = rp.closest('.body').querySelector('.replies'); if (rp.dataset.loaded) { const hid = box.classList.toggle('collapsed'); rp.textContent = hid ? rp.dataset.label : 'hide replies'; return; } rp.disabled = true; const r = await api(`/api/v1/comments/${id}?continuation=${encodeURIComponent(rp.dataset.replies)}`, { auth: false }).catch(() => null); box.innerHTML = r ? (r.comments || []).map(cmt).join('') : ''; rp.dataset.loaded = 1; rp.dataset.label = rp.textContent; rp.textContent = 'hide replies'; rp.disabled = false; box.classList.add('thread'); return; }
  if (t.closest('[data-ctimed]')) { const on = t.closest('[data-ctimed]').classList.toggle('on'); $$('#clist > .cmt').forEach((c) => { c.style.display = !on || c.querySelector('.ts') ? '' : 'none'; }); return; }
  if (t.closest('[data-cliked]')) { const l = $('#clist'); [...l.children].sort((a, b) => +b.dataset.likes - +a.dataset.likes).forEach((x) => l.appendChild(x)); $$('[data-csort],[data-cliked]').forEach((x) => x.classList.toggle('on', x === t.closest('[data-cliked]'))); return; }
  if (t.closest('[data-tvnext]')) return P().next();
  const more = t.closest('#ch-more'); if (more) { more.disabled = true; const r = await api(more.dataset.path + '&continuation=' + encodeURIComponent(more.dataset.cont), { auth: false }).catch(() => null); if (r && r.videos) { $('#ch-grid').insertAdjacentHTML('beforeend', r.videos.map((v) => card(v, { chan: false, short: !!more.dataset.short })).join('')); if (r.continuation) { more.dataset.cont = r.continuation; more.disabled = false; } else more.remove(); } return; }
  if (t.closest('a,button,input,select')) return;
  const c = t.closest('[data-href]'); if (c) go(c.dataset.href);
});
view.addEventListener('submit', async (e) => {
  const f = e.target.closest('#ch-search'); if (f) { e.preventDefault(); const q = $('input', f).value.trim(); return go('#/channel?' + new URLSearchParams({ id: f.dataset.id, q })); }
  const pc = e.target.closest('#pl-create'); if (pc) { e.preventDefault(); const tt = pc.t.value.trim(); if (!tt) return; try { if (pc.kind.value === 'm') await nd('createPlaylist', { name: tt }); else await createPlaylist(tt); toast('created “' + tt + '”'); route(); } catch { toast('could not create playlist'); } }
});

// sidebar rail + shorts nav + tile size
const applySide = () => { const rail = LS.get('sideRail', false); shell.classList.toggle('rail', rail); document.documentElement.style.setProperty('--sidew', rail ? '68px' : '236px'); };
const toggleSide = () => { LS.set('sideRail', !LS.get('sideRail', false)); applySide(); };
const applyShortsNav = () => { shell.classList.toggle('shorts-off', !LS.get('shortsNav', true)); document.documentElement.classList.toggle('shorts-off', !LS.get('shortsNav', true)); };
const applyCols = () => document.documentElement.style.setProperty('--cols', LS.get('cols', 4));
applySide(); applyShortsNav(); applyCols();
$('#side-toggle').onclick = toggleSide;

// account menu
const acctMenu = $('#acct-menu');
function renderWho() {
  $('#who').textContent = token ? userName() : 'not logged in'; $('#side-emo').textContent = token ? myEmoji() : '?';
  $('#account').textContent = token ? myEmoji() : '?'; $('#account').style.fontSize = token ? '19px' : '';
  $('#account').title = token ? 'Account' : 'Log in';
}
renderWho();
function closePops() { acctMenu.hidden = true; $('#account').setAttribute('aria-expanded', 'false'); $('#pl-pop').hidden = true; }
$('#account').onclick = (e) => {
  e.stopPropagation();
  if (!acctMenu.hidden) return closePops();
  acctMenu.innerHTML = token
    ? `<div class="who"><div class="mono small" style="color:var(--accent)">adi@yt:~$ whoami</div><b>${myEmoji()} ${esc(userName())}</b><div class="small sub">yt.adi.arpa · history syncs everywhere</div></div>
       <a href="#/profile" role="menuitem">☺ Profile</a><a href="#/history" role="menuitem">◷ History</a><a href="#/playlists" role="menuitem">≡ Playlists</a><a href="#/settings" role="menuitem">⚙ Settings</a>${userName() === 'dualrypt' ? '<button type="button" role="menuitem" data-acct="requests">＋ Access requests</button>' : ''}
       <button type="button" role="menuitem" data-acct="logout" style="color:#FF8A80">⏻ Log out</button>`
    : `<div class="who"><b>Not logged in</b><div class="small sub">Log in to sync history, subscriptions and playlists.</div></div><button type="button" role="menuitem" data-acct="login">→ Sign in or request access</button><a href="#/settings" role="menuitem">⚙ Settings</a>`;
  acctMenu.hidden = false; $('#account').setAttribute('aria-expanded', 'true');
};
acctMenu.addEventListener('click', (e) => { const b = e.target.closest('[data-acct]'); closePops(); if (!b) return; b.dataset.acct === 'logout' ? logout() : b.dataset.acct === 'requests' ? requestsSheet() : login(); });
document.addEventListener('click', (e) => { if (!e.target.isConnected) return; /* the click redrew its own popup — it was inside, keep it open */ if (!e.target.closest('.acct') && !e.target.closest('#pl-pop') && !e.target.closest('[data-save],#savecur,[data-s="save"],[data-na],[data-sa],[data-np],#share,[data-chcoll],[data-bulk]')) closePops(); if (!e.target.closest('.search')) sug.hidden = true; });
const help = $('#help');
const toggleHelp = () => (help.open ? help.close() : help.showModal());
async function surprise() {
  const b = $('#surprise');
  if (mode !== 'music') return go('#/tvch');
  if (mode === 'music') {
    b.disabled = true; b.textContent = '🎲 rolling…';
    try {
      const recent = new Set(LS.get('plays', []).slice(-200).map((x) => x.id));
      const pick = Math.random() < 0.5 ? (await dailyMixes().catch(() => [])).flatMap((m) => m.songs).filter((x) => !recent.has(x.videoId)) : [];
      const rnd = (await nd('getRandomSongs', { size: 60 }).then((j) => ndList(j, 'randomSongs', 'song').map(fromSong)).catch(() => [])).filter((x) => !recent.has(x.videoId));
      const list = dedupe(shuffle([...pick.map((x) => ({ ...x, nd: true })), ...rnd])).slice(0, 50);
      if (list.length) { toast('🎲 ' + list[0].title + ' — ' + list[0].author); playList(list, 0, 'Surprise me'); } else toast('nothing to surprise you with yet');
    } finally { b.disabled = false; b.innerHTML = '🎲 Surprise me'; }
    return;
  }
  b.disabled = true; b.textContent = '🎲 rolling…';
  try {
    let pick = null;
    if (token) { const br = await brain().catch(() => null); const pool_ = (br ? br.forYou : []).filter((v) => !histSet.has(v.videoId) && !posOf(v.videoId) && !isShort(v)).slice(0, 40); pick = pool_[(Math.random() * pool_.length) | 0]; }
    if (!pick) { const pop = await api('/api/v1/popular', { auth: false }).catch(() => []); const l = pop.filter((v) => !histSet.has(v.videoId) && !isShort(v)); pick = l[(Math.random() * l.length) | 0]; }
    if (pick) { toast('🎲 ' + pick.title); go('#/watch?v=' + pick.videoId); } else toast('nothing to surprise you with yet');
  } finally { b.disabled = false; b.textContent = '🎲 Surprise me'; }
}
$('#surprise').onclick = surprise;

// search + suggestions + history
const q = $('#q'), sug = $('#suggest'); let sugT, sugSel = -1;
const shistKey = () => (mode === 'music' ? 'shistM' : 'shist');
/* typed searches, one list with the phone (server key "squeries": {q, v}) */
let sQ = LS.get('sQ', []); const loadSQ = () => Cloud.get('squeries').then((l) => { if (Array.isArray(l)) { sQ = l; LS.set('sQ', l); } }).catch(() => {}); loadSQ();
const shist = () => { const vid = mode !== 'music' ? 1 : 0, seen = new Set(), out = []; [...sQ.filter((z) => z && (z.v ? 1 : 0) === vid).map((z) => z.q), ...LS.get(shistKey(), [])].forEach((s) => { const k = String(s || '').toLowerCase(); if (k && !seen.has(k)) { seen.add(k); out.push(s); } }); return out; };
/* what you opened from search, one list shared with the phone (server key "shist") */
let sItems = LS.get('shistItems', []);
Cloud.get('shist').then((l) => { if (Array.isArray(l) && l.length) { sItems = l; LS.set('shistItems', l); } }).catch(() => {});
const rememberItem = (it) => { if (!it || !it.id || !it.t) return; sItems = [{ ...it, at: Date.now() }, ...sItems.filter((x) => x.id !== it.id)].slice(0, 40); LS.set('shistItems', sItems); Cloud.set('shist', sItems, 800); };
const itImg = (x) => (x.i ? (/^(https?:)?\//.test(x.i) ? x.i : ndCover(x.i, 120)) : '');
const KIND = { song: 'Song', album: 'Album', artist: 'Artist', video: 'Video', channel: 'Channel', playlist: 'Playlist' };
function drawItems(l) {
  sugSel = -1;
  sug.innerHTML = l.map((x) => `<li class="hist it ${esc(x.k)}"><button type="button" class="s" data-it="${esc(x.id)}">${itImg(x) ? `<img alt="" src="${esc(itImg(x))}">` : '<span class="ic">↺</span>'}<span class="tt"><b>${esc(x.t)}</b><small>${KIND[x.k] || ''}${x.a && x.k !== 'artist' && x.k !== 'channel' ? ' · ' + esc(x.a) : ''}</small></span></button><button type="button" class="x" data-xi="${esc(x.id)}" aria-label="Remove ${esc(x.t)} from history">✕</button></li>`).join('');
  sug.hidden = !l.length;
}
function openItem(x) {
  sug.hidden = true; q.blur(); rememberItem(x);
  if (x.k === 'album') return go('#/album?id=' + encodeURIComponent(x.id));
  if (x.k === 'artist') return go('#/artist?id=' + encodeURIComponent(x.id));
  if (x.k === 'channel') return go('#/channel?id=' + encodeURIComponent(x.id));
  if (x.k === 'video') return go('#/watch?v=' + encodeURIComponent(x.id));
  if (x.al) return go('#/album?id=' + encodeURIComponent(x.al));
  q.value = x.t; $('#search-form').requestSubmit();
}
const remember = (s) => { if (!LS.get('shistOn', true)) return; LS.set(shistKey(), [s, ...LS.get(shistKey(), []).filter((x) => x.toLowerCase() !== s.toLowerCase())].slice(0, 25)); const vid = mode !== 'music' ? 1 : 0; sQ = [{ q: s, v: vid }, ...sQ.filter((z) => !(String(z.q).toLowerCase() === s.toLowerCase() && (z.v ? 1 : 0) === vid))].slice(0, 40); LS.set('sQ', sQ); Cloud.set('squeries', sQ, 600); };
function drawSug(hist, live) {
  sugSel = -1;
  sug.innerHTML = hist.map((s) => `<li class="hist"><button type="button" class="s" data-s="${esc(s)}"><span class="ic">↺</span>${esc(s)}</button><button type="button" class="x" data-x="${esc(s)}" aria-label="Remove ${esc(s)} from search history">✕</button></li>`).join('') +
    live.map((s) => `<li><button type="button" class="s" data-s="${esc(s)}"><span class="ic">›</span>${esc(s)}</button></li>`).join('');
  sug.hidden = !(hist.length + live.length);
}
let spotGen = null, liveMap = new Map();
/* music: real results from your library as you type — songs play, albums and artists open */
function drawLive(hist, r) {
  liveMap = new Map();
  const so = (r.song || []).slice(0, 5).map((s) => ({ k: 'song', id: 'nd:' + s.id, t: s.title, a: s.artist || '', i: s.coverArt || s.id, al: s.albumId, _s: s }));
  const ar = (r.artist || []).slice(0, 3).map((a) => ({ k: 'artist', id: a.id, t: a.name, a: '', i: a.coverArt || 'ar-' + a.id }));
  const al = (r.album || []).slice(0, 3).map((a) => ({ k: 'album', id: a.id, t: a.name, a: a.artist || '', i: a.coverArt || a.id }));
  const all = [...ar, ...so, ...al]; all.forEach((x) => liveMap.set(x.k + ':' + x.id, x));
  drawSug(hist, []);
  sug.insertAdjacentHTML('beforeend', all.map((x) => `<li class="it ${x.k}"><button type="button" class="s" data-live="${esc(x.k + ':' + x.id)}" data-s="${esc(x.t)}"><img alt="" src="${esc(ndCover(x.i, 120))}"><span class="tt"><b>${esc(x.t)}</b><small>${KIND[x.k]}${x.a ? ' · ' + esc(x.a) : ''}</small></span></button></li>`).join(''));
  sug.hidden = !(hist.length + all.length);
}
sug.addEventListener('click', (e) => { const b = e.target.closest('[data-live]'); if (!b) return; e.stopImmediatePropagation(); const x = liveMap.get(b.dataset.live); if (!x) return; sug.hidden = true; q.blur(); const { _s, ...it } = x; rememberItem(it);
  if (x.k === 'song') return playMusic(fromSong(_s)); if (x.k === 'album') return go('#/album?id=' + encodeURIComponent(x.id)); go('#/artist?id=' + encodeURIComponent(x.id)); }, true);
async function drawSpot(hist) {
  sugSel = -1; const music = mode === 'music';
  const its = sItems.filter((x) => (x.k === 'video' || x.k === 'channel') === !music).slice(0, 10);
  const recent = its.length ? `<div class="sp-h">Recent</div><div class="sp-rec">${its.map((x) => `<button type="button" class="s sp-it ${esc(x.k)}" data-it="${esc(x.id)}" data-s="${esc(x.t)}">${itImg(x) ? `<img alt="" loading="lazy" src="${esc(itImg(x))}">` : '<i></i>'}<b>${esc(x.t)}</b><small>${KIND[x.k] || ''}</small></button>`).join('')}</div>` : '';
  const qs = hist.length ? `<div class="sp-h">Searches</div><div class="sp-q">${hist.slice(0, 8).map((s) => `<button type="button" class="s sp-chip" data-s="${esc(s)}">${esc(s)}</button>`).join('')}</div>` : '';
  const browse = music ? `<div class="sp-h">Browse <a href="#/browse" class="sp-all">See all</a></div><div class="sp-grid">${MOODS.slice(0, 4).map(([n, , c]) => `<a class="sp-tile" href="#/mood?m=${encodeURIComponent(n)}" style="--tc:${c}"><b>${esc(n)}</b></a>`).join('')}<span id="sp-gen" hidden></span></div>` : '';
  const html = recent + qs + browse; if (!html) { sug.hidden = true; return; }
  sug.innerHTML = `<li class="sp">${html}</li>`; sug.hidden = false;
  if (!music) return;
  if (!spotGen) spotGen = nd('getGenres').then((j) => ((j.genres || {}).genre || []).filter((x) => x.songCount > 2).sort((a, b) => b.songCount - a.songCount).slice(0, 8).map((g) => g.value)).catch(() => []);
  const gs = await spotGen; const el = document.getElementById('sp-gen'); if (el) el.outerHTML = gs.map((g) => `<a class="sp-tile" href="#/genre?g=${encodeURIComponent(g)}" style="--tc:${tileColor(g)}"><b>${esc(g)}</b></a>`).join('');
}
sug.addEventListener('click', (e) => { if (e.target.closest('.sp a')) { sug.hidden = true; q.blur(); } });
function suggest() {
  clearTimeout(sugT); const v = q.value.trim(), lv = v.toLowerCase();
  const hist = LS.get('shistOn', true) ? shist().filter((s) => !lv || s.toLowerCase().includes(lv)).slice(0, v ? 3 : 8) : [];
  if (!v) { loadSQ(); return drawSpot(hist); }
  drawSug(hist, []);
  if (mode === 'music') { sugT = setTimeout(async () => { const r = await nd('search3', { query: v, songCount: 5, albumCount: 3, artistCount: 3 }).then((j) => j.searchResult3 || {}).catch(() => ({})); if (q.value.trim() !== v) return; drawLive(hist, r); }, 140); return; }
  sugT = setTimeout(async () => { const r = await api('/api/v1/search/suggestions?q=' + encodeURIComponent(v), { auth: false }).catch(() => null); if (q.value.trim() !== v) return; const hs = new Set(hist.map((s) => s.toLowerCase())); drawSug(hist, ((r && r.suggestions) || []).filter((s) => !hs.has(s.toLowerCase())).slice(0, 8)); }, 120);
}
$('#search-form').addEventListener('submit', (e) => { e.preventDefault(); sug.hidden = true; q.blur(); const v = q.value.trim(); if (v) { remember(v); go('#/search?q=' + encodeURIComponent(v)); } });
q.addEventListener('input', suggest);
/* start the search while you're still typing: by the time you press Enter the results are usually here */
let specT; q.addEventListener('input', () => { clearTimeout(specT); const v = q.value.trim(); if (v.length < 3) return; specT = setTimeout(() => prefetchSearch(v), 380); });
function prefetchSearch(v) {
  const qs = new URLSearchParams({ q: v, page: 1, region: 'IN' }); qs.set('type', 'all'); qs.set('sort_by', 'relevance');
  api('/api/v1/search?' + qs, { auth: false }).then((r) => (r || []).slice(0, 8).forEach((x) => x.videoThumbnails && x.type === 'video' && (new Image().src = thumbOf(x)))).catch(() => {});
  nd('search3', { query: v, songCount: 8, albumCount: 6, artistCount: 4 }).catch(() => {});
  if (mode === 'music') api('/api/v1/search?' + new URLSearchParams({ q: v, type: 'playlist', region: 'IN' }), { auth: false }).catch(() => {});
}
q.addEventListener('focus', suggest);
q.addEventListener('keydown', (e) => { const items = $$('button.s', sug); if (e.key === 'Escape') { sug.hidden = true; q.blur(); return; } if (sug.hidden || !items.length) return;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); sugSel = (sugSel + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length; items.forEach((b, i) => b.parentNode.classList.toggle('sel', i === sugSel)); q.value = items[sugSel].dataset.s; } });
sug.addEventListener('mousedown', (e) => e.preventDefault());
sug.addEventListener('click', (e) => {
  const xi = e.target.closest('[data-xi]'); if (xi) { sItems = sItems.filter((s) => s.id !== xi.dataset.xi); LS.set('shistItems', sItems); Cloud.set('shist', sItems, 300); return suggest(); }
  const it = e.target.closest('[data-it]'); if (it) { const x = sItems.find((s) => s.id === it.dataset.it); if (x) return openItem(x); }
  const x = e.target.closest('[data-x]'); if (x) { LS.set(shistKey(), LS.get(shistKey(), []).filter((s) => s !== x.dataset.x)); sQ = sQ.filter((z) => z.q !== x.dataset.x); LS.set('sQ', sQ); Cloud.set('squeries', sQ, 300); return suggest(); }
  const b = e.target.closest('[data-s]'); if (b) { q.value = b.dataset.s; $('#search-form').requestSubmit(); }
});

/* anything opened from the search results goes into that history */
document.addEventListener('click', (e) => {
  if (!location.hash.startsWith('#/search')) return;
  const el = e.target.closest('a[href^="#/album?id="],a[href^="#/artist?id="],a[href^="#/channel?id="],[data-href^="#/watch"],[data-href^="#/album"],[data-href^="#/artist"],[data-href^="#/channel"]'); if (!el) return;
  const href = el.getAttribute('href') || el.dataset.href || ''; const m = href.match(/#\/(album|artist|channel|watch)\?(?:id|v)=([^&]+)/); if (!m) return;
  const id = decodeURIComponent(m[2]); const kind = m[1] === 'watch' ? 'video' : m[1];
  const v = kind === 'video' ? vstore.get(id) : null; const img = el.querySelector('img');
  const t = v ? v.title : (el.querySelector('.t,.title,h3,b,strong') || {}).textContent || el.getAttribute('aria-label') || '';
  rememberItem({ k: kind, id, t: t.trim().slice(0, 120), a: v ? v.author : ((el.querySelector('.sub,small,.by') || {}).textContent || '').trim().slice(0, 80), i: v ? thumbOf(v) : (img ? img.currentSrc || img.src : '') });
}, true);

document.addEventListener('click', (e) => { const h = e.target.closest('[data-hplay]'); if (!h) return; nd('getSong', { id: h.dataset.hplay.slice(3) }).then((j) => j.song && playMusic(fromSong(j.song), {})).catch(() => toast('couldn’t play that')); });

{ const root = document.documentElement; let t, last = '';
  const aux = '#npbar [data-np="tv"],#npbar [data-np="side"],#npbar [data-np="lyrics"],#npbar [data-np="queue"],#npbar [data-np="more"],#npbar [data-np="mini"],#npbar [data-np="video"],#npbar [data-np="save"],#npb-love';
  const idleSoon = (ms) => { clearTimeout(t); t = setTimeout(() => { if (P().current) root.classList.add('np-idle'); }, ms); };
  [$('#npbar'), $('#npf-actions')].filter(Boolean).forEach((b) => { b.addEventListener('pointerenter', () => { clearTimeout(t); root.classList.remove('np-idle'); }); b.addEventListener('pointerleave', () => idleSoon(2500)); });
  setInterval(() => { $$(aux).forEach((b) => b.classList.add('aux')); const id = P().current && P().current.videoId; if (id && id !== last) { last = id; root.classList.remove('np-idle'); idleSoon(5000); } }, 800); }

/* ---------- keyboard ---------- */
let gMode = false, gT;
const hoveredOrCurrent = () => { const hov = $$('.card:hover')[0]; return hov ? (vstore.get(hov.dataset.id) || { videoId: hov.dataset.id }) : P().current; };
document.addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const k = e.key, isQ = k === '?' || (e.shiftKey && e.code === 'Slash');
  if (help.open) { if (isQ) { e.preventDefault(); help.close(); } return; }
  if (e.target.closest('input,textarea,select,[contenteditable]')) return;
  if (isQ) { e.preventDefault(); return toggleHelp(); }
  if (gMode) { gMode = false; clearTimeout(gT);
    const dest = { h: '#/feed', e: '#/explore', s: '#/subscriptions', r: '#/shorts', y: mode === 'music' ? '#/mlib?tab=history' : '#/history', p: '#/playlists', m: '#/music', ',': '#/settings', u: '#/profile' }[k];
    if ((k === 'h' && mode === 'music') || (k === 'm' && mode !== 'music')) { e.preventDefault(); return switchModeKeep(k === 'm' ? 'music' : 'video'); }
    if (dest) { e.preventDefault(); return go(dest); }
    if (k === 'c' && P().current) { e.preventDefault(); return go('#/channel?id=' + P().current.authorId); }
    if (k === 'a' && P().current && P().current.albumId) { e.preventDefault(); return go('#/album?id=' + P().current.albumId); }
    if (k === 't' && P().current && P().current.artistId) { e.preventDefault(); return go('#/artist?id=' + P().current.artistId); }
    if (k === 'l') { e.preventDefault(); return go('#/mlib?tab=loved'); }
    if (k === 'i') { e.preventDefault(); return go('#/import'); }
    return;
  }
  if (k === 'n') { LS.set('npsOn', !npsOn()); npsApply(); npsRender(true); return toast(npsOn() ? 'now playing panel on' : 'now playing panel off'); }
  if (k === 'g') { gMode = true; gT = setTimeout(() => (gMode = false), 1200); return; }
  if (k === '/') { e.preventDefault(); q.focus(); q.select(); return; }
  if (k === 'b') return toggleSide();
  if (k === 'q') return mode === 'music' && P().current && !location.hash.startsWith('#/watch') ? musicQueue() : toggleQueue();
  if (k === 'Q') { const v = hoveredOrCurrent(); if (v) Q.add(v); return; }
  if (k === 'S') return surprise();
  if (k === 'x') LS.del('tvch');
  if (k === 'x' && P().current) { if (!npEl('npfull').hidden) openNP(false); P().stop().then(() => { updateNP(); document.documentElement.classList.remove('bg-music'); }); return toast('⏹ stopped'); }
  if (k === 'z' && location.hash.startsWith('#/watch')) { const b = $('#sticky-btn'); if (b) b.click(); return; }
  if (k === 'v' && P().current) return switchSource();
  if (k === 'M') return switchModeKeep(mode === 'music' ? 'video' : 'music');
  if (mode === 'music' && !location.hash.startsWith('#/watch')) { if (k === 'L') return toggleLike(P().current); if (k === 'R' && P().current) return startRadio(P().current); if (e.shiftKey && (k === 'ArrowRight' || k === 'ArrowLeft') && P().current) { e.preventDefault(); return k === 'ArrowRight' ? P().next() : P().prev(); } if (k === 'f') return openNP(npEl('npfull').hidden); if (k === 'Escape' && !npEl('npfull').hidden) return openNP(false); }
  if (k === 's') { const v = hoveredOrCurrent(); if (v) openSave(v, $$('.card:hover')[0]); return; }
  if (k === 'w') { const v = hoveredOrCurrent(); if (v) watchLater(v); return; }
  if (k === '=' || k === '+') { LS.set('cols', Math.max(2, LS.get('cols', 4) - 1)); return applyCols(); }
  if (k === '-' || k === '_') { LS.set('cols', Math.min(7, LS.get('cols', 4) + 1)); return applyCols(); }
  if (k === 'Escape') { toggleQueue(false); closePops(); return; }
  if (location.hash.startsWith('#/shorts')) { shortsKey(e); return; }
  if (!location.hash.startsWith('#/watch') && !(mode === 'music' && P().current) && [' ', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', '0', '1', '2', '3', '4', '5', '6', '7', '8', '9', ',', '.', '<', '>'].includes(k)) return;
  if (P().key(e)) e.preventDefault();
});

/* ---------- boot ---------- */
P().init({ api, LS, toast, fmtDur, thumbOf, setAmbient, sbOn });
setMode(mode);
(async () => {
  if (token) await getHistory(300);
  loadLiked().then(syncLikeButtons).catch(() => {});
  setTimeout(() => renderSide().catch(() => {}), 1200);
  await route();
  const st = LS.get('npState', null);
  if (mode === 'music' && st && st.v && !P().current && Date.now() - st.at < 7 * 864e5) { playingFrom = st.from || ''; await playMusic(st.v, { start: st.t, paused: !st.playing, restore: true }).catch(() => {}); if (st.np) openNP(true);
    if (st.playing) setTimeout(() => { if (P().current && !P().playing) { toast('tap anywhere to keep listening'); const go1 = (e) => { if (e.target.closest('#npbar [data-np=play],.npb-c')) return; P().play(); }; document.addEventListener('pointerdown', go1, { once: true, capture: true }); document.addEventListener('keydown', go1, { once: true, capture: true }); } }, 1500); }
})();

/* ---------- JellsTrip: this browser is a player device (sharing lives in the native JellsTrip apps) ---------- */
const HUB = { id: LS.get('hubId', null), devs: LS.get('hubDevs', []), ver: -1, run: 0, lastSt: '' };
if (!HUB.id) { HUB.id = 'web-' + Math.random().toString(36).slice(2, 12); LS.set('hubId', HUB.id); }
const hubName = () => LS.get('hubName', null) || (devName() === 'Mac' ? 'MacBook' : devName() === 'phone' ? 'Phone browser' : 'Browser');
const hubKindIcon = { tv: '📺', phone: '📱', web: '💻', mac: '💻', watch: '⌚', car: '🚗', speaker: '🔊' };
const hubPost = (path, body) => fetch('/hub/' + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.json()).catch(() => null);
const hubSend = (to, m) => hubPost('send', { ...m, from: HUB.id, to });
const hubHello = () => hubPost('hello', { id: HUB.id, name: hubName(), kind: 'web', caps: ['play', 'video', 'audio', 'control'] });
async function hubLoop() {
  const me = ++HUB.run;
  while (me === HUB.run) {
    const r = await fetch(`/hub/poll?id=${HUB.id}&wait=25`, { cache: 'no-store' }).then((x) => (x.status === 404 ? 'hello' : x.json())).catch(() => null);
    if (me !== HUB.run) return;
    if (r === 'hello') { await hubHello(); continue; }
    if (!r) { await new Promise((z) => setTimeout(z, 4000)); continue; }
    for (const m of r.msgs || []) { try { await hubOn(m); } catch (e) { console.warn('hub', e); } }
  }
}
// the device list stays live in the background, so "Play on" opens instantly and updates while open
async function hubWatch() {
  for (;;) {
    const t0 = Date.now(), r = await fetch(`/hub/devices?ver=${HUB.ver}&wait=25`, { cache: 'no-store' }).then((x) => (x.ok ? x.json() : null)).catch(() => null);
    if (!r || !Array.isArray(r.devices)) { await new Promise((z) => setTimeout(z, 5000)); continue; }
    const changed = JSON.stringify(r.devices) !== JSON.stringify(HUB.devs);
    HUB.ver = r.ver; HUB.devs = r.devices;
    if (changed) { around.rx = Date.now(); aChip(); if (location.hash.startsWith('#/around')) aRender(); LS.set('hubDevs', HUB.devs.map((d) => ({ ...d, state: null, online: false }))); cnPickerFill(); }
    if (Date.now() - t0 < 800) await new Promise((z) => setTimeout(z, 1500));
  }
}
function hubState() {
  const pl = P(), v = pl && pl.current;
  if (!v) return null;
  return { kind: v.nd || pl.isMusic(v) || mode === 'music' ? 'song' : 'video', id: idOf(v), title: v.title || '', author: v.author || '',
    img: v.nd ? '/nd/rest/getCoverArt?' + ndQ() + 'id=' + encodeURIComponent(v.coverArt || v.ndId || '') + '&size=300' : '/vi/' + v.videoId + '/mqdefault.jpg',
    t: Math.floor(pl.currentTime || 0), dur: Math.floor((pl.video && pl.video.duration) || v.lengthSeconds || 0), playing: !!pl.playing };
}
setInterval(() => {
  if (CN.tv) return; const st = hubState(), key = JSON.stringify(st && { ...st, t: 0 });
  if (key === HUB.lastSt && !(st && st.playing)) return; HUB.lastSt = key;
  hubPost('state', { id: HUB.id, state: st });
}, 3000);
async function hubPlayHere(kind, id, t) {
  if (CN.tv) await cnDisconnect(false);
  const v = await full(id).catch(() => null); if (!v) return toast('couldn’t load that');
  if (kind === 'song' || v.nd) playMusic(v, { start: t || 0 }); else go('#/watch?v=' + encodeURIComponent(id) + '&t=' + Math.floor(t || 0));
}
async function hubOn(m) {
  if (m.type === 'play') { await hubPlayHere(m.kind, m.id, m.t); return toast('playing from ' + (m.fromName || 'a device')); }
  if (m.type === 'ctl') {
    const pl = P(); if (!pl) return;
    ({ toggle: () => pl.toggle(), play: () => pl.play(), pause: () => pl.pause(), next: () => pl.next(), prev: () => pl.prev(),
       seek: () => pl.seekAbs(+m.t || 0), volset: () => pl.setVol(Math.max(0, Math.min(1, +m.v))) }[m.cmd] || (() => {}))();
  }
}

/* ---------- Around the house: what every device plays, with controls ---------- */
const around = { rx: Date.now(), tm: 0 };
const aFmt = (s) => { s = Math.max(0, Math.floor(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const aPos = (st) => Math.min(st.dur || 1e9, (st.t || 0) + (st.playing ? (Date.now() - around.rx) / 1000 : 0));
async function aCtl(d, cmd, extra = {}) {
  if (d.kind === 'tv') { await fetch('/store/tvcmd', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ip: d.id.slice(3), cmd, ...extra }) }).catch(() => null); }
  else await hubSend(d.id, { type: 'ctl', cmd, ...extra });
  setTimeout(() => hubWatchKick(), 600);
}
const hubWatchKick = () => { if (location.hash.startsWith('#/around')) aRender(); };
function aDevs() {
  const l = HUB.devs, playing = (d) => d.state && d.state.title;
  const mirror = (d) => d.kind === 'mac' && d.state && /\s·\son\s/.test(d.state.author || '') && l.some((x) => x.id !== d.id && x.state && x.state.title === d.state.title);
  const out = l.filter((d) => !mirror(d) && (d.online !== false || playing(d)) && !(d.kind === 'tv' && !playing(d)));
  // one MacBook: the browser if it is there, else the native app
  const macs = out.filter((d) => d.kind === 'mac' || (d.kind === 'web' && /^MacBook/.test(d.name)));
  if (macs.length > 1) { const keep = macs.find((d) => d.id === HUB.id) || macs.find((d) => d.kind === 'web' && d.online !== false) || macs[0]; return out.filter((d) => !macs.includes(d) || d === keep); }
  return out;
}
function aCard(d) {
  const st = d.state, me = d.id === HUB.id, ic = hubKindIcon[d.kind] || '💻';
  const via = st && /\s·\son\s/.test(st.author || '') ? String(st.author).split(/\s·\son\s/)[1] : '';
  const also = st && st.title ? aDevs().find((x) => x.id !== d.id && x.state && x.state.playing && x.state.title === st.title && x.kind !== d.kind) || HUB.devs.find((x) => x.id !== d.id && x.kind === 'mac' && x.state && x.state.title === st.title && /\s·\son\s/.test(x.state.author || '')) : null;
  const head = `<div class="a-h"><span class="a-ic">${ic}</span><b>${esc(d.name)}${me ? ' · this browser' : ''}</b><span class="a-dot ${d.online === false ? '' : 'on'}"></span><span class="small sub">${d.online === false ? 'offline' : st && st.title ? (st.playing ? 'playing' : 'paused') : 'idle'}</span></div>`;
  if (!st || !st.title) return `<div class="a-card idle" data-d="${esc(d.id)}">${head}<div class="small sub" style="margin-top:8px">Nothing is playing.</div></div>`;
  const p = aPos(st), pc = st.dur ? Math.min(100, p / st.dur * 100) : 0;
  return `<div class="a-card ${st.playing ? 'live' : ''}" data-d="${esc(d.id)}">${head}
    <div class="a-body"><img alt="" src="${esc(st.img || '')}"><div class="a-meta"><b>${esc(st.title)}</b><span class="sub">${esc(String(st.author || '').split(' · on ')[0])}</span><span class="mono small sub">${st.kind === 'song' ? 'music' : 'video'}${via ? ' · playing through ' + esc(via) : ''}${!via && also ? ' · also on ' + esc(also.name) : ''}</span></div></div>
    <div class="a-bar" data-dur="${st.dur || 0}"><i style="width:${pc}%"></i></div>
    <div class="a-t mono small sub"><span class="a-p">${aFmt(p)}</span><span>${st.dur ? aFmt(st.dur) : ''}</span></div>
    <div class="a-ctl"><button type="button" data-ac="prev" aria-label="previous">⏮</button><button type="button" data-ac="toggle" class="big" aria-label="play or pause">${st.playing ? '⏸' : '▶'}</button><button type="button" data-ac="next" aria-label="next">⏭</button>
    ${me ? '' : `<button type="button" class="pill sm on" data-ac="here">▶ play here</button>`}</div></div>`;
}
function aRender() {
  const box = document.getElementById('a-list'); if (!box) return;
  const devs = aDevs();
  const act = devs.filter((d) => d.state && d.state.title), idle = devs.filter((d) => !(d.state && d.state.title));
  box.innerHTML = (act.length ? act.map(aCard).join('') : '<div class="empty">Nothing is playing on any device right now.</div>') + (idle.length ? `<div class="prompt mono" style="margin:22px 0 8px">idle · ${idle.length}</div>` + idle.map(aCard).join('') : '');
}
views.around = async () => {
  await hubWatchKick;
  setTimeout(aRender, 0);
  return section('hub --now', 'Around the house', `<div class="sub small">Every device on JellsTrip and what it is playing right now. Control any of them from here.</div><div id="a-list" class="a-list"></div>`);
};
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-ac]'); if (!b) return; const c = b.closest('.a-card'); const d = HUB.devs.find((x) => x.id === c.dataset.d); if (!d) return;
  if (b.dataset.ac === 'here') { if (d.state && d.state.id) { hubSend(d.id, { type: 'ctl', cmd: 'pause' }); await hubPlayHere(d.state.kind, d.state.id, aPos(d.state)); } return; }
  if (d.id === HUB.id) { const pl = P(); if (pl) ({ prev: () => pl.prev(), next: () => pl.next(), toggle: () => pl.toggle() })[b.dataset.ac](); setTimeout(aRender, 400); return; }
  aCtl(d, b.dataset.ac);
});
document.addEventListener('click', (e) => {
  const bar = e.target.closest('.a-bar'); if (!bar) return; const c = bar.closest('.a-card'), d = HUB.devs.find((x) => x.id === c.dataset.d); const dur = +bar.dataset.dur; if (!d || !dur || d.kind === 'tv') return;
  const r = bar.getBoundingClientRect(), t = Math.round((e.clientX - r.left) / r.width * dur);
  if (d.id === HUB.id) { const pl = P(); pl && pl.seekAbs(t); } else aCtl(d, 'seek', { t });
});
setInterval(() => {
  if (!location.hash.startsWith('#/around')) return;
  document.querySelectorAll('.a-card.live').forEach((c) => { const d = HUB.devs.find((x) => x.id === c.dataset.d); if (!d || !d.state) return; const p = aPos(d.state), dur = d.state.dur; const pe = c.querySelector('.a-p'), i = c.querySelector('.a-bar i'); if (pe) pe.textContent = aFmt(p); if (i && dur) i.style.width = Math.min(100, p / dur * 100) + '%'; });
}, 1000);


/* a small card that shows up on its own whenever another device is playing */
let chipKey = '', chipT;
function chipShow(el) { el.classList.remove('rest'); clearTimeout(chipT); chipT = setTimeout(() => el.classList.add('rest'), 6000); }
function aChip() {
  let el = document.getElementById('a-chip');
  const mine = (P() && P().current && P().current.title) || '';
  const o = aDevs().filter((d) => d.id !== HUB.id && d.kind !== 'mac' && d.online !== false && d.state && d.state.title && d.state.playing && d.state.title !== mine);
  if (!o.length || location.hash.startsWith('#/around')) { if (el) el.remove(); return; }
  if (!el) { el = document.createElement('div'); el.id = 'a-chip'; el.className = 'a-chip'; document.body.appendChild(el);
    el.addEventListener('pointerenter', () => chipShow(el));
    el.addEventListener('click', (e) => { if (el.classList.contains('rest')) { e.preventDefault(); chipShow(el); return; } const b = e.target.closest('[data-cc]'); if (b) { e.preventDefault(); const d = HUB.devs.find((x) => x.id === b.dataset.d); if (d) aCtl(d, b.dataset.cc); return; } location.hash = '#/around'; }); }
  el.innerHTML = o.slice(0, 2).map((d) => `<div class="a-chip-r"><span class="a-dot on"></span><span class="a-chip-t"><b>${esc(d.name)}</b> · ${esc(d.state.title)}</span><button type="button" data-cc="toggle" data-d="${esc(d.id)}" aria-label="pause">⏸</button><button type="button" data-cc="next" data-d="${esc(d.id)}" aria-label="next">⏭</button></div>`).join('');
  const key = o.slice(0, 2).map((d) => d.id + d.state.title).join('|'); if (key !== chipKey) { chipKey = key; chipShow(el); }
}
addEventListener('hashchange', () => setTimeout(aChip, 0));
setInterval(aChip, 4000);
views.hubplay = async (p) => { setTimeout(() => { hubPlayHere(p.get('kind') || 'video', p.get('id') || '', +p.get('t') || 0); }, 300); return '<div class="empty">starting playback…</div>'; };
hubHello().then(hubLoop); hubWatch();
})();

/* images fade in once loaded instead of painting top-down */
document.documentElement.classList.add('imgfade');
{ const done = (e) => { const t = e.target; if (t && t.tagName === 'IMG') t.classList.add('ld'); };
  document.addEventListener('load', done, true); document.addEventListener('error', done, true);
  const sweep = () => document.querySelectorAll('img:not(.ld)').forEach((i) => { if (i.complete) i.classList.add('ld'); });
  new MutationObserver(() => requestAnimationFrame(sweep)).observe(document.body, { childList: true, subtree: true }); setInterval(sweep, 2000); sweep(); }
document.addEventListener('click', (e) => { const b = e.target.closest('.pmore'); if (!b) return; const p = b.closest('.post'); p.classList.toggle('open'); b.textContent = p.classList.contains('open') ? 'View less' : 'View more'; });
