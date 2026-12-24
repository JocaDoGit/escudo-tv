// YouTube Shorts: auto-rolagem (opção do painel da extensão, vem desligada).
// Ao terminar um Short, passa para o próximo. Se o vídeo travar, tenta passar.
// Só recarrega a página quando não há mais Shorts para onde ir.
// Roda no contexto da página; a opção chega pelo localStorage (gravada pelo youtube.js).
(() => {
  'use strict';

  const enabled = () => { try { return localStorage.getItem('yt-pref-as') === '1'; } catch (e) { return false; } };
  const onShorts = () => /^\/shorts(\/|$)/i.test(location.pathname);

  let lastHref = null;
  let lastTime = -1;
  let lastProgress = Date.now();
  let advancing = false;

  const reset = () => { lastTime = -1; lastProgress = Date.now(); };

  // O Short que está na tela (o YouTube deixa vários <video> carregados)
  const activeVideo = () => {
    const vids = [...document.querySelectorAll('video')].filter((v) => {
      const r = v.getBoundingClientRect();
      return r.width > 50 && r.height > 50 && r.bottom > 0 && r.top < innerHeight;
    });
    return vids.find((v) => !v.paused) || vids[0] || null;
  };

  const scrollBoxOf = (el) => {
    const known = document.querySelector('#shorts-inner-container');
    if (known && known.scrollHeight > known.clientHeight + 10) return known;
    for (let p = el && el.parentElement; p && p !== document.body; p = p.parentElement) {
      const oy = getComputedStyle(p).overflowY;
      if ((oy === 'auto' || oy === 'scroll') && p.scrollHeight > p.clientHeight + 10) return p;
    }
    return document.scrollingElement || document.documentElement;
  };

  const atBottom = (box) => box.scrollTop + box.clientHeight >= box.scrollHeight - 5;

  const pushNext = (v, attempt) => {
    if (attempt === 0) {
      // 1) seta "próximo vídeo" ao lado do Short
      const btn = document.querySelector('#navigation-button-down button, #navigation-button-down ytd-button-renderer, '
        + 'button[aria-label*="próximo" i], button[aria-label*="next video" i]');
      if (btn) { btn.click(); return; }
      // 2) tecla ↓ (o YouTube no computador usa para trocar de Short)
      const target = document.activeElement && document.activeElement !== document.body ? document.activeElement : document;
      const opts = { key: 'ArrowDown', code: 'ArrowDown', keyCode: 40, which: 40, bubbles: true, cancelable: true };
      try { target.dispatchEvent(new KeyboardEvent('keydown', opts)); target.dispatchEvent(new KeyboardEvent('keyup', opts)); } catch (e) {}
      return;
    }
    // 3) segunda tentativa: rola a lista uma tela para baixo
    const box = scrollBoxOf(v);
    box.scrollBy({ top: box.clientHeight || innerHeight, behavior: 'auto' });
  };

  const reloadShorts = () => {
    // proteção: no máximo uma atualização a cada 30 s
    let last = 0;
    try { last = parseInt(sessionStorage.getItem('escudo-shorts-reload') || '0', 10); } catch (e) {}
    if (Date.now() - last < 30000) return;
    try { sessionStorage.setItem('escudo-shorts-reload', String(Date.now())); } catch (e) {}
    location.href = location.origin + '/shorts/';
  };

  const goNext = () => {
    if (advancing) return;
    advancing = true;
    const before = location.href;
    const v = activeVideo();
    pushNext(v, 0);
    setTimeout(() => {
      if (location.href !== before) { advancing = false; reset(); return; }
      pushNext(v, 1);
      setTimeout(() => {
        advancing = false;
        if (location.href !== before) { reset(); return; }
        // não mudou: só atualiza se a lista de Shorts acabou
        if (atBottom(scrollBoxOf(v))) reloadShorts();
        reset();
      }, 2500);
    }, 2500);
  };

  document.addEventListener('ended', (e) => {
    if (e.target instanceof HTMLVideoElement && enabled() && onShorts()) goNext();
  }, true);

  setInterval(() => {
    if (!enabled() || !onShorts()) { lastHref = null; return; }
    const v = activeVideo();
    if (!v) return;
    if (location.href !== lastHref) { lastHref = location.href; reset(); }
    if (v.loop) v.loop = false; // sem repetir: deixa o Short terminar
    const d = v.duration, t = v.currentTime;
    if (isFinite(d) && d > 0) {
      // terminou (ou voltou ao começo depois de passar de 80%)
      if (v.ended || d - t < 0.4 || (lastTime > d * 0.8 && t < 1)) { goNext(); return; }
    }
    if (v.paused) { lastProgress = Date.now(); lastTime = t; return; } // pausado por você: não mexe
    if (Math.abs(t - lastTime) >= 0.05) { lastTime = t; lastProgress = Date.now(); return; }
    // travou: tempo parado por 8 s com o vídeo "tocando"
    if (Date.now() - lastProgress > 8000) { lastProgress = Date.now(); goNext(); }
  }, 1000);
})();
