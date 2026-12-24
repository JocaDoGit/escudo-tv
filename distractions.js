// Controle de distrações: pop-ups de newsletter, pedidos de notificação,
// vídeos flutuantes e barras de "baixe o app".
(() => {
  'use strict';

  const stat = (n = 1) => { try { chrome.runtime.sendMessage({ type: 'stat', key: 'distractions', n }); } catch (e) {} };

  const KNOWN = [
    // Ferramentas de pop-up de newsletter
    '[id^="om-"][class*="om-"]', '.om-holder', '#hellobar', '.hellobar', '.sumome-react-wysiwyg-popup-container',
    '.sumo-popup', '#privy-container', '.privy-popup-container', '.poptin-popup', '.wisepops-root',
    '.sleeknote-container', '.hustle-popup', '.hustle-slidein', '.pum-overlay', '.pum-container',
    '.formkit-modal', '.et_bloom_popup', '.et_bloom_flyin', '.mc-modal', '.mc-modal-bg',
    '.needsclick.kl-private-reset-css-Xuajs1', '.klaviyo-form[class*="popup"]', '.justuno_form',
    '.elementor-popup-modal', '.newsletter-popup', '.newsletter-modal', '#newsletter-popup', '#newsletter-modal',
    '.popup-newsletter', '.modal-newsletter', '.exit-intent-popup', '.subscribe-popup', '.signup-popup',
    // Pedidos de notificação push
    '#onesignal-slidedown-container', '#onesignal-popover-container', '.onesignal-bell-container',
    '.onesignal-customlink-container', '#webpushr-prompt-wrapper', '.webpushr-prompt', '#pe_confirm',
    '.pe-overlay', '.izooto-optin', '#izooto-optin', '.aimtell-prompt', '#pushcrew-container',
    '.push-notification-prompt', '#push-notification-prompt', '.pushalert-prompt',
    // Barras "baixe nosso app"
    '.smartbanner', '#smartbanner', '#branch-banner-iframe', '.branch-banner', '.adjust-smart-banner',
    '.app-banner', '#app-banner', '.download-app-banner'
  ];

  const NEWSLETTER_TEXT = /newsletter|inscreva|inscrever|inscrição|assine|assinar|subscribe|sign up|cadastre|cadastrar|receba|novidades|ofertas|desconto|cupom|discount|join our|não perca|nao perca|fique por dentro|get \d+% off/i;
  const PUSH_TEXT = /notifica|notification|alertas|permitir|allow|ativar alertas/i;
  const VIDEO_FRAME = /youtube|vimeo|jwplayer|jwpcdn|dailymotion|brightcove|connatix|primis|aniview|vidazoo|ex\.co|glomex|player|video|globoplay|uol\.com\.br\/video/i;

  const textOf = (el) => (el.innerText || '').trim();
  const safe = (el) => el && el !== document.body && el !== document.documentElement &&
    !el.matches('main, article, header, nav, #app, #root, #__next') &&
    !el.querySelector('main, article, nav') && textOf(el).length < 2000;

  const done = new WeakSet();
  const hide = (el) => {
    if (!el || done.has(el) || !safe(el)) return false;
    done.add(el);
    el.querySelectorAll('video').forEach((v) => { try { v.pause(); } catch (e) {} });
    el.style.setProperty('display', 'none', 'important');
    stat();
    return true;
  };

  const unlock = () => {
    for (const el of [document.documentElement, document.body]) {
      if (el && getComputedStyle(el).overflowY === 'hidden') el.style.setProperty('overflow-y', 'auto', 'important');
    }
  };

  // Fundo escuro que sobra depois de esconder o pop-up
  const hideBackdrops = () => {
    document.querySelectorAll('body > div, body > section').forEach((el) => {
      if (done.has(el) || el.offsetParent !== null) return;
      const cs = getComputedStyle(el);
      if (cs.position !== 'fixed' || cs.display === 'none') return;
      const r = el.getBoundingClientRect();
      if (r.width < innerWidth * 0.8 || r.height < innerHeight * 0.8) return;
      if (textOf(el).length || el.querySelector('img, video, iframe, a, input')) return;
      hide(el);
    });
  };

  const scan = () => {
    if (!document.body || document.fullscreenElement) return;
    let found = false;

    // 1) ferramentas conhecidas
    document.querySelectorAll(KNOWN.join(',')).forEach((el) => { if (hide(el)) found = true; });

    // 2) elementos fixos (offsetParent === null é um filtro rápido para position:fixed)
    for (const el of document.body.querySelectorAll('div, section, aside, dialog, form')) {
      if (done.has(el) || el.offsetParent !== null) continue;
      const cs = getComputedStyle(el);
      const modal = el.tagName === 'DIALOG' || el.getAttribute('aria-modal') === 'true' || el.getAttribute('role') === 'dialog';
      if (cs.display === 'none' || cs.visibility === 'hidden' || (cs.position !== 'fixed' && !modal)) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 40 || r.height < 40) continue;

      // Newsletter: pede e-mail, não é login
      const email = el.querySelector('input[type="email"], input[name*="email" i], input[placeholder*="mail" i]');
      if (email && !el.querySelector('input[type="password"]') && NEWSLETTER_TEXT.test(textOf(el))) {
        if (hide(el)) found = true;
        continue;
      }

      // Pedido de notificação customizado
      if (!email && textOf(el).length < 400 && PUSH_TEXT.test(textOf(el)) && /notifica|notification/i.test(textOf(el))) {
        if (hide(el)) found = true;
        continue;
      }

      // Vídeo flutuante no canto da tela
      const small = r.width < innerWidth * 0.6 && r.height < innerHeight * 0.6;
      if (small && (el.querySelector('video') || [...el.querySelectorAll('iframe')].some((f) => VIDEO_FRAME.test(f.src)))) {
        if (hide(el)) found = true;
      }
    }

    if (found) { hideBackdrops(); unlock(); }
  };

  chrome.storage.local.get(['distractionsOff', 'globalOff', 'disabledSites'], (d) => {
    if (d.distractionsOff || d.globalOff || (d.disabledSites || []).includes(location.hostname)) return;
    let timer = null;
    let last = 0;
    const schedule = () => {
      clearTimeout(timer);
      const wait = Math.max(400, 1000 - (Date.now() - last));
      timer = setTimeout(() => { last = Date.now(); scan(); }, wait);
    };
    const start = () => {
      scan();
      new MutationObserver(schedule).observe(document.documentElement, {
        childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style', 'open']
      });
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
    else start();
  });
})();
