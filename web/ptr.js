/* adi@yt: pull down at the top of any page to refresh it */
(() => {
  const st = document.createElement('style');
  st.textContent = '#ptr{position:fixed;top:calc(env(safe-area-inset-top,0px) + 8px);left:50%;width:38px;height:38px;margin-left:-19px;border-radius:50%;background:#1c1c1e;border:1px solid rgba(255,255,255,.12);z-index:99999;opacity:0;display:flex;align-items:center;justify-content:center;transform:translateY(-60px);pointer-events:none;box-shadow:0 8px 24px -8px #000}#ptr i{width:16px;height:16px;border-radius:50%;border:2px solid #8e8e93;border-top-color:transparent}#ptr.go i{border-color:#fff;border-top-color:transparent}#ptr.spin{transition:transform .25s;transform:translateY(46px)!important;opacity:1!important}#ptr.spin i{animation:ptrs .7s linear infinite;border-color:#d71921;border-top-color:transparent}#ptr.back{transition:transform .3s,opacity .3s}@keyframes ptrs{to{transform:rotate(360deg)}}html,body{overscroll-behavior-y:contain}';
  document.head.appendChild(st);
  const ind = document.createElement('div'); ind.id = 'ptr'; ind.innerHTML = '<i></i>'; document.body.appendChild(ind);
  const T = 74; let y0 = null, dy = 0, busy = false;
  const top = () => (document.scrollingElement || document.documentElement).scrollTop <= 0 && (!document.getElementById('view') || document.getElementById('view').scrollTop <= 0);
  const off = (e) => e.target.closest && e.target.closest('input,textarea,video,.hrow,.chips,.np,.player,.sheet,.modal,[data-noptr]') || document.body.classList.contains('np-open');
  const refresh = () => {
    try { Object.keys(sessionStorage).forEach((k) => { if (/brain|feed|rec|home/i.test(k)) sessionStorage.removeItem(k); }); } catch {}
    try { window.__rec = null; } catch {}
    try { if (typeof route === 'function') return Promise.resolve(route()); } catch {}
    location.reload(); return new Promise(() => {});
  };
  addEventListener('touchstart', (e) => { y0 = !busy && e.touches.length === 1 && top() && !off(e) ? e.touches[0].clientY : null; dy = 0; ind.classList.remove('back'); }, { passive: true });
  addEventListener('touchmove', (e) => { if (y0 == null) return; dy = e.touches[0].clientY - y0; if (dy <= 0 || !top()) { ind.style.opacity = 0; return; }
    const d = Math.min(dy * 0.45, 64); ind.style.transform = `translateY(${d - 46}px) rotate(${dy * 2.2}deg)`; ind.style.opacity = Math.min(dy / T, 1); ind.classList.toggle('go', dy > T); }, { passive: true });
  addEventListener('touchend', () => { if (y0 == null) return; y0 = null; ind.classList.add('back');
    if (dy > T) { busy = true; ind.classList.add('spin'); if (navigator.vibrate) navigator.vibrate(8);
      Promise.race([refresh(), new Promise((r) => setTimeout(r, 4000))]).catch(() => {}).finally(() => setTimeout(() => { ind.classList.remove('spin', 'go'); ind.style.transform = ''; ind.style.opacity = 0; busy = false; }, 400)); }
    else { ind.style.transform = ''; ind.style.opacity = 0; } });
})();
