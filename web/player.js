/* adi@yt player v3 — Shaka core, custom controls, own captions, lyrics,
   theatre/mini/PiP, chapters, storyboards, SponsorBlock, Media Session. */
(() => {
'use strict';
const I = {
  play: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.5v13l11-6.5z"/></svg>',
  pause: '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>',
  prev: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M18 5.5v13l-9-6.5z"/><rect x="5.5" y="5" width="2.5" height="14" rx="1"/></svg>',
  next: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M6 5.5v13l9-6.5z"/><rect x="16" y="5" width="2.5" height="14" rx="1"/></svg>',
  vol: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9v6h4l5 4V5L8 9z" fill="currentColor"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/></svg>',
  mute: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 9v6h4l5 4V5L8 9z" fill="currentColor"/><path d="M17 9l5 6M22 9l-5 6"/></svg>',
  cc: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="5" width="18" height="14" rx="3"/><path d="M10 10.5a2 2 0 1 0 0 3M16.5 10.5a2 2 0 1 0 0 3" stroke-linecap="round"/></svg>',
  lyr: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h10M4 12h10M4 17h6"/><circle cx="18" cy="16" r="2.5" fill="currentColor"/><path d="M20.5 16V6l-3 1"/></svg>',
  gear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-1.8-.3 1.6 1.6 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.6 1.6 0 0 0-1-1.5 1.6 1.6 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0 .3-1.8 1.6 1.6 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.6 1.6 0 0 0 1.5-1 1.6 1.6 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 1.8.3H9a1.6 1.6 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 1 1.5 1.6 1.6 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0-.3 1.8V9a1.6 1.6 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1z"/></svg>',
  mini: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="5" width="18" height="14" rx="2"/><rect x="12" y="12" width="7" height="5" rx="1" fill="currentColor"/></svg>',
  theatre: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="6" width="20" height="12" rx="2"/></svg>',
  pip: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 11V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h5"/><rect x="13" y="13" width="9" height="7" rx="1.5" fill="currentColor"/></svg>',
  fs: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>',
};
let H, root, video, player = null, cur = null, opts = {};
let segs = [], chapters = [], sb = null, cues = [], ccList = [], ccOn = false, ccLang = null, lyr = [], lyrOn = false;
let hideT, sleepT, sleepAtEnd = false, histDone = false, nextT = null, ambT = null, seekTarget = null, seekT = null;
let lyrOff = 0;
let aLang = null;
document.addEventListener('pointerdown', (e) => { const m = root && root.querySelector('.ply-menu.open'); if (!m || !e.target.isConnected) return; if (e.target.closest('.ply-menu') || e.target.closest('[data-a=menu],[data-a=chapters],[data-a=qpill]')) return; m.classList.remove('open'); }, true);
const langOK = (t) => !aLang || (t.language === aLang.language && (!aLang.role || !(t.audioRoles || t.roles || []).length || (t.audioRoles || t.roles).includes(aLang.role)));
function chooseAudio() {
  aLang = null; if (!player || !player.getAudioLanguagesAndRoles) return;
  const A = player.getAudioLanguagesAndRoles(); if (A.length < 2) return;
  const isMain = (x) => x.role === 'main' || /original/i.test(x.label || '');
  const a = A.find(isMain) || A.find((x) => /^en/i.test(x.language)) || A[0];
  setLang(a.language, a.role);
}
function setLang(language, role) {
  aLang = { language, role: role || '' };
  const fixed = !player.getConfiguration().abr.enabled, q = qOf(player.getVariantTracks().find((t) => t.active) || {});
  player.selectAudioLanguage(language, role || undefined);
  if (fixed && q) pickQuality(q, true);
}
let endedFired = false, endT = null, preAudio = null, stalls = [], lyrPlain = false;
/* quality label the way YouTube names it: 2560x1072 is still "1440p" */
const qOf = (t) => !t || !t.height ? 0 : t.width >= t.height ? Math.max(t.height, Math.round((t.width * 9) / 16)) : t.width;
const maxQ = () => { const m = H.LS.get('maxQ', 1440); return m === 'auto' ? 99999 : +m; };
const $ = (s) => root.querySelector(s);
const TOUCH = matchMedia('(pointer: coarse)').matches;
let videoOff = false, bgAuto = false, rg = 1, xfStarted = false, warmed = null, nextFade = 0, fadeT = null;
const userVol = () => +H.LS.get('vol', 1);
const applyVol = (mult = 1) => { if (video) video.volume = Math.max(0, Math.min(1, userVol() * rg * mult)); };
const escH = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const isMusic = (v) => v && (v.nd || v.genre === 'Music' || /( - Topic|VEVO)$/i.test(v.author || ''));

function build() {
  root = document.createElement('div');
  root.className = 'ply paused';
  root.innerHTML = `
    <video playsinline preload="auto" crossorigin="anonymous"></video>
    <div class="ply-art"><div class="art-wrap"><img alt=""><div class="art-meta"><div class="art-t"></div><div class="art-a mono"></div></div></div><div class="lyrics" aria-live="off"></div><div class="lyr-sync" title="Lyrics out of sync? Nudge them, or shift-click the line being sung"><button type="button" data-a="lyr-minus" aria-label="Lyrics earlier ([)">−</button><span class="lyr-off mono">in sync</span><button type="button" data-a="lyr-plus" aria-label="Lyrics later (])">+</button></div></div>
    <div class="ply-cc" aria-live="polite"></div>
    <div class="ply-spin" aria-hidden="true"></div>
    <div class="ply-stats"></div>
    <div class="ply-ui">
      <div class="ply-title"><span class="ply-tt"></span><span class="ply-ch"></span></div>
      <div class="ply-seg hide-mini" role="group" aria-label="Song or video"><button type="button" data-a="seg-song">Song</button><button type="button" data-a="seg-video">Video</button></div>
      <div class="ply-bottom">
        <div class="seek" role="slider" aria-label="Seek" tabindex="0">
          <div class="seek-track"><div class="seek-buf"></div><div class="seek-play"></div><div class="seek-marks"></div><div class="seek-knob"></div></div>
          <div class="seek-tip"><div class="prev"></div><span></span></div>
        </div>
        <div class="ctrls">
          <button class="cb" data-a="prev" aria-label="Previous">${I.prev}</button>
          <button class="cb big" data-a="play" aria-label="Play (k)">${I.play}</button>
          <button class="cb" data-a="next" aria-label="Next (n)">${I.next}</button>
          <div class="vol hide-mini"><button class="cb" data-a="mute" aria-label="Mute (m)">${I.vol}</button><input type="range" min="0" max="1" step="0.02" aria-label="Volume"></div>
          <span class="time">0:00 / 0:00</span><button class="chap-name hide-mini" data-a="chapters" type="button"></button>
          <span class="grow"></span>
          <button class="cb hide-mini" data-a="lyrics" aria-label="Lyrics (y)" hidden>${I.lyr}</button>
          <button class="cb qpill hide-mini" data-a="qpill" aria-label="Quality">auto</button><button class="cb" data-a="cc" aria-label="Captions (c)">${I.cc}</button>
          <button class="cb" data-a="menu" aria-label="Settings">${I.gear}</button>
          <button class="cb hide-mini" data-a="mini" aria-label="Mini player (i)">${I.mini}</button>
          <button class="cb hide-mini" data-a="theatre" aria-label="Theatre mode (t)">${I.theatre}</button>
          <button class="cb" data-a="pip" aria-label="Picture in picture (p)">${I.pip}</button>
          <button class="cb fs-only" data-a="panel" aria-label="Up next panel (u)"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M15 4v16"/></svg></button><button class="cb" data-a="fs" aria-label="Fullscreen (f)">${I.fs}</button>
        </div>
      </div>
    </div>
    <div class="ply-menu" role="menu"></div>
    <div class="ply-next"></div>
    <div class="ply-osd"></div>
    <div class="fs-panel"></div>
    <div class="ply-center"><button class="cb" data-a="back10" aria-label="Back 10 seconds">−10</button><button class="cb xl" data-a="play" aria-label="Play">${I.play}</button><button class="cb" data-a="fwd10" aria-label="Forward 10 seconds">+10</button></div>`;
  video = $('video');
  const vol = $('.vol input');
  vol.value = userVol(); applyVol(); video.muted = H.LS.get('muted', false);
  vol.oninput = () => { H.LS.set('vol', +vol.value); video.muted = false; applyVol(); };
  root.addEventListener('click', onClick);
  video.addEventListener('click', (e) => { clearTimeout(video._ct); video._ct = setTimeout(() => { if (!TOUCH) return toggle(); if (root.classList.contains('show-ui') && !video.paused) { root.classList.remove('show-ui'); } else poke(); }, 240); });
  root.querySelector('.ply-art').addEventListener('click', (e) => { if (TOUCH && !e.target.closest('.lyrics p')) poke(); });
  video.addEventListener('dblclick', (e) => {
    clearTimeout(video._ct); const r = video.getBoundingClientRect(), x = (e.clientX - r.left) / r.width;
    if (x < 0.33) skip(-10); else if (x > 0.67) skip(10); else fullscreen();
  });
  root.addEventListener('mousemove', poke);
  ['play', 'pause'].forEach((ev) => video.addEventListener(ev, () => {
    root.classList.toggle('paused', video.paused); root.querySelectorAll('[data-a=play]').forEach((b) => { b.innerHTML = video.paused ? I.play : I.pause; }); const dp = document.querySelector('#player-dock [data-d=play]'); if (dp) dp.innerHTML = video.paused ? I.play : I.pause; poke();
    if ('mediaSession' in navigator) navigator.mediaSession.playbackState = video.paused ? 'paused' : 'playing';
    video.paused ? stopAmbient() : startAmbient();
  }));
  video.addEventListener('waiting', () => { root.classList.add('buffering'); noteStall(); });
  ['playing', 'canplay', 'seeked'].forEach((ev) => video.addEventListener(ev, () => root.classList.remove('buffering')));
  video.addEventListener('volumechange', () => { $('[data-a=mute]').innerHTML = video.muted || !video.volume ? I.mute : I.vol; vol.value = video.muted ? 0 : userVol(); H.LS.set('muted', video.muted); });
  video.addEventListener('timeupdate', onTime);
  setInterval(updQ, 2000);
  video.addEventListener('progress', drawBuffer);
  video.addEventListener('ended', onEnded);
  video.addEventListener('pause', () => { const d = video.duration; if (d && video.currentTime >= d - 1.2 && !video.loop) onEnded(); });
  document.addEventListener('fullscreenchange', () => root.classList.toggle('fs', document.fullscreenElement === root));
  seekBar();
  if (H.LS.get('eq', 'off') !== 'off') setEQ(H.LS.get('eq', 'off'));
}

function poke() {
  root.classList.add('show-ui'); root.classList.remove('hide-cursor'); clearTimeout(hideT);
  hideT = setTimeout(() => { if (!video.paused && !$('.ply-menu').classList.contains('open')) { root.classList.remove('show-ui'); root.classList.add('hide-cursor'); } }, 2600);
}
function osd(t) { const o = $('.ply-osd'); o.textContent = t; o.classList.add('show'); clearTimeout(osd.t); osd.t = setTimeout(() => o.classList.remove('show'), 700); }

/* ----- seeking (coalesced so held keys never stutter) ----- */
function seekTo(t, quiet) {
  const d = video.duration || 0; t = Math.max(0, d ? Math.min(d - 0.25, t) : t);
  seekTarget = t; drawTime(t);
  clearTimeout(seekT); seekT = setTimeout(() => { video.currentTime = seekTarget; seekTarget = null; }, quiet ? 0 : 140);
}
const now = () => (seekTarget != null ? seekTarget : video.currentTime);
function skip(s) { seekTo(now() + s); osd((s > 0 ? '+' : '') + s + 's'); poke(); }

function seekBar() {
  const seek = $('.seek'), tip = $('.seek-tip'), prev = $('.seek-tip .prev');
  const at = (e) => { const r = seek.getBoundingClientRect(); return Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)); };
  let drag = false;
  seek.addEventListener('pointerdown', (e) => { drag = true; seek.setPointerCapture(e.pointerId); seek.classList.add('drag'); seekTo(at(e) * (video.duration || 0), true); });
  seek.addEventListener('pointermove', (e) => { if (drag) { seekTo(at(e) * (video.duration || 0)); poke(); } });
  const end = () => { if (drag) { drag = false; seek.classList.remove('drag'); seekTo(now(), true); } }; seek.addEventListener('pointerup', end); seek.addEventListener('pointercancel', end);
  seek.addEventListener('pointermove', (e) => {
    const f = at(e), t = f * (video.duration || 0), r = seek.getBoundingClientRect(), ch = chapterAt(t);
    tip.style.left = Math.max(90, Math.min(r.width - 90, f * r.width)) + 'px';
    tip.querySelector('span').textContent = (ch ? ch.title + '  ·  ' : '') + H.fmtDur(t);
    if (sb) {
      const idx = Math.min(sb.count - 1, Math.floor((t * 1000) / sb.interval)), per = sb.cols * sb.rows;
      const sheet = Math.floor(idx / per), w = idx % per, col = w % sb.cols, row = Math.floor(w / sb.cols), sx = 176 / sb.w;
      prev.style.display = 'block'; prev.style.width = '176px'; prev.style.height = Math.round(sb.h * sx) + 'px';
      prev.style.backgroundImage = `url("${sb.url.replace('$M', sheet)}")`;
      prev.style.backgroundSize = `${sb.cols * sb.w * sx}px ${sb.rows * sb.h * sx}px`;
      prev.style.backgroundPosition = `-${col * sb.w * sx}px -${row * sb.h * sx}px`;
    } else prev.style.display = 'none';
  });
}
function drawBuffer() {
  const d = video.duration; if (!d || !video.buffered.length) return;
  let end = 0; for (let i = 0; i < video.buffered.length; i++) if (video.buffered.start(i) <= video.currentTime + 1) end = Math.max(end, video.buffered.end(i));
  $('.seek-buf').style.width = (end / d) * 100 + '%';
}
function drawMarks() {
  const d = video.duration || (cur && cur.lengthSeconds) || 0, m = $('.seek-marks'); if (!d) return;
  m.innerHTML = segs.map((s) => `<i class="seek-seg ${s.c}" style="left:${(s.a / d) * 100}%;width:${((s.b - s.a) / d) * 100}%"></i>`).join('') +
    chapters.slice(1).map((c) => `<i class="seek-chap" style="left:${(c.t / d) * 100}%"></i>`).join('');
}
const chapterAt = (t) => { let c = null; for (const x of chapters) if (x.t <= t) c = x; return c; };
function drawTime(t) {
  const d = video.duration || 0;
  if (d) { $('.seek-play').style.width = (t / d) * 100 + '%'; $('.seek-knob').style.left = (t / d) * 100 + '%'; }
  $('.time').textContent = H.fmtDur(t) + ' / ' + H.fmtDur(d);
  const ch = chapterAt(t); $('.chap-name').textContent = ch ? ch.title + ' ›' : '';
}
function onTime() {
  if (seekTarget != null) return;
  const t = video.currentTime, d = video.duration || 0;
  drawTime(t);
  for (const s of segs) if (H.sbOn(s.c) && t >= s.a && t < s.b - 0.3) { video.currentTime = s.b; H.toast('skipped ' + s.c.replace('_', ' ')); break; }
  if (cur && cur.nd && d && opts.getNext && Date.now() > blobCheckAt && fullyBuffered()) { blobCheckAt = Date.now() + 4000; const nx = opts.getNext(); if (nx && nx.nd) prefetchSong(nx.streamUrl || ('/nd/rest/stream?' + new URLSearchParams({ id: nx.ndId || String(nx.videoId).slice(3), format: 'raw' }))); }
  if (cur && cur.nd && d && !video.loop && H.LS.get('autoplay', true)) {
    const nx = d - t < 25 && opts.getNext ? opts.getNext() : null;
    if (nx && nx.nd) { if (!songBlobs.has(nx.streamUrl)) warm(nx.streamUrl || ('/nd/rest/stream?id=' + nx.ndId)); const xf = +H.LS.get('xfade', 0);
      if (xf > 0 && !xfStarted && t >= d - xf && nx.streamUrl) { xfStarted = true; endedFired = true; crossfadeTo(nx, xf); } }
  }
  clearTimeout(endT); if (d && t >= d - 1.5 && !video.loop) endT = setTimeout(() => { if (cur && !video.paused && video.currentTime >= d - 1.5) onEnded(); }, 2500);
  if (!histDone && t > 10 && cur) { histDone = true; opts.onWatched && opts.onWatched(cur.videoId); }
  if (cur && d && opts.onProgress) opts.onProgress(t, d);
  if (root.classList.contains('mini') && d) { const pg = document.querySelector('#player-dock .dock-prog i'); if (pg) pg.style.width = (t / d) * 100 + '%'; }
  renderCC(t); renderLyrics(t);
  if ('mediaSession' in navigator && d && navigator.mediaSession.setPositionState) { try { navigator.mediaSession.setPositionState({ duration: d, position: Math.min(t, d), playbackRate: video.playbackRate }); } catch {} }
}

