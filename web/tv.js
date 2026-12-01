/* adi@tv — adi@yt for the TV. Remote-first: arrows move, OK selects (hold OK for options), Back goes back.
   The menu lives behind the ☰ button in the top bar, so Left always just means left.
   Same server, same accounts, same features as the web app, laid out for 10 feet. Drawn at 1920×1080, scaled to the screen. */
'use strict';
let SCOPE = ''; // personal keys of non-owner profiles live under adiyt.u.<id>.
const PKEY = /^(pos\.|plays$|saves$|likes$)/, pk = (k) => (SCOPE && PKEY.test(k) ? 'u.' + SCOPE + '.' + k : k);
const LS = {
  get(k, d) { try { const v = localStorage.getItem('adiyt.' + pk(k)); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('adiyt.' + pk(k), JSON.stringify(v)); } catch {} },
  del(k) { try { localStorage.removeItem('adiyt.' + pk(k)); } catch {} },
};
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtDur = (s) => { s = Math.max(0, s | 0); const h = (s / 3600) | 0, m = ((s % 3600) / 60) | 0, x = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0'); };
const fmtNum = (n) => (n == null ? '' : new Intl.NumberFormat('en', { notation: 'compact' }).format(n));
const page = $('#page'), stage = $('#stage'), rail = $('#rail'), topbar = $('#top'), miniEl = $('#mini');
const IS_APP = !!window.AdiTV; // the Android shell exposes window.AdiTV
const S = (k, d) => LS.get('tv.' + k, d), SS = (k, v) => LS.set('tv.' + k, v);
/* problems on the TV get written to the server (adiyt-data/tvlog.txt) so they can be fixed without a cable */
let logN = 0; const tvlog = (kind, msg) => { if (logN++ > 25) return; try { navigator.sendBeacon('/store/tvlog', JSON.stringify({ kind, msg: String(msg).slice(0, 600), at: location.hash, app: IS_APP, ua: navigator.userAgent.slice(0, 160) })); } catch {} };
addEventListener('error', (e) => tvlog('error', (e.message || '') + ' @' + (e.lineno || '') + ':' + (e.colno || '')));
addEventListener('unhandledrejection', (e) => tvlog('reject', e.reason && (e.reason.stack || e.reason.message || e.reason)));
if (IS_APP) tvlog('boot', 'v11 ' + innerWidth + 'x' + innerHeight + '@' + devicePixelRatio);

/* ---------- screen scale ---------- */
function fit() { const s = Math.min(innerWidth / 1920, innerHeight / 1080); stage.style.transform = `scale(${s})`; stage.style.left = (innerWidth - 1920 * s) / 2 + 'px'; stage.style.top = (innerHeight - 1080 * s) / 2 + 'px'; }
addEventListener('resize', fit); fit();

/* ---------- accent, glow ---------- */
const ACCENTS = { green: '#30D158', cyan: '#5AE6FF', amber: '#FFB45A', violet: '#B9A6FF', pink: '#FF6FAE', blue: '#4C9DFF', coral: '#FF7A59', yellow: '#E8D44D' };
const accentOf = (k, d) => { const v = LS.get(k, d); return /^#/.test(v) ? v : ACCENTS[v] || ACCENTS[d]; };
let mode = 'video';
function setMode(m) { mode = m; document.documentElement.classList.toggle('music', m === 'music'); document.documentElement.style.setProperty('--acc', m === 'music' ? accentOf('accentMusic', 'pink') : accentOf('accent', 'green')); renderTop(); }
function applyGlow() { document.documentElement.dataset.glow = S('glow', 'soft'); document.documentElement.classList.toggle('lite', LITE()); }
function LITE() { return S('perf', IS_APP ? 'lite' : 'full') === 'lite'; } // TV boxes: no animated blurs, colour changes fade with opacity only
function setG(c) { const r = document.documentElement; if (!LITE()) return r.style.setProperty('--g', c);
  const prev = r.style.getPropertyValue('--g').trim(), o = document.getElementById('glowOld'); if (prev === c) return;
  if (o && prev) { o.style.transition = 'none'; o.style.setProperty('--go', prev); o.style.opacity = 1; void o.offsetWidth; o.style.transition = 'opacity .7s ease'; o.style.opacity = 0; }
  r.style.setProperty('--g', c); }
applyGlow();
const colorCache = new Map();
function colorOf(src) {
  if (!src) return Promise.resolve(null); if (colorCache.has(src)) return Promise.resolve(colorCache.get(src));
  return new Promise((res) => { const img = new Image(); img.crossOrigin = 'anonymous';
    img.onload = () => { try { const c = document.createElement('canvas'); c.width = 16; c.height = 10; const x = c.getContext('2d'); x.drawImage(img, 0, 0, 16, 10); const d = x.getImageData(0, 0, 16, 10).data; let r = 0, g = 0, b = 0, w = 0;
      for (let i = 0; i < d.length; i += 4) { const R = d[i], G = d[i + 1], B = d[i + 2], mx = Math.max(R, G, B), mn = Math.min(R, G, B), sat = mx ? (mx - mn) / mx : 0, wt = 0.2 + sat * 1.6; r += R * wt; g += G * wt; b += B * wt; w += wt; }
      let rgb = [r / w, g / w, b / w]; const mx = Math.max(...rgb) || 1, k = Math.min(1.8, 215 / mx); rgb = rgb.map((v) => Math.round(Math.min(255, v * k))); const out = `rgb(${rgb.join(',')})`; colorCache.set(src, out); res(out); } catch { res(null); } };
    img.onerror = () => res(null); img.src = src; });
}
let glowT; function glow(src, now) { clearTimeout(glowT); glowT = setTimeout(() => { if (S('glow', 'soft') === 'off') return; colorOf(src).then((c) => { if (c) setG(c); }); }, now ? 0 : HOLD ? 600 : LITE() ? 380 : 140); }

/* ---------- server ---------- */
let me = null;
const apiMem = new Map();
async function api(path, { auth = true, method = 'GET', body } = {}) {
  const key = method === 'GET' && !auth ? path : null; const hit = key && apiMem.get(key); if (hit && hit.exp > Date.now()) return hit.v;
  const headers = {}; if (auth && me && me.token) headers.Authorization = 'Bearer ' + me.token; if (body) headers['Content-Type'] = 'application/json';
  const r = await fetch(path, { method, headers, body: body ? JSON.stringify(body) : undefined }); if (!r.ok) throw new Error(r.status + ' ' + path);
  const v = r.status === 204 ? null : await r.json().catch(() => null); if (key) apiMem.set(key, { v, exp: Date.now() + 300e3 }); return v;
}
async function nd(method, params = {}) {
  const qs = new URLSearchParams({ f: 'json' }); Object.entries(params).forEach(([k, v]) => qs.set(k, v));
  const r = await fetch('/nd/rest/' + method + '?' + qs); if (!r.ok) throw new Error(method); const j = (await r.json())['subsonic-response'];
  if (!j || j.status !== 'ok') throw new Error(method); return j;
}
const getJSON = (u) => fetch(u).then((r) => (r.ok ? r.json() : null)).catch(() => null);
const ndList = (j, a, b) => ((j[a] || {})[b] || []);
const ndCover = (id, size = 400) => '/nd/rest/getCoverArt?' + new URLSearchParams({ id, size });
const thumb = (id, q = 'mqdefault') => `https://i.ytimg.com/vi/${id}/${q}.jpg`;
const ggpht = (u) => { u = u || ''; if (u.startsWith('//')) u = 'https:' + u; return u.replace(/^\/ggpht\//, 'https://yt3.ggpht.com/'); };
const avatarOf = (arr, min = 100) => { const s = (arr || []).slice().sort((x, y) => x.width - y.width); const a = s.find((x) => x.width >= min) || s[s.length - 1]; return a ? ggpht(a.url) : ''; };
const isShort = (v) => (v.lengthSeconds || 0) > 0 && v.lengthSeconds <= 62;
// a song is either from your library (id) or a YouTube video played as audio (yt)
const song = (s) => ({ id: s.id, title: s.title, artist: s.displayArtist || s.artist || '', artistId: s.artistId, album: s.album, albumId: s.albumId, dur: s.duration || 0, cover: s.coverArt || s.albumId || s.id, year: s.year, starred: me && !me.owner ? likedL(s.id) : !!s.starred });
function cleanTitle(v) {
  let t = (v.title || '').replace(/\s*[\(\[][^)\]]*(official|video|audio|lyric|visuali[sz]er|4k|hd|mv|full song)[^)\]]*[\)\]]/gi, '').replace(/\|.*$/, '').trim(), a = (v.author || '').replace(/( - Topic|VEVO|Official)$/i, '').trim();
  const m = t.match(/^(.+?)\s+[-–—]\s+(.+)$/); if (m) { a = m[1].trim(); t = m[2].trim(); } return { a, t: t.replace(/\s+(ft\.?|feat\.?)\s.*$/i, '').trim() };
}
const ytSong = (v) => { const c = cleanTitle(v); return { yt: v.videoId, title: c.t || v.title, artist: c.a || v.author, dur: v.lengthSeconds || 0, authorId: v.authorId }; };
const songImg = (s, size = 400) => (s.yt ? thumb(s.yt, size > 300 ? 'hqdefault' : 'mqdefault') : ndCover(s.cover, size));
const songStream = (s) => (s.yt ? `/latest_version?id=${s.yt}&itag=140&local=true` : '/nd/rest/stream?' + new URLSearchParams(S('mq', 'raw') === 'raw' ? { id: s.id, format: 'raw' } : { id: s.id, format: 'mp3', maxBitRate: S('mq', 'raw') }));
const looksMusic = (v) => /official (music )?video|lyric|audio|\bft\.|feat\.|- topic$|vevo|\bsong\b|remix/i.test((v.title || '') + ' ' + (v.author || ''));

/* ---------- guest TV (the hall TV): the server pins it to its guest account; one locked profile ---------- */
const GUESTTV = (() => { try { const x = new XMLHttpRequest(); x.open('GET', '/store/guest', false); x.send(); if (x.status !== 200) return null;
  const g = JSON.parse(x.responseText); if (!g.token) return null; const put = (k, v) => localStorage.setItem('adiyt.' + k, JSON.stringify(v));
  put('token', g.token); put('user', g.user); put('dispName', g.name);
  put('tvProfiles', [{ id: 'hall', name: g.name, emoji: '', color: '#B9A6FF', token: g.token, pin: '', owner: true }]); return g; } catch { return null; } })();
if (GUESTTV && (!location.hash || location.hash === '#/' || location.hash === '#/home')) history.replaceState(null, '', location.pathname + location.search + '#/music');   // the hall TV opens in Music
/* ---------- profiles ---------- */
const PCOL = ['#30D158', '#FF6FAE', '#4C9DFF', '#FFB45A', '#B9A6FF', '#5AE6FF', '#FF7A59'];
let profiles = LS.get('tvProfiles', []);
const saveProfiles = () => LS.set('tvProfiles', profiles);
const webName = () => LS.get('dispName', '') || LS.get('user', '') || 'dualrypt', webEmoji = () => LS.get('emoji', '🧑‍💻');
if (!profiles.length && LS.get('token', null)) { profiles = [{ id: 'p' + Date.now(), name: webName(), emoji: webEmoji(), color: PCOL[0], token: LS.get('token'), pin: '' }]; saveProfiles(); }
profiles.forEach((p) => { if (p.token && p.token === LS.get('token', null)) { p.owner = true; if (!p.name || p.name === 'me') p.name = webName(); if (!p.emoji) p.emoji = webEmoji(); } }); 
if (!GUESTTV && !profiles.some((p) => p.guest)) profiles.push({ id: 'guest', name: 'Guest', emoji: '👤', color: '#8E8E93', token: '', pin: '', guest: true });
profiles.forEach((p) => { if (p.guest) p.token = ''; }); saveProfiles();
(() => { const u = new URL(location.href), t = u.searchParams.get('token'), pid = LS.get('tvPendingPid', null);
  if (t && pid) { const p = profiles.find((x) => x.id === pid); if (p) { p.token = t; saveProfiles(); } LS.del('tvPendingPid'); history.replaceState(null, '', u.pathname + '#/profiles'); } })();
const signIn = (p) => { LS.set('tvPendingPid', p.id); location.href = '/authorize_token?scopes=:*&expire=' + (Math.floor(Date.now() / 1000) + 3600 * 24 * 365 * 2) + '&callback_url=' + encodeURIComponent(location.origin + location.pathname); };
const initial = (n) => esc((n || '?').trim().charAt(0).toUpperCase());
const face = (p) => (p && p.emoji ? `<span class="emo">${esc(p.emoji)}</span>` : initial(p && p.name));
const EMOJIS = ['🧑‍💻', '👾', '🦊', '🐼', '🦁', '🐯', '🐸', '🐙', '🦄', '🐲', '👻', '🤖', '🎧', '🎮', '🌙', '⚡', '🔥', '🌸', '🍕', '🚀', '👵', '👴', '👧', '👦'];

/* ---------- items behind cards ---------- */
const ITEMS = new Map(); let itemN = 0;
const keep = (o) => { const k = 'i' + ++itemN; ITEMS.set(k, o); if (ITEMS.size > 4000) ITEMS.delete(ITEMS.keys().next().value); return k; };
const posOf = (id) => LS.get('pos.' + id, null);
const posAll = () => { const pre = 'adiyt.' + pk('pos.'); return Object.keys(localStorage).filter((k) => k.startsWith(pre)).map((k) => [k.slice(pre.length), LS.get('pos.' + k.slice(pre.length))]); };
function vcard(v, list) {
  const p = posOf(v.videoId), pct = p && p.len ? Math.min(100, (p.t / p.len) * 100) : 0, k = keep({ kind: 'video', v, list });
  return `<button class="card" data-f data-k="${k}"><div class="th"><img loading="lazy" decoding="async" alt="" src="${esc(thumb(v.videoId))}">${v.lengthSeconds ? `<span class="dur mono">${fmtDur(v.lengthSeconds)}</span>` : v.liveNow ? '<span class="dur live">LIVE</span>' : ''}${pct > 2 ? `<span class="pg"><i style="width:${pct}%"></i></span>` : ''}</div><div class="ct">${esc(v.title)}</div><div class="cs">${esc(v.author || '')}${v.viewCount ? ' · ' + fmtNum(v.viewCount) + ' views' : ''}${v.publishedText ? ' · ' + esc(v.publishedText) : ''}</div></button>`;
}
const avc = () => LS.get('avc', {});
const chAv = (c, min = 200) => avatarOf(c.authorThumbnails, min) || avc()[c.authorId] || '';
let avFillT; function fillAvatars() { clearTimeout(avFillT); avFillT = setTimeout(() => $$('img[data-chav]').slice(0, 40).forEach((im) => { const id = im.dataset.chav; im.removeAttribute('data-chav'); api(`/api/v1/channels/${id}?fields=authorThumbnails`, { auth: false }).then((r) => { const u = avatarOf(r && r.authorThumbnails, 176); if (!u) return; im.src = u; const m = avc(); m[id] = u; LS.set('avc', m); }).catch(() => {}); }), 60); }
function chcard(c) { const k = keep({ kind: 'channel', c }), av = chAv(c); if (!av) fillAvatars(); return `<button class="card ch" data-f data-k="${k}"><div class="th"><img loading="lazy" alt="" ${av ? `src="${esc(av)}"` : `data-chav="${esc(c.authorId)}"`}></div><div class="ct">${esc(c.author)}</div>${c.subCount ? `<div class="cs">${fmtNum(c.subCount)} subscribers</div>` : ''}</button>`; }
function sqcard(o, round) { const k = keep(o); return `<button class="card sq${round ? ' rnd' : ''}" data-f data-k="${k}"><div class="th"><img loading="lazy" decoding="async" alt="" src="${esc(o.img)}">${o.badge ? `<span class="dur">${esc(o.badge)}</span>` : ''}</div><div class="ct">${esc(o.title)}</div><div class="cs">${esc(o.sub || '')}</div></button>`; }
const songCard = (list, i, from) => sqcard({ kind: 'song', list, i, from, title: list[i].title, sub: list[i].artist, img: songImg(list[i]), badge: list[i].yt ? '▶ youtube' : '' });
const albumCard = (a) => sqcard({ kind: 'album', id: a.id, artistId: a.artistId, title: a.name, sub: [a.artist, a.year].filter(Boolean).join(' · '), img: ndCover(a.coverArt || a.id, 400) });
const ndUrl = (u) => (u && !/\/\/navidrome[:/]/.test(u) ? u : '');
const artistImg = (a, size = 400) => ndUrl(a.artistImageUrl) || ndCover(a.coverArt || 'ar-' + a.id, size);
const artistCard = (a) => sqcard({ kind: 'artist', id: a.id, title: a.name, sub: a.albumCount ? a.albumCount + ' releases' : 'artist', img: artistImg(a) }, true);
const tileCard = (o) => { const k = keep(o); return `<button class="card tile" data-f data-k="${k}" style="--tc:${o.color}"><div class="th"><i></i><span>${esc(o.title)}</span></div><div class="cs">${esc(o.sub || '')}</div></button>`; };
const hueOf = (s) => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) % 360; return `hsl(${h} 62% 50%)`; };

/* ---------- rows ---------- */
const rowShell = (id, title, sub = '', sq = false) => `<section class="row" id="${id}" data-row><h2>${esc(title)}${sub ? ` <small>${esc(sub)}</small>` : ''}</h2><div class="strip"><div class="strip-in">${`<div class="card${sq ? ' sq' : ''}"><div class="th skel"></div></div>`.repeat(6)}</div></div></section>`;
function fillRow(id, html) { const r = document.getElementById(id); if (!r) return; if (!html) { r.remove(); return; } r.querySelector('.strip-in').innerHTML = html; const back = restoreEl(id); if (back && layer() === stage) return focusEl(back); if (!document.activeElement || document.activeElement === document.body || !document.activeElement.matches('[data-f]')) focusFirst(); }
const rowsPage = (inner, hero = true, welcome = '') => `${hero ? `<div class="hero"><div class="hero-img" id="hero-img"></div><div class="hero-txt" id="hero-txt"></div></div>${welcome}` : ''}<div class="rows${hero ? '' : ' full'}"><div class="rows-in">${inner}</div></div>`;

/* ---------- hero: the focused card, big ---------- */
let heroT;
function hero(o) {
  clearTimeout(heroT); heroT = setTimeout(() => {
    const t = $('#hero-txt'), im = $('#hero-img'); if (!t || !o) return;
    let k = '', title = '', meta = '', desc = '', img = '';
    if (o.kind === 'video') { const v = o.v; k = v.author || 'video'; title = v.title; meta = [v.lengthSeconds ? fmtDur(v.lengthSeconds) : '', v.viewCount ? fmtNum(v.viewCount) + ' views' : '', v.publishedText || ''].filter(Boolean).join('  ·  '); desc = v.description || ''; img = thumb(v.videoId, LITE() ? 'hqdefault' : 'maxresdefault'); }
    else if (o.kind === 'channel') { k = 'channel'; title = o.c.author; meta = o.c.subCount ? fmtNum(o.c.subCount) + ' subscribers' : ''; img = chAv(o.c, 400); }
    else { k = { song: 'song', album: 'album', playlist: 'playlist', artist: 'artist', mix: 'mix', ypl: 'playlist', topic: 'topic' }[o.kind] || ''; title = o.title; meta = o.sub || ''; img = o.img ? o.img.replace(/size=\d+/, 'size=900').replace('mqdefault', 'hqdefault') : ''; }
    t.innerHTML = `<div class="hero-k">${esc(k)}</div><div class="hero-t">${esc(title)}</div><div class="hero-m">${esc(meta)}</div>${desc ? `<div class="hero-d">${esc(String(desc).replace(/<[^>]+>/g, ' ').slice(0, 300))}</div>` : ''}<div class="hero-hint mono">hold OK for options</div>`;
    im.classList.toggle('sq', !['video', 'channel'].includes(o.kind) && !(o.kind === 'song' && o.list[o.i].yt));
    if (img) { im.classList.remove('on'); const pre = new Image(); pre.onload = () => { im.style.backgroundImage = `url("${img}")`; im.classList.add('on'); }; pre.onerror = () => { if (o.kind === 'video') { im.style.backgroundImage = `url("${thumb(o.v.videoId, 'hqdefault')}")`; im.classList.add('on'); } }; pre.src = img; } else im.classList.remove('on');
  }, HOLD ? 420 : LITE() ? 240 : 110);
}

