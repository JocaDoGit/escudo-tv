// Detector de links suspeitos (phishing, golpes, downloads perigosos).
// Funciona por sinais de risco: não depende de lista online.
(() => {
  'use strict';

  // ---------------- Análise ----------------
  const BRANDS = ['paypal', 'google', 'gmail', 'apple', 'icloud', 'microsoft', 'outlook', 'office365', 'netflix',
    'amazon', 'itau', 'bradesco', 'santander', 'caixa', 'nubank', 'bancodobrasil', 'mercadolivre', 'mercadopago',
    'whatsapp', 'facebook', 'instagram', 'magazineluiza', 'magalu', 'americanas', 'shopee', 'correios', 'binance',
    'coinbase', 'steam', 'steampowered', 'spotify', 'linkedin', 'dropbox', 'docusign', 'picpay', 'sicredi', 'sicoob',
    'serasa', 'aliexpress', 'ebay', 'twitter', 'tiktok', 'discord', 'roblox', 'epicgames', 'playstation', 'xbox'];
  const PHISH_WORDS = /login|logon|signin|sign-in|secure|seguro|segura|verify|verifica|account|conta|acesso|update|atualiza|suporte|support|auth|confirm|wallet|carteira|bonus|premio|prêmio|gratis|gratuito|free|promo|resgat|desbloque|unlock|recuper|senha|password|pix|fatura|boleto|token/i;
  const RISKY_TLDS = new Set(['tk', 'ml', 'ga', 'cf', 'gq', 'top', 'xyz', 'click', 'loan', 'work', 'country', 'kim',
    'support', 'rest', 'fit', 'cam', 'buzz', 'icu', 'sbs', 'cfd', 'monster', 'quest', 'cyou', 'shop', 'live', 'online']);
  const FILE_TLDS = new Set(['zip', 'mov']);
  const DANGER_EXT = /\.(exe|scr|bat|cmd|vbs|vbe|jar|ps1|hta|msi|apk|com|pif|lnk|wsf|reg)$/i;
  const TWO_PART_SUFFIX = /\.(com|net|org|gov|edu|art|blog|eco|ind|inf|adv|eng|med|jus|mil|co|ac|or|ne|go)\.[a-z]{2}$/i;
  const REDIRECTORS = /^(t\.co|l\.facebook\.com|lm\.facebook\.com|l\.instagram\.com|out\.reddit\.com|href\.li|.*safelinks\.protection\.outlook\.com|urldefense\.com|www\.google\.[a-z.]+|google\.[a-z.]+|l\.messenger\.com|away\.vk\.com)$/i;
  const SHORTENERS = /^(bit\.ly|tinyurl\.com|is\.gd|cutt\.ly|rb\.gy|shorturl\.at|ow\.ly|t\.ly|encurtador\.com\.br|tiny\.cc|rebrand\.ly)$/i;

  const registrable = (host) => {
    const parts = host.split('.');
    const n = TWO_PART_SUFFIX.test(host) ? 3 : 2;
    return parts.slice(-n).join('.');
  };
  const mainLabel = (host) => registrable(host).split('.')[0];

  const leet = (s) => s.replace(/rn/g, 'm').replace(/vv/g, 'w').replace(/0/g, 'o').replace(/1/g, 'l')
    .replace(/3/g, 'e').replace(/4/g, 'a').replace(/5/g, 's').replace(/7/g, 't').replace(/8/g, 'b');

  const lev = (a, b) => {
    if (Math.abs(a.length - b.length) > 2) return 9;
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) {
      for (let j = 1; j <= b.length; j++) {
        d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      }
    }
    return d[a.length][b.length];
  };

  const isPrivateIp = (h) => /^(10\.|127\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|0\.)/.test(h);

  // Retorna { level: 'alto' | 'medio', reason } ou null
  function analyze(href, linkText, pageHost) {
    let u;
    try { u = new URL(href, location.href); } catch (e) { return null; }
    if (!/^https?:$/.test(u.protocol)) return null;
    const host = u.hostname.toLowerCase().replace(/\.$/, '');
    const pageReg = registrable(pageHost.replace(/^www\./, ''));
    if (!host || registrable(host) === pageReg) return null;
    if (/\.(gov|mil|edu)(\.[a-z]{2})?$/.test(host)) return null;

    const tld = host.split('.').pop();
    const label = mainLabel(host);
    const labels = host.split('.');
    const subLabels = labels.slice(0, labels.length - registrable(host).split('.').length);

    if (u.username || u.password) return { level: 'alto', reason: 'O endereço usa um truque com "@" para esconder o site verdadeiro.' };
    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host) && !isPrivateIp(host)) return { level: 'alto', reason: 'O link leva para um endereço de IP em vez de um site com nome.' };
    if (host.includes('xn--')) return { level: 'alto', reason: 'O endereço usa caracteres disfarçados que imitam letras comuns (ataque de "homógrafo").' };

    for (const b of BRANDS) {
      if (label === b) break; // é o site oficial da marca
      // marca aparece no subdomínio de outro site: paypal.com.conta-segura.xyz
      if (subLabels.some((l) => l === b || l.split('-').includes(b))) {
        return { level: 'alto', reason: `O endereço finge ser "${b}", mas o site verdadeiro é ${registrable(host)}.` };
      }
      // marca + palavra de golpe no domínio: itau-atualizacao-segura.com
      if (label.split('-').includes(b) && label !== b && PHISH_WORDS.test(label)) {
        return { level: 'alto', reason: `O domínio mistura "${b}" com palavras usadas em golpes, mas não é o site oficial.` };
      }
      // erro de digitação proposital: paypa1, g00gle, arnazon
      if (b.length >= 5 && label.length >= 4 && (leet(label) === b || (b.length >= 6 && lev(label, b) === 1))) {
        return { level: 'alto', reason: `O domínio "${registrable(host)}" imita "${b}" com letras trocadas.` };
      }
    }

    // texto do link mostra um site, mas leva a outro
    const shown = (linkText || '').trim().toLowerCase();
    const m = shown.match(/^(?:https?:\/\/)?((?:[a-z0-9-]+\.)+[a-z]{2,})(?:[\/?#]\S*)?$/);
    if (m && !REDIRECTORS.test(host)) {
      const shownReg = registrable(m[1].replace(/^www\./, ''));
      if (shownReg !== registrable(host) && shownReg !== pageReg) {
        return { level: 'alto', reason: `O texto do link mostra "${m[1]}", mas ele leva para "${host}".` };
      }
    }

    if (RISKY_TLDS.has(tld) && PHISH_WORDS.test(host + u.pathname)) {
      return { level: 'alto', reason: `Domínio .${tld} com palavras comuns em golpes (login, conta, verificar...).` };
    }
    if (FILE_TLDS.has(tld)) return { level: 'medio', reason: `O domínio termina em ".${tld}", que se confunde com um nome de arquivo.` };
    if (DANGER_EXT.test(u.pathname)) {
      return { level: 'medio', reason: `O link baixa um programa (${u.pathname.match(DANGER_EXT)[0]}). Só continue se você confia no site.` };
    }
    if (SHORTENERS.test(host) && PHISH_WORDS.test(shown)) {
      return { level: 'medio', reason: 'Link encurtado que esconde o destino e fala de conta/senha/pagamento.' };
    }
    return null;
  }

  // Exporta para testes fora do navegador
  if (typeof module !== 'undefined') { module.exports = { analyze, registrable }; return; }

  // ---------------- Página ----------------
  const ATTR = 'data-awr-risk';
  let flagged = 0;
  const seen = new WeakSet();

  const ui = (() => {
    let host, root;
    return () => {
      if (root) return root;
      host = document.createElement('awr-link-guard');
      host.style.cssText = 'all:initial;position:fixed;z-index:2147483647;inset:auto 0 0 auto;';
      root = host.attachShadow({ mode: 'closed' });
      root.innerHTML = `<style>
        :host{all:initial}
        *{box-sizing:border-box;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif}
        .toast{position:fixed;top:16px;right:16px;max-width:340px;background:#fff;color:#1f2937;border-radius:14px;
          box-shadow:0 10px 30px rgba(0,0,0,.18);padding:14px 16px;display:flex;gap:12px;align-items:flex-start;
          border-left:5px solid #dc2626;animation:in .25s ease}
        .toast b{display:block;font-size:14px;margin-bottom:2px}.toast span{font-size:12.5px;color:#4b5563;line-height:1.4}
        .x{margin-left:auto;background:none;border:0;font-size:18px;color:#9ca3af;cursor:pointer;line-height:1}
        .ico{font-size:22px;line-height:1}
        .back{position:fixed;inset:0;background:rgba(17,24,39,.55);display:flex;align-items:center;justify-content:center;animation:fade .2s}
        .modal{background:#fff;color:#111827;width:min(440px,92vw);border-radius:18px;overflow:hidden;box-shadow:0 25px 60px rgba(0,0,0,.35)}
        .top{background:linear-gradient(135deg,#dc2626,#b91c1c);color:#fff;padding:22px 22px 18px}
        .top.med{background:linear-gradient(135deg,#f59e0b,#d97706)}
        .top h2{margin:6px 0 0;font-size:19px}.top .big{font-size:34px}
        .body{padding:18px 22px}.body p{margin:0 0 10px;font-size:14px;line-height:1.5;color:#374151}
        .url{font-family:ui-monospace,Consolas,monospace;font-size:12px;background:#f3f4f6;padding:8px 10px;border-radius:8px;word-break:break-all;color:#111827}
        .btns{display:flex;gap:10px;padding:0 22px 20px}
        .btns button{flex:1;padding:11px;border-radius:10px;border:0;font-size:14px;font-weight:600;cursor:pointer}
        .safe{background:#16a34a;color:#fff}.go{background:#f3f4f6;color:#6b7280}
        @keyframes in{from{transform:translateY(-10px);opacity:0}}@keyframes fade{from{opacity:0}}
        @media (prefers-color-scheme:dark){.toast,.modal{background:#1f2937;color:#f9fafb}.toast span,.body p{color:#d1d5db}
          .url{background:#111827;color:#e5e7eb}.go{background:#374151;color:#d1d5db}}
      </style><div id="slot"></div>`;
      document.documentElement.appendChild(host);
      return root;
    };
  })();

  let toastEl = null;
  const showToast = () => {
    const root = ui();
    if (!toastEl) {
      toastEl = document.createElement('div');
      toastEl.className = 'toast';
      root.getElementById('slot').appendChild(toastEl);
      setTimeout(() => toastEl && (toastEl.style.display = 'none'), 12000);
    }
    toastEl.style.display = 'flex';
    toastEl.innerHTML = `<div class="ico">⚠️</div><div><b>${flagged} link${flagged > 1 ? 's' : ''} suspeito${flagged > 1 ? 's' : ''} nesta página</b>
      <span>Eles estão marcados em vermelho. Se você clicar, vamos avisar antes de abrir.</span></div><button class="x" title="Fechar">×</button>`;
    toastEl.querySelector('.x').onclick = () => { toastEl.style.display = 'none'; };
  };

  const showWarning = (a) => {
    const root = ui();
    const level = a.getAttribute(ATTR);
    const back = document.createElement('div');
    back.className = 'back';
    back.innerHTML = `<div class="modal">
      <div class="top ${level === 'medio' ? 'med' : ''}"><div class="big">${level === 'medio' ? '⚠️' : '🛑'}</div>
        <h2>${level === 'medio' ? 'Cuidado com este link' : 'Este link parece malicioso'}</h2></div>
      <div class="body"><p></p><div class="url"></div></div>
      <div class="btns"><button class="safe">Voltar com segurança</button><button class="go">Abrir mesmo assim</button></div></div>`;
    back.querySelector('p').textContent = a.dataset.awrReason;
    back.querySelector('.url').textContent = a.href;
    root.getElementById('slot').appendChild(back);
    const close = () => back.remove();
    back.querySelector('.safe').onclick = close;
    back.onclick = (e) => { if (e.target === back) close(); };
    back.querySelector('.go').onclick = () => {
      close();
      if (a.target === '_blank') window.open(a.href, '_blank', 'noopener');
      else location.href = a.href;
    };
  };

  const scan = () => {
    const pageHost = location.hostname;
    let newOnes = 0;
    const links = document.querySelectorAll('a[href]');
    for (let i = 0; i < links.length && i < 4000; i++) {
      const a = links[i];
      if (seen.has(a)) continue;
      seen.add(a);
      const r = analyze(a.getAttribute('href'), a.innerText, pageHost);
      if (!r) continue;
      a.setAttribute(ATTR, r.level);
      a.dataset.awrReason = r.reason;
      a.title = '⚠️ ' + r.reason;
      newOnes++;
    }
    if (newOnes) {
      flagged += newOnes;
      try { chrome.runtime.sendMessage({ type: 'setStat', key: 'links', value: flagged }); } catch (e) {}
      if (document.querySelector(`a[${ATTR}="alto"]`)) showToast();
    }
  };

  chrome.storage.local.get(['linksOff', 'globalOff'], (d) => {
    if (d.linksOff || d.globalOff || window !== window.top) return;

    const style = document.createElement('style');
    style.textContent = `a[${ATTR}="alto"]{outline:2px dashed #dc2626!important;outline-offset:2px!important;background:rgba(220,38,38,.08)!important}
      a[${ATTR}="medio"]{outline:2px dashed #f59e0b!important;outline-offset:2px!important}`;
    (document.head || document.documentElement).appendChild(style);

    const intercept = (e) => {
      const a = e.target.closest && e.target.closest(`a[${ATTR}]`);
      if (!a || (e.type === 'auxclick' && e.button !== 1)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      showWarning(a);
    };
    document.addEventListener('click', intercept, true);
    document.addEventListener('auxclick', intercept, true);

    let timer = null;
    const start = () => {
      scan();
      new MutationObserver(() => { clearTimeout(timer); timer = setTimeout(scan, 800); })
        .observe(document.documentElement, { childList: true, subtree: true });
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
    else start();
  });
})();