/* ----- captions (own renderer: reliable + themed) ----- */
const decodeEnt = (t) => { const ta = document.createElement('textarea'); ta.innerHTML = t; return ta.value; };
function parseVTT(txt) {
  const out = []; const blocks = txt.replace(/\r/g, '').split('\n\n');
  const ts = (s) => { const p = s.trim().split(':'); return p.length === 3 ? +p[0] * 3600 + +p[1] * 60 + parseFloat(p[2]) : +p[0] * 60 + parseFloat(p[1]); };
  for (const b of blocks) {
    const lines = b.split('\n'); const i = lines.findIndex((l) => l.includes('-->')); if (i < 0) continue;
    const [a, z] = lines[i].split('-->'); const text = decodeEnt(lines.slice(i + 1).join('\n').replace(/<[^>]+>/g, '')).replace(/^\s*>>\s*/gm, '').replace(/\u00a0/g, ' ').trim(); if (!text) continue;
    out.push({ a: ts(a), b: ts(z.split(' ')[1] ? z.trim().split(' ')[0] : z), text });
  }
  // auto-generated tracks repeat the previous line; keep the newest line only
  for (let k = 1; k < out.length; k++) { const p = out[k - 1]; if (out[k].text.startsWith(p.text + '\n')) out[k].text = out[k].text.slice(p.text.length + 1); }
  return out;
}
async function loadCC(lang) {
  const c = ccList.find((x) => x.language_code === lang) || ccList.find((x) => x.language_code.startsWith(lang)) || ccList[0];
  if (!c) { cues = []; return false; }
  ccLang = c.language_code;
  for (const u of [c.url.startsWith('/api/v1/captions') ? '/companion' + c.url : null, c.url].filter(Boolean)) {
    try { const r = await fetch(u); const txt = r.ok ? await r.text() : ''; if (txt.startsWith('WEBVTT')) { cues = parseVTT(txt); if (cues.length) return true; } } catch {}
  }
  cues = []; return false;
}
async function setCC(on, lang) {
  if (on && !ccList.length) { H.toast('no captions for this video'); on = false; }
  if (on && (lang || !cues.length)) { if (!(await loadCC(lang || H.LS.get('ccLang', 'en')))) { H.toast('captions failed to load'); on = false; } }
  ccOn = on; H.LS.set('cc', on); if (lang) H.LS.set('ccLang', lang);
  $('[data-a=cc]').classList.toggle('on', on); renderCC(video.currentTime);
}
function renderCC(t) {
  const el = $('.ply-cc'); if (!ccOn || !cues.length) { el.textContent = ''; return; }
  const c = cues.filter((x) => t >= x.a && t <= x.b).pop(); const txt = c ? c.text : '';
  if (el.dataset.t !== txt) { el.dataset.t = txt; el.innerHTML = txt ? `<span>${escH(txt).replace(/\n/g, '<br>')}</span>` : ''; }
}