/* ---------- focus engine: three zones (menu, top bar, page); Left never opens the menu ---------- */
function layer() { return $('.modal') || (!$('#player').hidden && $('#player')) || (!$('#mplayer').hidden && $('#mplayer')) || stage; }
const visible = (el) => el.offsetParent !== null && !el.disabled;
const focusables = (root = layer()) => $$('[data-f]', root).filter(visible);
const zoneOf = (el) => (el.closest('#rail') ? 'rail' : el.closest('#top') ? 'top' : 'page');
let lastPageFocus = null;
function focusEl(el) {
  if (!el) return; el.focus({ preventScroll: true }); reveal(el);
  const row = el.closest('[data-row]'); if (row) row._last = el;
  if (layer() === stage && zoneOf(el) === 'page') lastPageFocus = el;
  const o = el.dataset.k && ITEMS.get(el.dataset.k); if (o && el.closest('#page')) { hero(o); glow(o.kind === 'video' ? thumb(o.v.videoId) : o.kind === 'channel' ? chAv(o.c) : o.img); }
  page.classList.toggle('atwelcome', !!el.closest('.welcome'));
  if (el.closest('#sres') && !page.classList.contains('sres')) { page.classList.add('sres'); topbar.hidden = true; const h = $('#sres-h'); if (h) h.textContent = '“' + curQ() + '”'; requestAnimationFrame(() => reveal(el)); }
  rail.classList.toggle('open', zoneOf(el) === 'rail' && layer() === stage);
}
const focusMem = new Map();
function restoreEl(rowId) { const m = page._restore; if (!m || (rowId && m.row !== rowId)) return null; const box = m.row ? document.getElementById(m.row) : page; if (!box) return null; const el = focusables(box)[m.i]; if (el) page._restore = null; return el || null; }
function focusFirst(root) { const r = root || (layer() === stage ? page : layer()); const el = (r === page && restoreEl()) || focusables(r)[0] || (r === page ? null : focusables()[0]); if (el) focusEl(el); }
const backToPage = () => focusEl(lastPageFocus && lastPageFocus.isConnected && visible(lastPageFocus) ? lastPageFocus : focusables(page)[0] || $('#top [data-f]'));
function relTop(el, anc) { let y = 0; while (el && el !== anc) { y += el.offsetTop; el = el.offsetParent; } return y; }
function relLeft(el, anc) { let x = 0; while (el && el !== anc) { x += el.offsetLeft; el = el.offsetParent; } return x; }
function reveal(el) {
  const si = el.closest('.strip-in'); if (si) { const w = si.parentElement.clientWidth, x = relLeft(el, si), max = Math.max(0, si.scrollWidth - w + 160); si.style.transform = `translateX(${-Math.min(max, Math.max(0, x - 0))}px)`; }
  const ri = el.closest('.rows-in'); if (ri) { const row = el.closest('.row'), y = el.closest('.page-h,.ar-head,.welcome') ? 0 : !row || el.closest('.grid,.setlist') ? relTop(el, ri) - 120 : relTop(row, ri); ri.style.transform = `translateY(${-Math.max(0, y)}px)`; }
  const ti = el.closest('.tracks-in'); if (ti) ti.style.transform = `translateY(${-Math.max(0, relTop(el, ti) - 280)}px)`;
}
function openRail() { const on = $('#rail .ri.on') || $('#rail .ri'); if (!rail.hidden) focusEl(on); }
function nav(dir) {
  const L = layer(), cur = document.activeElement && document.activeElement.matches('[data-f]') && L.contains(document.activeElement) ? document.activeElement : null;
  if (!cur) return focusFirst();
  const z = L === stage ? zoneOf(cur) : null;
  if (z === 'rail' && dir === 'right') return backToPage();
  if (z === 'top' && dir === 'down') { const lp = lastPageFocus; return focusEl(lp && lp.isConnected && visible(lp) && lp.getBoundingClientRect().top < 900 ? lp : focusables(page)[0]); }
  const pool = L !== stage ? focusables(L) : z === 'rail' ? focusables(rail) : z === 'top' ? focusables(topbar) : focusables(page);
  const a = cur.getBoundingClientRect(), ax = a.left + a.width / 2, ay = a.top + a.height / 2, H = dir === 'left' || dir === 'right';
  let cand = pool.filter((el) => el !== cur).map((el) => { const b = el.getBoundingClientRect(); return { el, b, x: b.left + b.width / 2, y: b.top + b.height / 2 }; }).filter((c) =>
    dir === 'right' ? c.x > ax + 8 && c.b.left >= a.left + 4 : dir === 'left' ? c.x < ax - 8 && c.b.right <= a.right - 4 : dir === 'down' ? c.y > ay + 8 && c.b.top >= a.top + 4 : c.y < ay - 8 && c.b.bottom <= a.bottom - 4);
  if (!H && cand.length) { const ov = cand.filter((c) => c.b.left < a.right - 6 && c.b.right > a.left + 6); if (ov.length) cand.splice(0, cand.length, ...ov); else if (dir === 'up' && L === stage && z === 'page' && cur.closest('.det-art,.ar-head,.page-h,.welcome,.s-left')) cand.length = 0; }
  if (!cand.length) {
    if (L === stage && z === 'page' && dir === 'left' && page.classList.contains('sres')) return setResults(false);
    if (L === stage && z === 'page' && dir === 'up' && page.classList.contains('sres')) return setResults(false);
    if (L === stage && z === 'page' && dir === 'up' && !topbar.hidden) return focusEl($('#top [data-f].on') || $('#top [data-f]'));
    return; // the edge: stay put (no surprise menu)
  }
  let pick;
  if (H) { const same = cand.filter((c) => c.b.top < a.bottom - 10 && c.b.bottom > a.top + 10); if (!same.length && dir === 'left' && L === stage && page.classList.contains('sres')) return setResults(false); if (!same.length && cur.closest('.strip,.kb,.btns,.pctl,.sw')) return; const p = same.length ? same : cand; pick = p.reduce((m, c) => { const s = Math.abs(c.x - ax) + Math.abs(c.y - ay) * 3; return !m || s < m.s ? { ...c, s } : m; }, null); }
  else { const main = (c) => (dir === 'down' ? c.b.top - a.bottom : a.top - c.b.bottom); const m0 = Math.min(...cand.map(main)); const band = cand.filter((c) => main(c) <= m0 + 60); pick = band.reduce((m, c) => { const s = Math.abs(c.x - ax); return !m || s < m.s ? { ...c, s } : m; }, null);
    const row = pick.el.closest('[data-row]'); if (row && row !== cur.closest('[data-row]') && row._last && row.contains(row._last) && visible(row._last)) pick = { el: row._last }; }
  focusEl(pick.el);
}

/* ---------- toast ---------- */
let toastT; function toast(t) { const el = $('#toast'); el.textContent = t; el.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => (el.hidden = true), 2600); }

/* ---------- icons ---------- */
const ic = (p, fill) => `<svg viewBox="0 0 24 24" ${fill ? 'fill="currentColor"' : 'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"'}>${p}</svg>`;
const IC = {
  menu: ic('<path d="M4 6h16M4 12h16M4 18h16"/>'), search: ic('<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>'), home: ic('<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/>'),
  subs: ic('<rect x="3" y="6" width="18" height="14" rx="3"/><path d="M7 3h10M10 10l5 3-5 3z"/>'), music: ic('<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>'),
  video: ic('<rect x="2" y="5" width="20" height="14" rx="3"/><path d="M10 9l5 3-5 3z" fill="currentColor"/>'), lib: ic('<path d="M4 4v16M9 4v16M14 4l6 16"/>'), explore: ic('<circle cx="12" cy="12" r="9"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/>'),
  set: ic('<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>'),
  play: ic('<path d="M8 5.5v13l11-6.5z"/>', 1), pause: ic('<rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/>', 1),
  next: ic('<path d="M6 5.5v13l9-6.5z"/><rect x="16" y="5" width="2.5" height="14" rx="1"/>', 1), prev: ic('<path d="M18 5.5v13l-9-6.5z"/><rect x="5.5" y="5" width="2.5" height="14" rx="1"/>', 1),
  back10: ic('<path d="M4 12a8 8 0 1 0 3-6.2"/><path d="M4 4v5h5"/>'), fwd10: ic('<path d="M20 12a8 8 0 1 1-3-6.2"/><path d="M20 4v5h-5"/>'),
  shuffle: ic('<path d="M16 4h4v4M4 20l16-16M20 16v4h-4M15 15l5 5M4 4l5 5"/>'), repeat: ic('<path d="M17 2l4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14M7 22l-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/>'),
  heart: ic('<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>'), hearted: ic('<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>', 1),
  radio: ic('<circle cx="12" cy="12" r="2"/><path d="M8.5 8.5a5 5 0 0 0 0 7M15.5 8.5a5 5 0 0 1 0 7M5.6 5.6a9 9 0 0 0 0 12.8M18.4 5.6a9 9 0 0 1 0 12.8"/>'),
  lyrics: ic('<path d="M4 5h11a3 3 0 0 1 3 3v5a3 3 0 0 1-3 3H9l-4 3v-3.2A3 3 0 0 1 4 13z"/><path d="M8 9.5h6M8 12.5h4"/>'), cc: ic('<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M10 10.5a2 2 0 1 0 0 3M16 10.5a2 2 0 1 0 0 3"/>'),
  gear: ic('<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/>'),
  queue: ic('<path d="M4 6h12M4 11h12M4 16h7"/><path d="M16 14v7l5-3.5z" fill="currentColor" stroke="none"/>'), user: ic('<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>'),
  album: ic('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2.5"/>'),
};

/* ---------- top bar: ☰ menu · Video | Music · search ---------- */
function renderTop() {
  topbar.innerHTML = `<button class="tmenu" data-f data-act="menu" aria-label="Menu">${IC.menu}</button><div class="sw"><button data-f class="${mode === 'video' ? 'on' : ''}" data-go="#/home">${IC.video}<span>Video</span></button><button data-f class="${mode === 'music' ? 'on' : ''}" data-go="#/music">${IC.music}<span>Music</span></button></div>
    <button class="tsearch" data-f data-go="${mode === 'music' ? '#/msearch' : '#/search'}">${IC.search}<span>${mode === 'music' ? 'Search music' : 'Search'}</span></button><button class="ttvch${window.__chan ? ' on' : ''}" data-f data-act="tvch" aria-label="TV channels"><svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="5" width="20" height="13" rx="2"/><path d="m8 2 4 3 4-3M8 21h8"/></svg></button>`;
  topbar.appendChild(miniEl); miniUpdate();
}
function renderRail() {
  const cur = (location.hash.slice(2) || 'home').split('?')[0];
  const it = (r, ic0, label, on) => `<button class="ri${on || cur === r ? ' on' : ''}" data-f data-go="#/${r}">${IC[ic0]}<span>${label}</span></button>`;
  const v = mode === 'video';
  rail.innerHTML = `<div class="brand mono">${v ? '&gt;_' : '♫'}</div>` + (v
    ? it('home', 'home', 'Home') + it('subs', 'subs', 'Subscriptions') + it('explore', 'explore', 'Explore', cur === 'topic') + it('library', 'lib', 'Library')
    : it('music', 'home', 'Home') + it('mexplore', 'explore', 'Explore') + it('mlib', 'lib', 'Library', ['mlib', 'album', 'artist', 'ndpl'].includes(cur)))
    + it('settings', 'set', 'Settings') + `<button class="ri rprof" data-f data-go="#/profiles"><span class="av" style="background:${me ? me.color : '#444'}">${face(me)}</span><span>${esc(me ? me.name : 'Profiles')}</span></button>`;
}

/* ---------- views ---------- */
const views = {}, MUSIC_VIEWS = ['music', 'msearch', 'mlib', 'mexplore', 'album', 'artist', 'ndpl'];
views.profiles = async () => {
  document.documentElement.style.setProperty('--g', '#20202a'); const editing = page._edit;
  return `<div class="prof"><div style="text-align:center"><div class="k mono">adi@tv:~$ whoami</div><h1>${editing ? 'Manage profiles' : 'Who’s watching?'}</h1></div>
    <div class="prof-list">${profiles.map((p) => { const k = keep({ kind: 'profile', p }); return `<button class="pf" data-f data-k="${k}" style="--pc:${p.color}"><div class="pa" style="background:${p.color}">${face(p)}</div><b>${esc(p.name)}</b><span class="lock">${editing ? 'edit' : p.pin ? '🔒 PIN' : p.guest ? 'guest' : p.token ? '' : 'not signed in'}</span></button>`; }).join('')}
      ${editing ? '' : `<button class="pf" data-f data-k="${keep({ kind: 'addprofile' })}"><div class="pa add">+</div><b>Add account</b><span class="lock">&nbsp;</span></button>`}</div>
    <div class="btns"><button class="btn" data-f data-act="manage">${editing ? 'Done' : 'Manage profiles'}</button></div></div>`;
};
const authed = () => !!(me && me.token);
let _plc = null;
// playlist covers you set on the phone or the web (shared through the server store)
const plCovers = () => _plc || (_plc = fetch('/store/kv/plmeta', { headers: { Authorization: 'Bearer ' + ((me && me.token) || ''), 'X-User': (me && me.user) || LS.get('user', 'dualrypt') } }).then((r) => (r.ok ? r.json() : {})).then((j) => (j && typeof j === 'object' ? j : {})).catch(() => ({})).then((j) => { setTimeout(() => { _plc = null; }, 60000); return j; }));
const own = () => !!(me && me.owner); // only the owner sees the shared library's hearts, playlists and play counts
const likesL = () => LS.get('likes', []), likedL = (id) => likesL().some((x) => x.id === id);
function likeToggle(s) { if (own()) { nd(s.starred ? 'star' : 'unstar', { id: s.id }).catch(() => {}); return; } const l = likesL().filter((x) => x.id !== s.id); if (s.starred) l.unshift({ id: s.id, title: s.title, artist: s.artist, artistId: s.artistId, album: s.album, albumId: s.albumId, dur: s.dur, cover: s.cover, year: s.year }); LS.set('likes', l.slice(0, 2000)); }
const myLiked = () => (own() ? nd('getStarred2').then((j) => ndList(j, 'starred2', 'song').map(song)) : Promise.resolve(likesL().map((x) => ({ ...x, starred: true }))));
function greet() { const hr = new Date().getHours(), day = new Date().toLocaleDateString('en-IN', { weekday: 'long' }), n = me ? me.name : ''; return hr < 4 ? `Still up, ${n}?` : hr < 12 ? `Morning, ${n}.` : hr < 17 ? `Afternoon, ${n}.` : hr < 21 ? `Evening, ${n}.` : `Late ${day} night, ${n}.`; }
function musicWeek() { const now = Date.now(), wk = LS.get('plays', []).filter((p) => !p.v && p.at > now - 7 * 864e5); const art = new Map(); wk.forEach((p) => { const a = String(p.a || '').split(/,|&| x | feat/i)[0].trim(); if (a) art.set(a, (art.get(a) || 0) + 1); }); const top = [...art.entries()].sort((a, b) => b[1] - a[1])[0]; return { songs: wk.length, artists: art.size, top }; }
const welcome = (k, title, sub, stats, btns) => `<div class="welcome"><div class="hero-k mono">${esc(k)}</div><div class="w-t">${esc(title)}</div><div class="w-s">${esc(sub)}</div>${stats ? `<div class="w-st">${stats}</div>` : ''}<div class="btns">${btns}</div></div>`;
const feedOf = (r) => { const seen = new Set(); return [...(r.notifications || []), ...(r.videos || [])].filter((v) => !isShort(v) && !seen.has(v.videoId) && seen.add(v.videoId)); };
async function continueList() {
  let keys = posAll().filter(([, p]) => p && p.len && p.t / p.len < 0.95).sort((a, b) => (b[1].at || 0) - (a[1].at || 0)).map(([id]) => id);
  // signed in: your account's watch history (what you watched on the Mac, phone or here) fills in after this TV's own resume points
  if (authed()) { const h = await api('/api/v1/auth/history?max_results=24').catch(() => []); for (const id of h || []) if (!keys.includes(id)) keys.push(id); }
  keys = keys.slice(0, 16);
  return (await Promise.all(keys.map((id) => api(`/api/v1/videos/${id}?fields=videoId,title,author,authorId,lengthSeconds,viewCount,publishedText`, { auth: false }).catch(() => null)))).filter((v) => v && !isShort(v));
}
async function recsFor(ids, n = 30) {
  const recs = await Promise.all(ids.map((id) => api(`/api/v1/videos/${id}?fields=recommendedVideos`, { auth: false }).then((x) => x.recommendedVideos || []).catch(() => [])));
  const seen = new Set(ids), l = [], noMusic = S('nomusic', true); for (let i = 0; i < 20; i++) recs.forEach((r) => { const v = r[i]; if (v && !seen.has(v.videoId) && !isShort(v) && !(noMusic && looksMusic(v))) { seen.add(v.videoId); l.push(v); } }); return l.slice(0, n);
}
views.home = async () => {
  setTimeout(async () => {
    continueList().then((l) => fillRow('r-cont', l.map((v) => vcard(v, l)).join('')));
    if (authed()) api('/api/v1/auth/feed?max_results=48').then((r) => { const l = feedOf(r).slice(0, 30); fillRow('r-subs', l.map((v) => vcard(v, l)).join('')); }).catch(() => fillRow('r-subs', '')); else fillRow('r-subs', '');
    (async () => { let ids = authed() ? await api('/api/v1/auth/history?max_results=6').catch(() => []) : []; ids = (ids || []).slice(0, 4); const l = await recsFor(ids.length ? ids : Object.keys(localStorage).filter((k) => k.startsWith('adiyt.pos.')).slice(-3).map((k) => k.slice(10))); fillRow('r-recs', l.map((v) => vcard(v, l)).join('')); })();
    api('/api/v1/popular', { auth: false }).then((l) => { l = (l || []).filter((v) => !isShort(v)).slice(0, 30); fillRow('r-pop', l.map((v) => vcard(v, l)).join('')); }).catch(() => fillRow('r-pop', ''));
    if (authed()) api('/api/v1/auth/subscriptions').then((l) => fillRow('r-chs', (l || []).slice(0, 40).map((c) => chcard({ author: c.author, authorId: c.authorId, authorThumbnails: c.authorThumbnails || [] })).join(''))).catch(() => fillRow('r-chs', '')); else fillRow('r-chs', '');
  }, 0);
  const lastPos = posAll().filter(([, p]) => p && p.len).sort((a, b) => (b[1].at || 0) - (a[1].at || 0))[0];
  if (authed()) api('/api/v1/auth/feed?max_results=48').then((r) => { const n = (r.notifications || []).length, el = $('.welcome .w-s'); if (el && n) el.textContent = `${n} new video${n > 1 ? 's' : ''} from your subscriptions since you were last here.`; }).catch(() => {});
  const w = welcome('adi@tv:~$ whoami', greet(), 'Pick up where you left off, or find something new.', '', `${lastPos ? `<button class="btn pri" data-f data-act="contlast" data-v="${esc(lastPos[0])}">${IC.play} Continue watching</button>` : ''}${authed() ? '<button class="btn" data-f data-go="#/subs">' + IC.subs + ' Subscriptions</button>' : ''}<button class="btn" data-f data-go="#/explore">${IC.explore} Explore</button><button class="btn" data-f data-go="#/music">${IC.music} Music</button>`);
  setTimeout(async () => {
    // because you watched … (one row per recent video), latest from the channels you watch most, a few topics
    const hist = authed() ? await api('/api/v1/auth/history?max_results=8').catch(() => []) : []; const ids = (hist || []).slice(0, 3);
    ids.forEach((id, i) => api(`/api/v1/videos/${id}?fields=title,recommendedVideos`, { auth: false }).then((d) => { const l = (d.recommendedVideos || []).filter((v) => !isShort(v) && !(S('nomusic', true) && looksMusic(v))).slice(0, 20); const r = $('#r-bw' + i); if (r && l.length) r.querySelector('h2').innerHTML = 'Because you watched <small>' + esc(d.title.slice(0, 60)) + '</small>'; fillRow('r-bw' + i, l.map((v) => vcard(v, l)).join('')); }).catch(() => fillRow('r-bw' + i, '')));
    for (let i = ids.length; i < 3; i++) fillRow('r-bw' + i, '');
    if (authed()) api('/api/v1/auth/feed?max_results=80').then((r) => { const cnt = new Map(); feedOf(r).forEach((v) => cnt.set(v.authorId, [v.author, (cnt.get(v.authorId) || [0, 0])[1] + 1])); const top = [...cnt.entries()].sort((a, b) => b[1][1] - a[1][1]).slice(0, 4);
      top.forEach(([id, [name]], i) => api('/api/v1/channels/' + id + '/videos', { auth: false }).then((x) => { const l = (x.videos || x || []).filter((v) => !isShort(v)).slice(0, 16); const row = $('#r-ch' + i); if (row) row.querySelector('h2').textContent = 'Latest from ' + name; fillRow('r-ch' + i, l.map((v) => vcard(v, l)).join('')); }).catch(() => fillRow('r-ch' + i, '')));
      for (let i = top.length; i < 4; i++) fillRow('r-ch' + i, ''); }).catch(() => [0, 1, 2, 3].forEach((i) => fillRow('r-ch' + i, ''))); else [0, 1, 2, 3].forEach((i) => fillRow('r-ch' + i, ''));
    const day = new Date().getDate(); [0, 1, 2].forEach((k) => { const [n, q] = EXPLORE[(day + k * 3) % EXPLORE.length]; api('/api/v1/search?q=' + encodeURIComponent(q) + '&type=video&sort_by=upload_date', { auth: false }).then((l) => { l = (l || []).filter((v) => !isShort(v)).slice(0, 16); const row = $('#r-tp' + k); if (row) row.querySelector('h2').innerHTML = esc(n) + ' <small>fresh today</small>'; fillRow('r-tp' + k, l.map((v) => vcard(v, l)).join('')); }).catch(() => fillRow('r-tp' + k, '')); });
    api('/api/v1/trending?region=IN', { auth: false }).then((l) => { l = (l || []).filter((v) => !isShort(v) && !(S('nomusic', true) && looksMusic(v))).slice(0, 20); fillRow('r-tr', l.map((v) => vcard(v, l)).join('')); }).catch(() => fillRow('r-tr', ''));
  }, 0);
  return rowsPage(rowShell('r-cont', 'Continue watching') + rowShell('r-subs', 'New from your subscriptions') + rowShell('r-recs', 'Recommended for you') + rowShell('r-bw0', 'Because you watched') + rowShell('r-ch0', 'Latest') + rowShell('r-chs', 'Your channels') + rowShell('r-bw1', 'Because you watched') + rowShell('r-ch1', 'Latest') + rowShell('r-tp0', 'Topic') + rowShell('r-tr', 'Trending in India') + rowShell('r-ch2', 'Latest') + rowShell('r-bw2', 'Because you watched') + rowShell('r-tp1', 'Topic') + rowShell('r-ch3', 'Latest') + rowShell('r-pop', 'Popular on this server') + rowShell('r-tp2', 'Topic'), true, w);
};
const EXPLORE = [['Tech', 'tech review', '#4C9DFF'], ['Gaming', 'gaming video', '#B9A6FF'], ['Science', 'science explained', '#5AE6FF'], ['Cars', 'car review', '#FF7A59'], ['Cooking', 'cooking recipe', '#FFB45A'], ['Travel', 'travel vlog', '#30D158'], ['Comedy', 'stand up comedy', '#FF6FAE'], ['F1', 'formula 1', '#E10600'], ['Movies', 'movie trailer', '#E8D44D'], ['News', 'news today india', '#9A9AA6']];
views.explore = async () => {
  setTimeout(() => EXPLORE.slice(0, 6).forEach(([n, q], i) => api('/api/v1/search?q=' + encodeURIComponent(q) + '&type=video&sort_by=upload_date', { auth: false }).then((l) => { l = (l || []).filter((v) => !isShort(v)).slice(0, 20); fillRow('x-' + i, l.map((v) => vcard(v, l)).join('')); }).catch(() => fillRow('x-' + i, ''))), 0);
  return rowsPage(`<section class="row" data-row><h2>Topics</h2><div class="strip"><div class="strip-in">${EXPLORE.map(([n, q, c]) => tileCard({ kind: 'topic', q, title: n, color: c, sub: 'latest' })).join('')}</div></div></section>` + EXPLORE.slice(0, 6).map(([n], i) => rowShell('x-' + i, n, 'latest')).join(''));
};
views.topic = async (q) => { const t = q.get('q'); const l = await api('/api/v1/search?q=' + encodeURIComponent(t) + '&type=video', { auth: false }).then((x) => (x || []).filter((v) => !isShort(v))).catch(() => []); return `<div class="rows full"><div class="rows-in"><div class="page-h"><h1>${esc(t)}</h1></div><section class="row"><div class="grid">${l.map((v) => vcard(v, l)).join('')}</div></section></div></div>`; };
views.subs = async () => {
  if (!authed()) return `<div class="page-h"><h1>Subscriptions</h1><p>This profile isn’t signed in.</p></div><div style="padding:0 60px"><button class="btn pri" data-f data-act="signin">Sign in</button></div>`;
  setTimeout(() => {
    api('/api/v1/auth/subscriptions').then((l) => fillRow('s-chs', (l || []).map((c) => chcard({ author: c.author, authorId: c.authorId, authorThumbnails: c.authorThumbnails || [] })).join(''))).catch(() => fillRow('s-chs', ''));
    api('/api/v1/auth/feed?max_results=80').then((r) => { const l = feedOf(r); const g = $('#s-grid'); if (g) g.innerHTML = l.map((v) => vcard(v, l)).join('') || '<div class="empty">Nothing new.</div>'; if (!document.activeElement.matches('[data-f]')) focusFirst(); }).catch(() => {});
  }, 0);
  return `<div class="rows full"><div class="rows-in"><div class="page-h"><h1>Subscriptions</h1><p>newest first</p></div>${rowShell('s-chs', 'Channels')}<section class="row"><h2>Latest</h2><div class="grid" id="s-grid"></div></section></div></div>`;
};
views.library = async () => {
  setTimeout(async () => {
    continueList().then((l) => fillRow('l-cont', l.map((v) => vcard(v, l)).join('')));
    if (authed()) {
      api('/api/v1/auth/history?max_results=30').then((ids) => Promise.all((ids || []).map((id) => api(`/api/v1/videos/${id}?fields=videoId,title,author,authorId,lengthSeconds,viewCount`, { auth: false }).catch(() => null)))).then((l) => { l = l.filter(Boolean); fillRow('l-hist', l.map((v) => vcard(v, l)).join('')); }).catch(() => fillRow('l-hist', ''));
      api('/api/v1/auth/playlists').then((l) => fillRow('l-pl', (l || []).map((p) => { const k = keep({ kind: 'ypl', id: p.playlistId, title: p.title, sub: p.videoCount + ' videos', img: p.videos && p.videos[0] ? thumb(p.videos[0].videoId) : '' }); return `<button class="card" data-f data-k="${k}"><div class="th">${p.videos && p.videos[0] ? `<img alt="" src="${esc(thumb(p.videos[0].videoId))}">` : ''}<span class="lbl">${esc(p.title)}</span></div><div class="cs">${p.videoCount} videos</div></button>`; }).join(''))).catch(() => fillRow('l-pl', ''));
    } else { fillRow('l-hist', ''); fillRow('l-pl', ''); }
  }, 0);
  return rowsPage(rowShell('l-cont', 'Continue watching') + rowShell('l-hist', 'History') + rowShell('l-pl', 'Your playlists'));
};
views.channel = async (q) => {
  const id = q.get('id'); const [c, vids] = await Promise.all([api('/api/v1/channels/' + id, { auth: false }).catch(() => null), api('/api/v1/channels/' + id + '/videos', { auth: false }).then((r) => r.videos || r || []).catch(() => [])]);
  if (!c) return '<div class="empty">Couldn’t load this channel.</div>';
  const l = (vids || []).filter((v) => !isShort(v)), av = avatarOf(c.authorThumbnails, 400), ban = c.authorBanners && c.authorBanners.length ? ggpht(c.authorBanners[c.authorBanners.length - 1].url) : ''; glow(av, 1);
  const subbed = authed() ? await api('/api/v1/auth/subscriptions').then((s) => (s || []).some((x) => x.authorId === id)).catch(() => false) : false;
  page._ch = { id, subbed, list: l };
  return `<div class="rows full"><div class="rows-in">${ban ? `<div class="ch-ban" style="background-image:url('${esc(ban)}')"></div>` : ''}<div class="page-h ch-h"><img alt="" src="${esc(av)}"><div><h1>${esc(c.author)}</h1><p>${fmtNum(c.subCount)} subscribers · ${fmtNum(c.totalViews)} views</p><div class="btns" style="margin-top:26px"><button class="btn pri" data-f data-act="chplay">${IC.play} Play latest</button>${authed() ? `<button class="btn" data-f data-act="chsub">${subbed ? 'Subscribed ✓' : 'Subscribe'}</button>` : ''}</div></div></div>
    <section class="row"><h2>Videos</h2><div class="grid">${l.map((v) => vcard(v, l)).join('') || '<div class="empty">No videos.</div>'}</div></section></div></div>`;
};
views.ypl = async (q) => {
  const p = await api('/api/v1/auth/playlists/' + q.get('id')).catch(() => api('/api/v1/playlists/' + q.get('id'), { auth: false })).catch(() => null); if (!p) return '<div class="empty">Couldn’t load the playlist.</div>';
  const l = p.videos || []; page._ch = { list: l }; return `<div class="rows full"><div class="rows-in"><div class="page-h"><h1>${esc(p.title)}</h1><p>${l.length} videos</p><div class="btns" style="margin-top:26px"><button class="btn pri" data-f data-act="chplay">${IC.play} Play all</button></div></div><section class="row"><div class="grid">${l.map((v) => vcard(v, l)).join('')}</div></section></div></div>`;
};

