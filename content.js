// Adblock Wall Remover v1.2
// Esconde avisos "desative o adblock" com proteções para nunca esconder o site inteiro,
// modo "clique para esconder" e Modo leitura (cópia limpa da página).
(() => {
  'use strict';

  const host = location.hostname;
  const HIDE_ATTR = 'data-awr-hidden';
  const MAX_AUTO_HIDES = 12; // se passar disso, o site está "brigando": paramos para não quebrar a página

  const KEYWORDS = [
    'adblock', 'ad block', 'ad-block', 'ad blocker', 'adblocker', 'ad-blocker',
    'bloqueador de anúncio', 'bloqueador de anuncio', 'bloqueador de propaganda',
    'bloqueador de publicidade', 'bloqueadores de anúncio', 'bloqueador de anuncios',
    'desative o bloqueador', 'desativar o bloqueador', 'desabilite o bloqueador',
    'desative seu bloqueador', 'desative o seu bloqueador', 'desactiva el bloqueador',
    'disable your ad', 'turn off your ad', 'disable adblock', 'pause your ad',
    'detectamos que você', 'detectamos um bloqueador', 'we detected', 'we noticed you',
    'ad blocking', 'bloqueio de anúncios'
  ];
  const ID_CLASS_HINTS = /(adblock|ad-block|anti-?adb|blockadblock|fuckadblock|adblocker|ab-overlay|adblk|ad_block)/i;
  const SCROLL_LOCK_CLASSES = ['modal-open', 'no-scroll', 'noscroll', 'overflow-hidden', 'adblock-detected',
    'scroll-lock', 'is-locked', 'disable-scroll', 'stop-scrolling', 'tp-modal-open'];

  let enabled = true;
  let autoHides = 0;
  let gaveUp = false;
  let userSelectors = [];
  let userStyle = null;
  let observer = null;

  const addStyle = (css) => {
    const s = document.createElement('style');
    s.textContent = css;
    (document.head || document.documentElement).appendChild(s);
    return s;
  };
  const baseCss = `[${HIDE_ATTR}] { display: none !important; }
    .fc-ab-root { display: none !important; }`;

  const applyUserSelectors = () => {
    const css = userSelectors.map((sel) => `${sel} { display: none !important; }`).join('\n');
    if (!userStyle) userStyle = addStyle(css); else userStyle.textContent = css;
  };

  // ---------- utilidades ----------
  const textOf = (el) => (el.innerText || el.textContent || '').trim();
  const bodyTextLen = () => textOf(document.body).length || 1;
  const textMatches = (el) => {
    const t = textOf(el).toLowerCase();
    return t && t.length < 2000 && KEYWORDS.some((k) => t.includes(k));
  };
  const coversViewport = (el) => {
    const r = el.getBoundingClientRect();
    return r.width >= innerWidth * 0.4 && r.height >= innerHeight * 0.3;
  };
  const isFloating = (el) => {
    if (!(el instanceof HTMLElement) || el === document.body || el === document.documentElement) return false;
    const cs = getComputedStyle(el);
    if (cs.display === 'none') return false;
    if (cs.position === 'fixed') return true;
    const z = parseInt(cs.zIndex, 10);
    if ((cs.position === 'absolute' || cs.position === 'sticky') && z >= 100) return true;
    return el.tagName === 'DIALOG' || el.getAttribute('aria-modal') === 'true';
  };

  // PROTEÇÃO: nunca esconder algo que pareça ser o conteúdo do site
  const isSafeToHide = (el) => {
    if (!el || el === document.body || el === document.documentElement) return false;
    if (el.matches('main, article, header, nav, footer, [role="main"], #app, #root, #__next, #page, #wrapper')) return false;
    if (el.querySelector('main, article, nav, [role="main"], video')) return false;
    const len = textOf(el).length;
    if (len > 2500 || len > bodyTextLen() * 0.35) return false;
    if (el.querySelectorAll('a').length > 25) return false;
    if (el.querySelectorAll('img').length > 8) return false;
    return true;
  };

  const hide = (el, auto = true) => {
    if (!el || el.hasAttribute(HIDE_ATTR) || !isSafeToHide(el)) return false;
    if (auto && ++autoHides > MAX_AUTO_HIDES) { giveUp(); return false; }
    if (el.tagName === 'DIALOG' && el.open) try { el.close(); } catch (e) {}
    el.setAttribute(HIDE_ATTR, '');
    try { chrome.runtime.sendMessage({ type: 'stat', key: 'walls' }); } catch (e) {}
    return true;
  };

  const giveUp = () => {
    if (gaveUp) return;
    gaveUp = true;
    observer?.disconnect();
    // desfaz o que fizemos automaticamente para não deixar o site quebrado
    document.querySelectorAll(`[${HIDE_ATTR}]`).forEach((el) => el.removeAttribute(HIDE_ATTR));
    console.warn('[Adblock Wall Remover] Site reage à remoção. Use "Clicar no pop-up" ou o Modo leitura.');
  };

  // Sobe até o container flutuante mais externo, parando antes de pegar o site
  const overlayContainer = (el) => {
    let best = null;
    let cur = el;
    while (cur && cur !== document.body) {
      if (!isSafeToHide(cur)) break;
      if (isFloating(cur)) best = cur;
      cur = cur.parentElement;
    }
    return best;
  };

  const hideBackdrops = () => {
    document.querySelectorAll('body > *, body > * > *').forEach((el) => {
      if (el.hasAttribute(HIDE_ATTR) || !isFloating(el) || !coversViewport(el)) return;
      if (textOf(el).length > 0 || el.querySelector('img, video, iframe, a')) return;
      hide(el);
    });
  };

  // Só mexe na rolagem se ela estiver travada
  const unlockScroll = () => {
    for (const el of [document.documentElement, document.body]) {
      if (!el) continue;
      SCROLL_LOCK_CLASSES.forEach((c) => el.classList.remove(c));
      if (getComputedStyle(el).overflowY === 'hidden') el.style.setProperty('overflow-y', 'auto', 'important');
    }
    document.querySelectorAll('body > *').forEach((el) => {
      if (getComputedStyle(el).filter.includes('blur')) el.style.setProperty('filter', 'none', 'important');
    });
  };

  // ---------- varredura ----------
  const scan = () => {
    if (!enabled || gaveUp || !document.body) return;
    let found = false;
    const candidates = document.querySelectorAll('body div, body section, body aside, body dialog, body [role="dialog"]');
    for (const el of candidates) {
      if (el.hasAttribute(HIDE_ATTR) || el.closest(`[${HIDE_ATTR}]`)) continue;
      const sig = (el.id || '') + ' ' + (typeof el.className === 'string' ? el.className : '');
      const byName = ID_CLASS_HINTS.test(sig) && isFloating(el);
      const byText = el.children.length <= 4 && textMatches(el);
      if (!byName && !byText) continue;
      const box = byName ? el : overlayContainer(el);
      if (box && hide(box)) found = true;
    }
    if (found) { hideBackdrops(); unlockScroll(); }
  };

  let timer = null;
  const scheduleScan = () => { clearTimeout(timer); timer = setTimeout(scan, 300); };

  // ---------- clique para esconder ----------
  const cssPath = (el) => {
    if (el.id && !/\d{3,}/.test(el.id)) return `#${CSS.escape(el.id)}`;
    const parts = [];
    let cur = el;
    while (cur && cur.nodeType === 1 && cur !== document.body && parts.length < 5) {
      let part = cur.tagName.toLowerCase();
      if (cur.id && !/\d{3,}/.test(cur.id)) { parts.unshift(`#${CSS.escape(cur.id)}`); break; }
      const cls = [...cur.classList].filter((c) => !/\d{3,}/.test(c)).slice(0, 2);
      if (cls.length) part += '.' + cls.map((c) => CSS.escape(c)).join('.');
      parts.unshift(part);
      cur = cur.parentElement;
    }
    return parts.join(' > ');
  };

  const startPicker = () => {
    const box = document.createElement('div');
    box.style.cssText = 'position:fixed;pointer-events:none;z-index:2147483647;border:2px solid #ef4444;background:rgba(239,68,68,.15)';
    const tip = document.createElement('div');
    tip.textContent = 'Clique no pop-up para escondê-lo sempre neste site · Esc cancela';
    tip.style.cssText = 'position:fixed;top:10px;left:50%;transform:translateX(-50%);z-index:2147483647;background:#111;color:#fff;padding:8px 14px;border-radius:6px;font:13px system-ui;pointer-events:none';
    document.documentElement.append(box, tip);
    let target = null;
    const move = (e) => {
      const el = document.elementFromPoint(e.clientX, e.clientY);
      if (!el || el === box || el === tip) return;
      target = overlayContainer(el) || el;
      const r = target.getBoundingClientRect();
      Object.assign(box.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
    };
    const stop = () => {
      removeEventListener('mousemove', move, true);
      removeEventListener('click', click, true);
      removeEventListener('keydown', key, true);
      box.remove(); tip.remove();
    };
    const click = (e) => {
      e.preventDefault(); e.stopImmediatePropagation();
      stop();
      if (!target) return;
      const sel = cssPath(target);
      chrome.storage.local.get(['customSelectors'], (d) => {
        const all = d.customSelectors || {};
        all[host] = [...new Set([...(all[host] || []), sel])];
        chrome.storage.local.set({ customSelectors: all });
        userSelectors = all[host];
        applyUserSelectors();
        hideBackdrops(); unlockScroll();
      });
    };
    const key = (e) => { if (e.key === 'Escape') stop(); };
    addEventListener('mousemove', move, true);
    addEventListener('click', click, true);
    addEventListener('keydown', key, true);
  };

  // ---------- Modo leitura: cópia limpa do conteúdo, aberta numa aba sem scripts do site ----------
  const AD_SELECTORS = [
    'script', 'noscript', 'style', 'link', 'iframe', 'object', 'embed', 'form', 'button', 'input',
    'ins', 'aside', 'nav', 'footer', 'svg', '[aria-hidden="true"]',
    '[id*="ad-" i]', '[id^="ad" i]', '[class*="ad-" i]', '[class*="ads" i]', '[class*="advert" i]',
    '[class*="sponsor" i]', '[class*="banner" i]', '[class*="promo" i]', '[class*="newsletter" i]',
    '[class*="related" i]', '[class*="share" i]', '[class*="social" i]', '[class*="comment" i]',
    '[class*="popup" i]', '[class*="modal" i]', '[class*="cookie" i]', '[id*="taboola" i]', '[id*="outbrain" i]'
  ].join(',');

  const findMainContent = () => {
    const pick = document.querySelector('article, [itemprop="articleBody"], .entry-content, .post-content, .article-body, .article-content, main, [role="main"]');
    if (pick && textOf(pick).length > 500) return pick;
    // senão: o bloco com mais texto em parágrafos
    let best = document.body, bestScore = 0;
    document.querySelectorAll('div, section').forEach((el) => {
      const score = [...el.querySelectorAll(':scope > p')].reduce((s, p) => s + textOf(p).length, 0);
      if (score > bestScore) { bestScore = score; best = el; }
    });
    return best;
  };

  const openReader = () => {
    const clone = findMainContent().cloneNode(true);
    clone.querySelectorAll(AD_SELECTORS).forEach((n) => n.remove());
    clone.querySelectorAll('*').forEach((n) => {
      [...n.attributes].forEach((a) => {
        if (/^on/i.test(a.name) || a.name === 'style' || a.name === 'class' || a.name === 'id') n.removeAttribute(a.name);
      });
      if (n.tagName === 'A' && /^javascript:/i.test(n.getAttribute('href') || '')) n.removeAttribute('href');
      if (n.tagName === 'IMG') {
        const real = n.getAttribute('data-src') || n.getAttribute('data-lazy-src') || n.getAttribute('data-original');
        if (real) n.setAttribute('src', new URL(real, location.href).href);
        else if (n.getAttribute('src')) n.setAttribute('src', new URL(n.getAttribute('src'), location.href).href);
      }
      if (n.tagName === 'A' && n.getAttribute('href')) {
        try { n.setAttribute('href', new URL(n.getAttribute('href'), location.href).href); } catch (e) {}
      }
    });
    chrome.runtime.sendMessage({
      type: 'openReader',
      data: { title: document.title, url: location.href, html: clone.innerHTML }
    });
  };

  // ---------- inicialização ----------
  const start = () => {
    addStyle(baseCss);
    applyUserSelectors();
    scan();
    observer = new MutationObserver(scheduleScan);
    observer.observe(document.body || document.documentElement, { childList: true, subtree: true });
    [1500, 4000, 8000].forEach((ms) => setTimeout(scan, ms));
  };

  chrome.storage.local.get(['disabledSites', 'globalOff', 'wallsOff', 'customSelectors'], (data) => {
    enabled = !data.globalOff && !data.wallsOff && !(data.disabledSites || []).includes(host);
    userSelectors = (data.customSelectors || {})[host] || [];
    if (!enabled) { if (userSelectors.length) applyUserSelectors(); return; }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
    else start();
  });

  chrome.runtime.onMessage.addListener((msg, _s, reply) => {
    if (window !== window.top) return; // só o quadro principal responde ao popup
    if (msg?.type === 'forceScan') {
      enabled = true; gaveUp = false; autoHides = 0;
      scan(); hideBackdrops(); unlockScroll();
      reply({ removed: document.querySelectorAll(`[${HIDE_ATTR}]`).length });
    } else if (msg?.type === 'pick') { startPicker(); reply({ ok: true }); }
    else if (msg?.type === 'reader') { openReader(); reply({ ok: true }); }
    else if (msg?.type === 'clearCustom') { userSelectors = []; applyUserSelectors(); reply({ ok: true }); }
  });
})();