/* ----- lyrics (LRCLIB via the server, Apple-Music style) ----- */
function cleanTitle(v) {
  let t = v.title.replace(/\s*[\(\[][^)\]]*(official|video|audio|lyric|visuali[sz]er|4k|hd|mv|full song)[^)\]]*[\)\]]/gi, '').replace(/\|.*$/, '').trim();
  let a = (v.author || '').replace(/( - Topic|VEVO|Official)$/i, '').trim();
  const m = t.match(/^(.+?)\s+[-–—]\s+(.+)$/); if (m) { a = m[1].trim(); t = m[2].trim(); }
  t = t.replace(/\s+(ft\.?|feat\.?)\s.*$/i, '').trim();
  return { a, t };
}
const parseLRC = (txt) => (txt || '').split('\n').flatMap((l) => { const ts = [...l.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)]; const text = l.replace(/\[[^\]]*\]/g, '').trim(); return ts.map((m) => ({ t: +m[1] * 60 + +m[2], text })); }).filter((x) => x.text).sort((a, b) => a.t - b.t);
const getJSON = (u) => fetch(u).then((r) => (r.ok ? r.json() : null)).catch(() => null);
const near = (d, v) => !d || !v.lengthSeconds || Math.abs(d - v.lengthSeconds) <= 20;
const LYRIC_SOURCES = [
  ['your library', async (a, t, v) => {
    if (!v.nd) return null;
    const r = await getJSON('/nd/rest/getLyricsBySongId?f=json&id=' + encodeURIComponent(v.ndId)); const L = r && r['subsonic-response'] && r['subsonic-response'].lyricsList;
    const st = (L && L.structuredLyrics) || []; const syn = st.find((x) => x.synced && (x.line || []).length > 3);
    if (syn) return { sync: syn.line.map((l) => ({ t: (l.start || 0) / 1000, text: (l.value || '').trim() })).filter((x) => x.text) };
    const pl = st.find((x) => (x.line || []).length); return pl ? { plain: pl.line.map((l) => l.value).join('\n') } : null; }],
  ['LRCLIB', async (a, t, v) => { const x = await getJSON('/lrclib/api/get?' + new URLSearchParams({ track_name: t, artist_name: a, duration: v.lengthSeconds || '' })); return x && x.syncedLyrics && near(x.duration, v) ? { sync: parseLRC(x.syncedLyrics) } : x && x.plainLyrics ? { plain: x.plainLyrics } : null; }],
  ['LRCLIB', async (a, t, v) => {
    let l = await getJSON('/lrclib/api/search?' + new URLSearchParams({ track_name: t, artist_name: a })); if (!l || !l.length) l = await getJSON('/lrclib/api/search?' + new URLSearchParams({ q: t + ' ' + a })) || [];
    const s = l.filter((x) => x.syncedLyrics && near(x.duration, v)).sort((x, y) => Math.abs(x.duration - v.lengthSeconds) - Math.abs(y.duration - v.lengthSeconds))[0];
    if (s) return { sync: parseLRC(s.syncedLyrics) }; const p = l.find((x) => x.plainLyrics); return p ? { plain: p.plainLyrics } : null; }],
  ['NetEase', async (a, t, v) => {
    const r = await getJSON('/netease/api/search/get?' + new URLSearchParams({ s: t + ' ' + a, type: 1, limit: 6 })); const songs = (r && r.result && r.result.songs) || [];
    const norm = (x) => x.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
    const s = songs.find((x) => norm(x.name).includes(norm(t)) && near(x.duration / 1000, v)) || songs.find((x) => near(x.duration / 1000, v) && (x.artists || []).some((ar) => norm(a).includes(norm(ar.name)) || norm(ar.name).includes(norm(a))));
    if (!s) return null; const ly = await getJSON('/netease/api/song/lyric?' + new URLSearchParams({ id: s.id, lv: 1, tv: -1 }));
    const sync = parseLRC(ly && ly.lrc && ly.lrc.lyric).filter((x) => !/^(作词|作曲|编曲|制作人|词|曲)\s*[:：]/.test(x.text)); return sync.length > 3 ? { sync } : null; }],
  ['lyrics.ovh', async (a, t) => { const x = await getJSON('/lyricsovh/v1/' + encodeURIComponent(a) + '/' + encodeURIComponent(t)); return x && x.lyrics ? { plain: x.lyrics } : null; }],
];
async function loadLyrics(v) {
  lyr = []; lyrPlain = false; const btn = $('[data-a=lyrics]'); btn.hidden = true; const box = $('.lyrics'); box.innerHTML = ''; box.classList.remove('plain');
  const { a, t } = v.nd ? { a: v.author, t: v.title } : cleanTitle(v); let plain = null, plainSrc = '';
  for (const [name, fn] of LYRIC_SOURCES) {
    let r = null; try { r = await fn(a, t, v); } catch {}
    if (cur !== v) return;
    if (r && r.sync && r.sync.length > 3) { lyr = r.sync; box.innerHTML = lyr.map((l, i) => `<p data-i="${i}" data-t="${l.t}">${escH(l.text)}</p>`).join('') + `<p class="src">lyrics · ${name}</p>`; break; }
    if (r && r.plain && !plain) { plain = r.plain; plainSrc = name; }
  }
  if (!lyr.length && plain) { lyrPlain = true; lyr = [{ t: 0, text: '' }]; box.classList.add('plain'); box.innerHTML = plain.split('\n').map((l) => `<p>${escH(l) || '&nbsp;'}</p>`).join('') + `<p class="src">lyrics · ${plainSrc} · not synced</p>`; }
  if (!lyr.length) return;
  btn.hidden = false; if (H.LS.get('lyricsAuto', true) && root.classList.contains('aonly')) setLyrics(true);
}
function setLyrics(on) { lyrOn = on && lyr.length > 0; root.classList.toggle('lyr', lyrOn); $('[data-a=lyrics]').classList.toggle('on', lyrOn); if (lyrOn && !root.classList.contains('aonly')) audioOnly(true); renderLyrics(video.currentTime, true); }
function renderLyrics(t, force) {
  if (!lyrOn || lyrPlain) return; t -= lyrOff; let i = -1; for (let k = 0; k < lyr.length; k++) if (lyr[k].t <= t + 0.25) i = k; else break;
  const box = $('.lyrics'); if (box.dataset.i == i && !force) return; box.dataset.i = i;
  box.querySelectorAll('p[data-i]').forEach((p) => { const k = +p.dataset.i; p.className = k === i ? 'on' : k < i ? 'past' : ''; });
  const p = box.querySelector(`p[data-i="${Math.max(0, i)}"]`); if (p) box.scrollTo({ top: p.offsetTop - box.clientHeight * 0.38, behavior: 'smooth' });
}

