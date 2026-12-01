/* adi@tv code backdrop: slow-scrolling real snippets from the JellsTrip stack, with scene changes.
   Self-contained. Off with ?code=0 or localStorage codebg=0. Pauses when the tab is hidden. */
(function () {
  'use strict';
  try { if (/[?&]code=0/.test(location.search) || localStorage.getItem('codebg') === '0') return; } catch (e) {}
  var W = 960, H = 540, FS = 15, LH = 20;
  var c = document.createElement('canvas'); c.id = 'codebg'; c.width = W; c.height = H; c.setAttribute('aria-hidden', 'true');
  var st = document.getElementById('stage'); document.body.insertBefore(c, st || null);
  var g = c.getContext('2d'); if (!g) return;

  var SNIP = [
    ['hub.py', 'def route(msg):\n    if msg["type"] == "play":\n        return store("/tvcmd", {"cmd": "playnow", **msg})\n    if msg["type"] == "ctl":\n        return store("/tvcmd", msg["cmd"])\n    raise Unrouted(msg)'],
    ['Playback.kt', 'fun automixStep(pos: Long, dur: Long) {\n    val left = dur - pos\n    if (left < XFADE_MS && !mixing) startMix()\n    fader.volume = sin(t * PI / 2).toFloat()\n    main.volume  = cos(t * PI / 2).toFloat()\n}'],
    ['Caddyfile', 'handle_path /nd/* {\n    import /certs/nd-auth.caddy\n    reverse_proxy 192.168.1.90:5274\n}\nhandle_path /hub/* {\n    reverse_proxy jellstrip-hub:8098\n}'],
    ['tv.js', 'async function poll() {\n  for (;;) {\n    const r = await fetch("/store/tvcmd?wait=25");\n    if (r.ok) onCmd(await r.json());\n  }\n}'],
    ['docker-compose.yml', 'services:\n  navidrome:\n    image: deluan/navidrome\n    restart: unless-stopped\n  invidious:\n    image: quay.io/invidious/invidious\n  jellstrip-hub:\n    build: ./hub'],
    ['Connect.kt', 'fun handOff(d: Dev) {\n    shared = true\n    hub.send(d.id, "play", queue.map { it.id }, index, pos)\n    Playback.pause()\n}'],
    ['~', '$ ssh root@192.168.1.200\n$ pct exec 101 -- docker ps\nnavidrome      Up 3 days\ninvidious      Up 3 days\njellstrip-hub  Up 3 days\n$ tailscale status | grep -c active\n7'],
    ['sync.sh', 'rsync -a --delete ./music/ nas:/tank/music/\ncurl -s localhost:5274/rest/startScan\necho "scan started $(date +%T)"'],
    ['lyrics.js', 'const lines = lrc.split("\\n").map(l => {\n  const m = /\\[(\\d+):(\\d+\\.\\d+)\\](.*)/.exec(l);\n  return { t: +m[1] * 60 + +m[2], s: m[3] };\n});\nlet i = lines.findIndex(l => l.t > now) - 1;'],
    ['main.swift', 'func handle(_ m: [String: Any]) {\n    switch m["type"] as? String {\n    case "play": open(hubplay(m))\n    case "ctl":  media.send(m["cmd"] as! String)\n    default: break\n    }\n}']
  ];
  var KW = /\b(def|return|if|else|for|fun|val|var|const|let|async|await|import|switch|case|func|raise|handle_path|echo|services|image|build|restart)\b/g;
  var order = [], lines = [], y = 0, speed = 0.18, scene = 0, sceneT = 0, glitch = 0, tick = 0, last = 0, run = true;
  function shuffle() { order = SNIP.map(function (_, i) { return i; }).sort(function () { return Math.random() - .5; }); }
  shuffle();
  var cur = null, ci = 0, typed = '', typeLine = null;
  function nextSnip() { if (!order.length) shuffle(); cur = SNIP[order.pop()]; ci = 0; typed = ''; lines.push({ t: '// ' + cur[0], k: 'cm' }); lines.push({ t: '', k: '' }); typeLine = { t: '', k: 'code' }; lines.push(typeLine); }
  function pushHex() { var s = '', i; for (i = 0; i < 16; i++) s += ('0' + Math.floor(Math.random() * 256).toString(16)).slice(-2) + ' '; return { t: (Math.floor(Math.random() * 65535) + 0x10000).toString(16) + '  ' + s, k: 'hex' }; }
  var pal = { cm: 'rgba(110,118,150,.55)', code: 'rgba(205,210,235,.62)', kw: 'rgba(255,176,70,.80)', hex: 'rgba(76,201,240,.42)', str: 'rgba(48,209,88,.62)' };
  nextSnip();

  function typeStep() {
    if (!cur) return;
    var src = cur[1];
    if (ci >= src.length) { if (Math.random() < .02) { cur = null; setTimeout(nextSnip, 1500); } return; }
    var n = 1 + (Math.random() < .35 ? 1 : 0), ch;
    while (n-- && ci < src.length) { ch = src.charAt(ci++); if (ch === '\n') { typeLine = { t: '', k: 'code' }; lines.push(typeLine); } else typeLine.t += ch; }
    if (lines.length > 60) lines.shift();
  }
  function drawLine(txt, k, x, yy) {
    if (k === 'cm' || k === 'hex') { g.fillStyle = pal[k]; g.fillText(txt, x, yy); return; }
    var re = /("[^"]*"|'[^']*')|\b(def|return|if|else|for|fun|val|var|const|let|async|await|import|switch|case|func|raise|handle_path|echo|services|image|build|restart)\b/g, i = 0, m, w;
    while ((m = re.exec(txt))) {
      if (m.index > i) { g.fillStyle = pal.code; g.fillText(txt.slice(i, m.index), x + i * 9, yy); }
      g.fillStyle = m[1] ? pal.str : pal.kw; g.fillText(m[0], x + m.index * 9, yy); i = m.index + m[0].length;
    }
    if (i < txt.length) { g.fillStyle = pal.code; g.fillText(txt.slice(i), x + i * 9, yy); }
  }
  function frame(ts) {
    if (!run) return; requestAnimationFrame(frame);
    if (ts - last < 66) return; last = ts; tick++; sceneT++;
    g.clearRect(0, 0, W, H); g.font = FS + 'px ui-monospace,Menlo,Consolas,monospace'; g.textBaseline = 'top';
    if (sceneT > 900) { sceneT = 0; scene = (scene + 1) % 3; }       // ~60s per scene
    var fade = Math.min(1, sceneT / 20, (900 - sceneT) / 20);
    g.globalAlpha = Math.max(.0, fade);
    if (scene === 0) {                                              // terminal that types real code
      typeStep(); if (tick % 2 === 0) { var x0 = 36, ytop = H - 34 - Math.min(lines.length, 24) * LH, i, a = lines.slice(-24);
        for (i = 0; i < a.length; i++) drawLine(a[i].t, a[i].k, x0, ytop + i * LH); }
      var cx = 36 + ((typeLine && typeLine.t.length) || 0) * 9, cy = H - 34 - LH; if (tick % 14 < 8) { g.fillStyle = 'rgba(255,176,70,.85)'; g.fillRect(cx, cy, 8, FS + 2); }
    } else if (scene === 1) {                                       // hex dump stream
      if (tick % 3 === 0) { lines.push(pushHex()); if (lines.length > 60) lines.shift(); }
      var a2 = lines.slice(-26), j, yy2; for (j = 0; j < a2.length; j++) { yy2 = 20 + j * LH; var o = a2[j].k === 'hex' ? a2[j] : { t: a2[j].t, k: a2[j].k }; drawLine(o.t, a2[j].k === 'hex' ? 'hex' : 'cm', 36, yy2); }
    } else {                                                        // rain of single glyphs in cyan/amber
      if (!frame.cols) { frame.cols = []; for (var q = 0; q < 64; q++) frame.cols.push({ y: Math.random() * H, v: 2 + Math.random() * 5 }); }
      var GL = '01{}[]<>/=;#$%&', k2, col, gy; for (k2 = 0; k2 < frame.cols.length; k2++) { col = frame.cols[k2]; col.y += col.v; if (col.y > H + 80) { col.y = -20; col.v = 2 + Math.random() * 5; }
        for (gy = 0; gy < 7; gy++) { g.fillStyle = gy === 0 ? 'rgba(255,176,70,.7)' : 'rgba(76,201,240,' + (.34 - gy * .045) + ')'; g.fillText(GL.charAt((k2 * 7 + gy + tick) % GL.length), k2 * 15 + 6, col.y - gy * LH); } }
    }
    g.globalAlpha = 1;
    if (glitch > 0) { glitch--; var gy2 = Math.random() * H; g.fillStyle = 'rgba(76,201,240,.10)'; g.fillRect(0, gy2, W, 2 + Math.random() * 3); }
    else if (Math.random() < .004) glitch = 3 + Math.floor(Math.random() * 4);
  }
  document.addEventListener('visibilitychange', function () { var v = !document.hidden; if (v && !run) { run = true; requestAnimationFrame(frame); } else if (!v) run = false; });
  requestAnimationFrame(frame);
})();