/* ----- music ----- */
function jumpBack() { const seen = new Set(), jb = []; for (const p of LS.get('plays', []).slice().reverse()) { if (!p || p.v || !p.id || seen.has(p.id)) continue; seen.add(p.id); const nd_ = String(p.id).startsWith('nd:'); const id = nd_ ? String(p.id).slice(3) : null; jb.push(nd_ ? { id, title: p.t, artist: p.a, dur: p.d, cover: id } : { yt: p.id, title: p.t, artist: p.a, dur: p.d }); if (jb.length >= 20) break; } return jb; }
views.music = async () => {
  setTimeout(() => {
    const jb = jumpBack(); fillRow('m-jb', jb.map((s, i) => songCard(jb, i, 'Jump back in')).join(''));
    const last = jb.find((x) => x.id); if (last) nd('getSimilarSongs2', { id: last.id, count: 30 }).then((j) => { const l = ndList(j, 'similarSongs2', 'song').map(song); fillRow('m-fy', l.map((s, i) => songCard(l, i, 'For you')).join('')); }).catch(() => fillRow('m-fy', '')); else fillRow('m-fy', '');
    { const cnt = new Map(); LS.get('plays', []).filter((p) => !p.v && String(p.id).startsWith('nd:') && p.at > Date.now() - 30 * 864e5).forEach((p) => { const e = cnt.get(p.id) || { n: 0, p }; e.n++; cnt.set(p.id, e); }); const l = [...cnt.values()].filter((e) => e.n > 1).sort((a, b) => b.n - a.n).slice(0, 24).map(({ n, p }) => ({ id: String(p.id).slice(3), title: p.t, artist: p.a, dur: p.d, cover: String(p.id).slice(3), plays: n })); fillRow('m-reps', l.map((s, i) => songCard(l, i, 'On repeat')).join('')); }
    if (last) nd('getSong', { id: last.id }).then((j) => j.song && j.song.artistId ? nd('getArtistInfo2', { id: j.song.artistId, count: 20 }) : null).then((j) => fillRow('m-ars', ((j && j.artistInfo2 && j.artistInfo2.similarArtist) || []).filter((x) => x.id).map(artistCard).join(''))).catch(() => fillRow('m-ars', '')); else fillRow('m-ars', '');
    nd('getGenres').then((j) => { const g = ((j.genres || {}).genre || []).filter((x) => x.songCount > 5).sort((a, b) => b.songCount - a.songCount).slice(0, 10);
      fillRow('m-mix', tileCard({ kind: 'mix', title: 'Shuffle my library', sub: 'everything, mixed', color: '#30D158' }) + tileCard({ kind: 'mix', liked: true, title: 'Liked songs mix', sub: 'your hearts, shuffled', color: '#FF6FAE' }) + g.map((x) => tileCard({ kind: 'mix', genre: x.value, title: x.value, sub: x.songCount + ' songs', color: hueOf(x.value) })).join('')); }).catch(() => fillRow('m-mix', ''));
    const al = (type, id) => nd('getAlbumList2', { type, size: 24 }).then((j) => fillRow(id, ndList(j, 'albumList2', 'album').map(albumCard).join(''))).catch(() => fillRow(id, ''));
    al('newest', 'm-new'); al(own() ? 'frequent' : 'random', 'm-freq'); al('random', 'm-rand');
    (own() ? Promise.all([nd('getPlaylists'), plCovers()]) : Promise.resolve([{}, {}])).then(([j, pm]) => fillRow('m-pl', ndList(j, 'playlists', 'playlist').map((p) => sqcard({ kind: 'playlist', id: p.id, title: p.name, sub: p.songCount + ' songs', img: (pm['nd:' + p.id] || {}).cover || ndCover(p.coverArt || p.id, 400) })).join(''))).catch(() => fillRow('m-pl', ''));
  }, 0);
  const st = musicWeek(), lastS = jumpBack()[0];
  const w = welcome('adi@yt:~/music$ whoami', greet(), st.top && st.top[1] >= 3 ? `You’ve had ${st.top[0]} on repeat this week — ${st.top[1]} plays.` : st.songs ? `${st.songs} songs this week. Here’s where to pick up.` : 'Fresh week. Let’s find something good.', `<span><b>${st.songs}</b> songs this week</span><span><b>${st.artists}</b> artists</span>`,
    `<button class="btn pri" data-f data-act="shuflib">${IC.shuffle} Shuffle my library</button>${lastS ? `<button class="btn" data-f data-act="contsong">${IC.play} ${esc(lastS.title.slice(0, 24))}</button>` : ''}<button class="btn" data-f data-act="likedmix">${IC.heart} Liked mix</button><button class="btn" data-f data-go="#/mexplore">${IC.explore} Explore</button>`);
  return rowsPage(rowShell('m-jb', 'Jump back in', '', true) + rowShell('m-fy', 'For you right now', 'like what you just played', true) + rowShell('m-reps', 'On repeat', 'songs you keep coming back to', true) + rowShell('m-freq', 'Albums on repeat', '', true) + rowShell('m-mix', 'Mixes') + rowShell('m-ars', 'Artists for you', 'like the one you just played', true) + rowShell('m-new', 'Recently added', '', true) + rowShell('m-pl', 'Your playlists', '', true) + rowShell('m-rand', 'Rediscover', '', true), true, w);
};
const DECADES = [2020, 2010, 2000, 1990, 1980];
views.mexplore = async () => {
  setTimeout(() => {
    nd('getGenres').then((j) => fillRow('e-gen', ((j.genres || {}).genre || []).filter((x) => x.songCount > 2).sort((a, b) => b.songCount - a.songCount).slice(0, 24).map((x) => tileCard({ kind: 'mix', genre: x.value, title: x.value, sub: x.songCount + ' songs', color: hueOf(x.value) })).join(''))).catch(() => fillRow('e-gen', ''));
    fillRow('e-dec', DECADES.map((d) => tileCard({ kind: 'mix', decade: d, title: d === 2020 ? '2020s' : '’' + String(d).slice(2) + 's', sub: d + '–' + (d + 9), color: hueOf('dec' + d) })).join(''));
    nd('getArtists').then((j) => { const a = ((j.artists || {}).index || []).flatMap((x) => x.artist || []).sort((x, y) => (y.albumCount || 0) - (x.albumCount || 0)).slice(0, 30); fillRow('e-ar', a.map(artistCard).join('')); }).catch(() => fillRow('e-ar', ''));
    nd('getAlbumList2', { type: own() ? 'highest' : 'newest', size: 24 }).then((j) => fillRow('e-top', ndList(j, 'albumList2', 'album').map(albumCard).join(''))).catch(() => fillRow('e-top', ''));
  }, 0);
  return rowsPage(rowShell('e-gen', 'Genres') + rowShell('e-dec', 'Decades') + rowShell('e-ar', 'Artists in your library', '', true) + rowShell('e-top', 'Top rated', '', true));
};
views.mlib = async () => {
  setTimeout(() => {
    (own() ? nd('getStarred2') : Promise.resolve({ starred2: { song: [] } })).then((j) => { const l = own() ? ndList(j, 'starred2', 'song').map(song) : likesL().map((x) => ({ ...x, starred: true })); fillRow('ml-liked', l.map((s, i) => songCard(l, i, 'Liked songs')).join('')); fillRow('ml-lal', ndList(j, 'starred2', 'album').map(albumCard).join('')); }).catch(() => { fillRow('ml-liked', ''); fillRow('ml-lal', ''); });
    const sv = LS.get('saves', []).map((x) => (x.nd ? { id: x.ndId || String(x.videoId).slice(3), title: x.title, artist: x.author, dur: x.lengthSeconds, cover: x.coverArt || x.ndId, albumId: x.albumId, artistId: x.artistId } : { yt: x.videoId, title: x.title, artist: x.author, dur: x.lengthSeconds })); fillRow('ml-saves', sv.map((s, i) => songCard(sv, i, 'Saved for later')).join(''));
    (own() ? Promise.all([nd('getPlaylists'), plCovers()]) : Promise.resolve([{}, {}])).then(([j, pm]) => fillRow('ml-pl', ndList(j, 'playlists', 'playlist').map((p) => sqcard({ kind: 'playlist', id: p.id, title: p.name, sub: p.songCount + ' songs', img: (pm['nd:' + p.id] || {}).cover || ndCover(p.coverArt || p.id, 400) })).join(''))).catch(() => fillRow('ml-pl', ''));
    nd('getAlbumList2', { type: 'alphabeticalByName', size: 60 }).then((j) => fillRow('ml-al', ndList(j, 'albumList2', 'album').map(albumCard).join(''))).catch(() => fillRow('ml-al', ''));
    nd('getArtists').then((j) => fillRow('ml-ar', ((j.artists || {}).index || []).flatMap((x) => x.artist || []).slice(0, 60).map(artistCard).join(''))).catch(() => fillRow('ml-ar', ''));
  }, 0);
  return rowsPage(rowShell('ml-liked', 'Liked songs', '', true) + rowShell('ml-saves', 'Saved for later', '', true) + rowShell('ml-pl', 'Playlists', '', true) + rowShell('ml-lal', 'Liked albums', '', true) + rowShell('ml-al', 'Albums', 'A–Z', true) + rowShell('ml-ar', 'Artists', '', true));
};
function detailPage({ img, round, kicker, title, sub, about, list, ctxTitle, artistId }) {
  glow(img, 1); const k = keep({ kind: 'songs', list, title: ctxTitle });
  return `<div class="det"><div class="det-art${round ? ' ch' : ''}"><img alt="" src="${esc(img)}"><div class="hero-k" style="margin-top:34px">${esc(kicker)}</div><h1>${esc(title)}</h1><div class="sub">${esc(sub)}</div>
    <div class="btns"><button class="btn pri" data-f data-act="dplay" data-k="${k}">${IC.play} Play</button><button class="btn" data-f data-act="dshuf" data-k="${k}">${IC.shuffle} Shuffle</button><button class="btn" data-f data-act="dradio" data-k="${k}">${IC.radio}</button>${artistId ? `<button class="btn" data-f data-go="#/artist?id=${esc(artistId)}">${IC.user}</button>` : ''}</div>${about ? `<p class="about">${esc(about)}</p>` : ''}</div>
    <div class="tracks"><div class="tracks-in">${list.map((s, i) => `<button class="trk" data-f data-k="${keep({ kind: 'song', list, i, title: s.title, sub: s.artist, img: songImg(s), from: ctxTitle })}"><span class="n">${i + 1}</span><span><b>${esc(s.title)}</b><small>${esc(s.artist)}${s.album && ctxTitle !== s.album ? ' · ' + esc(s.album) : ''}</small></span><span class="d">${fmtDur(s.dur)}</span></button>`).join('')}</div></div></div>`;
}
const stripHtml = (h) => { try { return new DOMParser().parseFromString(String(h || ''), 'text/html').body.textContent.replace(/\s*Read more on Last\.fm\.?/i, '').trim(); } catch { return ''; } };
views.album = async (q) => { const a = await nd('getAlbum', { id: q.get('id') }).then((j) => j.album).catch(() => null); if (!a) return '<div class="empty">Couldn’t load the album.</div>'; const l = (a.song || []).map(song); const info = await nd('getAlbumInfo2', { id: a.id }).then((j) => j.albumInfo || {}).catch(() => ({})); const ab = stripHtml(info.notes); return detailPage({ img: ndCover(a.coverArt || a.id, 900), kicker: 'album' + (a.year ? ' · ' + a.year : ''), title: a.name, sub: `${a.artist} · ${l.length} songs · ${fmtDur(l.reduce((x, s) => x + s.dur, 0))}`, about: ab.length > 280 ? ab.slice(0, 280) + '…' : ab, list: l, ctxTitle: a.name, artistId: a.artistId }); };
views.ndpl = async (q) => { const p = await nd('getPlaylist', { id: q.get('id') }).then((j) => j.playlist).catch(() => null); if (!p) return '<div class="empty">Couldn’t load the playlist.</div>'; const l = (p.entry || []).map(song); return detailPage({ img: ndCover(p.coverArt || p.id, 900), kicker: 'playlist', title: p.name, sub: `${l.length} songs · ${fmtDur(l.reduce((x, s) => x + s.dur, 0))}`, about: p.comment || '', list: l, ctxTitle: p.name }); };
views.artist = async (q) => {
  const ar = await nd('getArtist', { id: q.get('id') }).then((j) => j.artist).catch(() => null); if (!ar) return '<div class="empty">Couldn’t load the artist.</div>';
  const [top, info, all] = await Promise.all([nd('getTopSongs', { artist: ar.name, count: 30 }).then((j) => ndList(j, 'topSongs', 'song').map(song)).catch(() => []), nd('getArtistInfo2', { id: ar.id, count: 20 }).then((j) => j.artistInfo2 || {}).catch(() => ({})), nd('search3', { query: ar.name, songCount: 300, albumCount: 0, artistCount: 0 }).then((j) => ((j.searchResult3 || {}).song || []).filter((x) => x.artistId === ar.id || (x.artists || []).some((y) => y.id === ar.id)).map(song)).catch(() => [])]);
  const albums = (ar.album || []).sort((a, b) => (b.year || 0) - (a.year || 0)), big = albums.filter((a) => (a.songCount || 0) > 3), singles = albums.filter((a) => (a.songCount || 0) <= 3);
  const img = ndUrl(info.largeImageUrl) || ndUrl(ar.artistImageUrl) || ndCover(ar.coverArt || 'ar-' + ar.id, 900), bio = stripHtml(info.biography); glow(img, 1);
  const n = (x) => String(x || '').toLowerCase(), mine = new Map(); LS.get('plays', []).forEach((p) => { if (!p.v && String(p.id).startsWith('nd:') && n(p.a).includes(n(ar.name))) { const e = mine.get(p.id) || { c: 0, p }; e.c++; mine.set(p.id, e); } });
  const most = [...mine.values()].sort((a, b) => b.c - a.c).slice(0, 20).map(({ p }) => ({ id: String(p.id).slice(3), title: p.t, artist: p.a, dur: p.d, cover: String(p.id).slice(3), artistId: ar.id }));
  const topL = top.length ? top : all.slice(0, 20), k = keep({ kind: 'songs', list: topL, title: ar.name }); page._ar = { id: ar.id, name: ar.name, all };
  setTimeout(() => { fillRow('a-al', big.map(albumCard).join('')); fillRow('a-sg', singles.map(albumCard).join('')); fillRow('a-sim', (info.similarArtist || []).filter((x) => x.id).map(artistCard).join('')); }, 0);
  const row = (id, t, list, sub = '') => (list.length ? `<section class="row" id="${id}" data-row><h2>${esc(t)}${sub ? ` <small>${esc(sub)}</small>` : ''}</h2><div class="strip"><div class="strip-in">${list.map((s, i) => songCard(list, i, ar.name)).join('')}</div></div></section>` : '');
  return `<div class="rows full"><div class="rows-in"><div class="ar-head"><i style="background-image:url('${esc(img)}')"></i><img alt="" src="${esc(img)}"><div><div class="hero-k">artist</div><h1>${esc(ar.name)}</h1><p>${albums.length} releases · ${all.length || top.length} songs in your library${mine.size ? ` · you’ve played ${[...mine.values()].reduce((x, e) => x + e.c, 0)} times` : ''}</p>${bio ? `<p class="about">${esc(bio.slice(0, 240))}${bio.length > 240 ? '…' : ''}</p>` : ''}
      <div class="btns"><button class="btn pri" data-f data-act="dplay" data-k="${k}">${IC.play} Play</button><button class="btn" data-f data-act="dshuf" data-k="${k}">${IC.shuffle} Shuffle</button><button class="btn" data-f data-act="dradio" data-k="${k}">${IC.radio} Radio</button><button class="btn" data-f data-act="arfind">${IC.search} Search ${esc(ar.name)}</button></div></div></div>
    <div id="a-find"></div>${row('a-top', 'Top songs', topL, 'what everyone plays')}${row('a-most', 'Your most played', most)}${rowShell('a-al', 'Albums', 'newest first', true)}${rowShell('a-sg', 'Singles & EPs', '', true)}${row('a-all', 'All songs', all.slice(0, 60), all.length + ' in your library')}${rowShell('a-sim', 'Fans also like', '', true)}</div></div>`;
};
/* ----- search (video and music each have their own) ----- */
let sq = '', msq = '';
const KB = 'abcdefghijklmnopqrstuvwxyz1234567890'.split(''); const KBC = 7;
const kbHtml = (act, goLabel = 'search') => `<div class="kb">${KB.map((c) => `<button data-f data-${act}="${c}">${c}</button>`).join('')}<button class="w2" data-f data-${act}=" ">space</button><button data-f data-${act}="⌫">⌫</button><button class="w2" data-f data-${act}="clear">clear</button><button class="w2 go" data-f data-${act}="go">${IC.search}${goLabel}</button></div>`;
const searchPage = (q, music) => `<div class="search"><div class="s-left"><div class="qbox"><span class="qtext">${esc(q)}</span><span class="cur"></span></div><div style="margin-top:24px">${kbHtml('kb')}</div><div class="sugg" id="sugg"></div></div>
  <div class="rows" id="sres"><div class="sres-h"><span class="mono">results for</span> <b id="sres-h"></b> <span class="mono">· ↑ or Back to type again</span></div><div class="rows-in"><div class="empty">${music ? 'Search songs, albums and artists — in your library and on YouTube.' : 'Search videos, channels and playlists.'}<br><span class="mono" style="font-size:20px">→ at the end of a row types a space</span></div></div></div></div>`;
