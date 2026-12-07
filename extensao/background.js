/* RADAR CASAS KING — service worker: envia ao Radar, faz a análise completa (minutos) e processa a fila do site
   enquanto o Chrome estiver aberto. Uma análise por vez. */
self.window = self; // lib/marketplaces.js grava em window.MARKETPLACES
importScripts("lib/adapters.js", "lib/api.js", "lib/analise.js", "lib/marketplaces.js", "lib/coleta.js", "lib/minerador.js", "lib/precos.js");
const { idsDe, linkSuportado } = self.RCK_ADAPT;
const API = self.RCK_API;
const emAndamento = new Set(); // proteção contra cliques repetidos
let ocupado = null; // chave em análise
const VALIDADE_MS = 24 * 3600e3; // análise rápida com menos de 24 h é reaproveitada

function preparaMenus() {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({ id: "rck-link", title: "Analisar com RADAR CASAS KING", contexts: ["link"], targetUrlPatterns: ["https://*.mercadolivre.com.br/*"] });
    chrome.contextMenus.create({ id: "rck-pagina", title: "Analisar esta página com RADAR CASAS KING", contexts: ["page"], documentUrlPatterns: ["https://*.mercadolivre.com.br/*"] });
  });
}
chrome.runtime.onInstalled.addListener(() => {
  preparaMenus();
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false }).catch(() => {});
  chrome.alarms.create("fila", { periodInMinutes: 1 });
});
chrome.runtime.onStartup.addListener(() => chrome.alarms.create("fila", { periodInMinutes: 1 }));

async function guardaRecente(item) {
  const o = await chrome.storage.local.get("recentes");
  const lista = (o.recentes || []).filter((r) => r.chave !== item.chave);
  lista.unshift(item);
  await chrome.storage.local.set({ recentes: lista.slice(0, 15) });
}

/* ---------- análise completa ---------- */
async function estado(chave, v, tabId) {
  await chrome.storage.session.set({ ["coleta:" + chave]: { ...v, quando: Date.now() } });
  if (tabId != null) chrome.tabs.sendMessage(tabId, { tipo: "progresso", chave, ...v }).catch(() => {});
}
async function analisarCompleto(url, pedido, tabId) {
  const ids = idsDe(url);
  if (ocupado) return { ok: false, erro: "Já tem uma análise em andamento. Esta entra logo depois." };
  ocupado = ids.chave;
  const inicio = Date.now();
  const vivo = setInterval(() => chrome.runtime.getPlatformInfo(() => {}), 20000); // mantém o service worker acordado durante a análise
  try {
    const aviso = (n, texto) => {
      estado(ids.chave, { estado: "rodando", etapa: n, total: 4, texto, inicio }, tabId);
      if (pedido) API.progresso(pedido, `analisando: ${texto} (${n}/4)`).catch(() => {});
    };
    const dados = await self.RCK_COLETA.analisar(url, aviso);
    const r = await API.analise(url, pedido, dados);
    if (!r.ok) throw new Error(r.erro);
    const fim = { estado: "pronto", etapa: 4, total: 4, texto: `análise pronta em ${Math.round((Date.now() - inicio) / 1000)} s`, inicio, link: r.dados.link, nota: r.dados.nota, confianca: r.dados.confianca };
    await estado(ids.chave, fim, tabId);
    await guardaRecente({ chave: ids.chave, url, titulo: dados.titulo, estado: "pronto", link: r.dados.link, quando: new Date().toISOString() });
    return { ok: true, dados: fim };
  } catch (e) {
    const msg = String(e.message || e).slice(0, 100);
    await estado(ids.chave, { estado: "erro", texto: msg, inicio }, tabId);
    if (pedido) await API.progresso(pedido, "erro: " + msg).catch(() => {});
    return { ok: false, erro: msg };
  } finally { ocupado = null; clearInterval(vivo); }
}

/* ---------- enviar (um clique): registra, reaproveita e, se preciso, analisa na hora ---------- */
async function enviar(url, obs, tabId) {
  const ids = idsDe(url);
  if (!linkSuportado(url)) return { ok: false, erro: "Este link não é de um anúncio do Mercado Livre que eu reconheça (falta o código MLB…)." };
  if (emAndamento.has(ids.chave)) return { ok: false, erro: "Este anúncio já está sendo enviado. Aguarde." };
  emAndamento.add(ids.chave);
  try {
    const r = await API.enviar(url, obs);
    if (!r.ok) return r;
    const d = r.dados;
    await guardaRecente({ chave: ids.chave, url, titulo: (obs && obs.titulo) || ids.anuncio || ids.up || ids.produto, estado: d.estado, link: d.link, quando: new Date().toISOString() });
    await chrome.storage.session.set({ ["envio:" + ids.chave]: { ...d, quando: Date.now() } });
    const fresca = d.estado === "pronto" && d.analiseRapida && (d.analiseVersao || 0) >= 3 && Date.now() - Date.parse(d.analiseRapida) < VALIDADE_MS;
    const { filaAuto } = await chrome.storage.local.get("filaAuto");
    if (!fresca && filaAuto !== false) {
      let pedido = null;
      if (d.pedido) { const c = await API.progresso(d.pedido, "analisando: começando (0/4)", true); pedido = c.ok ? d.pedido : null; if (!c.ok && d.estado !== "pronto") return r; }
      analisarCompleto(url, pedido, tabId); // segue em segundo plano; o andamento aparece no painel e na página
      r.dados = { ...d, estado: "analisando", mensagem: "Análise completa começou — leva de 1 a 3 minutos." };
    }
    return r;
  } finally { emAndamento.delete(ids.chave); }
}

