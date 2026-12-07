/* RADAR CASAS KING — ponte entre o site do Radar e a extensão (Scanner de catálogos pede preços aqui). */
(function () {
  document.documentElement.dataset.rck = chrome.runtime.getManifest().version;
  window.addEventListener("message", (e) => {
    if (e.source !== window || !e.data || e.data.rck !== "pedido") return;
    const { id, termo } = e.data;
    try {
      const msg = e.data.tipo === "historico" ? { tipo: "historico", itemId: e.data.itemId, vendidos: e.data.vendidos, preco: e.data.preco } : { tipo: "precos", termo: String(termo || "").slice(0, 200), pular: Array.isArray(e.data.pular) ? e.data.pular : [] };
      chrome.runtime.sendMessage(msg, (r) => {
        const erro = chrome.runtime.lastError;
        window.postMessage({ rck: "resposta", id, r: erro ? { erro: "A extensão não respondeu. Recarregue a página." } : r }, location.origin);
      });
    } catch (err) { window.postMessage({ rck: "resposta", id, r: { erro: "Extensão desatualizada: recarregue a página." } }, location.origin); }
  });
})();