views.search = async () => { setTimeout(() => runSearch(true), 0); return searchPage(sq, false); };
views.msearch = async () => { setTimeout(() => runSearch(true), 0); return searchPage(msq, true); };
const isMS = () => /^#\/msearch/.test(location.hash);
const curQ = () => (isMS() ? msq : sq);
let sT, sGen = 0, shownQ = '';
function setQ(v) { shownQ = ''; if (isMS()) msq = v; else sq = v; const t = $('.qtext'); if (t) t.textContent = v; clearTimeout(sT); sT = setTimeout(() => runSearch(false), 500); }
function setResults(on) {
  page.classList.toggle('sres', on); topbar.hidden = on;
  const ri = $('#sres .rows-in'); if (ri) ri.style.transform = '';
  if (on) { const h = $('#sres-h'); if (h) h.textContent = '“' + curQ() + '”'; const first = $$('#sres .row').find((r) => focusables(r).length); const f = first ? focusables(first)[0] : null; if (f) focusEl(f); else { toast('nothing found'); setResults(false); } }
  else focusEl($('.kb [data-kb="go"]') || focusables(page)[0]);
}
function kbPress(c) {
  if (c === 'go') { if (!curQ().trim()) return; clearTimeout(sT); if (shownQ === curQ().trim() + '|' + isMS()) return setResults(true); runSearch(false).then(() => setResults(true)); return; }
  setQ(c === '⌫' ? curQ().slice(0, -1) : c === 'clear' ? '' : curQ() + c);
}
async function runSearch(first) {
  const g = ++sGen, q = curQ().trim(), music = isMS(), box = $('#sres .rows-in'); if (!box) return; const sg = $('#sugg');
  if (!q) { if (!first) box.innerHTML = '<div class="empty">Type to search.</div>'; if (sg) sg.innerHTML = ''; return; }
  api('/api/v1/search/suggestions?q=' + encodeURIComponent(q), { auth: false }).then((r) => { if (g !== sGen || !sg) return; sg.innerHTML = ((r && r.suggestions) || []).slice(0, 5).map((s) => `<button data-f data-sug="${esc(s)}">${IC.search}<span>${esc(s.replace(/&#39;/g, "'").replace(/&amp;/g, '&'))}</span></button>`).join(''); }).catch(() => {});
  if (music) {
    box.innerHTML = rowShell('sr-s', 'Songs', 'in your library', true) + rowShell('sr-ar', 'Artists', '', true) + rowShell('sr-a', 'Albums', '', true) + rowShell('sr-y', 'From YouTube', 'plays as a song', true);
    const p1 = nd('search3', { query: q, songCount: 30, albumCount: 16, artistCount: 12 }).then((j) => { if (g !== sGen) return; const r = j.searchResult3 || {}, s = (r.song || []).map(song); fillRow('sr-s', s.map((x, i) => songCard(s, i, 'Search')).join('')); fillRow('sr-a', (r.album || []).map(albumCard).join('')); fillRow('sr-ar', (r.artist || []).map(artistCard).join('')); }).catch(() => { fillRow('sr-s', ''); fillRow('sr-a', ''); fillRow('sr-ar', ''); });
    const p2 = api('/api/v1/search?q=' + encodeURIComponent(q + ' song') + '&type=video', { auth: false }).then((r) => { if (g !== sGen) return; const l = (r || []).filter((v) => !isShort(v) && (v.lengthSeconds || 0) < 720).slice(0, 20).map(ytSong); fillRow('sr-y', l.map((x, i) => songCard(l, i, 'YouTube')).join('')); }).catch(() => fillRow('sr-y', ''));
    return Promise.all([p1, p2]).then(() => { if (g === sGen) shownQ = q + '|true'; });
  }
  box.innerHTML = rowShell('sr-c', 'Channels') + rowShell('sr-v', 'Videos') + rowShell('sr-p', 'Playlists');
  return api('/api/v1/search?q=' + encodeURIComponent(q) + '&type=all', { auth: false }).then((r) => { if (g !== sGen) return; r = r || []; const v = r.filter((x) => x.type === 'video' && !isShort(x)), c = r.filter((x) => x.type === 'channel'), p = r.filter((x) => x.type === 'playlist');
    shownQ = q + '|false'; fillRow('sr-v', v.map((x) => vcard(x, v)).join('')); fillRow('sr-c', c.map(chcard).join(''));
    fillRow('sr-p', p.map((x) => { const k = keep({ kind: 'ypl', id: x.playlistId, title: x.title, sub: x.videoCount + ' videos', img: '' }); return `<button class="card" data-f data-k="${k}"><div class="th">${x.playlistThumbnail ? `<img alt="" src="${esc(ggpht(x.playlistThumbnail))}">` : ''}<span class="lbl">${esc(x.title)}</span></div><div class="cs">${esc(x.author || '')} · ${x.videoCount} videos</div></button>`; }).join('')); }).catch(() => { fillRow('sr-v', ''); fillRow('sr-c', ''); fillRow('sr-p', ''); });
}

/* ----- settings: everything the web app lets you choose ----- */
const SETTINGS = () => [
  ['Performance', [
    ['Smoothness', 'perf', [['lite', 'Fast (for TV boxes)'], ['full', 'Full effects']], IS_APP ? 'lite' : 'full'],
  ]],
  ['Video', [
    ['Maximum quality', 'maxh', [[480, '480p'], [720, '720p'], [1080, '1080p'], [1440, '1440p'], [2160, '4K']], 1080],
    ['Default speed', 'speed', [[0.75, '0.75×'], [1, 'Normal'], [1.25, '1.25×'], [1.5, '1.5×'], [2, '2×']], 1],
    ['Autoplay next video', 'autoplay', [[true, 'On'], [false, 'Off']], true],
    ['Resume where you left off', 'resume', [[true, 'On'], [false, 'Off']], true],
    ['Captions', 'cc', [[false, 'Off'], [true, 'On']], false],
    ['Caption language', 'ccLang', [['en', 'English'], ['hi', 'Hindi'], ['auto', 'Video’s own']], 'en'],
    ['Audio track', 'audio', [['original', 'Original'], ['en', 'English'], ['hi', 'Hindi']], 'original'],
    ['Skip sponsors (SponsorBlock)', 'sb', [[true, 'On'], [false, 'Off']], true],
    ['Keep music out of video recommendations', 'nomusic', [[true, 'Yes'], [false, 'No']], true],
  ]],
  ['Music', [
    ['Streaming quality', 'mq', [['raw', 'Lossless'], ['320', '320 kbps'], ['192', '192 kbps'], ['128', '128 kbps']], 'raw'],
    ['Autoplay radio when the queue ends', 'radio', [[true, 'On'], [false, 'Off']], true],
    ['Show lyrics automatically', 'lyrAuto', [[false, 'Off'], [true, 'On']], false],
    ['YouTube results in music open as', 'mvMode', [['song', 'Song'], ['video', 'Video']], 'song'],
  ]],
  ['Look & start', [
    ['Background glow', 'glow', [['strong', 'Strong'], ['soft', 'Soft'], ['off', 'Off (fastest)']], 'soft'],
    ['Open the app in', 'startIn', [['home', 'Video'], ['music', 'Music']], 'home'],
    ['Video accent', '@accent', Object.keys(ACCENTS).map((k) => [k, k]), 'green'],
    ['Music accent', '@accentMusic', Object.keys(ACCENTS).map((k) => [k, k]), 'pink'],
  ]],
];
views.settings = async () => {
  const val = (key, d) => (key.startsWith('@') ? LS.get(key.slice(1), d) : S(key, d));
  const row = ([label, key, opts, d]) => `<div class="set-row"><div class="set-l">${esc(label)}</div><div class="btns">${opts.map(([v, n]) => `<button class="btn sm${String(val(key, d)) === String(v) ? ' pri' : ''}" data-f data-set="${esc(key)}" data-v="${esc(JSON.stringify(v))}">${key.startsWith('@') ? `<i class="dot" style="background:${ACCENTS[v]}"></i>` : ''}${esc(n)}</button>`).join('')}</div></div>`;
  return `<div class="rows full"><div class="rows-in"><div class="page-h"><h1>Settings</h1><p>${esc(me ? me.name : '')}${authed() ? ' · signed in' : ' · not signed in'} · adi@tv ${IS_APP ? 'app' : 'in the browser'}</p></div>
    ${SETTINGS().map(([h, rows]) => `<section class="setsec"><h2>${h}</h2><div class="setlist">${rows.map(row).join('')}</div></section>`).join('')}
    <section class="setsec"><h2>Profile</h2><div class="setlist"><div class="set-row"><div class="set-l">${esc(me ? me.name : '')}</div><div class="btns"><button class="btn sm" data-f data-go="#/profiles">Switch profile</button><button class="btn sm" data-f data-act="manageme">Edit profile & PIN</button><button class="btn sm${authed() ? '' : ' pri'}" data-f data-act="signin">${authed() ? 'Sign in again' : 'Sign in'}</button></div></div>
      <div class="set-row"><div class="set-l">Forget resume points on this TV</div><div class="btns"><button class="btn sm" data-f data-act="clearpos">Clear</button></div></div>
      <div class="set-row"><div class="set-l">Remote</div><div class="btns"><span class="hint">OK select · hold OK for options · Back goes back · ☰ (top left) opens the menu</span></div></div></div></section></div></div>`;
};

/* ---------- router ---------- */
let backNav = false;
async function castRoute(q) {
  if (!me) { const last = profiles.find((x) => x.id === LS.get('tvProfile', null)); const p = last && !last.pin ? last : profiles.find((x) => x.guest); me = p; SCOPE = p.owner ? '' : p.id; try { sessionStorage.setItem('adiyt.tvSession', p.id); } catch {} }
  const kind = q.get('kind') || 'video', id = q.get('id') || '', t = +q.get('t') || 0;
  if (kind === 'album' && id) {   // a whole album from the home screen: open it and play from the top
    const al = await nd('getAlbum', { id }).then((j) => j.album).catch(() => null);
    history.replaceState(null, '', location.pathname + '#/album?id=' + encodeURIComponent(id)); await route();
    if (al && (al.song || []).length) return playSongs(al.song.map(song), 0, al.name, 0); return toast('couldn’t load that album');
  }
  history.replaceState(null, '', location.pathname + (kind === 'song' ? '#/music' : '#/home')); await route();
  if (!id) return;
  if (kind === 'song' && id.startsWith('nd:')) { const x = await nd('getSong', { id: id.slice(3) }).then((j) => j.song).catch(() => null); if (x) return playSongs([song(x)], 0, 'from your phone', t); return toast('couldn’t find that song'); }
  const v = await api('/api/v1/videos/' + encodeURIComponent(id), { auth: false }).catch(() => null); if (!v) return toast('couldn’t load that video');
  if (kind === 'song') return playSongs([ytSong(v)], 0, 'from your phone', t);
  playVideo(v, [], { start: t });
}
let routed = false;
const castDone = () => { try { return JSON.parse(localStorage.getItem('adiyt.castDone') || '[]'); } catch { return []; } };
async function route() {
  const boot = !routed; routed = true;
  if (location.hash.startsWith('#/cast?')) {
    const q = location.hash.split('?')[1];
    // Android hands the app its old "play this" link again when it is reopened: play each link only once
    if (!(boot && castDone().includes(q))) { try { localStorage.setItem('adiyt.castDone', JSON.stringify([q, ...castDone().filter((x) => x !== q)].slice(0, 12))); } catch {} return castRoute(new URLSearchParams(q)); }
    history.replaceState(null, '', location.pathname + '#/home');
  }
  const [name0, qs] = (location.hash.slice(2) || '').split('?'); const name = views[name0] ? name0 : 'home';
  if (!me && name !== 'profiles') { location.replace('#/profiles'); return; }
  const prof = name === 'profiles'; rail.hidden = prof; topbar.hidden = prof;
  if (!prof && name !== 'settings') setMode(MUSIC_VIEWS.includes(name) ? 'music' : 'video'); else renderTop();
  if (!prof) renderRail();
  page.innerHTML = ''; page.classList.remove('sres', 'atwelcome'); page._restore = backNav ? focusMem.get(location.hash) || null : null; backNav = false; lastPageFocus = null;
  const html = await views[name](new URLSearchParams(qs || '')); page.innerHTML = html;
  if (!$('.modal')) focusFirst(page);
}
addEventListener('hashchange', route);
function go(h) { if (location.hash === h) route(); else location.hash = h; }

