// Remove avisos de cookies. Prefere RECUSAR (só cookies necessários); nunca clica em "Aceitar".
(() => {
  'use strict';

  // Containers das plataformas de consentimento mais usadas
  const CMP_SELECTORS = [
    '#onetrust-banner-sdk', '#onetrust-consent-sdk', '.onetrust-pc-dark-filter',
    '#CybotCookiebotDialog', '#CybotCookiebotDialogBodyUnderlay',
    '#qc-cmp2-container', '.qc-cmp2-container',
    '#didomi-host', '.didomi-popup-open',
    '#truste-consent-track', '.truste_overlay', '.truste_box_overlay', '#consent_blackbar',
    '#usercentrics-root', '#uc-banner',
    '.cky-consent-container', '.cky-overlay', '#cookie-law-info-bar', '.cli-modal-backdrop',
    '#cmplz-cookiebanner-container', '.cmplz-cookiebanner',
    '.osano-cm-window', '.osano-cm-dialog',
    '#iubenda-cs-banner', '.iubenda-cs-container',
    'div[id^="sp_message_container"]', '.message-overlay',
    '#cookie-notice', '#cookie-banner', '#cookieBanner', '#cookie-consent', '#cookieConsent',
    '#gdpr-cookie-message', '.gdpr-banner', '.cc-window', '.cc-banner', '.cookie-banner',
    '.cookie-consent', '.cookies-banner', '.cookie-notice', '#lgpd-banner', '.lgpd-banner',
    '#adopt-controller-button', '#adopt-banner', '.termly-styles-root', '#termly-code-snippet-support',
    'ytd-consent-bump-v2-lightbox', 'tp-yt-iron-overlay-backdrop.opened'
  ];

  // Botões de recusa conhecidos (por id/classe)
  const REJECT_SELECTORS = [
    '#onetrust-reject-all-handler', '.ot-pc-refuse-all-handler',
    '#CybotCookiebotDialogBodyButtonDecline', '#CybotCookiebotDialogBodyLevelButtonLevelOptinDeclineAll',
    '.qc-cmp2-summary-buttons button[mode="secondary"]',
    '#didomi-notice-disagree-button', '.didomi-continue-without-agreeing',
    '#truste-consent-required', '[data-testid="uc-deny-all-button"]',
    '.cky-btn-reject', '#cookie_action_close_header_reject', '.cmplz-deny',
    '.osano-cm-denyAll', '.iubenda-cs-reject-btn', '.sp_choice_type_13', '.cc-deny'
  ];

  // Textos de botões de recusa (comparação exata, sem diferenciar maiúsculas)
  const REJECT_TEXTS = [
    'rejeitar', 'rejeitar tudo', 'rejeitar todos', 'recusar', 'recusar tudo', 'recusar todos',
    'não aceitar', 'nao aceitar', 'apenas necessários', 'somente necessários', 'só necessários',
    'apenas os necessários', 'usar apenas cookies necessários', 'continuar sem aceitar',
    'reject', 'reject all', 'decline', 'decline all', 'deny', 'deny all', 'refuse all',
    'only necessary', 'necessary only', 'only essential', 'essential only', 'necessary cookies only',
    'use necessary cookies only', 'continue without accepting', 'rechazar', 'rechazar todo',
    'rechazar todas', 'solo necesarias', 'tout refuser', 'continuer sans accepter', 'alle ablehnen'
  ];

  const css = CMP_SELECTORS.join(',\n') + ' { display: none !important; }\n' +
    'html.awr-cookie-unlock, body.awr-cookie-unlock { overflow: auto !important; }';

  const norm = (s) => (s || '').replace(/\s+/g, ' ').trim().toLowerCase();
  const visible = (el) => el && el.offsetParent !== null;

  const clicked = new WeakSet();
  const clickReject = () => {
    // 1) Botões conhecidos
    for (const sel of REJECT_SELECTORS) {
      const b = document.querySelector(sel);
      if (b && visible(b) && !clicked.has(b)) { clicked.add(b); b.click(); return true; }
    }
    // 2) Botões cujo texto é "Rejeitar"/"Recusar"/etc., só dentro de algo que fala de cookies
    const buttons = document.querySelectorAll('button, a[role="button"], [role="button"], input[type="button"]');
    for (const b of buttons) {
      if (clicked.has(b) || !visible(b)) continue;
      const t = norm(b.innerText || b.value || b.getAttribute('aria-label'));
      if (!REJECT_TEXTS.includes(t)) continue;
      const box = b.closest('[id*="cookie" i], [class*="cookie" i], [id*="consent" i], [class*="consent" i], [id*="gdpr" i], [class*="gdpr" i], [id*="lgpd" i], [class*="lgpd" i], [role="dialog"], [aria-modal="true"]')
        || (window !== window.top ? document.body : null); // dentro do iframe da plataforma de consentimento
      if (box && /cookie|consent|consentimento|privacidade|privacy|gdpr|lgpd/i.test(box.innerText || '')) {
        clicked.add(b);
        b.click();
        return true;
      }
    }
    return false;
  };

  // Banners genéricos sem plataforma conhecida: elemento fixo pequeno/médio que fala de cookies
  const hideGeneric = () => {
    if (!document.body) return;
    document.querySelectorAll('body div, body section, body aside, body dialog').forEach((el) => {
      if (el.dataset.awrCookie) return;
      const cs = getComputedStyle(el);
      if (cs.position !== 'fixed' && cs.position !== 'sticky') return;
      const t = norm(el.innerText);
      if (!t || t.length > 1500) return;
      if (!/cookie/.test(t)) return;
      if (el.querySelector('main, article, nav, video')) return;
      el.dataset.awrCookie = '1';
      el.style.setProperty('display', 'none', 'important');
    });
  };

  const unlock = () => {
    for (const el of [document.documentElement, document.body]) {
      if (!el) continue;
      if (getComputedStyle(el).overflowY === 'hidden') el.classList.add('awr-cookie-unlock');
    }
  };

  const stat = () => { try { chrome.runtime.sendMessage({ type: 'stat', key: 'cookies' }); } catch (e) {} };
  const CMP_JOINED = CMP_SELECTORS.join(',');
  let counted = false;
  const run = () => {
    let hit = clickReject();
    const before = document.querySelectorAll('[data-awr-cookie]').length;
    hideGeneric();
    if (document.querySelectorAll('[data-awr-cookie]').length > before) hit = true;
    if (!hit && document.querySelector(CMP_JOINED)) hit = true;
    if (hit && !counted && window === window.top) { counted = true; stat(); }
    unlock();
  };

  chrome.storage.local.get(['cookiesOff', 'globalOff', 'disabledSites'], (d) => {
    if (d.cookiesOff || d.globalOff || (d.disabledSites || []).includes(location.hostname)) return;
    const style = document.createElement('style');
    style.textContent = css;
    (document.head || document.documentElement).appendChild(style);

    let timer = null;
    const schedule = () => { clearTimeout(timer); timer = setTimeout(run, 300); };
    const start = () => {
      run();
      const obs = new MutationObserver(schedule);
      obs.observe(document.documentElement, { childList: true, subtree: true });
      // para de observar depois de 30 s para não gastar processamento
      setTimeout(() => { obs.disconnect(); clearTimeout(timer); }, 30000);
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
    else start();
  });
})();
