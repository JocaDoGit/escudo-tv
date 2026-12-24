// Escudo TV — bloqueador injetado na interface de TV do YouTube.
// Camada 1: apaga a lista de comerciais dos dados do vídeo antes do player ler.
// Camada 2: apaga e fecha o aviso de "bloqueador não permitido".
// Camada 3: se algum comercial passar, acelera, tira o som e pula.
(() => {
  'use strict';
  if (window.__escudoTV) return;
  window.__escudoTV = true;
  if (!/(^|\.)youtube\.com$/.test(location.hostname)) return;
  const MODE = window.__escudoMode === 'mobile' ? 'mobile' : 'tv';

  // ================= Camada 1 + 2: limpar os dados do vídeo =================
  const AD_KEYS = ['adPlacements', 'adSlots', 'playerAds', 'adBreakHeartbeatParams', 'adBreakParams'];

  const pruneOne = (t) => {
    if (!t || typeof t !== 'object') return false;
    let hit = false;
    for (const k of AD_KEYS) {
      if (Object.prototype.hasOwnProperty.call(t, k)) { delete t[k]; hit = true; }
    }
    const mr = t.auxiliaryUi && t.auxiliaryUi.messageRenderers;
    if (mr && mr.enforcementMessageViewModel) { delete mr.enforcementMessageViewModel; hit = true; }
    return hit;
  };
  const prune = (o) => {
    if (!o || typeof o !== 'object') return o;
    pruneOne(o);
    pruneOne(o.playerResponse);
    if (o.response) pruneOne(o.response.playerResponse);
    if (Array.isArray(o)) o.forEach((x) => { if (x && typeof x === 'object') { pruneOne(x); pruneOne(x.playerResponse); } });
    return o;
  };
  const looksNative = (fn, name) => {
    try { Object.defineProperty(fn, 'toString', { value: () => `function ${name}() { [native code] }` }); } catch (e) {}
    return fn;
  };

  const origParse = JSON.parse;
  JSON.parse = looksNative(function parse(...args) {
    const r = origParse.apply(this, args);
    try { prune(r); } catch (e) {}
    return r;
  }, 'parse');

  if (window.Response && Response.prototype.json) {
    const origJson = Response.prototype.json;
    Response.prototype.json = looksNative(function json() {
      return origJson.call(this).then((r) => { try { prune(r); } catch (e) {} return r; });
    }, 'json');
  }

  for (const name of ['ytInitialPlayerResponse', 'playerResponse']) {
    let value;
    try {
      Object.defineProperty(window, name, { configurable: true, get: () => value, set: (v) => { value = prune(v); } });
    } catch (e) {}
  }

  // ================= Camada 2b: fechar o aviso se aparecer =================
  const ENFORCEMENT = 'ytd-enforcement-message-view-model, ytlr-enforcement-message-view-model, [class*="enforcement-message" i]';
  const closeEnforcement = () => {
    const msg = document.querySelector(ENFORCEMENT);
    if (!msg) return;
    const box = msg.closest('tp-yt-paper-dialog, ytlr-overlay-panel-renderer, ytlr-dialog-renderer, [role="dialog"]') || msg;
    box.remove();
    document.querySelectorAll('tp-yt-iron-overlay-backdrop').forEach((b) => b.remove());
    const v = document.querySelector('video');
    if (v && v.paused) { try { v.play(); } catch (e) {} }
  };


  // ================= Encaixar a imagem na tela =================
  // Modo vem do menu do app: 'auto' ou uma porcentagem (100, 95, 90...)
  const fitMode = () => { try { return localStorage.getItem('escudo-fit') || 'auto'; } catch (e) { return 'auto'; } };
  let fitting = false;
  const fitScreen = () => {
    if (MODE !== 'tv') return;
    const de = document.documentElement;
    const body = document.body;
    if (!de || !body || fitting) return;
    fitting = true;
    // impede a página inteira de "subir" quando o foco vai para baixo
    if (window.scrollX || window.scrollY) window.scrollTo(0, 0);
    de.style.setProperty('overflow', 'hidden', 'important');
    body.style.setProperty('overflow', 'hidden', 'important');

    const mode = fitMode();
    de.style.transform = '';
    const vw = window.innerWidth, vh = window.innerHeight;
    // só a altura importa: as fileiras de vídeos passam da largura de propósito
    const h = Math.max(de.scrollHeight, body.scrollHeight, vh);
    let s = Math.max(0.6, Math.min(1, vh / h));          // encaixe automático
    if (mode !== 'auto') {
      const pct = Math.min(100, Math.max(50, parseInt(mode, 10) || 100)) / 100;
      s *= pct;                                           // margem extra para TVs que cortam as bordas
    }
    if (s > 0.995) s = 1;
    if (s < 1) {
      const tx = (vw - vw * s) / 2;
      const ty = Math.max(0, (vh - h * s) / 2);
      de.style.transformOrigin = '0 0';
      de.style.transform = `translate(${tx}px, ${ty}px) scale(${s})`;
      de.style.background = '#000';
    }
    fitting = false;
  };
  window.__escudoFit = fitScreen;
  window.addEventListener('resize', fitScreen);
  if (MODE === 'tv') {
    window.addEventListener('scroll', () => { if (window.scrollX || window.scrollY) window.scrollTo(0, 0); }, true);
  }


  // ================= Celular / tablet: tocar em segundo plano =================
  if (MODE === 'mobile') {
    // A página finge estar sempre visível: o YouTube não pausa ao minimizar ou bloquear a tela
    const fake = { hidden: false, webkitHidden: false, visibilityState: 'visible', webkitVisibilityState: 'visible' };
    for (const k of Object.keys(fake)) {
      try { Object.defineProperty(Document.prototype, k, { configurable: true, get: () => fake[k] }); } catch (e) {}
    }
    try { Document.prototype.hasFocus = function hasFocus() { return true; }; } catch (e) {}
    for (const ev of ['visibilitychange', 'webkitvisibilitychange', 'pagehide', 'freeze', 'blur']) {
      window.addEventListener(ev, (e) => e.stopImmediatePropagation(), true);
      document.addEventListener(ev, (e) => e.stopImmediatePropagation(), true);
    }

    // Segunda proteção: em segundo plano, se o vídeo pausar sem o usuário pedir, volta a tocar.
    // Pausas feitas pela notificação/tela de bloqueio marcam __escudoUserPause.
    // Toques na tela (com o app aberto) contam como pausa do usuário.
    window.__escudoUserPause = false;
    window.__escudoBg = false;
    document.addEventListener('pointerdown', () => { window.__escudoUserPause = true; setTimeout(() => { window.__escudoUserPause = false; }, 1500); }, true);
    document.addEventListener('keydown', () => { window.__escudoUserPause = true; setTimeout(() => { window.__escudoUserPause = false; }, 1500); }, true);
    // Limite: no máximo 3 retomadas a cada 20 s. Se o sistema insistir em pausar,
    // desiste para nunca ficar alternando tocar/pausar.
    let resumes = [];
    document.addEventListener('pause', (e) => {
      const v = e.target;
      if (!(v instanceof HTMLMediaElement) || v.ended) return;
      if (!window.__escudoBg || window.__escudoUserPause) return;
      const now = Date.now();
      resumes = resumes.filter((t) => now - t < 20000);
      if (resumes.length >= 3) return;
      resumes.push(now);
      setTimeout(() => {
        if (v.paused && !v.ended && window.__escudoBg && !window.__escudoUserPause) {
          const p = v.play();
          if (p && p.catch) p.catch(() => {});
        }
      }, 400);
    }, true);

    // Avisa o app quando o vídeo toca/pausa (para a notificação e a tela de bloqueio)
    let lastState = null;
    const report = () => {
      const v = document.querySelector('video');
      if (!v || !window.EscudoNative) return;
      const ad = !!document.querySelector('.ad-showing, .ad-interrupting');
      const playing = !v.paused && !v.ended;
      const title = (document.title || 'Escudo TV').replace(/\s*-\s*YouTube\s*$/i, '');
      const key = playing + '|' + title;
      if (key === lastState || (ad && playing)) return;
      lastState = key;
      try { window.EscudoNative.state(playing, title); } catch (e) {}
    };
    let reportTimer = null;
    const scheduleReport = () => { clearTimeout(reportTimer); reportTimer = setTimeout(report, 1500); };
    for (const ev of ['play', 'playing', 'pause', 'ended', 'loadedmetadata']) {
      document.addEventListener(ev, scheduleReport, true);
    }
    setInterval(report, 3000);
  }

  // ================= Celular / tablet: esconder anúncios da página =================
  const MOBILE_CSS = `
    ad-slot-renderer, ytm-ad-slot-renderer, ytm-promoted-sparkles-web-renderer,
    ytm-promoted-sparkles-text-search-renderer, ytm-promoted-video-renderer, ytm-companion-ad-renderer,
    ytm-companion-slot, ytm-rich-item-renderer:has(ad-slot-renderer), ytm-statement-banner-renderer,
    ytm-mealbar-promo-renderer, ytm-merch-shelf-renderer, .ytp-ad-overlay-container, .ytp-ad-image-overlay,
    ytm-engagement-panel-section-list-renderer[target-id="engagement-panel-ads"],
    ytm-enforcement-message-view-model, ytd-enforcement-message-view-model
    { display: none !important; }`;
  const addMobileCss = () => {
    if (MODE !== 'mobile' || document.getElementById('escudo-m')) return;
    const st = document.createElement('style');
    st.id = 'escudo-m';
    st.textContent = MOBILE_CSS;
    (document.head || document.documentElement).appendChild(st);
  };


  // ================= Auto-rolagem nos Shorts (opção do menu) =================
  // Ao terminar um Short, passa para o próximo. Se o vídeo travar, tenta passar.
  // Só recarrega a página quando não há mais Shorts para onde ir.
  const autoShortsOn = () => { try { return localStorage.getItem('escudo-autoshorts') === '1'; } catch (e) { return false; } };
  const onShorts = () => /(^|\/)shorts(\/|$)/i.test(location.pathname) || /shorts/i.test(location.hash);

  let shLastHref = null;
  let shLastTime = -1;
  let shLastProgress = Date.now();
  let shAdvancing = false;

  const shReset = () => { shLastTime = -1; shLastProgress = Date.now(); };

  const activeVideo = () => {
    const vids = [...document.querySelectorAll('video')].filter((v) => {
      const r = v.getBoundingClientRect();
      return r.width > 50 && r.height > 50 && r.bottom > 0 && r.top < innerHeight;
    });
    return vids.find((v) => !v.paused) || vids[0] || null;
  };

  const scrollBoxOf = (el) => {
    for (let p = el && el.parentElement; p && p !== document.body; p = p.parentElement) {
      const oy = getComputedStyle(p).overflowY;
      if ((oy === 'auto' || oy === 'scroll') && p.scrollHeight > p.clientHeight + 10) return p;
    }
    return document.scrollingElement || document.documentElement;
  };

  const atBottom = (box) => box.scrollTop + box.clientHeight >= box.scrollHeight - 5;

  const pushNext = (v, attempt) => {
    // 1) botão "próximo" (quando existe)
    const btn = document.querySelector('#navigation-button-down button, button[aria-label*="próximo" i], button[aria-label*="next video" i]');
    if (btn && attempt === 0) { btn.click(); return; }
    // 2) TV: seta para baixo do controle (tecla real, enviada pelo app)
    if (MODE === 'tv') {
      try { if (window.EscudoKeys) window.EscudoKeys.down(); } catch (e) {}
      return;
    }
    // 3) celular: rola a lista de Shorts uma tela para baixo
    const box = scrollBoxOf(v);
    box.scrollBy({ top: box.clientHeight || innerHeight, behavior: attempt === 0 ? 'smooth' : 'auto' });
    if (attempt > 0) {
      try { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', code: 'ArrowDown', bubbles: true })); } catch (e) {}
    }
  };

  const reloadShorts = () => {
    // proteção: no máximo uma atualização a cada 30 s
    let last = 0;
    try { last = parseInt(sessionStorage.getItem('escudo-shorts-reload') || '0', 10); } catch (e) {}
    if (Date.now() - last < 30000) return;
    try { sessionStorage.setItem('escudo-shorts-reload', String(Date.now())); } catch (e) {}
    if (MODE === 'tv') location.reload();
    else location.href = location.origin + '/shorts/';
  };

  const goNextShort = () => {
    if (shAdvancing) return;
    shAdvancing = true;
    const before = location.href;
    const v = activeVideo();
    pushNext(v, 0);
    setTimeout(() => {
      if (location.href !== before) { shAdvancing = false; shReset(); return; }
      pushNext(v, 1); // segunda tentativa, por outro caminho
      setTimeout(() => {
        shAdvancing = false;
        if (location.href !== before) { shReset(); return; }
        // não mudou: só atualiza se acabou a lista (ou na TV, onde não dá para medir a lista)
        const box = scrollBoxOf(v);
        if (MODE === 'tv' || atBottom(box)) reloadShorts();
        shReset();
      }, 2500);
    }, 2500);
  };

  document.addEventListener('ended', (e) => {
    if (e.target instanceof HTMLVideoElement && autoShortsOn() && onShorts()) goNextShort();
  }, true);

  setInterval(() => {
    if (!autoShortsOn() || !onShorts()) { shLastHref = null; return; }
    const v = activeVideo();
    if (!v) return;
    if (location.href !== shLastHref) { shLastHref = location.href; shReset(); }
    if (v.loop) v.loop = false; // sem repetir: deixa o Short terminar
    const d = v.duration, t = v.currentTime;
    if (isFinite(d) && d > 0) {
      // terminou (ou voltou ao começo depois de passar de 80%)
      if (v.ended || d - t < 0.4 || (shLastTime > d * 0.8 && t < 1)) { goNextShort(); return; }
    }
    if (v.paused) { shLastProgress = Date.now(); shLastTime = t; return; } // pausado pelo usuário: não mexe
    if (Math.abs(t - shLastTime) >= 0.05) { shLastTime = t; shLastProgress = Date.now(); return; }
    // travou: tempo parado por 8 s com o vídeo "tocando"
    if (Date.now() - shLastProgress > 8000) { shLastProgress = Date.now(); goNextShort(); }
  }, 1000);

  // ================= Camada 3: pular o que passar =================
  const AD_MARKERS = [
    '.ad-showing', '.ad-interrupting', 'ytlr-ad-ui-renderer', 'ytlr-player-ad-overlay-renderer',
    'ytlr-ad-preview-renderer', 'ytlr-skip-button-renderer', 'ytlr-ad-badge-renderer', '[class*="ytLrAd" i]',
    '.ytp-ad-player-overlay', '.ytp-ad-module .ytp-ad-player-overlay-layout'
  ].join(',');
  const SKIP = [
    'ytlr-skip-button-renderer', 'ytlr-skip-ad-renderer', '.ytp-skip-ad-button', '.ytp-ad-skip-button',
    '.ytp-ad-skip-button-modern', 'button[id^="skip-button"]', '[class*="skip-ad" i]', '[class*="skipad" i]'
  ].join(',');

  let adActive = false;
  let wasMuted = false;

  const visible = (el) => el && el.getClientRects().length > 0;

  const tick = () => {
    closeEnforcement();
    const video = document.querySelector('video');
    if (!video) return;
    const ad = [...document.querySelectorAll(AD_MARKERS)].some(visible);

    if (ad) {
      if (!adActive) { adActive = true; wasMuted = video.muted; }
      video.muted = true;
      try { video.playbackRate = 16; } catch (e) {}
      if (isFinite(video.duration) && video.duration > 0 && video.currentTime < video.duration - 0.3) {
        try { video.currentTime = video.duration - 0.1; } catch (e) {}
      }
      document.querySelectorAll(SKIP).forEach((b) => {
        if (!visible(b)) return;
        try { b.click(); } catch (e) {}
        try {
          b.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true }));
          b.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', code: 'Enter', bubbles: true }));
        } catch (e) {}
      });
    } else if (adActive) {
      adActive = false;
      video.muted = wasMuted;
      if (video.playbackRate > 2) video.playbackRate = 1;
    }
  };

  const start = () => {
    addMobileCss();
    // limita a frequência para não pesar no processador da TV
    let pending = false;
    const schedule = () => { if (pending) return; pending = true; setTimeout(() => { pending = false; tick(); }, 150); };
    new MutationObserver(schedule).observe(document.documentElement, {
      childList: true, subtree: true, attributes: true, attributeFilter: ['class']
    });
    setInterval(tick, 300);
    // reajusta a tela algumas vezes enquanto o YouTube monta a interface
    [500, 1500, 3000, 6000, 10000].forEach((ms) => setTimeout(fitScreen, ms));
    setInterval(fitScreen, 5000);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
})();