/* ---------- selecting things ---------- */
function choose(el) {
  if (el.dataset.go) return go(el.dataset.go);
  if (el.dataset.kb !== undefined) return kbPress(el.dataset.kb);
  if (el.dataset.sug) { setQ(el.dataset.sug.replace(/&#39;/g, "'").replace(/&amp;/g, '&')); return kbPress('go'); }
  if (el.dataset.set) { const key = el.dataset.set, v = JSON.parse(el.dataset.v); if (key.startsWith('@')) LS.set(key.slice(1), v); else SS(key, v); if (key === 'perf') applyGlow(); if (key === 'glow') { applyGlow(); if (v === 'off') document.documentElement.style.setProperty('--g', '#000'); } setMode(mode); $$(`[data-set="${CSS.escape(key)}"]`).forEach((b) => b.classList.toggle('pri', b === el)); return; }
  const act = el.dataset.act, o = el.dataset.k && ITEMS.get(el.dataset.k);
  if (act === 'menu') return openRail();
  if (act === 'contlast') { const id = el.dataset.v; return api(`/api/v1/videos/${id}?fields=videoId,title,author,authorId,lengthSeconds`, { auth: false }).then((v) => playVideo(v, [])).catch(() => toast('couldn’t open it')); }
  if (act === 'shuflib') return startMix({ title: 'your library' });
  if (act === 'likedmix') return startMix({ liked: true, title: 'Liked songs' });
  if (act === 'contsong') { const l = jumpBack(); return playSongs(l, 0, 'Jump back in'); }
  if (act === 'arfind') { const a = page._ar; return textModal('Search ' + a.name, '', (qq) => { closeModal(true); const n = (x) => String(x || '').toLowerCase(); const hit = a.all.filter((x) => n(x.title).includes(n(qq)) || n(x.album).includes(n(qq))); const box = $('#a-find'); if (!box) return; box.innerHTML = hit.length ? `<section class="row" id="a-fr" data-row><h2>“${esc(qq)}” <small>${hit.length} found</small></h2><div class="strip"><div class="strip-in">${hit.map((x, i) => songCard(hit, i, a.name)).join('')}</div></div></section>` : `<div class="empty">Nothing by ${esc(a.name)} matches “${esc(qq)}”.</div>`; const f = focusables(box)[0]; if (f) focusEl(f); }); }
  if (act === 'manage') { page._edit = !page._edit; return route(); }
  if (act === 'tvch') return tvChannels();
  if (act === 'manageme') return me && manageProfile(me);
  if (act === 'signin') { if (!me || me.guest) return addProfile(); const p = me; return accountSignIn(p, (j) => { Object.assign(p, { token: j.token, user: j.user, owner: !!j.owner }); SCOPE = p.owner ? '' : p.id; saveProfiles(); apiMem.clear(); route(); }); }
  if (act === 'clearpos') { posAll().forEach(([id]) => LS.del('pos.' + id)); return toast('resume points forgotten'); }
  if (act === 'chplay') { const c = page._ch; if (c && c.list.length) return playVideo(c.list[0], c.list); return; }
  if (act === 'chsub') { const c = page._ch; api('/api/v1/auth/subscriptions/' + c.id, { method: c.subbed ? 'DELETE' : 'POST' }).then(() => { c.subbed = !c.subbed; el.textContent = c.subbed ? 'Subscribed ✓' : 'Subscribe'; toast(c.subbed ? 'subscribed' : 'unsubscribed'); }).catch(() => toast('couldn’t change that')); return; }
  if (act === 'dplay' && o) return playSongs(o.list, 0, o.title);
  if (act === 'dshuf' && o) return playSongs(o.list.slice().sort(() => Math.random() - 0.5), 0, o.title);
  if (act === 'dradio' && o) { const s = o.list[0]; if (s) { playSongs([s], 0, o.title + ' radio'); mpRadio(true); } return; }
  if (!o) return;
  { const box = el.closest('[id]') && page.contains(el.closest('[id]')) ? el.closest('[id]') : page; focusMem.set(location.hash, { row: box === page ? '' : box.id, i: focusables(box).indexOf(el) }); }
  if (o.kind === 'profile') return page._edit ? manageProfile(o.p) : pickProfile(o.p);
  if (o.kind === 'addprofile') return addProfile();
  if (o.kind === 'video') return playVideo(o.v, o.list);
  if (o.kind === 'channel') return go('#/channel?id=' + o.c.authorId);
  if (o.kind === 'song') { const s = o.list[o.i]; if (s.yt && S('mvMode', 'song') === 'video') return playVideo({ videoId: s.yt, title: s.title, author: s.artist }, []); return playSongs(o.list, o.i, o.from || ''); }
  if (o.kind === 'album') return go('#/album?id=' + o.id);
  if (o.kind === 'artist') return go('#/artist?id=' + o.id);
  if (o.kind === 'playlist') return go('#/ndpl?id=' + o.id);
  if (o.kind === 'ypl') return go('#/ypl?id=' + o.id);
  if (o.kind === 'topic') return go('#/topic?q=' + encodeURIComponent(o.q));
  if (o.kind === 'mix') return startMix(o);
}
/* hold OK on anything: what you can do with it — play, queue, go to its channel / album / artist, switch song ↔ video */
async function cardOptions(el) {
  const o = el.dataset.k && ITEMS.get(el.dataset.k); if (!o) return;
  const it = [];
  if (o.kind === 'video') { const v = o.v;
    it.push({ label: 'Play', act: () => { closeModal(true); playVideo(v, o.list); } }, { label: 'Play from the start', act: () => { closeModal(true); playVideo(v, o.list, { start: 0 }); } }, { label: 'Play as a song', act: () => { closeModal(true); playSongs([ytSong(v)], 0, 'YouTube'); } });
    if (v.authorId) it.push({ label: 'Go to channel · ' + (v.author || ''), act: () => { closeModal(true); go('#/channel?id=' + v.authorId); } });
    if (posOf(v.videoId)) it.push({ label: 'Remove from Continue watching', act: () => { LS.del('pos.' + v.videoId); closeModal(true); el.remove(); } });
  } else if (o.kind === 'song') { const s = o.list[o.i];
    if (s.id && (!s.albumId || !s.artistId)) { const x = await nd('getSong', { id: s.id }).then((j) => j.song).catch(() => null); if (x) Object.assign(s, { albumId: x.albumId, album: x.album, artistId: x.artistId, starred: !!x.starred }); }
    it.push({ label: 'Play', act: () => { closeModal(true); playSongs(o.list, o.i, o.from); } }, { label: 'Play next', act: () => { closeModal(); queueSong(s, true); } }, { label: 'Add to queue', act: () => { closeModal(); queueSong(s, false); } }, { label: 'Start radio', act: () => { closeModal(true); playSongs([s], 0, s.title + ' radio'); mpRadio(true); } });
    if (s.albumId) it.push({ label: 'Go to album' + (s.album ? ' · ' + s.album : ''), act: () => { closeModal(true); go('#/album?id=' + s.albumId); } });
    it.push({ label: 'Go to artist · ' + (s.artist || '').split(/,|&/)[0], act: () => { closeModal(true); goArtist(s); } });
    if (s.yt && s.authorId) it.push({ label: 'Go to channel', act: () => { closeModal(true); go('#/channel?id=' + s.authorId); } });
    it.push({ label: 'Watch the video', act: async () => { closeModal(true); const v = s.yt ? { videoId: s.yt, title: s.title, author: s.artist } : await findYouTube(s); if (v) playVideo(v, [], { song: s }); else toast('no video found'); } });
    if (s.id) it.push({ label: s.starred ? 'Remove from Liked songs' : 'Add to Liked songs', act: () => { s.starred = !s.starred; likeToggle(s); closeModal(); toast(s.starred ? '♥ liked' : 'unliked'); } });
  } else if (o.kind === 'album') {
    const play = (sh) => async () => { closeModal(true); const l = await nd('getAlbum', { id: o.id }).then((j) => (j.album.song || []).map(song)).catch(() => []); if (l.length) playSongs(sh ? l.sort(() => Math.random() - 0.5) : l, 0, o.title); };
    it.push({ label: 'Play', act: play(false) }, { label: 'Shuffle', act: play(true) }, { label: 'Go to album', act: () => { closeModal(true); go('#/album?id=' + o.id); } });
    if (o.artistId) it.push({ label: 'Go to artist', act: () => { closeModal(true); go('#/artist?id=' + o.artistId); } });
  } else if (o.kind === 'channel') it.push({ label: 'Open channel', act: () => { closeModal(true); go('#/channel?id=' + o.c.authorId); } });
  else return choose(el);
  sheet(o.title || (o.v && o.v.title) || (o.c && o.c.author) || 'Options', it);
}
async function goArtist(s) {
  if (s.artistId) return go('#/artist?id=' + s.artistId);
  const name = (s.artist || '').split(/,|&| x | feat/i)[0].trim(); const a = await nd('search3', { query: name, artistCount: 3, songCount: 0, albumCount: 0 }).then((j) => ((j.searchResult3 || {}).artist || [])).catch(() => []);
  const hit = a.find((x) => x.name.toLowerCase() === name.toLowerCase()) || a[0]; if (hit) return go('#/artist?id=' + hit.id);
  msq = name; go('#/msearch');
}
function queueSong(s, next) { if (!MP.q.length) return playSongs([s], 0, 'queue'); if (next) MP.q.splice(MP.i + 1, 0, s); else MP.q.push(s); const st = mEl('.mp-q .strip-in'); if (st) st.innerHTML = qHtml(); toast(next ? 'plays next' : 'added to the queue'); }

/* ---------- modals (PIN, keyboard, option sheets) ---------- */
let modalBack = null;
function modal(html, cls = '') { const prev = $('.modal') ? modalBack : document.activeElement; closeModal(true); modalBack = prev; const m = document.createElement('div'); m.className = 'modal ' + cls; m.innerHTML = `<div class="modal-c">${html}</div>`; stage.appendChild(m); focusFirst(m); return m; }
function closeModal(silent) { const m = $('.modal'); if (!m) return; m.remove(); const b = modalBack; modalBack = null; if (silent === true && !b) return; if (b && b.isConnected && visible(b)) focusEl(b); else if (silent !== true) focusFirst(); }
function pinModal(title, done) {
  let v = ''; const m = modal(`<h2>${esc(title)}</h2><div class="pin">${'<i></i>'.repeat(4)}</div><div class="npad">${[1, 2, 3, 4, 5, 6, 7, 8, 9, '⌫', 0, '✓'].map((n) => `<button data-f data-pin="${n}">${n}</button>`).join('')}</div>`);
  m._pin = (n) => { if (n === '⌫') v = v.slice(0, -1); else if (n === '✓') { if (v.length === 4) done(v); return; } else if (v.length < 4) v += n; $$('.pin i', m).forEach((i, k) => i.classList.toggle('on', k < v.length)); if (v.length === 4) setTimeout(() => done(v), 120); };
}
function textModal(title, value, done, o = {}) {
  let v = value || '', up = false, show = !o.secret;
  const keys = o.full ? `<div class="kb kb-x">${'.-_@!#$%&*?'.split('').map((c) => `<button data-f data-tk="${c}">${c}</button>`).join('')}<button class="w2" data-f data-tk="⇧">⇧ ABC</button>${o.secret ? '<button class="w2" data-f data-tk="eye">show</button>' : ''}</div>` : '';
  const m = modal(`<h2>${esc(title)}</h2>${o.hint ? `<p class="hint" style="font-size:22px;margin:-6px 0 14px">${esc(o.hint)}</p>` : ''}<div class="qbox"><span class="tm"></span><span class="cur"></span></div>${kbHtml('tk', o.go || 'done')}${keys}`);
  const paint = () => { $('.tm', m).textContent = show ? v : '•'.repeat(v.length); $$('.kb:not(.kb-x) button[data-tk]', m).forEach((b) => { const c = b.dataset.tk; if (c.length === 1 && /[a-z]/.test(c)) b.textContent = up ? c.toUpperCase() : c; }); };
  m._tk = (c) => { if (c === 'go') { if (o.secret ? v : v.trim()) done(o.secret ? v : v.trim()); return; } if (c === '⇧') { up = !up; return paint(); } if (c === 'eye') { show = !show; return paint(); }
    v = c === '⌫' ? v.slice(0, -1) : c === 'clear' ? '' : v + (up && /[a-z]/.test(c) ? c.toUpperCase() : c); paint(); };
  m._type = (ch) => { v += ch; paint(); }; paint(); return m;
}
/* option sheet on the right: [{label, value, act}] or {label, value, sub: () => items} */
function sheet(title, items, onBack) {
  const keepBack = $('.modal') ? modalBack : document.activeElement;
  const m = modal(`<div class="sh-h">${esc(title)}</div><div class="sh-list">${items.map((it, i) => `<button data-f data-sh="${i}" class="${it.on ? 'on' : ''}"><span>${esc(it.label)}</span>${it.value != null ? `<em>${esc(it.value)}</em>` : it.on ? '<em>✓</em>' : ''}${it.sub ? '<b>›</b>' : ''}</button>`).join('')}</div>`, 'side');
  modalBack = keepBack;
  m._sh = (i) => { const it = items[i]; if (!it) return; if (it.sub) return sheet(it.label, it.sub(), () => sheet(title, items, onBack)); it.act && it.act(); };
  m._back = onBack || null; const on = $('.sh-list button.on', m); if (on) focusEl(on);
}
stage.addEventListener('click', (e) => { if (e.isTrusted && Date.now() - lastOk < 450) return; const m = e.target.closest('.modal'); if (!m) return; const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.pin !== undefined && m._pin) return m._pin(isNaN(+b.dataset.pin) ? b.dataset.pin : String(b.dataset.pin));
  if (b.dataset.tk !== undefined && m._tk) return m._tk(b.dataset.tk);
  if (b.dataset.sh !== undefined && m._sh) return m._sh(+b.dataset.sh);
  if (b.dataset.pa && m._pa) return m._pa(b.dataset.pa);
  if (b.dataset.pm && m._pm) return m._pm(b.dataset.pm, b); }, true);

/* ---------- profiles ---------- */
function useProfile(p) { me = p; SCOPE = p.owner ? '' : p.id; LS.set('tvProfile', p.id); try { sessionStorage.setItem('adiyt.tvSession', p.id); } catch {} apiMem.clear(); page._edit = false; go(S('startIn', 'home') === 'music' ? '#/music' : '#/home'); }
function pickProfile(p) { if (p.pin) return pinModal('Enter PIN for ' + p.name, (pin) => { if (pin === p.pin) { closeModal(true); useProfile(p); } else toast('wrong PIN'); }); useProfile(p); }
async function loginFor(user, password) {
  const r = await fetch('/store/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ user, password }) }).catch(() => null);
  const j = r ? await r.json().catch(() => ({})) : {}; if (!r || !r.ok || !j.token) throw new Error(j.error || 'the server didn’t answer'); return j;
}
function accountSignIn(p, after) {
  textModal('Your adi@yt username', p.user || '', (user) => textModal('Password for ' + user, '', async (pw) => {
    modal(`<h2>Signing in…</h2><div class="loading" style="position:relative;margin:20px auto 0;left:auto;top:auto"></div>`);
    try { const j = await loginFor(user, pw); closeModal(true); after(j); }
    catch (e) { closeModal(true); modal(`<h2>Couldn’t sign in</h2><p style="font-size:22px;color:var(--sub);max-width:680px;text-align:center">${esc(e.message)}</p><div class="btns"><button class="btn pri" data-f data-pa="again">Try again</button><button class="btn" data-f data-pa="close">Cancel</button></div>`)._pa = (a) => { closeModal(true); if (a === 'again') accountSignIn(p, after); else route(); }; }
  }, { full: true, secret: true, go: 'sign in' }), { full: true, go: 'next', hint: 'the same account you use on adi@yt' });
}
function addProfile() {
  accountSignIn({}, (j) => {
    let p = profiles.find((x) => !x.guest && (x.user === j.user || (j.owner && x.owner)));
    if (!p) { p = { id: 'p' + Date.now(), name: j.name || j.user, emoji: j.owner ? webEmoji() : EMOJIS[(profiles.length * 5) % EMOJIS.length], color: PCOL[profiles.length % PCOL.length], pin: '' }; profiles.splice(profiles.findIndex((x) => x.guest), 0, p); }
    Object.assign(p, { token: j.token, user: j.user, owner: !!j.owner }); saveProfiles(); apiMem.clear(); toast(`signed in as ${j.user}`); route();
  });
}
function addProfileOld() {
  textModal('Name for the new profile', '', async (name) => {
    const p = { id: 'p' + Date.now(), name: name.replace(/^./, (c) => c.toUpperCase()), emoji: EMOJIS[(profiles.length * 5) % EMOJIS.length], color: PCOL[profiles.length % PCOL.length], token: '', pin: '' };
    modal(`<h2>Setting up ${esc(p.name)}…</h2><div class="loading" style="position:relative;margin:20px auto 0;left:auto;top:auto"></div><p style="font-size:22px;color:var(--sub)">creating their own account on your server</p>`);
    try { const j = await accountFor(p); profiles.push(p); saveProfiles(); closeModal(true); toast(j.created ? `${p.name} is ready — a fresh feed of their own` : `welcome back, ${p.name}`); route(); }
    catch (e) { closeModal(true); modal(`<h2>Couldn’t create ${esc(p.name)}</h2><p style="font-size:22px;color:var(--sub);max-width:680px;text-align:center">${esc(e.message)}</p><div class="btns"><button class="btn pri" data-f data-pa="again">Try another name</button><button class="btn" data-f data-pa="close">Cancel</button></div>`)._pa = (a) => { closeModal(true); if (a === 'again') addProfile(); else route(); }; }
  });
}
function manageProfile(p) {
  const m = modal(`<h2>${esc(p.name)}</h2><div class="emos">${EMOJIS.map((x) => `<button data-f data-pm="emoji" data-e="${x}" class="${p.emoji === x ? 'on' : ''}">${x}</button>`).join('')}</div><div class="swatches">${PCOL.map((c) => `<button data-f data-pm="color" data-c="${c}" class="${p.color === c ? 'on' : ''}" style="background:${c}"></button>`).join('')}</div>
    <div class="btns"><button class="btn" data-f data-pm="rename">Rename</button><button class="btn" data-f data-pm="pin">${p.pin ? 'Remove PIN' : 'Set a PIN'}</button>${p.guest ? '<span class="hint" style="align-self:center">public feeds only · nothing personal</span>' : `<button class="btn" data-f data-pm="signin">${p.token ? 'Switch account' : 'Sign in'}</button>${p.token ? '<button class="btn" data-f data-pm="signout">Sign out</button>' : ''}${p.user ? `<span class="hint" style="align-self:center">account: ${esc(p.user)}</span>` : ''}<button class="btn" data-f data-pm="del">Delete</button>`}<button class="btn pri" data-f data-pm="close">Done</button></div>`);
  m._pm = (a, el) => {
    if (a === 'emoji') { p.emoji = el.dataset.e; saveProfiles(); $$('.emos button', m).forEach((b) => b.classList.toggle('on', b === el)); return; }
    if (a === 'color') { p.color = el.dataset.c; saveProfiles(); $$('.swatches button', m).forEach((b) => b.classList.toggle('on', b === el)); return; }
    if (a === 'rename') return textModal('Rename', p.name, (n) => { p.name = n; saveProfiles(); closeModal(true); route(); });
    if (a === 'pin') { if (p.pin) { p.pin = ''; saveProfiles(); closeModal(true); return route(); } return pinModal('Choose a 4-digit PIN', (v) => { p.pin = v; saveProfiles(); closeModal(true); toast('PIN set'); route(); }); }
    if (a === 'signin') { closeModal(true); return accountSignIn(p, (j) => { Object.assign(p, { token: j.token, user: j.user, owner: !!j.owner }); saveProfiles(); apiMem.clear(); toast('signed in as ' + j.user); route(); }); }
    if (a === 'signout') { p.token = ''; p.owner = false; saveProfiles(); closeModal(true); toast('signed out'); return route(); }
    if (a === 'del') { if (p.guest) return toast('the guest profile always stays'); if (profiles.length < 2) return toast('keep at least one profile'); profiles = profiles.filter((x) => x !== p); saveProfiles(); closeModal(true); return route(); }
    closeModal(true); route();
  };
}

/* =================== video player =================== */
const VP = { cq: [], root: $('#player'), sp: null, v: null, list: [], recs: [], hideT: null, mode: 'hidden', saveT: 0, cdT: null, cues: [], caps: [], ccOn: false, segs: [], song: null };
VP.root.innerHTML = `<video playsinline></video><div class="cc" hidden></div><div class="loading" hidden></div><div class="seekhint mono"></div>
  <div class="pov"><div class="pov-top"><div class="pov-t"></div><div class="pov-c"><img alt=""><span></span></div></div>
    <div class="pov-bot"><div class="sbthumb" hidden><div></div><span class="mono"></span></div><div class="pbar"><s></s><i></i><b></b></div><div class="ptime mono"><span class="tc">0:00</span><span class="pchap"></span><span class="td">0:00</span></div>
      <div class="pctl"><button data-f data-pc="back">${IC.back10}</button><button class="big" data-f data-pc="play">${IC.pause}</button><button data-f data-pc="fwd">${IC.fwd10}</button><button data-f data-pc="next">${IC.next}</button>
        <button class="pill" data-f data-pc="song">${IC.music}<span>Song mode</span></button><button class="pill ico" data-f data-pc="cc" aria-label="Captions">${IC.cc}</button><button class="pill ico" data-f data-pc="gear" aria-label="Settings">${IC.gear}</button><button class="pill" data-f data-pc="chan">${IC.user}<span>Channel</span></button><button class="pill" data-f data-pc="upnext">${IC.queue}<span>Up next</span></button></div></div></div>
  <div class="upnext"><div class="rows-in"></div></div><div class="cdown" hidden></div>`;
VP.video = $('video', VP.root);
const vEl = (s) => $(s, VP.root);
function vpShow(m) {
  VP.mode = m; vEl('.pov').classList.toggle('on', m === 'controls' || m === 'upnext'); VP.root.classList.toggle('un', m === 'upnext'); vEl('.upnext').classList.toggle('on', m === 'upnext');
  clearTimeout(VP.hideT); if (m === 'controls' && !VP.video.paused) VP.hideT = setTimeout(() => !$('.modal') && vpShow('hidden'), 5500);
  if (m === 'controls') focusEl(vEl('[data-pc="play"]')); else if (m === 'upnext') { vEl('.upnext .rows-in').style.transform = ''; focusEl(vEl('.upnext [data-f]') || vEl('[data-pc="play"]')); } else if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
}
async function playVideo(v, list, opt = {}) {
  VP.chaps = []; VP.sb = null; VP.chapNow = null;
  VP.chan = opt.chan || null; chanBug();
  VP.cq = VP.cq.filter((x) => x.videoId !== v.videoId);
  if (MP.q.length && !MP.audio.paused) MP.audio.pause(); MP.root.hidden = true; miniUpdate();
  VP.v = v; VP.list = list || []; VP.song = opt.song || null; VP.root.hidden = false; vEl('.cdown').hidden = true; clearInterval(VP.cdT); VP.cues = []; VP.caps = []; VP.segs = []; VP.ccOn = false; vEl('.cc').hidden = true;
  vEl('.pov-t').textContent = v.title || ''; vEl('.pov-c span').textContent = v.author || ''; vEl('.pov-c img').removeAttribute('src'); vEl('.pbar s').innerHTML = ''; vEl('[data-pc="cc"]').classList.remove('on');
  vEl('[data-pc="song"] span').textContent = VP.song ? 'Back to song' : 'Song mode';
  vEl('.loading').hidden = false; vpShow('controls'); glow(thumb(v.videoId), 1);
  const p = posOf(v.videoId), start = opt.start != null ? opt.start : S('resume', true) && p && p.len && p.t > 10 && p.t < p.len - 20 ? p.t : 0;
  try {
    if (!VP.sp) { shaka.polyfill.installAll(); VP.sp = new shaka.Player(); await VP.sp.attach(VP.video);
      // what goes wrong while playing reaches the server log (adiyt-data/tvlog.txt)
      VP.sp.addEventListener('error', (e) => tvlog('shaka', (e.detail && e.detail.code) + ' ' + JSON.stringify((e.detail && e.detail.data) || []).slice(0, 300)));
      VP.sp.addEventListener('buffering', (e) => { if (!e.buffering) return; const st = VP.sp.getStats(), vt = VP.sp.getVariantTracks().find((t) => t.active);
        tvlog('buffering', `t=${Math.round(VP.video.currentTime)} est=${Math.round(st.estimatedBandwidth / 1e3)}kbps track=${vt ? vt.height + 'p ' + vt.videoCodec + ' ' + Math.round(vt.bandwidth / 1e3) + 'kbps' : '?'} buffered=${JSON.stringify([...Array(VP.video.buffered.length)].map((_, i) => [Math.round(VP.video.buffered.start(i)), Math.round(VP.video.buffered.end(i))]))}`); });
    }
    VP.sp.configure({ abr: { enabled: true, defaultBandwidthEstimate: 6e6, switchInterval: 4, bandwidthDowngradeTarget: 0.9, bandwidthUpgradeTarget: 0.7, restrictions: { maxHeight: S('maxh', 1080) } }, streaming: { bufferingGoal: 60, rebufferingGoal: 4, bufferBehind: 20, retryParameters: { maxAttempts: 4, baseDelay: 400, timeout: 20000 } }, preferredVideoCodecs: S('codec', 'vp9') === 'avc1' ? ['avc1', 'vp9'] : ['vp9', 'avc1'] });
    await VP.sp.load('/companion/api/manifest/dash/id/' + v.videoId + '?local=true', start || null);
    vpPickAudio(S('audio', 'original'));
  } catch { if (VP.v !== v || VP.root.hidden) return; try { await VP.sp.unload(); } catch {} if (VP.v !== v || VP.root.hidden) return; VP.video.src = '/latest_version?id=' + v.videoId + '&itag=18&local=true'; if (start) VP.video.addEventListener('loadedmetadata', () => { VP.video.currentTime = start; }, { once: true }); }
  if (VP.v !== v || VP.root.hidden) return; // closed (or another video started) while loading
  VP.video.playbackRate = S('speed', 1); VP.video.play().catch(() => {}); vEl('.loading').hidden = true;
  if (authed()) api('/api/v1/auth/history/' + v.videoId, { method: 'POST' }).catch(() => {});
  if (S('sb', true)) sponsor(v.videoId).then((s) => { if (VP.v !== v) return; VP.segs = s; drawSegs(); });
  api('/api/v1/videos/' + v.videoId, { auth: false }).then((d) => {
    if (VP.v !== v || !d) return; Object.assign(v, { author: d.author, authorId: d.authorId, title: d.title, lengthSeconds: d.lengthSeconds });
    vEl('.pov-t').textContent = d.title; vEl('.pov-c span').textContent = d.author + (d.subCountText ? ' · ' + d.subCountText + ' subscribers' : ''); const av = avatarOf(d.authorThumbnails, 80); if (av) vEl('.pov-c img').src = av;
    VP.caps = d.captions || []; if (S('cc', false) && VP.caps.length) vpCC(S('ccLang', 'en'));
    VP.chaps = tvChapters(d.description || ''); VP.sb = tvStoryboard(d); drawSegs();
    const idx = VP.list.findIndex((x) => x.videoId === v.videoId), fromList = idx >= 0 ? VP.list.slice(idx + 1, idx + 8) : [];
    const recs = (d.recommendedVideos || []).filter((r) => !isShort(r) && !fromList.some((f) => f.videoId === r.videoId));
    VP.recs = [...fromList, ...recs].slice(0, 20);
    const sec = (id, t, l) => (l.length ? `<section class="row" id="${id}" data-row><h2>${esc(t)}</h2><div class="strip"><div class="strip-in">${l.map((r) => vcard(r, l)).join('')}</div></div></section>` : '');
    const music = recs.filter(looksMusic), other = recs.filter((r) => !looksMusic(r));
    vEl('.upnext .rows-in').innerHTML = sec('u-next', fromList.length ? 'Next in this list' : 'Up next', fromList.length ? fromList : other.slice(0, 8)) + sec('u-ch', 'More from ' + d.author, []) + sec('u-rec', 'Recommended', (fromList.length ? other : other.slice(8)).slice(0, 20)) + sec('u-mus', 'Music', music);
    api('/api/v1/channels/' + d.authorId + '/videos', { auth: false }).then((r) => { if (VP.v !== v) return; const l = (r.videos || r || []).filter((x) => !isShort(x) && x.videoId !== v.videoId).slice(0, 16); if (!l.length) return; const html = sec('u-ch', 'More from ' + d.author, l); const box = vEl('.upnext .rows-in'), first = $('#u-next', box); if (first) first.insertAdjacentHTML('afterend', html); else box.insertAdjacentHTML('afterbegin', html); }).catch(() => {});
  }).catch(() => {});
}
function vpPickAudio(pref) {
  if (!VP.sp) return; const tr = VP.sp.getVariantTracks(), langs = [...new Set(tr.map((t) => t.language))]; if (langs.length < 2) return;
  if (pref === 'original') { const m = tr.find((t) => (t.audioRoles || []).includes('main')); if (m) VP.sp.selectAudioLanguage(m.language, 'main'); }
  else { const m = langs.find((l) => l.startsWith(pref)); if (m) VP.sp.selectAudioLanguage(m); }
}
async function sponsor(id) {
  // looked up by video id: crypto.subtle (for the hashed lookup) is missing when the app runs over plain http
  try { const r = await fetch(`https://sponsor.ajay.app/api/skipSegments?videoID=${encodeURIComponent(id)}&categories=${encodeURIComponent(JSON.stringify(['sponsor', 'selfpromo', 'interaction', 'intro', 'outro', 'music_offtopic']))}`); if (!r.ok) return [];
    const x = await r.json(); return (Array.isArray(x) ? x : []).filter((s) => s.actionType === 'skip').map((s) => ({ a: s.segment[0], b: s.segment[1], c: s.category })); } catch (e) { tvlog('sponsor', String(e).slice(0, 120)); return []; }
}
function drawSegs() { const d = VP.video.duration || (VP.v && VP.v.lengthSeconds) || 0; if (!d) return; vEl('.pbar s').innerHTML = VP.segs.map((s) => `<u style="left:${(s.a / d) * 100}%;width:${((s.b - s.a) / d) * 100}%"></u>`).join('') + (VP.chaps || []).slice(1).map((c) => `<em style="left:${(c.t / d) * 100}%"></em>`).join(''); }
function parseVTT(txt) {
  const out = [], ts = (s) => { const p = s.trim().split(':'); return p.length === 3 ? +p[0] * 3600 + +p[1] * 60 + parseFloat(p[2]) : +p[0] * 60 + parseFloat(p[1]); };
  for (const b of txt.replace(/\r/g, '').split('\n\n')) { const lines = b.split('\n'), i = lines.findIndex((l) => l.includes('-->')); if (i < 0) continue; const [a, z] = lines[i].split('-->'); const ta = document.createElement('textarea'); ta.innerHTML = lines.slice(i + 1).join('\n').replace(/<[^>]+>/g, ''); const text = ta.value.replace(/(^|\s)>>\s*/g, '$1').trim(); if (text) out.push({ a: ts(a), b: ts(z.trim().split(' ')[0]), text }); }
  for (let k = 1; k < out.length; k++) { const p = out[k - 1]; if (out[k].text.startsWith(p.text + '\n')) out[k].text = out[k].text.slice(p.text.length + 1); } return out;
}
async function vpCC(lang) {
  if (!lang) { VP.ccOn = false; VP.cues = []; vEl('.cc').hidden = true; vEl('[data-pc="cc"]').classList.remove('on'); return; }
  const c = (lang === 'auto' ? null : VP.caps.find((x) => x.language_code === lang) || VP.caps.find((x) => x.language_code.startsWith(lang))) || VP.caps[0]; if (!c) return toast('no captions for this video');
  for (const u of [c.url.startsWith('/api/v1/captions') ? '/companion' + c.url : null, c.url].filter(Boolean)) { try { const t = await fetch(u).then((r) => (r.ok ? r.text() : '')); if (t.startsWith('WEBVTT')) { VP.cues = parseVTT(t); VP.ccOn = true; VP.ccLang = c.language_code; vEl('[data-pc="cc"]').classList.add('on'); return toast('captions · ' + c.label); } } catch {} }
  toast('captions failed to load');
}
function vpTick() {
  const v = VP.video, d = v.duration || 0, t = v.currentTime || 0; if (!d) return;
  { const c = chapterAt(t); if (c !== VP.chapNow) { VP.chapNow = c; vEl('.pchap').textContent = c ? c.title : ''; } }
  vEl('.pbar i').style.width = (t / d) * 100 + '%'; vEl('.pbar b').style.left = (t / d) * 100 + '%'; vEl('.tc').textContent = fmtDur(t); vEl('.td').textContent = '-' + fmtDur((d - t) / (v.playbackRate || 1));
  for (const s of VP.segs) if (t >= s.a && t < s.b - 0.4) { v.currentTime = s.b; toast('skipped ' + s.c.replace('_', ' ')); break; }
  if (VP.ccOn) { const c = VP.cues.find((x) => t >= x.a && t <= x.b), el = vEl('.cc'); if (c) { if (el.textContent !== c.text) el.textContent = c.text; el.hidden = false; } else el.hidden = true; }
  if (VP.v && t > 5) pushState(false);
  if (Date.now() - VP.saveT > 5000 && VP.v && t > 5) { VP.saveT = Date.now(); if (t > d - 20) LS.del('pos.' + VP.v.videoId); else LS.set('pos.' + VP.v.videoId, { t: Math.floor(t), len: Math.floor(d), at: Date.now() }); }
}
VP.video.addEventListener('timeupdate', vpTick);
['play', 'playing'].forEach((ev) => VP.video.addEventListener(ev, () => { if (VP.root.hidden || !VP.v) VP.video.pause(); }));
VP.video.addEventListener('loadedmetadata', drawSegs);
VP.video.addEventListener('play', () => { vEl('[data-pc="play"]').innerHTML = IC.pause; });
VP.video.addEventListener('pause', () => { vEl('[data-pc="play"]').innerHTML = IC.play; });
VP.video.addEventListener('waiting', () => { vEl('.loading').hidden = false; });
// no grey/white play-button poster from the WebView while a video loads: stay black
VP.video.poster = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'; VP.video.style.background = '#000';
VP.video.addEventListener('playing', () => { vEl('.loading').hidden = true; });
VP.video.addEventListener('ended', () => {
  if (VP.chan) { if (VP.v) LS.del('pos.' + VP.v.videoId); const n = VP.cq[0] || VP.recs[0]; if (n) return playVideo(n, VP.recs.slice(1), { chan: VP.chan }); }
  if (VP.v) LS.del('pos.' + VP.v.videoId); const n = VP.cq[0] || VP.recs[0]; if (!n || !S('autoplay', true)) return vpShow('controls');
  let left = 8; const c = vEl('.cdown'); c.innerHTML = `<img alt="" src="${esc(thumb(n.videoId))}"><div><div class="mono">up next in ${left}s</div><b>${esc(n.title)}</b><div class="btns"><button class="btn pri" data-f data-pc="cdplay">${IC.play} Play now</button><button class="btn" data-f data-pc="cdcancel">Cancel</button></div></div>`;
  c.hidden = false; vpShow('cd'); focusEl(vEl('[data-pc="cdplay"]'));
  VP.cdT = setInterval(() => { left--; if (left <= 0) { clearInterval(VP.cdT); playVideo(n, VP.recs, { chan: VP.chan }); } else { const m = $('.mono', c); if (m) m.textContent = `up next in ${left}s`; } }, 1000);
});
let seekAcc = 0, seekHT, seekN = 0;
function vpSeek(dir) { setTimeout(() => sbShow(VP.video.currentTime), 0); const v = VP.video; seekN++; const step = seekN > 8 ? 30 : seekN > 3 ? 20 : 10; seekAcc += dir * step; v.currentTime = Math.max(0, Math.min((v.duration || 0) - 1, v.currentTime + dir * step)); const h = vEl('.seekhint'); h.textContent = (seekAcc > 0 ? '+' : '') + seekAcc + 's'; h.classList.add('on'); vpTick(); vEl('.pov').classList.add('on'); clearTimeout(seekHT); seekHT = setTimeout(() => { h.classList.remove('on'); seekAcc = 0; seekN = 0; if (VP.mode === 'hidden') vEl('.pov').classList.remove('on'); }, 1100); }
function vpToggle() { const v = VP.video; if (v.paused) v.play().catch(() => {}); else v.pause(); }
let stateT = 0; function pushState(now) { if (!now && Date.now() - stateT < 30e3) return; stateT = Date.now();
  const items = posAll().filter(([, p]) => p && p.len && p.t > 10 && p.t / p.len < 0.95).sort((a, b) => (b[1].at || 0) - (a[1].at || 0)).slice(0, 12).map(([id, p]) => ({ id, t: p.t, len: p.len, at: p.at || 0 }));
  try { navigator.sendBeacon('/store/tvstate', JSON.stringify({ items })); } catch {} }
function vpClose() { VP.chan = null; chanBug(); clearInterval(VP.cdT); vpTick(); pushState(true); VP.video.pause(); if (VP.sp) VP.sp.unload().catch(() => {}); VP.video.removeAttribute('src'); VP.root.hidden = true; VP.v = null; miniUpdate(); if (lastPageFocus && lastPageFocus.isConnected) focusEl(lastPageFocus); else focusFirst(); }
function vpSettings() {
  const sp = VP.sp, tracks = sp ? sp.getVariantTracks() : [], res = (t) => Math.min(t.width || t.height || 0, t.height || t.width || 0), heights = [...new Set(tracks.map(res).filter(Boolean))].sort((a, b) => b - a), act = tracks.find((t) => t.active);
  const qn = (h) => (h >= 2100 ? '2160p · 4K' : h >= 1400 ? '1440p · 2K' : h >= 1000 ? '1080p · Full HD' : h >= 700 ? '720p · HD' : h >= 460 ? '480p' : h >= 340 ? '360p' : h >= 220 ? '240p' : '144p');
  let dn = null; try { dn = new Intl.DisplayNames(['en'], { type: 'language' }); } catch {} const ln = (l) => { try { return dn ? dn.of(l) : l; } catch { return l; } };
  const langs = [...new Set(tracks.map((t) => t.language))], abr = sp && sp.getConfiguration().abr.enabled;
  sheet('Playback', [
    { label: 'Quality', value: abr ? 'Auto' + (act ? ' · ' + qn(res(act)).split(' ')[0] : '') : act ? qn(res(act)).split(' ')[0] : '', sub: () => [{ label: 'Auto (recommended)', on: abr, act: () => { sp.configure({ abr: { enabled: true } }); closeModal(); toast('quality · auto'); } }, ...[...new Map(heights.map((h) => [qn(h), h])).entries()].map(([name, h]) => ({ label: name, on: !abr && act && qn(res(act)) === name, act: () => { sp.configure({ abr: { enabled: false } }); const t = sp.getVariantTracks().filter((x) => qn(res(x)) === name && (!act || x.language === act.language)).sort((a, b) => b.bandwidth - a.bandwidth)[0]; if (t) sp.selectVariantTrack(t, true); closeModal(); toast('quality · ' + name); } }))] },
    ...(VP.chaps && VP.chaps.length ? [{ label: 'Chapters', value: (chapterAt(VP.video.currentTime) || {}).title || '', sub: () => VP.chaps.map((c) => ({ label: fmtDur(c.t) + '   ' + c.title, on: chapterAt(VP.video.currentTime) === c, act: () => { VP.video.currentTime = c.t + 0.05; closeModal(); toast(c.title); } })) }] : []),
    { label: 'Speed', value: VP.video.playbackRate === 1 ? 'Normal' : VP.video.playbackRate + '×', sub: () => [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2].map((r) => ({ label: r === 1 ? 'Normal' : r + '×', on: VP.video.playbackRate === r, act: () => { VP.video.playbackRate = r; closeModal(); } })) },
    { label: 'Captions', value: VP.ccOn ? (VP.caps.find((c) => c.language_code === VP.ccLang) || {}).label || 'On' : 'Off', sub: () => [{ label: 'Off', on: !VP.ccOn, act: () => { vpCC(null); closeModal(); } }, ...VP.caps.map((c) => ({ label: c.label, on: VP.ccOn && VP.ccLang === c.language_code, act: () => { vpCC(c.language_code); closeModal(); } }))] },
    { label: 'Audio track', value: langs.length > 1 ? (act ? ln(act.language) : '') : 'original only', sub: () => { const orig = (l) => tracks.some((t) => t.language === l && (t.audioRoles || []).includes('main')); return langs.slice().sort((a, b) => orig(b) - orig(a) || ln(a).localeCompare(ln(b))).map((l) => ({ label: ln(l) + (orig(l) ? ' · original' : ' · dubbed'), on: act && act.language === l, act: () => { sp.selectAudioLanguage(l); closeModal(); toast('audio · ' + ln(l)); } })); } },
    { label: 'Skip sponsors', value: S('sb', true) ? 'On' : 'Off', act: () => { SS('sb', !S('sb', true)); if (!S('sb', true)) { VP.segs = []; drawSegs(); } closeModal(); toast('SponsorBlock ' + (S('sb', true) ? 'on' : 'off')); } },
    { label: 'Autoplay next', value: S('autoplay', true) ? 'On' : 'Off', act: () => { SS('autoplay', !S('autoplay', true)); closeModal(); } },
    { label: VP.song ? 'Back to the song' : 'Play as a song (audio only)', act: () => { closeModal(true); vpAction('song'); } },
    ...(VP.v && VP.v.authorId ? [{ label: 'Go to channel · ' + (VP.v.author || ''), act: () => { closeModal(true); vpAction('chan'); } }] : []),
  ]);
}
function vpAction(a) {
  if (a === 'play') { vpToggle(); return vpShow('controls'); }
  if (a === 'back') return vpSeek(-1); if (a === 'fwd') return vpSeek(1);
  if (a === 'next') { const n = VP.cq[0] || VP.recs[0]; if (n) playVideo(n, VP.recs, { chan: VP.chan }); return; }
  if (a === 'chan') { const id = VP.v && VP.v.authorId; vpClose(); if (id) go('#/channel?id=' + id); return; }
  if (a === 'upnext') return vpShow('upnext');
  if (a === 'cc') { if (VP.ccOn) return vpCC(null); return VP.caps.length ? vpCC(S('ccLang', 'en')) : toast('no captions for this video'); }
  if (a === 'gear') return vpSettings();
  if (a === 'song') { // the same thing as a song: your library copy if you have it, otherwise the video's audio — from the same moment
    const t = VP.video.currentTime || 0, v = VP.v; if (!v) return;
    if (VP.song) { const s = VP.song; vpClose(); return mpResume(s, t); }
    const ys = ytSong(v), rest = VP.recs.filter(looksMusic).map(ytSong); vpClose(); toast('switching to song mode…');
    return findLibrary(ys).then((lib) => playSongs([lib || ys, ...rest], 0, 'from the video', lib ? 0 : t));
  }
  if (a === 'cdplay') { clearInterval(VP.cdT); const n = VP.cq[0] || VP.recs[0]; if (n) playVideo(n, VP.recs, { chan: VP.chan }); return; }
  if (a === 'cdcancel') { clearInterval(VP.cdT); vEl('.cdown').hidden = true; return vpShow('controls'); }
}
function vpKey(k) {
  if (VP.mode === 'hidden') {
    if (k === 'enter') { vpToggle(); return vpShow('controls'); }
    if (k === 'left') return vpSeek(-1); if (k === 'right') return vpSeek(1);
    if (k === 'up' || k === 'menu') return vpShow('controls'); if (k === 'down') return vpShow('upnext');
    if (k === 'back') return vpClose(); return;
  }
  if (k === 'back') { if (VP.mode === 'cd') return vpAction('cdcancel'); return vpShow('hidden'); }
  if (k === 'menu') return vpSettings();
  if (VP.mode === 'controls') { clearTimeout(VP.hideT); if (!VP.video.paused) VP.hideT = setTimeout(() => !$('.modal') && vpShow('hidden'), 5500); if (k === 'down') return vpShow('upnext'); if (k === 'up') return vpShow('hidden'); }
  if (VP.mode === 'upnext' && k === 'up') { const el = document.activeElement, rows = $$('.upnext .row', VP.root); if (el && rows[0] && rows[0].contains(el)) return vpShow('controls'); }
  if (k === 'enter') { const el = document.activeElement; if (el && el.dataset.pc) return vpAction(el.dataset.pc); if (el && el.dataset.k) { const o = ITEMS.get(el.dataset.k); if (o && o.kind === 'video') return playVideo(o.v, o.list); } return; }
  nav(k);
}

/* =================== music player =================== */
const MP = { root: $('#mplayer'), audio: new Audio(), q: [], i: 0, from: '', scrob: false, lyr: [], lyrOn: false, plain: false, rep: false, sleepAt: 0, sleepT: null };
MP.audio.preload = 'auto';
MP.root.innerHTML = `<div class="mp-bg"><img alt=""><img alt=""><img alt=""></div><div class="mp"><div class="mp-artw"><img class="mp-art" alt=""></div><div class="mp-r"><div class="mp-info"><div class="mp-k"></div><div class="mp-t"></div><div class="mp-a"></div></div><div class="mp-lyr" hidden><div class="mp-lyr-in"></div></div>
  <div class="pbar"><i></i><b></b></div><div class="ptime mono"><span class="tc">0:00</span><span class="td">0:00</span></div>
  <div class="pctl"><button data-f data-mc="shuf">${IC.shuffle}</button><button data-f data-mc="prev">${IC.prev}</button><button class="big" data-f data-mc="play">${IC.pause}</button><button data-f data-mc="next">${IC.next}</button><button data-f data-mc="rep">${IC.repeat}</button><span class="sp"></span>
    <button data-f data-mc="like">${IC.heart}</button><button class="pill" data-f data-mc="lyrics">${IC.lyrics}<span>Lyrics</span></button><button class="pill" data-f data-mc="video">${IC.video}<span>Video</span></button><button class="pill ico" data-f data-mc="album" aria-label="Go to album">${IC.album}</button><button class="pill ico" data-f data-mc="artist" aria-label="Go to artist">${IC.user}</button><button class="pill ico" data-f data-mc="gear" aria-label="More">${IC.gear}</button></div></div></div>
  <div class="mp-q"><h3>Next up</h3><div class="strip" data-row><div class="strip-in"></div></div></div>`;
const mEl = (s) => $(s, MP.root);
function playSongs(list, i, from, start) { if (!list || !list.length) return; if (!VP.root.hidden) vpClose(); MP.q = list.slice(); MP.i = i || 0; MP.from = from || ''; mpLoad(start); mpOpen(true); }
function mpResume(s, t) { const k = MP.q.indexOf(s); if (k >= 0) MP.i = k; else MP.q.splice(MP.i, 0, s); mpLoad(t); mpOpen(true); }
const qHtml = () => MP.q.slice(MP.i + 1, MP.i + 20).map((x, j) => `<button class="qcard" data-f data-qi="${MP.i + 1 + j}"><img alt="" loading="lazy" src="${esc(songImg(x, 160))}"><span><b>${esc(x.title)}</b><small>${esc(x.artist)}</small></span></button>`).join('');
async function mpLoad(start) {
  const s = MP.q[MP.i]; if (!s) return; setMode('music');
  MP.audio.src = songStream(s); if (start) MP.audio.addEventListener('loadedmetadata', () => { MP.audio.currentTime = start; }, { once: true }); MP.audio.play().catch(() => {}); MP.scrob = false;
  const art = mEl('.mp-art'); art.onerror = s.yt ? () => { art.onerror = null; art.src = thumb(s.yt, 'hqdefault'); } : null; art.src = s.yt ? thumb(s.yt, 'maxresdefault') : songImg(s, 900); glow(songImg(s, 200), 1); { const bgSrc = s.yt ? thumb(s.yt, 'hqdefault') : songImg(s, 600), bg = mEl('.mp-bg'); bg.classList.add('swap'); setTimeout(() => { $$('img', bg).forEach((im) => { im.src = bgSrc; }); bg.classList.remove('swap'); }, 350); } MP.root.classList.toggle('yt', !!s.yt); mpWake();
  mEl('.mp-k').textContent = MP.from ? 'playing from · ' + MP.from : 'now playing'; mEl('.mp-t').textContent = s.title; mEl('.mp-a').textContent = [s.artist, s.album].filter(Boolean).join(' · ') + (s.yt ? '  ·  from YouTube' : '');
  mEl('[data-mc="like"]').innerHTML = s.starred ? IC.hearted : IC.heart; mEl('[data-mc="album"]').hidden = !s.albumId; mEl('[data-mc="artist"]').hidden = !(s.artistId || s.authorId);
  mEl('.mp-q .strip-in').innerHTML = qHtml();
  if (!s.yt || looksMusic({ title: s.title + ' ' + (s.ytTitle || ''), author: s.artist }) || MP.from !== 'from the video') { const plays = LS.get('plays', []); plays.push({ v: 0, id: s.yt || 'nd:' + s.id, t: s.title, a: s.artist, d: s.dur, at: Date.now() }); LS.set('plays', plays.slice(-2000)); }
  miniUpdate(); if (S('radio', true) && MP.q.length - MP.i < 4) mpRadio(true);
  mpLyrics(s);
}
async function findLibrary(s) { const r = await nd('search3', { query: s.title + ' ' + (s.artist || '').split(/,|&/)[0], songCount: 5, albumCount: 0, artistCount: 0 }).then((j) => (j.searchResult3 || {}).song || []).catch(() => []); const n = (x) => String(x).toLowerCase().replace(/[^\p{L}\p{N}]/gu, ''); const hit = r.find((x) => n(x.title) === n(s.title)); return hit ? song(hit) : null; }
async function findYouTube(s) { const r = await api('/api/v1/search?q=' + encodeURIComponent(`${(s.artist || '').split(/,|&/)[0]} ${s.title} official video`) + '&type=video', { auth: false }).catch(() => []); const l = (r || []).filter((v) => !isShort(v)); return l.find((v) => !s.dur || Math.abs((v.lengthSeconds || 0) - s.dur) < 40) || l[0] || null; }
async function mpRadio(append) {
  const s = MP.q[MP.q.length - 1] || MP.q[MP.i]; if (!s) return; let more = [];
  if (s.id) more = await nd('getSimilarSongs2', { id: s.id, count: 30 }).then((j) => ndList(j, 'similarSongs2', 'song').map(song)).catch(() => []);
  if (more.length < 5) { const yid = s.yt || ((await findYouTube(s).catch(() => null)) || {}).videoId; if (yid) more = more.concat(await api('/api/v1/videos/' + yid + '?fields=recommendedVideos', { auth: false }).then((d) => (d.recommendedVideos || []).filter((v) => !isShort(v) && looksMusic(v)).map(ytSong)).catch(() => [])); }
  const have = new Set(MP.q.map((x) => x.id || x.yt)); const add = more.filter((x) => !have.has(x.id || x.yt));
  if (append) MP.q.push(...add); else { MP.q = [MP.q[MP.i], ...add]; MP.i = 0; } const st = mEl('.mp-q .strip-in'); if (st) st.innerHTML = qHtml();
}
function mpNext() { if (MP.rep) { MP.audio.currentTime = 0; MP.audio.play(); return; } if (MP.i < MP.q.length - 1) { MP.i++; mpLoad(); } else if (S('radio', true)) mpRadio(true).then(() => { if (MP.i < MP.q.length - 1) { MP.i++; mpLoad(); } }); }
function mpPrev() { if (MP.audio.currentTime > 4 || MP.i === 0) MP.audio.currentTime = 0; else { MP.i--; mpLoad(); } }
let mpIdleT; function mpWake() { const was = MP.root.classList.contains('idle'); MP.root.classList.remove('idle'); clearTimeout(mpIdleT); mpIdleT = setTimeout(() => { if (!MP.root.hidden && !MP.audio.paused && !$('.modal')) MP.root.classList.add('idle'); }, 6000); return was; }
function mpOpen(on) { MP.root.hidden = !on; if (on) mpWake(); if (on) requestAnimationFrame(lyrSnap); if (on) { setMode('music'); focusEl(mEl('[data-mc="play"]')); } else { miniUpdate(); if (lastPageFocus && lastPageFocus.isConnected) focusEl(lastPageFocus); else focusFirst(); } }
MP.audio.addEventListener('timeupdate', () => { const d = MP.audio.duration || 0, t = MP.audio.currentTime; if (!d) return; mEl('.pbar i').style.width = (t / d) * 100 + '%'; mEl('.pbar b').style.left = (t / d) * 100 + '%'; mEl('.tc').textContent = fmtDur(t); mEl('.td').textContent = '-' + fmtDur(d - t);
  const s = MP.q[MP.i]; if (!MP.scrob && own() && s && s.id && t > Math.min(240, d / 2)) { MP.scrob = true; nd('scrobble', { id: s.id, submission: true }).catch(() => {}); } if (MP.lyrOn) lyrTick(t); });
MP.audio.addEventListener('ended', mpNext);
MP.audio.addEventListener('play', () => { mEl('[data-mc="play"]').innerHTML = IC.pause; mEl('.mp-bg').classList.remove('paused'); miniUpdate(); });
MP.audio.addEventListener('pause', () => { mEl('[data-mc="play"]').innerHTML = IC.play; mEl('.mp-bg').classList.add('paused'); miniUpdate(); });
MP.audio.addEventListener('error', () => { if (!MP.audio.getAttribute('src')) return; toast('couldn’t play that song — skipping'); setTimeout(mpNext, 800); });
/* lyrics: your library first, then LRCLIB — synced when possible */
const parseLRC = (txt) => (txt || '').split('\n').flatMap((l) => { const ts = [...l.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)]; const text = l.replace(/\[[^\]]*\]/g, '').trim(); return ts.map((m) => ({ t: +m[1] * 60 + +m[2], text })); }).filter((x) => x.text).sort((a, b) => a.t - b.t);
async function getLyrics(s) {
  if (s.id) { const r = await getJSON('/nd/rest/getLyricsBySongId?f=json&id=' + encodeURIComponent(s.id)); const st = ((r && r['subsonic-response'] && r['subsonic-response'].lyricsList) || {}).structuredLyrics || []; const syn = st.find((x) => x.synced && (x.line || []).length > 3); if (syn) return { sync: syn.line.map((l) => ({ t: (l.start || 0) / 1000, text: (l.value || '').trim() })).filter((x) => x.text) }; }
  const near = (d) => !d || !s.dur || Math.abs(d - s.dur) <= 20, a = (s.artist || '').split(/,|&/)[0].trim();
  const x = await getJSON('/lrclib/api/get?' + new URLSearchParams({ track_name: s.title, artist_name: a, duration: s.dur || '' })); if (x && x.syncedLyrics && near(x.duration)) return { sync: parseLRC(x.syncedLyrics) };
  const l = (await getJSON('/lrclib/api/search?' + new URLSearchParams({ track_name: s.title, artist_name: a }))) || []; const y = l.find((z) => z.syncedLyrics && near(z.duration)); if (y) return { sync: parseLRC(y.syncedLyrics) };
  const p = (x && x.plainLyrics) || (l.find((z) => z.plainLyrics) || {}).plainLyrics; return p ? { plain: p } : null;
}
async function mpLyrics(s) {
  MP.lyr = []; MP.plain = false; lyrI = -2; const box = mEl('.mp-lyr-in'); box.innerHTML = '<p class="dim">finding lyrics…</p>'; box.style.transform = '';
  const r = await getLyrics(s).catch(() => null); if (MP.q[MP.i] !== s) return;
  if (r && r.sync && r.sync.length) { MP.lyr = r.sync; box.innerHTML = MP.lyr.map((l, i) => `<p data-i="${i}">${esc(l.text)}</p>`).join(''); }
  else if (r && r.plain) { MP.plain = true; box.innerHTML = r.plain.split('\n').map((l) => `<p class="pl">${esc(l) || '&nbsp;'}</p>`).join(''); }
  else box.innerHTML = '<p class="dim">No lyrics for this song.</p>';
  mEl('[data-mc="lyrics"]').classList.toggle('has', !!r); lyrI = -2; requestAnimationFrame(() => lyrTick(MP.audio.currentTime, true));
  setLyr((S('lyrAuto', false) || MP.lyrOn) && !!r);
}
function setLyr(on) { MP.lyrOn = on; mEl('.mp-lyr').hidden = !on; MP.root.classList.toggle('lyr', on); mEl('[data-mc="lyrics"]').classList.toggle('on', on); if (on) lyrTick(MP.audio.currentTime, true); }
let lyrI = -2;
function lyrSnap() { if (!MP.lyr || !MP.lyr.length || MP.plain) return; const box = mEl('.mp-lyr-in'); box.style.transition = 'none'; lyrI = -2; lyrTick(MP.audio.currentTime, true); void box.offsetHeight; box.style.transition = ''; }
function lyrTick(t, force) {
  if (MP.plain || !MP.lyr.length) return; let i = -1; for (let k = 0; k < MP.lyr.length; k++) if (MP.lyr[k].t <= t + 0.3) i = k; else break; if (i === lyrI && !force) return; lyrI = i;
  const box = mEl('.mp-lyr-in'); $$('p', box).forEach((p, k) => { p.className = k === i ? 'on' : k < i ? 'past' : ''; }); const el = box.children[Math.max(0, i)]; if (el) box.style.transform = `translateY(${-(el.offsetTop - (MP.root.classList.contains('lyr') ? 300 : 150))}px)`;
}
function mpSettings() {
  const s = MP.q[MP.i];
  sheet('More', [
    { label: 'Streaming quality', value: { raw: 'Lossless', 320: '320 kbps', 192: '192 kbps', 128: '128 kbps' }[S('mq', 'raw')], sub: () => [['raw', 'Lossless'], ['320', '320 kbps'], ['192', '192 kbps'], ['128', '128 kbps']].map(([v, n]) => ({ label: n, on: S('mq', 'raw') === v, act: () => { SS('mq', v); closeModal(); toast('applies from the next song'); } })) },
    { label: 'Start radio from this song', act: () => { closeModal(); mpRadio(false).then(() => toast('radio from ' + s.title)); } },
    { label: 'Autoplay radio', value: S('radio', true) ? 'On' : 'Off', act: () => { SS('radio', !S('radio', true)); closeModal(); } },
    { label: 'Sleep timer', value: MP.sleepAt ? 'in ' + Math.max(1, Math.round((MP.sleepAt - Date.now()) / 60000)) + ' min' : 'Off', sub: () => [['Off', 0], ['15 minutes', 15], ['30 minutes', 30], ['45 minutes', 45], ['1 hour', 60]].map(([n, m]) => ({ label: n, on: !MP.sleepAt && !m, act: () => { clearTimeout(MP.sleepT); MP.sleepAt = m ? Date.now() + m * 60000 : 0; if (m) MP.sleepT = setTimeout(() => { MP.audio.pause(); MP.sleepAt = 0; toast('sleep timer · paused'); }, m * 60000); closeModal(); toast(m ? 'sleep in ' + n : 'sleep timer off'); } })) },
    { label: 'Show lyrics automatically', value: S('lyrAuto', false) ? 'On' : 'Off', act: () => { SS('lyrAuto', !S('lyrAuto', false)); closeModal(); } },
    ...(s.albumId ? [{ label: 'Go to album' + (s.album ? ' · ' + s.album : ''), act: () => { closeModal(true); mpAction('album'); } }] : []),
    { label: 'Go to artist · ' + (s.artist || '').split(/,|&/)[0], act: () => { closeModal(true); MP.root.hidden = true; miniUpdate(); goArtist(s); } },
    { label: 'Clear the queue', act: () => { MP.q = [MP.q[MP.i]]; MP.i = 0; mEl('.mp-q .strip-in').innerHTML = ''; closeModal(); } },
  ]);
}
async function mpAction(a, el) {
  const s = MP.q[MP.i]; if (!s) return;
  if (a === 'play') { if (MP.audio.paused) MP.audio.play().catch(() => {}); else MP.audio.pause(); return; }
  if (a === 'next') return mpNext(); if (a === 'prev') return mpPrev();
  if (a === 'rep') { MP.rep = !MP.rep; el.classList.toggle('on', MP.rep); return toast(MP.rep ? 'repeat this song' : 'repeat off'); }
  if (a === 'shuf') { const rest = MP.q.slice(MP.i + 1).sort(() => Math.random() - 0.5); MP.q = [...MP.q.slice(0, MP.i + 1), ...rest]; mEl('.mp-q .strip-in').innerHTML = qHtml(); return toast('shuffled'); }
  if (a === 'like') { if (!s.id) return toast('only library songs can be liked'); s.starred = !s.starred; likeToggle(s); el.innerHTML = s.starred ? IC.hearted : IC.heart; return toast(s.starred ? '♥ added to Liked songs' : 'removed from Liked songs'); }
  if (a === 'lyrics') return setLyr(!MP.lyrOn);
  if (a === 'gear') return mpSettings();
  if (a === 'album') { MP.root.hidden = true; miniUpdate(); return go('#/album?id=' + s.albumId); }
  if (a === 'artist') { MP.root.hidden = true; miniUpdate(); return go(s.artistId ? '#/artist?id=' + s.artistId : '#/channel?id=' + s.authorId); }
  if (a === 'video') { // the music video, from the same moment
    const t = MP.audio.currentTime; toast('finding the video…'); const v = s.yt ? { videoId: s.yt, title: s.title, author: s.artist } : await findYouTube(s);
    if (!v) return toast('no video found for this song'); MP.audio.pause(); return playVideo(v, [], { start: t, song: s });
  }
}
async function startMix(o) {
  const l = await (o.liked ? myLiked().then((l) => l.sort(() => Math.random() - 0.5)) : nd('getRandomSongs', { size: 60, ...(o.genre ? { genre: o.genre } : {}), ...(o.decade ? { fromYear: o.decade, toYear: o.decade + 9 } : {}) }).then((j) => ndList(j, 'randomSongs', 'song').map(song))).catch(() => []);
  if (!l.length) return toast('nothing to play'); playSongs(l, 0, o.title);
}
function miniUpdate() {
  const m = miniEl, s = MP.q[MP.i]; if (!s || !MP.audio.getAttribute('src') || !MP.root.hidden || !VP.root.hidden) { m.hidden = true; m.removeAttribute('data-f'); return; }
  m.hidden = false; m.setAttribute('data-f', ''); m.tabIndex = 0;
  m.innerHTML = `<img alt="" src="${esc(songImg(s, 120))}">${MP.audio.paused ? `<span class="pz">${IC.play}</span>` : '<span class="eq"><i></i><i></i><i></i></span>'}<b>${esc(s.title)}</b>`;
}

/* ---------- keys ---------- */
const KEYMAP = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', Enter: 'enter', ' ': 'enter', Escape: 'back', GoBack: 'back', BrowserBack: 'back', Backspace: 'back', ContextMenu: 'menu', MediaPlayPause: 'pp', MediaPlay: 'pp', MediaPause: 'pp', MediaTrackNext: 'mnext', MediaFastForward: 'ff', MediaTrackPrevious: 'mprev', MediaRewind: 'rw' };
const CODEMAP = { 4: 'back', 8: 'back', 27: 'back', 461: 'back', 10009: 'back', 82: 'menu', 93: 'menu', 179: 'pp', 85: 'pp', 126: 'pp', 127: 'pp', 228: 'ff', 90: 'ff', 227: 'rw', 89: 'rw', 87: 'mnext', 88: 'mprev', 13: 'enter', 23: 'enter' };
const onSearch = () => /^#\/m?search/.test(location.hash) && layer() === stage;
let holdT = null, held = false;
let HOLD = false, navAt = 0, navRaf = 0; addEventListener('keyup', () => { if (HOLD) { HOLD = false; document.documentElement.classList.remove('holding'); } });
function navSoon(dir, rep) { const now = performance.now(); if (rep) { if (!HOLD) { HOLD = true; document.documentElement.classList.add('holding'); } if (now - navAt < (LITE() ? 150 : 110) || navRaf) return; }
  navAt = now; cancelAnimationFrame(navRaf); navRaf = requestAnimationFrame(() => { navRaf = 0; nav(dir); }); }
addEventListener('keydown', (e) => {
  const modalEl = $('.modal');
  if (e.key.length === 1 && modalEl && modalEl._type && !e.ctrlKey && !e.metaKey) { e.preventDefault(); return modalEl._type(e.key); }
  if (e.key.length === 1 && /[\p{L}\p{N} ]/u.test(e.key) && !e.ctrlKey && !e.metaKey) {
    if (modalEl && modalEl._tk) { e.preventDefault(); return modalEl._tk(e.key.toLowerCase()); }
    if (onSearch() && e.key !== ' ') { e.preventDefault(); if (page.classList.contains('sres')) setResults(false); setQ(curQ() + e.key.toLowerCase()); const g = $('.kb [data-kb="go"]'); if (g) focusEl(g); return; }
  }
  if (e.key === 'Backspace' && onSearch() && curQ()) { e.preventDefault(); return setQ(curQ().slice(0, -1)); }
  if (e.key === 'Backspace' && modalEl && modalEl._tk) { e.preventDefault(); return modalEl._tk('⌫'); }
  if (/^\d$/.test(e.key) && modalEl && modalEl._pin) { e.preventDefault(); return modalEl._pin(e.key); }
  const k = KEYMAP[e.key] || CODEMAP[e.keyCode]; if (!k) return; e.preventDefault();
  // hold OK = options for the focused card (fires once while held)
  if (k === 'enter' && !modalEl && VP.root.hidden && MP.root.hidden) {
    if (e.repeat) return; held = false; clearTimeout(holdT); const el = document.activeElement;
    if (el && el.dataset.k) holdT = setTimeout(() => { held = true; cardOptions(el); }, 600);
    return; // the action happens on key-up, so a hold doesn't also select
  }
  if (k === 'pp') { if (!VP.root.hidden) return vpToggle(); if (MP.q.length) return mpAction('play'); return; }
  if (k === 'ff' || k === 'rw') { if (!VP.root.hidden) return vpSeek(k === 'ff' ? 1 : -1); if (MP.q.length) MP.audio.currentTime += k === 'ff' ? 10 : -10; return; }
  if (k === 'mnext' || k === 'mprev') { if (!VP.root.hidden) return k === 'mnext' && vpAction('next'); if (MP.q.length) return k === 'mnext' ? mpNext() : mpPrev(); return; }
  if (modalEl) { if (k === 'back') { if (modalEl._back) return modalEl._back(); return closeModal(); } if (k === 'enter') { const ae = document.activeElement; if (e.repeat && !(ae && ae.dataset.tk === '⌫')) return; return ae && ae.click(); } if (k === 'menu') return closeModal(); return nav(k); }
  if (!VP.root.hidden) return vpKey(k);
  if (!MP.root.hidden) {
    if (mpWake() && !['back', 'pp'].includes(k)) return; // the first press just brings the controls back
    if (k === 'back') return mpOpen(false);
    if (k === 'menu') return mpSettings();
    if (k === 'enter') { const el = document.activeElement; if (el && el.dataset.mc) return mpAction(el.dataset.mc, el); if (el && el.dataset.qi) { MP.i = +el.dataset.qi; mpLoad(); focusEl(mEl('[data-mc="play"]')); } return; }
    return navSoon(k, e.repeat);
  }
  const el = document.activeElement && document.activeElement.matches('[data-f]') ? document.activeElement : null;
  if (k === 'menu') { if (el && el.dataset.k) return cardOptions(el); return openRail(); }
  if (k === 'right' && el && el.dataset.kb !== undefined && KB.indexOf(el.dataset.kb) % KBC === KBC - 1) return kbPress(' '); // → at the end of a row types a space
  if (k === 'back') {
    const name = (location.hash.slice(2) || 'home').split('?')[0], z = el ? zoneOf(el) : 'page';
    if (name === 'profiles') { if (IS_APP && window.AdiTV.exit) window.AdiTV.exit(); return; }
    if (z === 'rail') return backToPage();
    if (page.classList.contains('sres')) return setResults(false);
    if (['home', 'music', 'subs', 'library', 'search', 'msearch', 'mlib', 'mexplore', 'explore', 'settings'].includes(name)) {
      if (z === 'page') return focusEl($('#top [data-f].on') || $('#top [data-f]')); // first Back: up to the top bar
      if (name === 'home' || name === 'music') { if (IS_APP && window.AdiTV.exit) return window.AdiTV.exit(); return go('#/profiles'); }
      return go(mode === 'music' ? '#/music' : '#/home');
    }
    backNav = true; return history.back();
  }
  navSoon(k, e.repeat);
});
let lastOk = 0;
addEventListener('keyup', (e) => {
  const k = KEYMAP[e.key] || CODEMAP[e.keyCode]; if (k !== 'enter') return; e.preventDefault(); lastOk = Date.now(); if ($('.modal') || !VP.root.hidden || !MP.root.hidden) { clearTimeout(holdT); return; }
  clearTimeout(holdT); if (held) { held = false; return; } const el = document.activeElement;
  if (el && el.id === 'mini') return mpOpen(true); if (el && el.matches('[data-f]')) return choose(el); focusFirst();
});
// mouse / pointer works too
stage.addEventListener('click', (e) => { if (Date.now() - lastOk < 450) return;
  if (e.target.closest('.modal')) return; const el = e.target.closest('[data-f]'); if (!el) return; focusEl(el);
  if (!VP.root.hidden) { if (el.dataset.pc) vpAction(el.dataset.pc); else if (el.dataset.k) { const o = ITEMS.get(el.dataset.k); if (o && o.kind === 'video') playVideo(o.v, o.list); } return; }
  if (!MP.root.hidden) { if (el.dataset.mc) mpAction(el.dataset.mc, el); else if (el.dataset.qi) { MP.i = +el.dataset.qi; mpLoad(); } return; }
  if (el.id === 'mini') return mpOpen(true); choose(el); });
stage.addEventListener('contextmenu', (e) => { const el = e.target.closest('[data-k]'); if (!el) return; e.preventDefault(); focusEl(el); cardOptions(el); });
stage.addEventListener('mousemove', () => { if (!VP.root.hidden && VP.mode === 'hidden') vpShow('controls'); });

/* ---------- start: the profile screen is the first thing you see ---------- */
(() => { const id = LS.get('tvProfile', null), p = profiles.find((x) => x.id === id); let ss = null; try { ss = sessionStorage.getItem('adiyt.tvSession'); } catch {}
  if (p && ss === p.id) { me = p; SCOPE = p.owner ? '' : p.id; }
  if (!me && IS_APP) { const o = profiles.find((x) => x.owner && x.token && !x.pin); if (o) { me = o; SCOPE = ''; LS.set('tvProfile', o.id); try { sessionStorage.setItem('adiyt.tvSession', o.id); } catch {} } }
  if (!me && !location.hash.startsWith('#/cast?')) location.replace('#/profiles'); route(); if (me) setTimeout(() => pushState(true), 3000); })();

/* =================== JellsTrip Connect (TV side): report what's playing, take commands from the web =================== */
const CX = { lastSent: '', sentAt: 0 };
function connectState() {
  let st = { visible: document.visibilityState === 'visible', app: 'adi', profile: me ? me.name : '' };
  if (!VP.root.hidden && VP.v) {
    const v = VP.v, el = VP.video;
    Object.assign(st, { kind: 'video', id: v.videoId, title: v.title || '', author: v.author || '', img: '/vi/' + v.videoId + '/mqdefault.jpg', t: el.currentTime || 0, dur: el.duration || v.lengthSeconds || 0, playing: !el.paused,
      queue: [...VP.cq, ...VP.recs.filter((x) => !VP.cq.some((c) => c.videoId === x.videoId))].slice(0, 15).map((x) => ({ kind: 'video', id: x.videoId, title: x.title, author: x.author, img: '/vi/' + x.videoId + '/mqdefault.jpg', mine: VP.cq.some((c) => c.videoId === x.videoId) })) });
  } else if (MP.q.length && MP.q[MP.i]) {
    const sg = MP.q[MP.i], a = MP.audio;
    Object.assign(st, { kind: 'song', id: sg.yt ? sg.yt : 'nd:' + sg.id, title: sg.title || '', author: sg.artist || '', img: sg.yt ? '/vi/' + sg.yt + '/mqdefault.jpg' : '/nd/rest/getCoverArt?id=' + encodeURIComponent(sg.cover || sg.id) + '&size=300',
      t: a.currentTime || 0, dur: a.duration || sg.dur || 0, playing: !a.paused,
      queue: MP.q.slice(MP.i + 1, MP.i + 16).map((x) => ({ kind: 'song', id: x.yt ? x.yt : 'nd:' + x.id, title: x.title, author: x.artist, img: x.yt ? '/vi/' + x.yt + '/mqdefault.jpg' : '/nd/rest/getCoverArt?id=' + encodeURIComponent(x.cover || x.id) + '&size=120' })) });
  }
  return st;
}
function pushPlay(force) {
  const st = connectState(), key = [st.kind, st.id, st.playing, st.visible, (st.queue || []).map((q) => q.id).join(',')].join('|');
  const now = Date.now();
  if (!force && key === CX.lastSent && now - CX.sentAt < (st.playing ? 5000 : 30000)) return;
  CX.lastSent = key; CX.sentAt = now;
  fetch('/store/tvplay', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(st), keepalive: true }).catch(() => {});
}
setInterval(() => pushPlay(false), 1000);
['play', 'pause', 'seeked', 'loadedmetadata'].forEach((ev) => { VP.video.addEventListener(ev, () => pushPlay(true)); MP.audio.addEventListener(ev, () => pushPlay(true)); });
document.addEventListener('visibilitychange', () => {
  // leaving the app: a video pauses, music keeps playing
  if (document.visibilityState === 'hidden' && !VP.root.hidden && !VP.video.paused) VP.video.pause();
  if (document.visibilityState === 'visible' && !MP.root.hidden) requestAnimationFrame(lyrSnap);
  pushPlay(true);
});
function ensureMe() { if (me) return; const p = profiles.find((x) => x.owner && x.token && !x.pin) || profiles.find((x) => x.guest); me = p; SCOPE = p.owner ? '' : p.id; try { sessionStorage.setItem('adiyt.tvSession', p.id); } catch {} }
const keyFor = { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight', ok: 'Enter', back: 'GoBack' };
async function onCmd(c) {
  const media = !VP.root.hidden && VP.v ? VP.video : MP.q.length ? MP.audio : null;
  switch (c.cmd) {
    case 'playnow': ensureMe(); return castRoute(new URLSearchParams({ kind: c.kind || 'video', id: c.id || '', t: c.t || 0 }));
    case 'share': { // a photo / file / text sent from another device (JellsTrip hub)
      const f = c.file || {}, who = c.fromName || 'a device';
      if (f.type && f.type.startsWith('image/')) {
        closeModal(true); const m = document.createElement('div'); m.className = 'modal photoview';
        m.innerHTML = `<img src="${esc(f.url)}?view=1" alt=""><div class="pv-cap mono">from ${esc(who)} · Back to close</div><button data-f class="pv-x">Close</button>`;
        document.body.appendChild(m); m.querySelector('button').onclick = () => closeModal(); focusEl(m.querySelector('button')); return;
      }
      return toast(c.what === 'text' ? who + ': ' + String(c.text || '').slice(0, 120) : who + ' sent ' + (f.name || c.url || 'something'));
    }
    case 'diag': { const out = []; for (let i = 0; i < 12; i++) { const v = VP.video, q = v.getVideoPlaybackQuality ? v.getVideoPlaybackQuality() : {}, st = VP.sp ? VP.sp.getStats() : {}, tr = VP.sp ? VP.sp.getVariantTracks().find((t) => t.active) : null;
        out.push(`${v.currentTime.toFixed(1)} rs=${v.readyState} drop=${q.droppedVideoFrames}/${q.totalVideoFrames} buf=${v.buffered.length ? (v.buffered.end(v.buffered.length - 1) - v.currentTime).toFixed(1) : 0} est=${Math.round((st.estimatedBandwidth || 0) / 1e3)} ${tr ? tr.height + 'p' + (tr.frameRate || '') + ' ' + tr.videoCodec : ''}`); await new Promise((z) => setTimeout(z, 1000)); }
      return tvlog('diag', out.join(' | ')); }
    case 'toggle': if (media) { if (media.paused) media.play().catch(() => {}); else media.pause(); } return;
    case 'play': if (media) media.play().catch(() => {}); return;
    case 'pause': if (media) media.pause(); return;
    case 'seek': if (media) media.currentTime = Math.max(0, +c.t || 0); return;
    case 'next': if (!VP.root.hidden && VP.v) return vpAction('next'); if (MP.q.length) return mpNext(); return;
    case 'prev': if (!VP.root.hidden && VP.v) { VP.video.currentTime = 0; return; } if (MP.q.length) return mpPrev(); return;
    case 'queue': {
      if (c.kind === 'song') {
        if (String(c.id).startsWith('nd:')) { const x = await nd('getSong', { id: c.id.slice(3) }).then((j) => j.song).catch(() => null); if (x) queueSong(song(x), c.next); }
        else { const v = await api('/api/v1/videos/' + encodeURIComponent(c.id), { auth: false }).catch(() => null); if (v) queueSong(ytSong(v), c.next); }
      } else {
        const v = await api('/api/v1/videos/' + encodeURIComponent(c.id), { auth: false }).catch(() => null);
        if (v) { if (VP.root.hidden || !VP.v) playVideo(v, []); else { if (c.next) VP.cq.unshift(v); else VP.cq.push(v); } }
      }
      toast('added to the queue from ' + (c.from || 'your phone')); return pushPlay(true);
    }
    case 'unqueue': VP.cq = VP.cq.filter((x) => x.videoId !== c.id); { const i = MP.q.findIndex((x, k) => k > MP.i && (x.yt === c.id || 'nd:' + x.id === c.id)); if (i > 0) MP.q.splice(i, 1); } return pushPlay(true);
    case 'key': { const k = keyFor[c.key]; if (!k) return; dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true })); if (k === 'Enter') setTimeout(() => dispatchEvent(new KeyboardEvent('keyup', { key: k, bubbles: true })), 30); return; }
    case 'search': { ensureMe(); const music = !!c.music; go(music ? '#/msearch' : '#/search'); setTimeout(() => { setQ(String(c.q || '')); runSearch(false).then(() => setResults(true)).catch(() => {}); }, 400); return; }
    case 'text': {
      const txt = String(c.text || ''), m = $('.modal');
      if (m && m._type) { txt.split('').forEach((ch) => m._type(ch)); return; }
      if (/^#\/m?search/.test(location.hash)) { if (page.classList.contains('sres')) setResults(false); return setQ(curQ() + txt); }
      // nothing to type into: open Search (music search when in Music) with the text
      ensureMe(); go(mode === 'music' ? '#/msearch' : '#/search'); setTimeout(() => { setQ(txt); runSearch(false).then(() => setResults(true)).catch(() => {}); }, 400); return;
    }
    case 'login': {
      if (!c.token) return; let p = profiles.find((x) => !x.guest && (x.user === c.user || x.owner));
      if (!p) { p = { id: 'p' + Date.now(), name: c.name || c.user || 'me', emoji: c.emoji || '🧑‍💻', color: PCOL[0], pin: '' }; profiles.unshift(p); }
      Object.assign(p, { token: c.token, user: c.user || p.user, owner: true }); saveProfiles(); toast('signed in as ' + (c.user || p.name)); return useProfile(p);
    }
  }
}
(async function cmdLoop() {
  for (;;) {
    try {
      const r = await fetch('/store/tvcmd?wait=25', { cache: 'no-store' }); const l = r.ok ? await r.json() : [];
      for (const c of l) { try { await onCmd(c); } catch (e) { tvlog('cmd', e && e.message); } }
      if (!r.ok) await new Promise((z) => setTimeout(z, 3000));
    } catch { await new Promise((z) => setTimeout(z, 3000)); }
  }
})();

