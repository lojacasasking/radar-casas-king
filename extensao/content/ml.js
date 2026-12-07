/* RADAR CASAS KING — leitura da página do Mercado Livre aberta pelo usuário.
   Lê só dados públicos do anúncio (nada de login, endereço ou dados pessoais). Se a página mudar de estrutura,
   os campos ficam vazios e nada quebra. */
(function () {
  if (window.__rckML) return; window.__rckML = true;
  const A = self.RCK_ADAPT;
  const q = (s, el) => { try { return (el || document).querySelector(s); } catch (e) { return null; } };
  const txt = (s, el) => { const e = q(s, el); return e ? e.textContent.replace(/\s+/g, " ").trim() : null; };
  const brNum = (s) => { if (s == null) return null; const m = String(s).replace(/\s/g, "").match(/(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?/); if (!m) return null; return parseFloat(m[1].replace(/\./g, "") + "." + (m[2] || "0")); };
  const notaNum = (s) => { const m = String(s || "").match(/(\d)[.,](\d)/); return m ? parseFloat(m[1] + "." + m[2]) : null; };
  const valorAndes = (el) => { if (!el) return null; const f = txt(".andes-money-amount__fraction", el), c = txt(".andes-money-amount__cents", el); return f ? brNum(f + "," + (c || "0")) : null; };

  function ld() {
    for (const s of document.querySelectorAll('script[type="application/ld+json"]')) {
      try { const j = JSON.parse(s.textContent); const arr = Array.isArray(j) ? j : [j]; for (const o of arr) if (o && o.offers && o.name) return o; } catch (e) {}
    }
    return null;
  }
  function tipoPagina() {
    const h = location.hostname, ids = A.idsDe(location.href);
    if (h.startsWith("lista.") || /\/(busca|search)\b/.test(location.pathname)) return "busca";
    if (ids.chave && (q("h1.ui-pdp-title") || ld())) return "produto";
    if (ids.chave) return "produto_carregando";
    return "outra";
  }
  function lerProduto() {
    const o = ld() || {};
    const off = Array.isArray(o.offers) ? o.offers[0] : o.offers || {};
    const sub = txt(".ui-pdp-subtitle") || "";
    const vend = sub.match(/\+?\s*[\d.,]+\s*(mil)?\s*vendid[oa]s?/i);
    const precoMeta = q('meta[itemprop="price"]');
    const avTxt = txt(".ui-pdp-review__amount");
    const cat = [...document.querySelectorAll(".andes-breadcrumb__item a")].map((a) => a.textContent.trim()).filter(Boolean).slice(0, 8);
    const img = (q('meta[property="og:image"]') || {}).content || (typeof o.image === "string" ? o.image : null);
    return {
      url: (q('link[rel="canonical"]') || {}).href && A.idsDe(q('link[rel="canonical"]').href).chave ? q('link[rel="canonical"]').href : location.href,
      titulo: o.name || txt("h1.ui-pdp-title") || txt("h1"),
      preco: typeof off.price === "number" ? off.price : brNum(precoMeta && precoMeta.content ? precoMeta.content.replace(".", ",") : null) ?? valorAndes(q(".ui-pdp-price__second-line")),
      precoOriginal: brNum(txt(".ui-pdp-price__original-value")) ?? valorAndes(q(".ui-pdp-price__original-value")),
      condicao: sub.split("|")[0].trim() || null,
      vendidos: vend ? vend[0].replace(/\s+/g, " ").trim() : null,
      nota: notaNum(txt(".ui-pdp-review__rating")),
      avaliacoes: avTxt ? brNum(avTxt.replace(/[()]/g, "")) : null,
      vendedor: txt(".ui-pdp-seller__link-trigger") || txt(".ui-seller-data-header__title") || null,
      categoria: cat.length ? cat : null,
      imagem: img && /^https:\/\/[a-z0-9.-]*mlstatic\.com\//i.test(img) ? img : null,
      lidoEm: new Date().toISOString(),
    };
  }
  function lerBusca(limite) {
    const out = [];
    for (const c of [...document.querySelectorAll(".poly-card")].slice(0, limite || 60)) {
      const a = q("a.poly-component__title, .poly-component__title a", c) || q("a", c);
      const href = a ? a.href : null;
      const ids = href ? A.idsDe(href) : { chave: null };
      const patro = !!q(".poly-component__ads-promotions", c) || /^https:\/\/click\d*\.mercadolivre/.test(href || "");
      const rev = txt(".poly-component__review-compacted", c) || "";
      const m = rev.match(/\+?\s*[\d.,]+\s*(mil)?\s*vendid[oa]s?/i);
      const img = q("img", c);
      out.push({
        titulo: a ? a.textContent.replace(/\s+/g, " ").trim() : null,
        url: ids.chave ? href.split("#")[0] : null, chave: ids.chave,
        preco: valorAndes(q(".poly-price__current", c)),
        precoOriginal: valorAndes(q(".andes-money-amount--previous", c)),
        nota: notaNum((rev.match(/^\s*(\d[.,]\d)/) || [])[1]), vendidos: m ? m[0].trim() : null,
        vendedor: txt(".poly-component__seller", c), patrocinado: patro,
        imagem: img && /^https:\/\/[a-z0-9.-]*mlstatic\.com\//i.test(img.src || "") ? img.src : null,
      });
    }
    return out;
  }
  function info() {
    const tipo = tipoPagina();
    const base = { mp: "ml", tipo, url: location.href, ids: A.idsDe(location.href) };
    if (tipo === "produto") base.produto = lerProduto();
    if (tipo === "busca") base.resultados = document.querySelectorAll(".poly-card").length;
    return base;
  }

  /* ---------- botão discreto na página (shadow DOM: não herda nem altera o CSS do site) ---------- */
  let host = null, ultimaUrl = "";
  function botao(tipo) {
    if (tipo !== "produto" && tipo !== "busca") { if (host) host.remove(), (host = null); return; }
    if (!host || !document.documentElement.contains(host)) {
      host = document.createElement("div"); host.id = "rck-radar-host";
      host.style.cssText = "position:fixed;right:16px;bottom:16px;z-index:2147483000;";
      const sh = host.attachShadow({ mode: "closed" });
      sh.innerHTML = `<style>
        .w{font:600 13px system-ui,Segoe UI,sans-serif;display:flex;flex-direction:column;align-items:flex-end;gap:6px}
        .b{display:flex;border-radius:999px;overflow:hidden;box-shadow:0 2px 10px rgba(0,0,0,.25)}
        button{font:inherit;border:0;cursor:pointer;padding:9px 13px;background:#1b2a4a;color:#fff}
        button.p{background:#c9a227;color:#141b2d}
        button:focus-visible{outline:3px solid #fff;outline-offset:-3px}
        .x{background:#1b2a4a;color:#c9a227;padding:9px 10px}
        .m{max-width:300px;background:#fff;color:#141b2d;border-left:5px solid #c9a227;border-radius:8px;padding:8px 10px;box-shadow:0 2px 10px rgba(0,0,0,.2);font-weight:500}
        .m a{color:#1b2a4a;font-weight:700}
        .min .p,.min .s,.min .m{display:none}
      </style><div class="w"><div class="m" hidden role="status"></div><div class="b"><button class="p" title="Abrir a análise no painel lateral">Analisar no Radar</button><button class="s" title="Enviar este anúncio ao RADAR CASAS KING">Enviar</button><button class="x" title="Recolher" aria-label="Recolher botão do Radar">RK</button></div></div>`;
      const w = sh.querySelector(".w"), msg = sh.querySelector(".m");
      msg.onclick = (ev) => { const l = ev.target.closest("[data-l]"); if (l) { ev.preventDefault(); chrome.runtime.sendMessage({ tipo: "abrirRadar", caminho: l.dataset.l }); } };
      const mostra = host.__mostra = (html, fixo) => { msg.innerHTML = html; msg.hidden = false; clearTimeout(msg._t); if (!fixo) msg._t = setTimeout(() => (msg.hidden = true), 9000); };
      sh.querySelector(".p").onclick = () => chrome.runtime.sendMessage({ tipo: "abrirPainel", info: info() }).then((r) => { if (r && !r.ok) mostra("Clique no ícone do Radar na barra do Chrome e em <b>Analisar</b> para abrir o painel."); }).catch(() => mostra("A extensão foi atualizada. Recarregue a página."));
      const env = sh.querySelector(".s");
      env.onclick = async () => {
        const i = info();
        if (i.tipo !== "produto") { mostra("Abra um anúncio para enviar. Na busca, use o painel lateral para escolher os resultados."); return; }
        env.disabled = true; env.textContent = "Enviando…";
        try {
          const r = await chrome.runtime.sendMessage({ tipo: "enviar", url: i.produto.url, obs: i.produto });
          if (r.ok) mostra(r.dados.estado === "pronto" ? `Análise disponível — <a href="#" data-l="${r.dados.link}">abrir resultado</a>` : r.dados.estado === "analisando" ? "Análise completa começou — leva de 1 a 3 minutos." : "Análise recebida — processamento em andamento.", r.dados.estado === "analisando");
          else mostra("Não enviado: " + r.erro.replace(/</g, "&lt;"));
        } catch (e) { mostra("A extensão foi atualizada. Recarregue a página e tente de novo."); }
        env.disabled = false; env.textContent = "Enviar";
      };
      sh.querySelector(".x").onclick = () => w.classList.toggle("min");
      document.documentElement.appendChild(host);
    }
  }

  /* ---------- navegação dinâmica: a URL muda sem recarregar ---------- */
  let timer = null;
  function avisa() {
    clearTimeout(timer);
    timer = setTimeout(() => {
      const i = info();
      botao(i.tipo);
      if (i.tipo === "produto_carregando") { timer = setTimeout(avisa, 1200); return; }
      chrome.runtime.sendMessage({ tipo: "pagina", info: i }).catch(() => {});
    }, 500);
  }
  setInterval(() => { if (location.href !== ultimaUrl) { ultimaUrl = location.href; avisa(); } }, 800);
  ultimaUrl = location.href; avisa();

  chrome.runtime.onMessage.addListener((m, _s, responder) => {
    if (m.tipo === "progresso" && host && host.__mostra) {
      const barra = m.estado === "rodando" ? `<div style="height:6px;background:#e3ddd0;border-radius:3px;margin-top:6px"><div style="height:6px;width:${Math.round((m.etapa / m.total) * 100)}%;background:#c9a227;border-radius:3px"></div></div>` : "";
      if (m.estado === "rodando") host.__mostra(`Analisando: ${String(m.texto).replace(/</g, "&lt;")} (${m.etapa}/${m.total})${barra}`, true);
      else if (m.estado === "pronto") host.__mostra(`Análise pronta${m.nota != null ? ` — nota <b>${m.nota}</b>` : ""}. <a href="#" data-l="${m.link}">Abrir resultado</a>`);
      else host.__mostra("Análise não terminou: " + String(m.texto).replace(/</g, "&lt;"));
    }
    if (m.tipo === "ler") responder(info());
    else if (m.tipo === "busca") responder({ itens: lerBusca(m.limite || 60) });
  });
})();
