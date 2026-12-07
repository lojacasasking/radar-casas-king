/* RADAR CASAS KING — service worker: guarda o que cada aba está mostrando, envia ao Radar e cuida do menu do botão direito. */
importScripts("lib/adapters.js", "lib/api.js");
const { idsDe, linkSuportado } = self.RCK_ADAPT;
const API = self.RCK_API;
const emAndamento = new Set(); // proteção contra cliques repetidos

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({ id: "rck-link", title: "Analisar com RADAR CASAS KING", contexts: ["link"], targetUrlPatterns: ["https://*.mercadolivre.com.br/*"] });
    chrome.contextMenus.create({ id: "rck-pagina", title: "Analisar esta página com RADAR CASAS KING", contexts: ["page"], documentUrlPatterns: ["https://*.mercadolivre.com.br/*"] });
  });
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false }).catch(() => {});
});

async function guardaRecente(item) {
  const o = await chrome.storage.local.get("recentes");
  const lista = (o.recentes || []).filter((r) => r.chave !== item.chave);
  lista.unshift(item);
  await chrome.storage.local.set({ recentes: lista.slice(0, 15) });
}

async function enviar(url, obs) {
  const ids = idsDe(url);
  if (!linkSuportado(url)) return { ok: false, erro: "Este link não é de um anúncio do Mercado Livre que eu reconheça (falta o código MLB…)." };
  if (emAndamento.has(ids.chave)) return { ok: false, erro: "Este anúncio já está sendo enviado. Aguarde." };
  emAndamento.add(ids.chave);
  try {
    const r = await API.enviar(url, obs);
    if (r.ok) {
      await guardaRecente({ chave: ids.chave, url, titulo: (obs && obs.titulo) || ids.anuncio || ids.up || ids.produto, estado: r.dados.estado, link: r.dados.link, quando: new Date().toISOString() });
      await chrome.storage.session.set({ ["envio:" + ids.chave]: { ...r.dados, quando: Date.now() } });
    }
    return r;
  } finally { emAndamento.delete(ids.chave); }
}

async function abrePainel(tabId, windowId) {
  try { await chrome.sidePanel.open(tabId != null ? { tabId } : { windowId }); return { ok: true }; }
  catch (e) { return { ok: false, erro: "O Chrome só abre o painel depois de um clique. Use o ícone do Radar na barra." }; }
}

chrome.runtime.onMessage.addListener((m, sender, responder) => {
  const tabId = sender.tab && sender.tab.id;
  if (m.tipo === "pagina" && tabId != null) {
    chrome.storage.session.set({ ["aba:" + tabId]: { ...m.info, quando: Date.now() } });
    return false;
  }
  if (m.tipo === "abrirPainel") {
    // abre já (precisa ser no mesmo clique), depois registra a página
    abrePainel(tabId, sender.tab && sender.tab.windowId).then(responder);
    if (tabId != null && m.info) chrome.storage.session.set({ ["aba:" + tabId]: { ...m.info, quando: Date.now() } });
    return true;
  }
  if (m.tipo === "enviar") { enviar(m.url, m.obs).then(responder); return true; }
  if (m.tipo === "abrirRadar") { API.abrir(m.caminho); return false; }
  return false;
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  const url = info.menuItemId === "rck-link" ? info.linkUrl : info.pageUrl;
  if (tab && tab.id != null) chrome.sidePanel.open({ tabId: tab.id }).catch(() => {});
  if (!linkSuportado(url)) {
    await chrome.storage.session.set({ ultimoMenu: { ok: false, url, erro: "Link não compatível: não é um anúncio do Mercado Livre com código MLB.", quando: Date.now() } });
    return;
  }
  const r = await enviar(url, null);
  await chrome.storage.session.set({ ultimoMenu: { ...r, url, quando: Date.now() } });
  chrome.action.setBadgeBackgroundColor({ color: r.ok ? "#1f6f43" : "#b3261e" });
  chrome.action.setBadgeText({ text: r.ok ? "ok" : "!", tabId: tab && tab.id });
  setTimeout(() => chrome.action.setBadgeText({ text: "", tabId: tab && tab.id }), 6000);
});

chrome.tabs.onRemoved.addListener((tabId) => chrome.storage.session.remove("aba:" + tabId));