/* =================== TV channels (same as adi@yt): pick a channel, videos play back to back =================== */
const TVCH = [['tech', 'Tech', 'tech review'], ['gaming', 'Gaming', 'gaming video'], ['vlogs', 'Vlogs', 'travel vlog'], ['cooking', 'Cooking', 'cooking recipe'], ['science', 'Science', 'science explained'], ['comedy', 'Comedy', 'stand up comedy'], ['cars', 'Cars & F1', 'formula 1 highlights'], ['music', 'Music videos', 'official music video'], ['news', 'News', 'india news today'], ['subs', 'Your subscriptions', null], ['foryou', 'For you', null]];
function tvChannels() {
  const items = TVCH.filter(([k]) => k !== 'subs' || authed()).map(([k, n], i) => ({ label: 'CH ' + (i + 1) + '  ·  ' + n, on: VP.chan === n, act: () => { closeModal(true); tuneTV(k); } }));
  if (VP.chan) items.unshift({ label: 'Turn the channel off', act: () => { VP.chan = null; chanBug(); closeModal(true); toast('channel off'); } });
  sheet('TV channels', items);
}
async function tuneTV(k) {
  const ch = TVCH.find((x) => x[0] === k); toast('📺 tuning to ' + ch[1] + '…'); let l = [];
  const seen = new Set(Object.keys(localStorage).filter((x) => x.includes('pos.')).map((x) => x.split('pos.')[1]));
  try {
    if (k === 'subs') l = feedOf(await api('/api/v1/auth/feed?max_results=80'));
    else if (k === 'foryou') { let ids = authed() ? await api('/api/v1/auth/history?max_results=8').catch(() => []) : []; ids = (ids || []).slice(0, 6); l = ids.length ? await recsFor(ids, 40) : await api('/api/v1/popular', { auth: false }); }
    else {
      const q = (d) => api('/api/v1/search?' + new URLSearchParams({ q: ch[2], type: 'video', date: d, sort_by: 'view_count', region: 'IN' }), { auth: false }).catch(() => []);
      l = (await Promise.all([q('month'), q('year')])).flat();
    }
  } catch { l = []; }
  const ids = new Set();
  l = (l || []).filter((v) => v && v.videoId && !ids.has(v.videoId) && ids.add(v.videoId) && !v.liveNow && !seen.has(v.videoId) && (!v.lengthSeconds || (v.lengthSeconds > 180 && v.lengthSeconds < 2400)) && !isShort(v)).sort(() => Math.random() - 0.5).slice(0, 40);
  if (!l.length) return toast('nothing on this channel right now');
  playVideo(l[0], l.slice(1), { chan: ch[1] });
}
function chanBug() {
  window.__chan = VP.chan;
  let b = document.getElementById('chbug');
  if (!VP.chan) { if (b) b.remove(); const t = $('.ttvch'); if (t) t.classList.remove('on'); return; }
  if (!b) { b = document.createElement('div'); b.id = 'chbug'; VP.root.appendChild(b); }
  const i = TVCH.findIndex((x) => x[1] === VP.chan);
  b.innerHTML = `<span class="mono">CH ${i + 1}</span>${esc(VP.chan)}`; b.classList.remove('fade'); clearTimeout(b._t); b._t = setTimeout(() => b.classList.add('fade'), 6000);
  const t = $('.ttvch'); if (t) t.classList.add('on');
}

