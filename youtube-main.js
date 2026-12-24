// YouTube (roda no contexto da página, antes dos scripts do YouTube).
// Camada 1: remove a lista de comerciais dos dados do vídeo antes do player ler -> o comercial nem carrega.
// Camada 2: se algum comercial passar mesmo assim, acelera, pula e, se travar, recarrega o vídeo.
(() => {
  'use strict';

  // Respeita o interruptor "Bloquear anúncios" (gravado pelo youtube.js)
  try { if (localStorage.getItem('yt-pref-x8') === '1') return; } catch (e) {}

  // ================= Camada 1: remover anúncios da resposta do player =================
  const AD_KEYS = ['adPlacements', 'adSlots', 'playerAds', 'adBreakHeartbeatParams'];
  let pruned = 0;

  const pruneOne = (t) => {
    if (!t || typeof t !== 'object') return false;
    let hit = false;
    for (const k of AD_KEYS) {
      if (Object.prototype.hasOwnProperty.call(t, k)) { delete t[k]; hit = true; }
    }
    // aviso "Bloqueadores de anúncios não são permitidos no YouTube"
    const mr = t.auxiliaryUi && t.auxiliaryUi.messageRenderers;
    if (mr && mr.enforcementMessageViewModel) { delete mr.enforcementMessageViewModel; hit = true; }
    return hit;
  };
  const prune = (o) => {
    if (!o || typeof o !== 'object') return o;
    let hit = pruneOne(o) | pruneOne(o.playerResponse) | pruneOne(o.response && o.response.playerResponse);
    if (Array.isArray(o)) o.forEach((x) => { if (x && typeof x === 'object') hit |= pruneOne(x) | pruneOne(x.playerResponse); });
    if (hit) {
      pruned++;
      try { if (localStorage.getItem('yt-pref-dbg') === '1') console.info('[Escudo Limpo] comerciais removidos do video (' + pruned + ')'); } catch (e) {}
    }
    return o;
  };

  const nativeToString = (fn, name) => {
    try { Object.defineProperty(fn, 'toString', { value: () => `function ${name}() { [native code] }` }); } catch (e) {}
    return fn;
  };

  // JSON.parse
  const origParse = JSON.parse;
  JSON.parse = nativeToString(function parse(...args) {
    const r = origParse.apply(this, args);
    try { prune(r); } catch (e) {}
    return r;
  }, 'parse');

  // fetch(...).json()
  const origJson = Response.prototype.json;
  Response.prototype.json = nativeToString(function json() {
    return origJson.call(this).then((r) => { try { prune(r); } catch (e) {} return r; });
  }, 'json');

  // Dados iniciais embutidos na página do vídeo
  for (const name of ['ytInitialPlayerResponse', 'playerResponse']) {
    let value;
    try {
      Object.defineProperty(window, name, {
        configurable: true,
        get: () => value,
        set: (v) => { value = prune(v); }
      });
    } catch (e) {}
  }

  // ================= Aviso de bloqueador: fecha e continua o vídeo =================
  const closeEnforcement = () => {
    const msg = document.querySelector('ytd-enforcement-message-view-model');
    if (!msg) return;
    const dialog = msg.closest('tp-yt-paper-dialog, ytd-popup-container > *') || msg;
    dialog.remove();
    document.querySelectorAll('tp-yt-iron-overlay-backdrop').forEach((b) => b.remove());
    document.body && document.body.style.removeProperty('overflow');
    const player = document.getElementById('movie_player');
    const video = player && player.querySelector('video');
    setTimeout(() => {
      try { if (player && typeof player.playVideo === 'function') player.playVideo(); else if (video) video.play(); } catch (e) {}
    }, 300);
  };
  const startEnforcementWatch = () => {
    new MutationObserver(closeEnforcement).observe(document.documentElement, { childList: true, subtree: true });
    closeEnforcement();
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', startEnforcementWatch, { once: true });
  else startEnforcementWatch();

  // ================= Camada 2: pular o que passar =================


  const SKIP_SELECTORS = [
    '.ytp-skip-ad-button', '.ytp-ad-skip-button', '.ytp-ad-skip-button-modern',
    '.ytp-ad-skip-button-slot button', '.ytp-ad-skip-button-container button',
    '.ytp-skip-ad button', 'button[id^="skip-button"]', '[id^="skip-button"] button'
  ].join(',');
  const SKIP_WORDS = /skip|pular|saltar|omitir|ignorer|überspringen/i;

  const STUCK_MS = 1200;     // se o anúncio continuar na tela depois disso, usamos o plano B
  const MAX_RELOADS = 3;     // limite por vídeo para nunca entrar em loop

  let adSince = 0;
  let wasMuted = false;
  let lastVid = '';
  let lastMainTime = 0;
  const reloads = {};

  const currentVideoId = () =>
    new URLSearchParams(location.search).get('v') ||
    (location.pathname.match(/\/(?:shorts|live|embed)\/([\w-]{6,})/) || [])[1] || '';

  const visible = (el) => el && el.getClientRects().length > 0;

  const findSkipButtons = (player) => {
    const known = [...document.querySelectorAll(SKIP_SELECTORS)];
    const extra = [...player.querySelectorAll('.video-ads button, .ytp-ad-module button, .ytp-ad-player-overlay-layout button')]
      .filter((b) => SKIP_WORDS.test(`${b.className} ${b.textContent} ${b.getAttribute('aria-label') || ''}`));
    return [...new Set([...known, ...extra])].filter(visible);
  };

  // Simula o clique completo (mouse/ponteiro), não só o .click()
  const press = (btn) => {
    const r = btn.getBoundingClientRect();
    const opts = { bubbles: true, cancelable: true, composed: true, view: window, button: 0,
      clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, pointerId: 1, isPrimary: true };
    for (const type of ['pointerover', 'pointerenter', 'mouseover', 'pointerdown', 'mousedown', 'pointerup', 'mouseup']) {
      try { btn.dispatchEvent(new (type.startsWith('pointer') ? PointerEvent : MouseEvent)(type, opts)); } catch (e) {}
    }
    try { btn.click(); } catch (e) {}
  };

  // Plano B: recarrega o vídeo principal no ponto em que estava, sem o anúncio
  const reloadMainVideo = (player, id) => {
    const n = reloads[id] || 0;
    if (n >= MAX_RELOADS || typeof player.loadVideoById !== 'function') return;
    reloads[id] = n + 1;
    const start = id === lastVid ? Math.max(0, lastMainTime - 1) : 0;
    try { player.loadVideoById({ videoId: id, startSeconds: start }); }
    catch (e) { try { player.loadVideoById(id, start); } catch (e2) {} }
    adSince = Date.now();
  };

  const tick = () => {
    const player = document.getElementById('movie_player') || document.querySelector('.html5-video-player');
    if (!player) return;
    const video = player.querySelector('video.html5-main-video') || player.querySelector('video');
    if (!video) return;

    const id = currentVideoId();
    const adPlaying = player.classList.contains('ad-showing') || player.classList.contains('ad-interrupting');

    if (!adPlaying) {
      if (adSince) {
        // terminou o anúncio: devolve som e velocidade
        adSince = 0;
        video.muted = wasMuted;
        if (video.playbackRate > 2) video.playbackRate = 1;
      }
      if (id) {
        if (id !== lastVid) { lastVid = id; lastMainTime = 0; }
        if (isFinite(video.currentTime) && video.currentTime > 0) lastMainTime = video.currentTime;
      }
      return;
    }

    // ---- anúncio na tela ----
    if (!adSince) { adSince = Date.now(); wasMuted = video.muted; }
    video.muted = true;
    try { video.playbackRate = 16; } catch (e) {}
    if (isFinite(video.duration) && video.duration > 0 && video.currentTime < video.duration - 0.3) {
      try { video.currentTime = video.duration - 0.1; } catch (e) {}
    }

    // 1) tenta o botão Pular
    findSkipButtons(player).forEach(press);

    // 2) API interna do player, quando existir
    try { if (typeof player.skipAd === 'function') player.skipAd(); } catch (e) {}

    // 3) travou com o botão na tela? recarrega o vídeo principal
    if (id && Date.now() - adSince > STUCK_MS) reloadMainVideo(player, id);
  };

  const start = () => {
    new MutationObserver(tick).observe(document.documentElement, {
      subtree: true, attributes: true, attributeFilter: ['class'], childList: true
    });
    setInterval(tick, 250);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();

  // ao trocar de vídeo pela navegação interna do YouTube
  window.addEventListener('yt-navigate-finish', () => { adSince = 0; });
})();