function setLyrOff(v, quiet) {
  lyrOff = Math.round(v * 100) / 100; if (cur) { if (lyrOff) H.LS.set('lyrOff.' + cur.videoId, lyrOff); else H.LS.del('lyrOff.' + cur.videoId); }
  const el = root && root.querySelector('.lyr-off'); if (el) el.textContent = lyrOff ? (lyrOff > 0 ? '+' : '') + lyrOff.toFixed(2).replace(/0$/, '') + 's' : 'in sync';
  renderLyrics(video.currentTime, true); if (!quiet) osd(lyrOff ? 'lyrics ' + (lyrOff > 0 ? 'later ' : 'earlier ') + Math.abs(lyrOff).toFixed(2) + 's' : 'lyrics in sync');
}
/* ----- ambient from the actual video frames ----- */
const cv = document.createElement('canvas'); cv.width = 16; cv.height = 9; const cx = cv.getContext('2d', { willReadFrequently: true });
function sampleFrame() {
  if (!cur || video.paused || root.classList.contains('mini') || root.classList.contains('aonly') || video.readyState < 2) return;
  try {
    cx.drawImage(video, 0, 0, 16, 9); const d = cx.getImageData(0, 0, 16, 9).data; let r = 0, g = 0, b = 0, w = 0;
    for (let i = 0; i < d.length; i += 4) { const R = d[i], G = d[i + 1], B = d[i + 2], mx = Math.max(R, G, B), mn = Math.min(R, G, B), wt = 0.25 + (mx ? (mx - mn) / mx : 0) * 1.5; r += R * wt; g += G * wt; b += B * wt; w += wt; }
    let c = [r / w, g / w, b / w]; const mx = Math.max(...c) || 1, k = Math.min(1.8, 210 / mx); c = c.map((x) => Math.round(Math.min(255, x * k)));
    if (lastAmb && Math.abs(lastAmb[0] - c[0]) + Math.abs(lastAmb[1] - c[1]) + Math.abs(lastAmb[2] - c[2]) < 10) return;
    lastAmb = c; H.setAmbient(c.join(','));
  } catch { stopAmbient(); }
}
let lastAmb = null;
function startAmbient() { if (H.LS.get('liveAmbient', true) && !ambT) { lastAmb = null; sampleFrame(); setTimeout(sampleFrame, 120); ambT = setInterval(sampleFrame, 350); } }
function stopAmbient() { clearInterval(ambT); ambT = null; }

/* ----- loading ----- */
function parseChapters(desc) {
  const out = [], re = /^\s*(?:[-•▶]\s*)?\(?((?:\d{1,2}:)?\d{1,2}:\d{2})\)?\s*[-–—:|]?\s*(.+)$/;
  for (const line of (desc || '').split('\n')) { const m = line.match(re); if (m) out.push({ t: m[1].split(':').reduce((a, b) => a * 60 + +b, 0), title: m[2].trim().slice(0, 80) }); }
  out.sort((a, b) => a.t - b.t); return out.length >= 3 && out[0].t === 0 ? out : [];
}
function pickStoryboard(v) {
  const list = (v.storyboards || []).filter((s) => s.templateUrl && s.count); if (!list.length) return null;
  const s = list.reduce((b, x) => (Math.abs(x.width - 176) < Math.abs(b.width - 176) ? x : b));
  let url = s.templateUrl; if (url.startsWith('/')) url = location.origin + url;
  return { url, w: s.width, h: s.height, cols: s.storyboardWidth || 5, rows: s.storyboardHeight || 5, count: s.count, interval: s.interval || ((v.lengthSeconds * 1000) / s.count) };
}
async function sponsor(id) {
  try {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(id));
    const hex = [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 4);
    const cats = encodeURIComponent(JSON.stringify(['sponsor', 'selfpromo', 'interaction', 'intro', 'outro', 'preview', 'music_offtopic', 'filler']));
    const r = await fetch(`https://sponsor.ajay.app/api/skipSegments/${hex}?categories=${cats}`); if (!r.ok) return [];
    const me = (await r.json()).find((x) => x.videoID === id);
    return me ? me.segments.filter((s) => s.actionType === 'skip').map((s) => ({ a: s.segment[0], b: s.segment[1], c: s.category })) : [];
  } catch { return []; }
}
function mediaSession(v) {
  if (!('mediaSession' in navigator)) return;
  const ms = navigator.mediaSession;
  ms.metadata = new MediaMetadata({ title: v.title, artist: v.author, album: 'adi@yt', artwork: [{ src: location.origin + H.thumbOf(v, 'hqdefault'), sizes: '480x360', type: 'image/jpeg' }] });
  const h = { play: () => video.play(), pause: () => video.pause(), seekbackward: () => skip(-10), seekforward: () => skip(10),
    previoustrack: () => (opts.onPrev ? opts.onPrev() : seekTo(0)), nexttrack: () => goNext(), seekto: (d) => seekTo(d.seekTime, true) };
  for (const [k, f] of Object.entries(h)) { try { ms.setActionHandler(k, f); } catch {} }
}
async function load(v, o = {}) {
  if (!root) build();
  opts = o; cur = v; histDone = false; endedFired = false; xfStarted = false; clearInterval(fadeT);
  const g = v.replayGain || {}, gdb = H.LS.get('rgMode', 'track') === 'off' ? null : (H.LS.get('rgMode', 'track') === 'album' ? (g.albumGain ?? g.trackGain) : (g.trackGain ?? g.albumGain));
  rg = gdb == null ? 1 : Math.min(1, Math.pow(10, (gdb + (g.baseGain || 0)) / 20)); applyVol(); preAudio = null; stalls = []; clearTimeout(endT); segs = []; cues = []; lyr = []; ccList = v.captions || []; hideNext(); stopAmbient();
  clearTimeout(sleepT); sleepT = null; sleepAtEnd = false; seekTarget = null; setLyrics(false);
  const music = isMusic(v);
  lyrOff = 0; setTimeout(() => setLyrOff(+H.LS.get('lyrOff.' + v.videoId, 0) || 0, true), 0);
  root.classList.toggle('music', music); root.classList.remove('aonly', 'lyr');
  $('.ply-tt').textContent = v.title; $('.ply-ch').textContent = v.nd ? [v.author, v.album].filter(Boolean).join(' · ') : (v.author || '');
  $('.ply-art img').src = H.thumbOf(v, music ? 'hqdefault' : 'maxresdefault');
  const ct = v.nd ? { t: v.title, a: [v.author, v.album].filter(Boolean).join(' · ') } : music ? cleanTitle(v) : null; $('.art-t').textContent = ct ? ct.t : v.title; $('.art-a').textContent = ct ? ct.a : (v.author || '');
  chapters = parseChapters(v.description); sb = pickStoryboard(v);
  if (player) { await player.destroy().catch(() => {}); player = null; }
  if (v.nd) {
    video.poster = ''; video.src = songBlobs.get(v.streamUrl) || v.streamUrl; if (graph) graph.ctx.resume().catch(() => {});
    const fd = nextFade; nextFade = 0; if (fd > 0) fadeIn(fd);
    if (o.start) video.addEventListener('loadedmetadata', () => { video.currentTime = o.start; }, { once: true });
    video.playbackRate = 1; if (!o.paused) video.play().catch(() => {});
    mediaSession(v); loadLyrics(v); drawMarks(); audioOnly(true);
    return;
  }
  if (video.getAttribute('src')) { video.removeAttribute('src'); video.load(); }
  shaka.polyfill.installAll();
  player = new shaka.Player(); await player.attach(video);
  player.configure({ abr: { defaultBandwidthEstimate: 12e6, enabled: true, restrictions: { maxWidth: maxQ() >= 99999 ? Infinity : Math.round((maxQ() * 16) / 9) + 8 } },
    streaming: { bufferingGoal: 45, rebufferingGoal: 1, bufferBehind: 30 }, preferredAudioLanguage: 'en', preferredAudioRole: 'main',
    manifest: { disableVideo: (videoOff = !!(TOUCH && (o.audioOnly || (music && H.LS.get('musicAudioOnly', false))))) } });
  video.poster = H.thumbOf(v, 'maxresdefault');
  video.setAttribute('crossorigin', 'anonymous');
  try { await player.load('/companion/api/manifest/dash/id/' + v.videoId + '?local=true', o.start || null); }
  catch (e) {
    const f = (v.formatStreams || []).slice(-1)[0];
    if (f) { await player.unload().catch(() => {}); video.removeAttribute('crossorigin'); video.src = f.url; if (o.start) video.currentTime = o.start; H.toast('DASH failed — playing ' + (f.qualityLabel || 'fallback')); }
    else { H.toast('could not load video'); return; }
  }
  if (player) chooseAudio();
  if (H.LS.get('qMode', 'fixed') === 'fixed') {
    // first frames at 720p arrive in a fraction of the time; step up to full quality a moment later without a stall
    const top = maxQ(), me = cur;
    if (top > 720 && !videoOff) { pickQuality(720, true); video.addEventListener('playing', () => setTimeout(() => { if (cur === me && player) pickQuality(top, true, 1.5); }, 1800), { once: true }); }
    else pickQuality(top, true);
  }
  video.playbackRate = H.LS.get('rate', 1);
  if (!o.paused) video.play().catch(() => {});
  mediaSession(v);
  if (H.LS.get('cc', false) && ccList.length) setCC(true);
  sponsor(v.videoId).then((s) => { if (cur !== v) return; segs = s; drawMarks(); const n = s.filter((x) => H.sbOn(x.c)).length; if (n) H.toast(`sponsorblock: ${n} segment${n > 1 ? 's' : ''} will be skipped`); });
  if (music) loadLyrics(v);
  video.addEventListener('loadedmetadata', drawMarks, { once: true }); drawMarks();
  if (o.audioOnly || (music && H.LS.get('musicAudioOnly', false))) audioOnly(true);
}

