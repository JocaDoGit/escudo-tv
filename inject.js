// Roda no contexto da própria página (MAIN world), antes dos scripts do site.
// Neutraliza as bibliotecas de detecção de adblock mais comuns.
(() => {
  'use strict';

  const noop = () => {};

  // Simula a API do BlockAdBlock / FuckAdBlock / SniffAdBlock: sempre "não detectado"
  function FakeDetector() {}
  FakeDetector.prototype = {
    check: noop,
    emitEvent: noop,
    clearEvent: noop,
    setOption: function () { return this; },
    onDetected: function () { return this; },
    onNotDetected: function (fn) {
      try { if (typeof fn === 'function') setTimeout(fn, 1); } catch (e) {}
      return this;
    },
    on: function (detected, fn) {
      if (!detected) this.onNotDetected(fn);
      return this;
    }
  };

  const define = (name, value) => {
    try {
      Object.defineProperty(window, name, {
        configurable: true,
        get: () => value,
        set: noop
      });
    } catch (e) {}
  };

  define('blockAdBlock', new FakeDetector());
  define('BlockAdBlock', FakeDetector);
  define('fuckAdBlock', new FakeDetector());
  define('FuckAdBlock', FakeDetector);
  define('sniffAdBlock', new FakeDetector());
  define('SniffAdBlock', FakeDetector);

  // Variáveis "isca" que muitos sites usam para checar se o script de anúncio carregou
  define('canRunAds', true);
  define('isAdBlockActive', false);
  define('adblockDetected', false);
  define('adBlockEnabled', false);

  // Substitutos do Google Ads: sites que esperam o googletag/adsbygoogle continuam funcionando
  try {
    const slot = new Proxy({}, { get: (t, k) => (typeof k === 'symbol' || k === 'then' ? undefined : k === 'getSlotElementId' ? () => '' : () => slot) });
    const pubads = new Proxy({}, { get: (t, k) => (typeof k === 'symbol' || k === 'then' ? undefined : k === 'getSlots' ? () => [] : () => pubads) });
    const gt = window.googletag || {};
    const queued = Array.isArray(gt.cmd) ? gt.cmd : [];
    const fake = {
      apiReady: true, pubadsReady: true,
      cmd: { push: (...fns) => { fns.forEach((f) => { try { f(); } catch (e) {} }); return 0; } },
      defineSlot: () => slot, defineOutOfPageSlot: () => slot, sizeMapping: () => ({ addSize() { return this; }, build: () => [] }),
      pubads: () => pubads, companionAds: () => pubads, content: () => pubads,
      enableServices: noop, display: noop, destroySlots: noop, setAdIframeTitle: noop, getVersion: () => ''
    };
    window.googletag = fake;
    queued.forEach((f) => { try { f(); } catch (e) {} });
  } catch (e) {}
  try {
    const old = Array.isArray(window.adsbygoogle) ? window.adsbygoogle : [];
    window.adsbygoogle = { loaded: true, push: noop, length: 0 };
    void old;
  } catch (e) {}
})();
