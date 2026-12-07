/* RADAR CASAS KING — adaptadores por marketplace (mesma regra de identificação do servidor: lib/produto.ts).
   Cada adaptador diz: domínios, páginas reconhecidas, campos observáveis, API, limites e status. */
(function (g) {
  const ADAPT = {
    ml: {
      nome: "Mercado Livre", status: "ativo",
      dominios: [/(^|\.)mercadolivre\.com\.br$/i],
      paginas: ["anúncio (produto.mercadolivre.com.br/MLB-…)", "produto de catálogo (/p/MLB…)", "produto (/up/MLBU…)", "busca (lista.mercadolivre.com.br)"],
      campos: ["título", "preço atual", "preço riscado", "condição", "vendidos (faixa arredondada, acumulado)", "nota e nº de avaliações", "vendedor", "categoria", "imagem"],
      api: "API oficial pendente de aprovação do app (~16/12/2026); a extensão lê só a página aberta por você.",
      limites: ["Vendas diárias de concorrentes não são públicas", "\"+10 mil vendidos\" é faixa arredondada e acumulada", "Anúncios patrocinados na busca usam link de clique sem código do anúncio"],
    },
    shopee: { nome: "Shopee", status: "planejado", dominios: [/(^|\.)shopee\.com\.br$/i], limites: ["Etapa 5"] },
    magalu: { nome: "Magalu", status: "planejado", dominios: [/(^|\.)magazineluiza\.com\.br$/i], limites: ["Etapa 5"] },
    amazon: { nome: "Amazon Brasil", status: "planejado", dominios: [/(^|\.)amazon\.com\.br$/i], limites: ["Etapa 5; páginas bloqueiam leitura automática"] },
    tiktok: { nome: "TikTok Shop", status: "planejado", dominios: [/(^|\.)tiktok\.com$/i], limites: ["Etapa 5"] },
  };
  function marketplaceDe(url) {
    try { const h = new URL(url).hostname; for (const [k, a] of Object.entries(ADAPT)) if (a.dominios.some((re) => re.test(h))) return k; } catch (e) {}
    return null;
  }
  function idsDe(u) {
    let x; try { x = new URL(u); } catch (e) { return { mp: "?", chave: null }; }
    const mp = marketplaceDe(u) || "?";
    if (mp !== "ml") return { mp, chave: null };
    let s = x.pathname + " " + x.search + " " + x.hash; try { s = decodeURIComponent(s); } catch (e) {}
    const r = { mp, chave: null };
    const p = s.match(/\/p\/(MLB\d{5,})/i); if (p) r.produto = p[1].toUpperCase();
    const upm = s.match(/MLBU-?(\d{5,})/i); if (upm) r.up = "MLBU" + upm[1];
    const wid = s.match(/(?:item_id[:=]|wid=)MLB-?(\d{5,})/i);
    const an = wid || x.pathname.replace(/\/p\/MLB\d+/i, "").match(/MLB-?(\d{5,})/i);
    if (an) r.anuncio = "MLB" + an[1];
    r.chave = r.anuncio ? "ml:" + r.anuncio : r.up ? "ml:" + r.up : r.produto ? "ml:p" + r.produto : null;
    return r;
  }
  function linkSuportado(url) { const i = idsDe(url); return i.mp === "ml" && !!i.chave; }
  g.RCK_ADAPT = { ADAPT, marketplaceDe, idsDe, linkSuportado };
})(typeof self !== "undefined" ? self : globalThis);