/* ----- music engine: fades, crossfade, prewarm, EQ, karaoke ----- */
function fadeIn(sec) { clearInterval(fadeT); let k = 0; const steps = Math.max(1, Math.round(sec * 20)); applyVol(0); fadeT = setInterval(() => { k++; applyVol(Math.min(1, k / steps)); if (k >= steps) clearInterval(fadeT); }, 50); }
/* the next song downloads quietly in the background once this one is fully buffered, so it starts instantly */
const songBlobs = new Map(); let blobBusy = null, blobCheckAt = 0;
function prefetchSong(url) {
  if (!url || songBlobs.has(url) || blobBusy) return; blobBusy = url;
  fetch(url, { priority: 'low' }).then((r) => (r.ok ? r.blob() : null)).then((b) => {
    if (!b || b.size < 60000) return; songBlobs.set(url, URL.createObjectURL(b));
    for (const [k, u] of songBlobs) { if (songBlobs.size <= 3) break; if (video.src === u) continue; URL.revokeObjectURL(u); songBlobs.delete(k); }
  }).catch(() => {}).finally(() => { blobBusy = null; });
}
function fullyBuffered() { const d = video.duration, b = video.buffered; return !!(d && b.length && b.end(b.length - 1) >= d - 0.6); }
function warm(url) { if (!url || warmed === url) return; warmed = url; fetch(url, { headers: { Range: 'bytes=0-1048575' } }).then((r) => r.body && r.body.cancel()).catch(() => {}); }
function crossfadeTo(next, sec) {
  // the outgoing song keeps playing in a throwaway element and fades out while the main player starts the next one
  const tail = new Audio(); tail.preload = 'auto'; tail.src = (songBlobs.get(cur.streamUrl) || cur.streamUrl) + '#t=' + video.currentTime.toFixed(2); tail.volume = video.volume;
  const t0 = Date.now(); tail.play().then(() => {
    nextFade = sec; goNext();
    const iv = setInterval(() => { const f = 1 - (Date.now() - t0) / (sec * 1000); if (f <= 0) { clearInterval(iv); tail.pause(); tail.removeAttribute('src'); tail.load(); } else tail.volume = Math.max(0, Math.min(1, tail.volume, userVol() * f)); }, 60);
  }).catch(() => { goNext(); });
}
let graph = null;
/* 10-band graphic equalizer (ISO octave centres) with a protective preamp so boosts never clip */
const EQ_BANDS = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
const EQ_PRESETS = {
  off: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0], bass: [6, 5.5, 4.5, 2.5, 0.5, 0, 0, 0, 0, 0], warm: [3, 3, 2.5, 1.5, 0.5, 0, -0.5, -1, -1.5, -2],
  vocal: [-2, -2, -1, 0.5, 2, 3, 3, 2, 0.5, 0], treble: [0, 0, 0, 0, 0, 0.5, 1.5, 3, 4.5, 5.5], loud: [5, 4.5, 3, 0.5, -1, -1, 0.5, 2.5, 4, 4.5],
  acoustic: [2.5, 2.5, 2, 1, 1.5, 1.5, 2, 2.5, 2, 1.5], electronic: [4.5, 4, 1.5, 0, -1.5, 1, 0.5, 1.5, 4, 4.5], hiphop: [5, 4.5, 2, 3, -1, -1, 1.5, -0.5, 2, 3],
  classical: [4, 3.5, 2.5, 2, -1, -1, 0, 2, 3, 3.5], late: [-1, -1, 0, 1, 1.5, 1.5, 1, 0, -2, -3], airpods: [2, 2, 1, 0.5, 0, 0.5, 1.5, 2, 2.5, 2.5],
};
const EQ_NAMES = { off: 'Flat (off)', bass: 'Bass boost', warm: 'Warm', vocal: 'Vocals', treble: 'Treble boost', loud: 'Loudness', acoustic: 'Acoustic', electronic: 'Electronic', hiphop: 'Hip-hop', classical: 'Classical', late: 'Late night (soft)', airpods: 'AirPods Pro', custom: 'Custom' };
const eqCustom = () => { const c = H.LS.get('eqCustom', null); return Array.isArray(c) && c.length === 10 ? c : EQ_PRESETS.off.slice(); };
const eqValues = (name) => (name === 'custom' ? eqCustom() : EQ_PRESETS[name] || EQ_PRESETS.off);
function eqSliders(name) {
  const vals = eqValues(name || H.LS.get('eq', 'off')), lab = (f) => (f >= 1000 ? f / 1000 + 'k' : f);
  return `<div class="eq-ui"><div class="eq-bands">${EQ_BANDS.map((f, i) => `<label class="eq-band"><span class="eq-db mono">${vals[i] > 0 ? '+' : ''}${vals[i]}</span><input type="range" min="-12" max="12" step="0.5" value="${vals[i]}" data-eqband="${i}" aria-label="${lab(f)} Hz"><span class="eq-f mono">${lab(f)}</span></label>`).join('')}</div>
    <div class="eq-foot"><button type="button" data-eqreset class="eq-reset">Reset to flat</button><span class="eq-hint">Dragging a slider switches to Custom</span></div></div>`;
}
document.addEventListener('input', (e) => {
  const s = e.target.closest('[data-eqband]'); if (!s) return;
  const vals = eqValues(H.LS.get('eq', 'off')).slice(); vals[+s.dataset.eqband] = +s.value; H.LS.set('eqCustom', vals); setEQ('custom');
  const d = s.parentNode.querySelector('.eq-db'); if (d) d.textContent = (+s.value > 0 ? '+' : '') + s.value;
  document.querySelectorAll('[data-eqpreset]').forEach((x) => x.classList.toggle('sel', x.dataset.eqpreset === 'custom'));
});
document.addEventListener('click', (e) => {
  if (e.target.closest('[data-eqreset]')) { H.LS.set('eqCustom', EQ_PRESETS.off.slice()); setEQ('custom'); const ui = e.target.closest('.eq-ui'); if (ui) ui.outerHTML = eqSliders('custom'); return; }
  const p = e.target.closest('[data-eqpreset]'); if (!p) return;
  setEQ(p.dataset.eqpreset); document.querySelectorAll('[data-eqpreset]').forEach((x) => x.classList.toggle('sel', x === p));
  const ui = p.closest('.eq-panel') && p.closest('.eq-panel').querySelector('.eq-ui'); if (ui) ui.outerHTML = eqSliders(p.dataset.eqpreset);
});
function ensureGraph() {
  if (graph || !video) return graph;
  try {
    const ctx = new AudioContext(), src = ctx.createMediaElementSource(video);
    const filters = EQ_BANDS.map((f, i) => { const b = ctx.createBiquadFilter(); b.type = i === 0 ? 'lowshelf' : i === EQ_BANDS.length - 1 ? 'highshelf' : 'peaking'; b.frequency.value = f; b.Q.value = 1.1; return b; });
    const pre = ctx.createGain(); src.connect(pre); filters.reduce((a, b) => (a.connect(b), b), pre);
    const last = filters[filters.length - 1], out = ctx.createGain(), dry = ctx.createGain(), wet = ctx.createGain();
    // karaoke: vocals are usually centred, so left minus right removes most of them
    const split = ctx.createChannelSplitter(2), l = ctx.createGain(), r = ctx.createGain(), merge = ctx.createChannelMerger(2); r.gain.value = -1;
    last.connect(dry); last.connect(split); split.connect(l, 0); split.connect(r, 1); l.connect(wet); r.connect(wet); wet.connect(merge, 0, 0); wet.connect(merge, 0, 1);
    const analyser = ctx.createAnalyser(); analyser.fftSize = 256; analyser.smoothingTimeConstant = 0.8;
    dry.connect(out); merge.connect(out); out.connect(analyser); analyser.connect(ctx.destination); wet.gain.value = 0;
    graph = { ctx, filters, dry, wet, analyser, pre };
    video.addEventListener('play', () => ctx.resume().catch(() => {}));
  } catch { graph = null; }
  return graph;
}
function setEQ(name) {
  H.LS.set('eq', name); const vals = eqValues(name);
  if (!video) return;
  if (name === 'off' && !graph) return;
  const g = ensureGraph(); if (!g) return H.toast('equalizer unavailable in this browser');
  const t = g.ctx.currentTime; g.filters.forEach((f, i) => { f.gain.setTargetAtTime(vals[i], t, 0.03); });
  g.pre.gain.setTargetAtTime(Math.pow(10, -Math.max(0, ...vals) * 0.6 / 20), t, 0.03); g.ctx.resume().catch(() => {});
}
function setKaraoke(on) {
  if (!on && !graph) return; const g = ensureGraph(); if (!g) return;
  g.dry.gain.value = on ? 0 : 1; g.wet.gain.value = on ? 0.9 : 0; g.ctx.resume().catch(() => {}); osd(on ? 'karaoke on' : 'karaoke off'); karaoke = on;
}
let karaoke = false;