/* =================== chapters + seek previews on the TV =================== */
function tvChapters(desc) {
  const out = [], re = /^\s*(?:[-•▶]\s*)?\(?((?:\d{1,2}:)?\d{1,2}:\d{2})\)?\s*[-–—:|]?\s*(.+)$/;
  for (const line of String(desc).split('\n')) { const m = line.match(re); if (m) out.push({ t: m[1].split(':').reduce((a, b) => a * 60 + +b, 0), title: m[2].trim().slice(0, 80) }); }
  out.sort((a, b) => a.t - b.t); return out.length >= 3 && out[0].t === 0 ? out : [];
}
function chapterAt(t) { let c = null; for (const x of VP.chaps || []) if (x.t <= t) c = x; return c; }
function tvStoryboard(d) {
  const list = (d.storyboards || []).filter((s) => s.templateUrl && s.count); if (!list.length) return null;
  const s = list.reduce((b, x) => (Math.abs(x.width - 320) < Math.abs(b.width - 320) ? x : b));
  return { url: s.templateUrl.replace(/^https?:\/\/[^/]+/, ''), w: s.width, h: s.height, cols: s.storyboardWidth || 5, rows: s.storyboardHeight || 5, count: s.count, interval: s.interval || ((d.lengthSeconds * 1000) / s.count) };
}
let sbT = 0;
function sbShow(t) {
  const box = vEl('.sbthumb'), d = VP.video.duration || 0; if (!box || !d) return;
  const sb = VP.sb, c = chapterAt(t);
  $('span', box).textContent = fmtDur(t) + (c ? '  ·  ' + c.title : '');
  const img = $('div', box);
  if (sb) {
    const i = Math.min(sb.count - 1, Math.floor((t * 1000) / sb.interval)), per = sb.cols * sb.rows, page = Math.floor(i / per), k = i % per;
    const W = 320, H = Math.round((sb.h / sb.w) * W);
    Object.assign(img.style, { width: W + 'px', height: H + 'px', backgroundImage: `url("${sb.url.replace('$M', page)}")`, backgroundSize: `${sb.cols * W}px ${sb.rows * H}px`, backgroundPosition: `-${(k % sb.cols) * W}px -${Math.floor(k / sb.cols) * H}px` });
    img.hidden = false;
  } else img.hidden = true;
  box.style.left = `calc(${(t / d) * 100}% - 160px)`; box.hidden = false;
  clearTimeout(sbT); sbT = setTimeout(() => { box.hidden = true; }, 1500);
}
