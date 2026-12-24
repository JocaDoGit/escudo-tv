// YouTube: esconde anúncios da página. (Os comerciais em vídeo são tratados em youtube-main.js.)
(() => {
  'use strict';

  const css = `
    #masthead-ad, #player-ads, ytd-ad-slot-renderer, ytd-in-feed-ad-layout-renderer,
    ytd-banner-promo-renderer, ytd-statement-banner-renderer, ytd-promoted-sparkles-web-renderer,
    ytd-promoted-video-renderer, ytd-display-ad-renderer, ytd-compact-promoted-video-renderer,
    ytd-action-companion-ad-renderer, ytd-player-legacy-desktop-watch-ads-renderer,
    ytd-engagement-panel-section-list-renderer[target-id="engagement-panel-ads"],
    ytd-rich-item-renderer:has(ytd-ad-slot-renderer), ytd-rich-section-renderer:has(ytd-statement-banner-renderer),
    .ytp-ad-overlay-container, .ytp-ad-image-overlay, .ytp-featured-product, .ytd-merch-shelf-renderer,
    ytm-promoted-sparkles-web-renderer, ad-slot-renderer
    { display: none !important; }
    ytd-enforcement-message-view-model, tp-yt-paper-dialog:has(ytd-enforcement-message-view-model)
    { display: none !important; }
  `;
  // Auto-rolagem nos Shorts: repassa a opção para o youtube-shorts.js (contexto da página)
  const syncShorts = (on) => { try { localStorage.setItem('yt-pref-as', on ? '1' : '0'); } catch (e) {} };
  chrome.storage.local.get(['autoShorts', 'globalOff'], (d) => syncShorts(d.autoShorts && !d.globalOff));
  chrome.storage.onChanged.addListener((c, area) => {
    if (area !== 'local' || !(c.autoShorts || c.globalOff)) return;
    chrome.storage.local.get(['autoShorts', 'globalOff'], (d) => syncShorts(d.autoShorts && !d.globalOff));
  });

  chrome.storage.local.get(['adsOff', 'globalOff'], (d) => {
    // avisa o youtube-main.js (que roda antes e não acessa o armazenamento da extensão)
    try { localStorage.setItem('yt-pref-x8', d.adsOff || d.globalOff ? '1' : '0'); } catch (e) {}
    if (d.adsOff || d.globalOff) return;
    // folha de estilo "adotada": não aparece como <style> na página
    try {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(css);
      document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
    } catch (e) {
      const style = document.createElement('style');
      style.textContent = css;
      (document.head || document.documentElement).appendChild(style);
    }
  });
})();