function fsPanel(on = !root.classList.contains('panel')) {
  root.classList.toggle('panel', on); if (!on) return;
  $('.fs-panel').innerHTML = '<div class="mh">up next</div>' + (opts.getPanel ? opts.getPanel() : '');
}
function updQ() { const b = root && root.querySelector('[data-a=qpill]'); if (!b) return; if (!player) { b.textContent = cur && cur.nd ? (cur.qualityText || '').split(' · ')[0] || 'FLAC' : 'auto'; return; } const a = player.getVariantTracks().find((t) => t.active); const q = qOf(a); b.textContent = (player.getConfiguration().abr.enabled ? 'auto ' : '') + (q ? (q >= 2160 ? '4K' : q + 'p') : ''); }
/* ----- quality ----- */
function pickQuality(q, quiet, margin) {
  if (!player) return;
  let tracks = player.getVariantTracks().filter((t) => t.height); const inLang = tracks.filter(langOK); if (inLang.length) tracks = inLang;
  const ok = tracks.filter((t) => qOf(t) <= q); const pool = ok.length ? ok : tracks;
  const best = Math.max(...pool.map(qOf));
  const t = pool.filter((x) => qOf(x) === best).sort((a, b) => b.bandwidth - a.bandwidth)[0];
  if (!t) return;
  player.configure({ abr: { enabled: false } }); if (margin) player.selectVariantTrack(t, true, margin); else player.selectVariantTrack(t, true);
  if (!quiet) osd(best + 'p');
}
function noteStall() {
  if (!player || video.currentTime < 3 || player.getConfiguration().abr.enabled) return;
  const n = Date.now(); stalls = stalls.filter((x) => n - x < 30000); stalls.push(n);
  if (stalls.length >= 3) { stalls = []; player.configure({ abr: { enabled: true } }); H.toast('network is struggling — switched to auto quality for this video'); }
}

