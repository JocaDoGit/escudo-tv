// ================= Modo leitura =================
function openReader(data) {
  chrome.storage.local.set({ readerData: data }, () => {
    chrome.tabs.create({ url: chrome.runtime.getURL('reader.html') });
  });
}

// ================= Contadores por aba =================
// tabStats[tabId] = { ads, cookies, distractions, links, walls }
let tabStats = null;
let totals = null;
let saveTimer = null;

async function load() {
  if (tabStats) return;
  tabStats = (await chrome.storage.session.get('tabStats')).tabStats || {};
  totals = (await chrome.storage.local.get('totals')).totals || {};
}
function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    chrome.storage.session.set({ tabStats });
    chrome.storage.local.set({ totals });
  }, 400);
}
function updateBadge(tabId) {
  const s = tabStats[tabId] || {};
  const n = (s.ads || 0) + (s.cookies || 0) + (s.distractions || 0) + (s.walls || 0);
  const danger = (s.links || 0) > 0;
  chrome.action.setBadgeText({ tabId, text: danger ? '!' : n ? (n > 999 ? '999+' : String(n)) : '' }).catch(() => {});
  chrome.action.setBadgeBackgroundColor({ tabId, color: danger ? '#dc2626' : '#4f46e5' }).catch(() => {});
}
async function addStat(tabId, key, n = 1) {
  if (tabId == null || tabId < 0) return;
  await load();
  const s = (tabStats[tabId] ||= {});
  s[key] = (s[key] || 0) + n;
  if (key !== 'links') totals[key] = (totals[key] || 0) + n;
  updateBadge(tabId);
  scheduleSave();
}
async function setStat(tabId, key, value) {
  if (tabId == null || tabId < 0) return;
  await load();
  (tabStats[tabId] ||= {})[key] = value;
  updateBadge(tabId);
  scheduleSave();
}

// Anúncios bloqueados na rede (disponível em extensões carregadas sem compactação)
if (chrome.declarativeNetRequest.onRuleMatchedDebug) {
  chrome.declarativeNetRequest.onRuleMatchedDebug.addListener((info) => {
    if (info.rule.rulesetId === 'ads') addStat(info.request.tabId, 'ads');
  });
}

chrome.tabs.onUpdated.addListener(async (tabId, change) => {
  if (change.status === 'loading' && change.url) {
    await load();
    tabStats[tabId] = {};
    updateBadge(tabId);
    scheduleSave();
  }
});
chrome.tabs.onRemoved.addListener(async (tabId) => {
  await load();
  delete tabStats[tabId];
  scheduleSave();
});

// ================= Mensagens =================
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  const tabId = sender.tab?.id;
  switch (msg?.type) {
    case 'openReader': openReader(msg.data); break;
    case 'stat': addStat(tabId, msg.key, msg.n || 1); break;
    case 'setStat': setStat(tabId, msg.key, msg.value); break;
    case 'getStats':
      load().then(() => reply({ tab: tabStats[msg.tabId] || {}, totals }));
      return true;
    case 'resetTotals':
      load().then(() => { totals = {}; scheduleSave(); reply({ ok: true }); });
      return true;
  }
});

// ================= Bloqueio de anúncios na rede =================
const ALLOW_RULE_BASE = 10000;
async function syncAdRules() {
  const { adsOff, globalOff, disabledSites = [] } = await chrome.storage.local.get(['adsOff', 'globalOff', 'disabledSites']);
  const on = !adsOff && !globalOff;
  await chrome.declarativeNetRequest.updateEnabledRulesets(
    on ? { enableRulesetIds: ['ads'] } : { disableRulesetIds: ['ads'] }
  );
  const existing = await chrome.declarativeNetRequest.getDynamicRules();
  await chrome.declarativeNetRequest.updateDynamicRules({
    removeRuleIds: existing.map((r) => r.id),
    addRules: disabledSites.slice(0, 500).map((site, i) => ({
      id: ALLOW_RULE_BASE + i,
      priority: 100,
      action: { type: 'allowAllRequests' },
      condition: { requestDomains: [site], resourceTypes: ['main_frame', 'sub_frame'] }
    }))
  });
}
chrome.runtime.onInstalled.addListener(syncAdRules);
chrome.runtime.onStartup.addListener(syncAdRules);
chrome.storage.onChanged.addListener((c, area) => {
  if (area === 'local' && (c.adsOff || c.globalOff || c.disabledSites)) syncAdRules();
});
