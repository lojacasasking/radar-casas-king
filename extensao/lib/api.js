/* Comunicação com o backend do RADAR CASAS KING. A sessão é o login do próprio site (cookie seguro do Radar);
   a extensão não guarda senha nem token. */
(function (g) {
  const PADRAO = "https://radar-casas-king.vercel.app";
  async function base() { const o = await chrome.storage.local.get("radarBase"); return String(o.radarBase || PADRAO).replace(/\/+$/, ""); }
  async function req(path, opts) {
    opts = opts || {};
    const b = await base();
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), opts.timeout || 20000);
    let r;
    try {
      r = await fetch(b + path, { method: opts.method || "GET", credentials: "include", cache: "no-store", signal: ctl.signal,
        headers: opts.body ? { "content-type": "application/json" } : undefined, body: opts.body ? JSON.stringify(opts.body) : undefined });
    } catch (e) { clearTimeout(t); return { ok: false, status: 0, erro: e.name === "AbortError" ? "O Radar demorou demais para responder. Tente de novo." : "Sem conexão com o Radar. Verifique a internet e tente de novo." }; }
    clearTimeout(t);
    let j = null; try { j = await r.json(); } catch (e) {}
    if (r.status === 401) return { ok: false, status: 401, erro: "Você não está conectado ao Radar (ou a sessão expirou). Clique em \"Entrar no Radar\"." };
    if (!r.ok) return { ok: false, status: r.status, erro: (j && j.erro) || "O Radar respondeu com erro " + r.status + "." };
    return { ok: true, status: r.status, dados: j };
  }
  const API = {
    PADRAO, base,
    sessao: () => req("/api/extensao/sessao", { timeout: 10000 }),
    produto: (url) => req("/api/extensao/produto?url=" + encodeURIComponent(url)),
    enviar: (url, obs) => req("/api/extensao/enviar", { method: "POST", body: { url, obs: obs || null } }),
    sair: () => req("/api/sair", { method: "POST" }),
    fila: () => req("/api/extensao/fila", { timeout: 10000 }),
    progresso: (pedido, status, reivindicar) => req("/api/extensao/progresso", { method: "POST", body: { pedido, status, reivindicar: !!reivindicar } }),
    analise: (url, pedido, dados) => req("/api/extensao/analise", { method: "POST", body: { url, pedido: pedido || null, dados }, timeout: 30000 }),
    minerador: () => req("/api/minerador?parte=cfg", { timeout: 15000 }),
    mineradorCfg: (valor) => req("/api/minerador", { method: "POST", body: { tipo: "cfg", valor } }),
    mineradorStatus: (valor) => req("/api/minerador", { method: "POST", body: { tipo: "status", valor }, timeout: 15000 }),
    mineradorResultado: (url, dados, extra) => req("/api/minerador", { method: "POST", body: { tipo: "resultado", url, dados, extra }, timeout: 30000 }),
    async abrir(caminho) { chrome.tabs.create({ url: (await base()) + (caminho || "/") }); },
  };
  g.RCK_API = API;
})(typeof self !== "undefined" ? self : globalThis);
