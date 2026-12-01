/* YouTube throttles big ranged requests (~2.4 Mbps) but serves small ones at full speed.
   Split every large video segment into 1 MB pieces fetched in parallel. */
(function () {
  if (!window.shaka || !shaka.net || !shaka.net.HttpFetchPlugin) return;
  const NE = shaka.net.NetworkingEngine, base = shaka.net.HttpFetchPlugin.parse, CH = 1 << 20, PAR = 4;
  function plugin(uri, req, type, progress, headersReceived, cfg) {
    const h = req.headers || {}, rg = h.Range || h.range, m = rg && /bytes=(\d+)-(\d+)/.exec(rg);
    if (!m || !/videoplayback/.test(uri)) return base(uri, req, type, progress, headersReceived, cfg);
    const a = +m[1], b = +m[2];
    if (b - a + 1 <= CH * 1.5) return base(uri, req, type, progress, headersReceived, cfg);
    const ctl = new AbortController(), parts = [];
    for (let s = a; s <= b; s += CH) parts.push([s, Math.min(b, s + CH - 1)]);
    const out = new Uint8Array(b - a + 1), t0 = Date.now(); let next = 0, got = 0;
    const hdr = {}; for (const k in h) if (k.toLowerCase() !== 'range') hdr[k] = h[k];
    const worker = async () => {
      while (next < parts.length) {
        const [s, e] = parts[next++];
        for (let tries = 0; ; tries++) {
          try {
            const r = await fetch(uri, { headers: Object.assign({}, hdr, { Range: `bytes=${s}-${e}` }), signal: ctl.signal });
            if (!r.ok) throw new Error('HTTP ' + r.status);
            const buf = new Uint8Array(await r.arrayBuffer()); out.set(buf.subarray(0, e - s + 1), s - a); got += buf.length;
            break;
          } catch (err) { if (ctl.signal.aborted || tries >= 3) throw err; await new Promise((r) => setTimeout(r, 300 * (tries + 1))); }
        }
      }
    };
    const p = Promise.all(Array.from({ length: Math.min(PAR, parts.length) }, worker))
      .then(() => { if (progress) try { progress(Date.now() - t0, out.length, 0); } catch {} return { uri, originalUri: uri, data: out.buffer, headers: {}, status: 206, fromCache: false, timeMs: Date.now() - t0 }; })
      .catch((e) => { throw new shaka.util.Error(shaka.util.Error.Severity.RECOVERABLE, shaka.util.Error.Category.NETWORK, shaka.util.Error.Code.HTTP_ERROR, uri, e, type); });
    return new shaka.util.AbortableOperation(p, () => { ctl.abort(); return Promise.resolve(); });
  }
  const pr = (NE.PluginPriority && NE.PluginPriority.APPLICATION) || 3;
  NE.registerScheme('https', plugin, pr, true); NE.registerScheme('http', plugin, pr, true);
})();