/* ----- actions ----- */
function toggle() { if (!cur) return; video.paused ? video.play() : video.pause(); }
function fullscreen() { document.fullscreenElement ? document.exitFullscreen() : root.requestFullscreen().catch(() => {}); }
async function pip() { try { document.pictureInPictureElement ? await document.exitPictureInPicture() : await video.requestPictureInPicture(); } catch { H.toast('picture-in-picture unavailable'); } }
function setRate(r) { r = Math.max(0.25, Math.min(3, Math.round(r * 100) / 100)); video.playbackRate = r; H.LS.set('rate', r); osd(r + '×'); }
function audioOnly(on = !root.classList.contains('aonly')) {
  if (cur && cur.nd && !on) { H.toast('library tracks are audio only — press v for the music video'); return; }
  root.classList.toggle('aonly', on); if (!on) { root.classList.remove('lyr'); lyrOn = false; $('[data-a=lyrics]').classList.remove('on'); }
  if (on && H.LS.get('lyricsAuto', true) && lyr.length) { lyrOn = true; root.classList.add('lyr'); $('[data-a=lyrics]').classList.add('on'); renderLyrics(video.currentTime, true); }
  if (on) H.setAmbient(null, $('.ply-art img').src);
  if (!player) return;
  if (TOUCH && cur && !cur.nd && videoOff !== on) { reloadAV(on); osd(on ? 'audio only' : 'video'); return; }
  if (on) { if (!preAudio) { const a = player.getVariantTracks().find((t) => t.active); preAudio = { abr: player.getConfiguration().abr.enabled, q: qOf(a) }; } player.configure({ abr: { enabled: false } }); const low = player.getVariantTracks().filter(langOK).filter((t) => t.audioCodec).sort((a, b) => (a.height || 0) - (b.height || 0) || (b.audioBandwidth || 0) - (a.audioBandwidth || 0))[0]; if (low) player.selectVariantTrack(low, false); osd('audio only'); }
  else { const pa = preAudio; preAudio = null; if (!pa || pa.abr) player.configure({ abr: { enabled: true } }); else pickQuality(pa.q, true); osd('video'); }
}
/* phones: drop/restore the video stream entirely so audio keeps playing with the screen off and saves data */
async function reloadAV(off) {
  const v = cur, t = now(), was = !video.paused; videoOff = off;
  player.configure({ manifest: { disableVideo: off } });
  try { await player.load('/companion/api/manifest/dash/id/' + v.videoId + '?local=true', t); } catch { return; }
  if (cur !== v) return;
  if (!off && H.LS.get('qMode', 'fixed') === 'fixed') pickQuality(maxQ(), true);
  if (was) video.play().catch(() => {});
}
document.addEventListener('visibilitychange', () => {
  if (!TOUCH || !cur || cur.nd || !root || !H.LS.get('bgAudio', true)) return;
  if (document.hidden && !video.paused && !root.classList.contains('aonly') && !document.pictureInPictureElement) { bgAuto = true; audioOnly(true); }
  else if (!document.hidden && bgAuto) { bgAuto = false; audioOnly(false); }
});
function chapterJump(dir) {
  if (!chapters.length) return osd('no chapters');
  const t = now(); let i = chapters.findIndex((c, k) => t >= c.t && (k === chapters.length - 1 || t < chapters[k + 1].t));
  i = dir > 0 ? Math.min(chapters.length - 1, i + 1) : (t - chapters[Math.max(0, i)].t > 3 ? i : Math.max(0, i - 1));
  seekTo(chapters[i].t, true); osd(chapters[i].title);
}
function stats() {
  const s = $('.ply-stats'), on = !s.classList.contains('show'); s.classList.toggle('show', on); clearInterval(stats.t); if (!on) return;
  if (!player) { s.textContent = cur && cur.nd ? `source  your library (Octo)\nformat  ${cur.qualityText || '?'}\nfile    ${cur.path || ''}` : ''; return; }
  const tick = () => { const st = player.getStats(), v = player.getVariantTracks().find((t) => t.active) || {};
    s.textContent = `video   ${v.width || '?'}x${v.height || '?'} ${v.videoCodec || ''} ${v.frameRate ? Math.round(v.frameRate) + 'fps' : ''}\naudio   ${v.audioCodec || ''} ${v.language || ''}\nbitrate ${((v.bandwidth || 0) / 1e6).toFixed(2)} Mbps\nnetwork ${((st.estimatedBandwidth || 0) / 1e6).toFixed(1)} Mbps\nbuffer  ${(video.buffered.length ? video.buffered.end(video.buffered.length - 1) - video.currentTime : 0).toFixed(1)}s ahead\ndropped ${st.droppedFrames || 0} / ${st.decodedFrames || 0}`; };
  tick(); stats.t = setInterval(tick, 1000);
}
function menu(page = 'main') {
  const m = $('.ply-menu'); if (!player && !(cur && cur.nd)) return;
  const tracks = player ? player.getVariantTracks() : [], abr = player ? player.getConfiguration().abr.enabled : false, act = tracks.find((t) => t.active) || {};
  const heights = [...new Set(tracks.map(qOf).filter(Boolean))].sort((a, b) => b - a);
  const audios = player && player.getAudioLanguagesAndRoles ? player.getAudioLanguagesAndRoles() : [];
  const lang = (l) => { try { return new Intl.DisplayNames(['en'], { type: 'language' }).of(l); } catch { return l; } };
  const back = '<button data-m="main">‹ back</button>';
  const pages = {
    main: `<div class="mh">settings</div>
      ${cur.nd ? `<button data-x="none">Quality <span class="v">${escH(cur.qualityText || 'original')}</span></button>` : `<button data-m="quality">Quality <span class="v">${abr ? 'Auto · ' : ''}${qOf(act) || '?'}p</span></button>`}
      <button data-m="speed">Speed <span class="v">${video.playbackRate}×</span></button>
      <button data-m="captions">Captions <span class="v">${ccOn ? lang(ccLang) : 'off'}</span></button>
      ${audios.length > 1 ? `<button data-m="audio">Audio track <span class="v">${lang(act.language || '')}</span></button>` : ''}
      ${chapters.length ? `<button data-m="chapters">Chapters <span class="v">${chapters.length}</span></button>` : ''}
      <button data-m="sleep">Sleep timer <span class="v">${sleepAtEnd ? 'end of video' : sleepT ? 'on' : 'off'}</span></button>
      <button data-x="loop">Loop <span class="v">${video.loop ? 'on' : 'off'}</span></button>
      <button data-x="audio">Audio only <span class="v">${root.classList.contains('aonly') ? 'on' : 'off'}</span></button>
      ${lyr.length ? `<button data-x="lyrics">Lyrics <span class="v">${lyrOn ? 'on' : 'off'}</span></button>` : ''}
      ${isMusic(cur) ? `<button data-m="eq">Equalizer <span class="v">${EQ_NAMES[H.LS.get('eq', 'off')] || 'Flat'}</span></button><button data-x="karaoke">Karaoke — vocals down <span class="v">${karaoke ? 'on' : 'off'}</span></button>` : ''}
      <button data-x="stats">Stats for nerds</button>`,
    eq: back + `<div class="eq-panel"><div class="eq-presets">${[...Object.keys(EQ_PRESETS), 'custom'].map((k) => `<button type="button" data-eqpreset="${k}" class="${H.LS.get('eq', 'off') === k ? 'sel' : ''}">${EQ_NAMES[k]}</button>`).join('')}</div>${eqSliders()}</div>`,
    quality: back + `<button data-q="auto" class="${abr ? 'sel' : ''}">Auto <span class="v">up to ${H.LS.get('maxQ', 1440)}p</span></button>` + heights.map((h) => `<button data-q="${h}" class="${!abr && qOf(act) === h ? 'sel' : ''}">${h}p${h >= 2160 ? ' 4K' : h >= 1440 ? ' QHD' : h >= 1080 ? ' HD' : ''}</button>`).join(''),
    speed: back + [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3].map((r) => `<button data-r="${r}" class="${video.playbackRate === r ? 'sel' : ''}">${r}×</button>`).join(''),
    captions: back + `<button data-c="off" class="${!ccOn ? 'sel' : ''}">Off</button>` + ccList.map((x) => `<button data-c="${escH(x.language_code)}" class="${ccOn && ccLang === x.language_code ? 'sel' : ''}">${escH(x.label)}</button>`).join(''),
    audio: back + audios.map((a) => `<button data-al="${escH(a.language)}" data-ar="${escH(a.role || '')}" class="${act.language === a.language && (!aLang || !a.role || aLang.role === a.role) ? 'sel' : ''}">${escH(lang(a.language))}${a.role ? ' · ' + escH(a.role) : ''}</button>`).join(''),
    chapters: back + chapters.map((c) => `<button data-ch="${c.t}" class="${chapterAt(now()) === c ? 'sel' : ''}">${escH(c.title)} <span class="v">${H.fmtDur(c.t)}</span></button>`).join(''),
    sleep: back + [['off', 'Off'], [15, '15 min'], [30, '30 min'], [60, '60 min'], ['end', 'End of video']].map(([k, n]) => `<button data-s="${k}">${n}</button>`).join(''),
  };
  m.innerHTML = pages[page]; m.classList.add('open'); poke();
}
function onMenuClick(b) {
  const d = b.dataset;
  if (d.m) return menu(d.m);
  if (d.q) { preAudio = null; if (d.q === 'auto') { player.configure({ abr: { enabled: true } }); osd('auto'); } else pickQuality(+d.q); }
  if (d.r) setRate(+d.r);
  if (d.c) setCC(d.c !== 'off', d.c !== 'off' ? d.c : null);
  if (d.al !== undefined) { setLang(d.al, d.ar); osd('audio: ' + b.textContent); }
  if (d.ch) { seekTo(+d.ch, true); osd(b.firstChild.textContent.trim()); }
  if (d.s) { clearTimeout(sleepT); sleepT = null; sleepAtEnd = d.s === 'end'; if (+d.s) sleepT = setTimeout(() => { video.pause(); H.toast('sleep timer: paused'); sleepT = null; }, +d.s * 60000); H.toast('sleep timer: ' + b.textContent); }
  if (d.x === 'loop') { video.loop = !video.loop; osd('loop ' + (video.loop ? 'on' : 'off')); }
  if (d.x === 'audio') audioOnly();
  if (d.x === 'lyrics') setLyrics(!lyrOn);
  if (d.x === 'stats') stats();
  if (d.x === 'karaoke') setKaraoke(!karaoke);
  if (d.eq) { setEQ(d.eq); osd('EQ: ' + b.textContent); }
  if (d.eqpreset || d.eqreset !== undefined) return;
  $('.ply-menu').classList.remove('open');
}
function onClick(e) {
  const mb = e.target.closest('.ply-menu button'); if (mb) { e.stopPropagation(); return onMenuClick(mb); }
  const fp = e.target.closest('.fs-panel [data-href]'); if (fp) { e.stopPropagation(); root.classList.remove('panel'); opts.onPanelPick && opts.onPanelPick(fp.dataset.href); return; }
  const nb = e.target.closest('.ply-next button'); if (nb) { nb.dataset.n === 'go' ? goNext() : hideNext(); return; }
  const lp = e.target.closest('.lyrics p[data-t]'); if (lp) { if (e.shiftKey || e.altKey) return setLyrOff(video.currentTime - +lp.dataset.t); return seekTo(+lp.dataset.t + lyrOff, true); }
  const b = e.target.closest('[data-a]'); if (!b) { if (!e.target.closest('.ply-menu')) $('.ply-menu').classList.remove('open'); return; }
  const a = b.dataset.a; if (a !== 'menu' && a !== 'chapters') $('.ply-menu').classList.remove('open');
  ({ play: toggle, next: () => goNext(), prev: () => (opts.onPrev ? opts.onPrev() : seekTo(0, true)), 'lyr-minus': () => setLyrOff(lyrOff - 0.25), 'lyr-plus': () => setLyrOff(lyrOff + 0.25),
     'seg-song': () => { if (cur.nd) return; opts.onSong ? opts.onSong() : audioOnly(true); }, 'seg-video': () => { if (!cur.nd && !root.classList.contains('aonly')) return; opts.onVideo ? opts.onVideo() : audioOnly(false); },
     qpill: () => menu('quality'), panel: () => fsPanel(),
     mute: () => { video.muted = !video.muted; }, back10: () => skip(-10), fwd10: () => skip(10),
     cc: () => setCC(!ccOn), lyrics: () => setLyrics(!lyrOn), chapters: () => menu('chapters'),
     menu: () => ($('.ply-menu').classList.contains('open') ? $('.ply-menu').classList.remove('open') : menu()),
     mini: () => opts.onMini && opts.onMini(), theatre: () => opts.onTheatre && opts.onTheatre(), pip, fs: fullscreen })[a]?.();
}