/* ---------- fila do site: links colados no Radar são analisados aqui, em minutos ---------- */
/* ---------- Minerador: roda sozinho enquanto estiver ligado (no site ou aqui) ---------- */
let minerAtual = null;
const MINER_CTX = { API, ocupado: () => !!ocupado, setTrabalho: (k) => { minerAtual = k; },
  progresso: (k, n, t) => chrome.storage.session.set({ minerAgora: { id: k.id, titulo: k.titulo, etapa: n, texto: t, quando: Date.now() } }).catch(() => {}) };
async function confereMinerador() {
  if (self.RCK_MINER.rodando()) return;
  const r = await API.minerador();
  if (r.ok && r.dados.cfg && r.dados.cfg.chrome) self.RCK_MINER.rodar(MINER_CTX);
}

chrome.alarms.onAlarm.addListener(async (a) => {
  if (a.name === "fila") confereMinerador().catch(() => {});
  if (a.name !== "fila" || ocupado) return;
  const { filaAuto } = await chrome.storage.local.get("filaAuto");
  if (filaAuto === false) return;
  const f = await API.fila();
  if (!f.ok || !f.dados.length) return;
  const p = f.dados[0];
  const c = await API.progresso(p.id, "analisando: começando (0/4)", true);
  if (c.ok) await analisarCompleto(p.url, p.id, null);
});

async function abrePainel(tabId, windowId) {
  try { await chrome.sidePanel.open(tabId != null ? { tabId } : { windowId }); return { ok: true }; }
  catch (e) { return { ok: false, erro: "O Chrome só abre o painel depois de um clique. Use o ícone do Radar na barra." }; }
}

chrome.runtime.onMessage.addListener((m, sender, responder) => {
  const tabId = sender.tab ? sender.tab.id : m.tabId;
  if (m.tipo === "pagina" && sender.tab) { chrome.storage.session.set({ ["aba:" + tabId]: { ...m.info, quando: Date.now() } }); return false; }
  if (m.tipo === "abrirPainel") {
    abrePainel(tabId, sender.tab && sender.tab.windowId).then(responder);
    if (tabId != null && m.info) chrome.storage.session.set({ ["aba:" + tabId]: { ...m.info, quando: Date.now() } });
    return true;
  }
  if (m.tipo === "enviar") { enviar(m.url, m.obs, tabId).then(responder); return true; }
  if (m.tipo === "reanalisar") { analisarCompleto(m.url, null, tabId).then(responder); return true; }
  if (m.tipo === "minerador") {
    (async () => {
      if (m.acao === "ligar" || m.acao === "desligar") {
        const r = await API.mineradorCfg({ chrome: m.acao === "ligar" });
        if (!r.ok) return responder(r);
        if (m.acao === "ligar") self.RCK_MINER.rodar(MINER_CTX); else self.RCK_MINER.parar();
      }
      if (m.acao === "zerar") await self.RCK_MINER.zerar();
      const s = await self.RCK_MINER.carrega();
      const ag = (await chrome.storage.session.get("minerAgora")).minerAgora;
      responder({ ok: true, dados: { ...self.RCK_MINER.resumo(s), rodando: self.RCK_MINER.rodando(), agora: minerAtual ? ag : null } });
    })();
    return true;
  }
  if (m.tipo === "historico") { self.RCK_PRECOS.historico(m.itemId, m.vendidos, m.preco).then(responder).catch((e) => responder({ ok: false, motivo: e.message })); return true; }
  if (m.tipo === "precos") { self.RCK_PRECOS.buscar(m.termo, m.pular).then(responder).catch((e) => responder({ erro: e.message })); return true; }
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
  const r = await enviar(url, null, null);
  await chrome.storage.session.set({ ultimoMenu: { ...r, url, quando: Date.now() } });
  chrome.action.setBadgeBackgroundColor({ color: r.ok ? "#1f6f43" : "#b3261e" });
  chrome.action.setBadgeText({ text: r.ok ? "ok" : "!", tabId: tab && tab.id });
  setTimeout(() => chrome.action.setBadgeText({ text: "", tabId: tab && tab.id }), 6000);
});

chrome.tabs.onRemoved.addListener((tabId) => chrome.storage.session.remove("aba:" + tabId));
