// Camada 2: esconde espaços de anúncio que sobram na página (filtro visual).
(() => {
  'use strict';

  // Seletores específicos para evitar esconder partes normais do site
  const AD_SELECTORS = [
    // Google AdSense / Ad Manager
    'ins.adsbygoogle', '.adsbygoogle', '[id^="google_ads_iframe"]', '[id^="div-gpt-ad"]',
    '[data-google-query-id]', '[data-ad-client]', '[data-ad-slot]', 'iframe[id^="google_ads"]',
    'iframe[src*="doubleclick.net"]', 'iframe[src*="googlesyndication"]', 'iframe[src*="amazon-adsystem"]',
    'iframe[src*="adnxs.com"]', 'iframe[src*="taboola"]', 'iframe[src*="outbrain"]',
    // Recomendações patrocinadas
    '[id^="taboola-"]', '.trc_rbox_container', '.trc_related_container', '.OUTBRAIN', '.ob-widget',
    '[id^="mgid_"]', '[id^="ScriptRoot"]', '.mgbox', '[id^="rcjsload"]', '.revcontent',
    // AMP
    'amp-ad', 'amp-sticky-ad', 'amp-embed[type="taboola"]', 'amp-embed[type="outbrain"]',
    // Nomes comuns de espaços de anúncio
    '[data-ad-unit]', '[data-adunit]', '[data-ad-placement]', '[data-ad-slot-id]', '[data-dfp]',
    '.ad-container', '.ad-wrapper', '.ad-slot', '.ad-unit', '.ad-banner', '.ad-box', '.ad-placeholder',
    '.ad-leaderboard', '.ad-sidebar', '.ad-sticky', '.ad-inline', '.ad-header', '.ad-footer',
    '.adslot', '.adunit', '.adbox', '.adBanner', '.adsbox', '.ads-container', '.ads-wrapper', '.ads-banner',
    '.advertisement', '.advertising', '.advert', '.sponsored-ad', '.dfp-ad', '.gpt-ad', '.leaderboard-ad',
    '.sticky-ad', '.floating-ad', '.top-ad', '.side-ad', '.banner-ad', '.native-ad',
    '#ad-container', '#ad-wrapper', '#ad-banner', '#ad-top', '#ad-sidebar', '#ads', '#adsense',
    // Português / espanhol
    '.publicidade', '.publicidad', '.banner-publicidade', '#publicidade', '.anuncio', '.anuncios',
    '.box-publicidade', '.area-publicidade', '.bloco-publicidade', '.espaco-publicidade',
    '[aria-label="Publicidade"]', '[aria-label="Advertisement"]', '[aria-label="Anúncio"]',
    // Vídeo-anúncios flutuantes
    '.teads-inread', '.teads-player', '[id^="primis_"]', '.primis-player', '[class*="connatix"]',
    '[id^="vidazoo"]', '.aniview', '[id^="ex-video-ad"]'
  ];

  // Rótulos que ficam sozinhos depois que o anúncio some
  const LABELS = new Set(['publicidade', 'publicidad', 'advertisement', 'advertising', 'anúncio', 'anuncio',
    'anúncios', 'sponsored', 'patrocinado', 'conteúdo patrocinado', 'continua após a publicidade',
    'continua depois da publicidade', 'werbung', 'publicité']);

  const css = AD_SELECTORS.join(',\n') + ' { display: none !important; }';

  const norm = (s) => (s || '').replace(/\s+/g, ' ').trim().toLowerCase();

  // Esconde rótulos "Publicidade" órfãos e caixas vazias que só tinham o anúncio
  const cleanLeftovers = () => {
    if (!document.body) return;
    document.querySelectorAll('body span, body div, body p, body small, body label').forEach((el) => {
      if (el.dataset.awrAd || el.children.length > 2) return;
      const t = norm(el.innerText);
      if (!LABELS.has(t)) return;
      el.dataset.awrAd = '1';
      el.style.setProperty('display', 'none', 'important');
      // o pai que só continha o rótulo + anúncio
      const p = el.parentElement;
      if (p && p !== document.body && norm(p.innerText) === t && !p.querySelector('img:not([width="1"]), video, article, main')) {
        p.style.setProperty('display', 'none', 'important');
      }
    });
  };

  chrome.storage.local.get(['adsOff', 'globalOff', 'disabledSites'], (d) => {
    if (d.adsOff || d.globalOff || (d.disabledSites || []).includes(location.hostname)) return;
    const style = document.createElement('style');
    style.textContent = css;
    (document.head || document.documentElement).appendChild(style);

    let timer = null;
    const schedule = () => { clearTimeout(timer); timer = setTimeout(cleanLeftovers, 500); };
    const start = () => {
      cleanLeftovers();
      new MutationObserver(schedule).observe(document.documentElement, { childList: true, subtree: true });
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
    else start();
  });
})();
