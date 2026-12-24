const $ = (id) => document.getElementById(id);
const fmt = (n) => (n || 0).toLocaleString('pt-BR');

const toast = (msg) => {
  const t = $('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.remove('show'), 2200);
};

chrome.tabs.query({ active: true, currentWindow: true }, ([tab]) => {
  let host = '';
  try { const u = new URL(tab.url); if (/^https?:$/.test(u.protocol)) host = u.hostname; } catch (e) {}
  $('host').textContent = host || 'Página do navegador';

  const send = (msg, cb) => chrome.tabs.sendMessage(tab.id, msg, (res) => {
    if (chrome.runtime.lastError) toast('Recarregue a página (F5) e tente de novo');
    else if (cb) cb(res);
  });

  // ----- Contadores -----
  const refreshStats = () => {
    chrome.runtime.sendMessage({ type: 'getStats', tabId: tab.id }, (res) => {
      if (!res) return;
      const s = res.tab || {};
      const t = res.totals || {};
      $('sAds').textContent = fmt(s.ads);
      $('sCookies').textContent = fmt(s.cookies);
      $('sDistr').textContent = fmt((s.distractions || 0) + (s.walls || 0));
      $('sLinks').textContent = fmt(s.links);
      $('linkStat').classList.toggle('danger', (s.links || 0) > 0);
      $('total').textContent = fmt((s.ads || 0) + (s.cookies || 0) + (s.distractions || 0) + (s.walls || 0));
      const life = (t.ads || 0) + (t.cookies || 0) + (t.distractions || 0) + (t.walls || 0);
      $('lifetime').textContent = `Total desde a instalação: ${fmt(life)}`;
    });
  };
  refreshStats();
  setInterval(refreshStats, 1000);

  // ----- Interruptores -----
  const keys = [...document.querySelectorAll('[data-key]')].map((el) => el.dataset.key);
  const onKeys = [...document.querySelectorAll('[data-on-key]')].map((el) => el.dataset.onKey);
  chrome.storage.local.get(['disabledSites', 'globalOff', ...keys, ...onKeys], (data) => {
    const disabled = data.disabledSites || [];
    const siteOn = host && !disabled.includes(host);
    $('siteToggle').checked = siteOn;
    $('siteToggle').disabled = !host;
    $('globalToggle').checked = !data.globalOff;
    document.querySelectorAll('[data-key]').forEach((el) => { el.checked = !data[el.dataset.key]; });
    document.querySelectorAll('[data-on-key]').forEach((el) => { el.checked = !!data[el.dataset.onKey]; });
    paint(!data.globalOff, siteOn);
  });

  const paint = (globalOn, siteOn) => {
    $('header').classList.toggle('off', !globalOn);
    $('globalLabel').textContent = globalOn ? 'Proteção ativa' : 'Proteção desligada';
    const on = globalOn && siteOn;
    $('sitePill').textContent = on ? 'Protegido' : 'Desligado';
    $('sitePill').classList.toggle('off', !on);
  };

  const applied = () => toast('Recarregue a página para aplicar');

  $('globalToggle').addEventListener('change', (e) => {
    chrome.storage.local.set({ globalOff: !e.target.checked }, applied);
    paint(e.target.checked, $('siteToggle').checked);
  });

  $('siteToggle').addEventListener('change', (e) => {
    chrome.storage.local.get(['disabledSites'], (data) => {
      let list = data.disabledSites || [];
      list = e.target.checked ? list.filter((h) => h !== host) : [...new Set([...list, host])];
      chrome.storage.local.set({ disabledSites: list }, applied);
      paint($('globalToggle').checked, e.target.checked);
    });
  });

  // opções que começam desligadas (ex.: auto-rolagem) valem na hora, sem recarregar
  document.querySelectorAll('[data-on-key]').forEach((el) => {
    el.addEventListener('change', () => chrome.storage.local.set({ [el.dataset.onKey]: el.checked }, () =>
      toast(el.checked ? 'Auto-rolagem ligada' : 'Auto-rolagem desligada')));
  });

  document.querySelectorAll('[data-key]').forEach((el) => {
    el.addEventListener('change', () => chrome.storage.local.set({ [el.dataset.key]: !el.checked }, applied));
  });

  // ----- Ferramentas -----
  $('reader').onclick = () => send({ type: 'reader' }, () => window.close());
  $('pick').onclick = () => send({ type: 'pick' }, () => window.close());
  $('scan').onclick = () => send({ type: 'forceScan' }, (r) => toast(`Pronto — ${r?.removed ?? 0} elemento(s) escondido(s)`));
  $('clear').onclick = () => {
    chrome.storage.local.get(['customSelectors'], (d) => {
      const all = d.customSelectors || {};
      delete all[host];
      chrome.storage.local.set({ customSelectors: all }, () => {
        send({ type: 'clearCustom' });
        toast('Escolhas apagadas. Recarregue a página');
      });
    });
  };
  $('resetTotals').onclick = () => chrome.runtime.sendMessage({ type: 'resetTotals' }, () => { refreshStats(); toast('Total zerado'); });
});