/* ----- up next ----- */
function onEnded() {
  if (endedFired) return; endedFired = true; clearTimeout(endT);
  if (sleepAtEnd) { sleepAtEnd = false; H.toast('sleep timer: stopped at end'); return; }
  opts.onEnded && opts.onEnded();
  const n = opts.getNext && opts.getNext(); if (!n || !H.LS.get('autoplay', true)) return;
  if (cur && (cur.nd || isMusic(cur))) return goNext();
  let left = 6; const box = $('.ply-next');
  const draw = () => { box.innerHTML = `<div class="mono small" style="color:var(--accent)">up next in ${left}s</div><div class="row"><img alt="" src="${H.thumbOf(n)}"><div class="t">${escH(n.title)}</div></div><div class="row"><button class="pill xs on" data-n="go">Play now</button><button class="pill xs" data-n="x">Cancel</button></div>`; };
  draw(); box.classList.add('show'); nextT = setInterval(() => { left--; if (left <= 0) goNext(); else draw(); }, 1000);
}
function hideNext() { clearInterval(nextT); nextT = null; root && $('.ply-next').classList.remove('show'); }
function goNext() { hideNext(); const n = opts.getNext && opts.getNext(); if (n && opts.onNext) opts.onNext(n); }

/* ----- placement ----- */
function mount(slot) { if (!root) build(); slot.appendChild(root); root.classList.remove('mini'); }
function dock() {
  const d = document.getElementById('player-dock'); if (!root || !cur) return false;
  if (root.classList.contains('mini') && root.parentNode === d) { d.hidden = false; return true; }
  d.innerHTML = '<div class="dock-btns"><button type="button" data-d="open" aria-label="Back to video">⤢</button><button type="button" data-d="close" aria-label="Close mini player">✕</button></div>' +
    `<div class="dock-meta" data-d="open"><div class="dt">${escH(cur.title)}</div><div class="da">${escH(cur.author || '')}</div></div><button type="button" class="dock-b" data-d="play" aria-label="Play or pause">${video.paused ? I.play : I.pause}</button><button type="button" class="dock-b" data-d="next" aria-label="Next">${I.next}</button><div class="dock-prog"><i></i></div>`;
  d.appendChild(root); root.classList.add('mini'); d.hidden = false;
  d.onclick = (e) => { const b = e.target.closest('[data-d]'); if (!b) return; const a = b.dataset.d; if (a === 'close') stop(); else if (a === 'play') toggle(); else if (a === 'next') goNext(); else opts.onExpand && opts.onExpand(cur); };
  return true;
}
function undockIfAny() { document.getElementById('player-dock').hidden = true; }
async function stop() {
  hideNext(); clearTimeout(sleepT); clearInterval(stats.t); stopAmbient();
  if (player) { await player.destroy().catch(() => {}); player = null; }
  if (video) { video.pause(); video.removeAttribute('src'); video.load(); }
  cur = null; document.getElementById('player-dock').hidden = true; root && root.remove();
  if ('mediaSession' in navigator) navigator.mediaSession.metadata = null;
}

/* ----- keyboard ----- */
function key(e) {
  if (!cur) return false;
  const k = e.key;
  if (e.shiftKey && (k === 'ArrowLeft' || k === 'ArrowRight')) { chapterJump(k === 'ArrowRight' ? 1 : -1); return true; }
  const map = {
    k: toggle, ' ': toggle, j: () => skip(-10), l: () => skip(10), ArrowLeft: () => skip(-5), ArrowRight: () => skip(5),
    ArrowUp: () => { video.muted = false; H.LS.set('vol', Math.min(1, userVol() + 0.05)); applyVol(); osd(Math.round(userVol() * 100) + '%'); },
    ArrowDown: () => { H.LS.set('vol', Math.max(0, userVol() - 0.05)); applyVol(); osd(Math.round(userVol() * 100) + '%'); },
    m: () => { video.muted = !video.muted; osd(video.muted ? 'muted' : 'sound on'); }, f: fullscreen, p: pip,
    c: () => setCC(!ccOn).then(() => osd(ccOn ? 'captions on' : 'captions off')), y: () => { if (!lyr.length) return osd('no lyrics'); setLyrics(!lyrOn); },
    a: () => audioOnly(), r: () => { video.loop = !video.loop; osd('loop ' + (video.loop ? 'on' : 'off')); },
    '<': () => setRate(video.playbackRate - 0.25), '>': () => setRate(video.playbackRate + 0.25),
    ',': () => { if (video.paused) video.currentTime -= 1 / 30; }, '.': () => { if (video.paused) video.currentTime += 1 / 30; },
    '[': () => { if (lyr.length) setLyrOff(lyrOff - 0.25); }, ']': () => { if (lyr.length) setLyrOff(lyrOff + 0.25); },
    u: () => { if (document.fullscreenElement) fsPanel(); }, n: () => goNext(), N: () => goNext(), P: () => opts.onPrev && opts.onPrev(), t: () => opts.onTheatre && opts.onTheatre(), i: () => opts.onMini && opts.onMini(),
  };
  if (/^[0-9]$/.test(k) && video.duration) { seekTo((+k / 10) * video.duration, true); osd(k + '0%'); return true; }
  const fn = map[k]; if (!fn) return false;
  fn(); poke(); return true;
}

window.AdiPlayer = {
  init(h) { H = h; },
  load, mount, dock, stop, key, undockIfAny,
  pause() { video && video.pause(); }, play() { video && video.play().catch(() => {}); }, toggle() { toggle(); }, next() { goNext(); }, prev() { opts.onPrev ? opts.onPrev() : seekTo(0, true); },
  seekAbs(t) { if (video) seekTo(t, true); }, setVol(x) { H.LS.set('vol', x); if (video) video.muted = false; applyVol(); const r = root && root.querySelector('.vol input'); if (r) r.value = x; }, get opts() { return opts; }, lyrics(on) { setLyrics(on ?? !lyrOn); }, get hasLyrics() { return lyr.length > 0; },
  get current() { return cur; }, get el() { return root; }, get video() { return video; },
  get playing() { return !!cur && video && !video.paused; },
  seekTo(t) { if (video) { seekTo(t, true); video.play().catch(() => {}); } },
  isMusic, cleanTitle, setEQ, eqSliders, EQ_NAMES, warm, getAnalyser() { const g = ensureGraph(); if (g) g.ctx.resume().catch(() => {}); return g && g.analyser; }, get currentTime() { return video ? video.currentTime : 0; }, audioOnly: (on) => audioOnly(on), get audioMode() { return !!root && root.classList.contains('aonly'); },
};
})();
