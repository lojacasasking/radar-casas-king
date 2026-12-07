/* RADAR CASAS KING — preços do mesmo item em ML, Amazon e Shopee para o Scanner de catálogos.
   Roda no seu Chrome, só quando você pede (um produto por vez), lendo a 1ª página da busca pública.
   Se o site pedir verificação (captcha/login), para e avisa: nada é contornado. */
(function (g) {
  const dorme = (ms) => new Promise((r) => setTimeout(r, ms));
  async function texto(url, ms) {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), ms || 20000);
    try { const r = await fetch(url, { credentials: "include", signal: ctl.signal }); return { status: r.status, url: r.url, h: await r.text() }; }
    finally { clearTimeout(t); }
  }
  const limpaTermo = (t) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9 ,.]/g, " ").replace(/\s+/g, " ").trim().split(" ").slice(0, 8).join(" ");
  const resumo = (itens) => {
    const com = itens.filter((x) => x.preco != null);
    const mv = com.filter((x) => x.vendas != null).sort((a, b) => b.vendas - a.vendas || a.pos - b.pos)[0] || null;
    const ps = com.map((x) => x.preco).sort((a, b) => a - b);
    return { maisVendido: mv, min: ps[0] ?? null, max: ps[ps.length - 1] ?? null, mediana: ps.length ? ps[Math.floor(ps.length / 2)] : null };
  };

  /* ---------- Mercado Livre ---------- */
  async function ml(termo) {
    const t = limpaTermo(termo).toLowerCase();
    const url = "https://lista.mercadolivre.com.br/" + encodeURIComponent(t.replace(/ /g, "-"));
    const r = await texto(url);
    if (r.status !== 200 || /account-verification|captcha/i.test(r.url)) return { ok: false, motivo: "O Mercado Livre pediu verificação. Abra o ML no Chrome e tente de novo.", link: url };
    const sc = [...r.h.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]).find((x) => x.includes("POLYCARD"));
    if (!sc) return { ok: false, motivo: "A busca não trouxe anúncios.", link: url };
    const str = JSON.parse(sc.slice(sc.indexOf('("') + 1, sc.lastIndexOf('")') + 1));
    const itens = str.split('"id":"POLYCARD"').slice(1).slice(0, 48).map((p, i) => {
      let s = {}; try { s = JSON.parse((p.match(/"signal":(\{[^{}]*\})/) || [])[1]); } catch (e) {}
      const tt = (p.match(/"type":"title"[^}]*"text":"([^"]+)"/) || [])[1];
      const foto = (p.match(/"pictures":\{[^\]]*?"pictures":\[\{"id":"([^"]+)"/) || [])[1];
      const k = p.indexOf('"type":"seller"'); let vend = null;
      if (k >= 0) { const m = p.slice(k, k + 900).match(/"key":"label","type":"label","label":\{"text":"([^"]+)"/); vend = m ? m[1] : null; }
      return { pos: i + 1, titulo: tt ? tt.replace(/\\u002F/g, "/") : null, preco: typeof s.prc === "number" ? s.prc : null, vendas: typeof s.sales === "number" ? s.sales : null,
        vendasTxt: typeof s.sales === "number" ? "+" + s.sales.toLocaleString("pt-BR") + " vendidos" : null, nota: s.reviews_rating ?? null, ads: !!s.ads, full: s.ship_logistics === "full",
        oficial: !!s.official_store, vendedor: vend, foto: foto ? "https://http2.mlstatic.com/D_Q_NP_2X_" + foto + "-E.webp" : null,
        itemId: s.item_id || null, url: s.item_id ? "https://produto.mercadolivre.com.br/" + s.item_id.replace(/^MLB/, "MLB-") : null };
    }).filter((x) => x.titulo);
    const total = (str.match(/"text":"([\d.]+) resultados?"/) || [])[1];
    const pp = itens.length ? Math.round((100 * itens.filter((x) => x.ads).length) / itens.length) : null;
    const ids = itens.filter((x) => x.url).map((x) => x.url.split("/").pop().replace("-", ""));
    // lista curta enviada ao site: 12 primeiros + os 12 que mais vendem (para achar o mesmo item)
    const top = [...itens].sort((a, b) => (b.vendas || 0) - (a.vendas || 0)).slice(0, 12);
    const envio = [...new Map([...itens.slice(0, 12), ...top].map((x) => [x.url || x.titulo, x])).values()];
    return { ok: true, termo: t, link: url, itens: envio, ...resumo(itens), anuncios: total ? +total.replace(/\./g, "") : null, pctPatrocinado: pp, lidos: itens.length,
      vendem1000: itens.filter((x) => (x.vendas || 0) >= 1000).length, oficiais: itens.filter((x) => x.oficial).length, full: itens.filter((x) => x.full).length,
      fonte: "1ª página da busca do Mercado Livre", vendasMetodo: "vendidos arredondados mostrados pelo ML" };
  }

  /* ---------- Amazon ---------- */
  async function amazon(termo) {
    const t = limpaTermo(termo);
    const url = "https://www.amazon.com.br/s?k=" + encodeURIComponent(t);
    const r = await texto(url);
    if (r.status !== 200 || /validateCaptcha|captcha|api-services-support@amazon/i.test(r.h.slice(0, 20000)) && !/s-search-result/.test(r.h))
      return { ok: false, motivo: "A Amazon pediu verificação (captcha) ou recusou. Abra o link e confira na mão.", link: url };
    const partes = r.h.split(/data-component-type="s-search-result"/).slice(1, 31);
    if (!partes.length) return { ok: false, motivo: "A busca da Amazon não trouxe produtos.", link: url };
    const num = (s) => { if (!s) return null; const v = parseFloat(s.replace(/[^\d,]/g, "").replace(",", ".")); return isNaN(v) ? null : v; };
    const itens = partes.map((p, i) => {
      const asin = (p.match(/^[^>]*?data-asin="([A-Z0-9]{10})"/) || p.match(/data-asin="([A-Z0-9]{10})"/) || [])[1];
      const tt = (p.match(/<h2[^>]*aria-label="([^"]+)"/) || p.match(/<h2[^>]*>[\s\S]*?<span[^>]*>([^<]+)<\/span>/) || [])[1];
      const pr = (p.match(/<span class="a-offscreen">([^<]+)<\/span>/) || [])[1];
      const img = (p.match(/<img[^>]+class="s-image"[^>]+src="([^"]+)"/) || p.match(/<img[^>]+src="([^"]+)"[^>]+class="s-image"/) || [])[1];
      const cp = p.match(/([\d.,]+\s*mil\+?|\d+\+?)\s*(?:compras?|comprados?)[^<]{0,40}m[eê]s/i);
      let vendas = null;
      if (cp) { const s = cp[1].toLowerCase(); vendas = /mil/.test(s) ? Math.round(parseFloat(s.replace(",", ".")) * 1000) : parseInt(s, 10); }
      const pat = /Patrocinado|sp-sponsored/i.test(p.slice(0, 4000));
      return { pos: i + 1, titulo: tt ? tt.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/^Patrocinado: ?/i, "").trim() : null, preco: num(pr), vendas, vendasTxt: cp ? cp[0].trim() : null, ads: pat, foto: img || null, url: asin ? "https://www.amazon.com.br/dp/" + asin : null };
    }).filter((x) => x.titulo);
    const topA = [...itens].sort((a, b) => (b.vendas || 0) - (a.vendas || 0)).slice(0, 10);
    const envioA = [...new Map([...itens.slice(0, 10), ...topA].map((x) => [x.url || x.titulo, x])).values()];
    return { ok: true, termo: t, link: url, itens: envioA, ...resumo(itens), fonte: "1ª página da busca da Amazon", vendasMetodo: "“compras no mês passado” mostrado pela Amazon (nem todo produto mostra)" };
  }

  /* ---------- Magalu (preço e avaliações; o Magalu não mostra vendas) ---------- */
  async function magalu(termo) {
    const t = limpaTermo(termo).toLowerCase();
    const url = "https://www.magazineluiza.com.br/busca/" + encodeURIComponent(t).replace(/%20/g, "+") + "/";
    const r = await texto(url);
    const m = r.h.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
    if (r.status !== 200 || !m) return { ok: false, motivo: "O Magalu recusou ou pediu verificação. Abra o link e confira.", link: url };
    let its = [];
    try { its = JSON.parse(m[1]).props.pageProps.data.search.items || []; } catch (e) { return { ok: false, motivo: "A página do Magalu mudou; não consegui ler.", link: url }; }
    const itens = its.slice(0, 40).map((x, i) => {
      const o = (x.offers || [])[0] || ((x.itemFallback || {}).offers || [])[0] || {};
      const av = typeof x.reviewCount === "number" ? x.reviewCount : null;
      return { pos: i + 1, titulo: x.title || null, preco: typeof o.price === "number" ? o.price : null, vendas: av, vendasTxt: av != null ? av.toLocaleString("pt-BR") + " avaliações" : null,
        nota: x.reviewRating ?? null, ads: !!(x.ads && x.ads.sponsored), foto: x.image ? x.image.replace("{w}x{h}", "300x300") : null, url: x.path ? "https://www.magazineluiza.com.br" + x.path : null };
    }).filter((x) => x.titulo);
    if (!itens.length) return { ok: false, motivo: "A busca do Magalu não trouxe produtos.", link: url };
    const topM = [...itens].sort((a, b) => (b.vendas || 0) - (a.vendas || 0)).slice(0, 10);
    const envio = [...new Map([...itens.slice(0, 10), ...topM].map((x) => [x.url || x.titulo, x])).values()];
    return { ok: true, termo: t, link: url, itens: envio, ...resumo(itens), fonte: "1ª página da busca do Magalu", vendasMetodo: "o Magalu não mostra vendas: “mais vendido” = mais avaliações" };
  }

  /* ---------- Shopee ---------- */
  async function shopee(termo) {
    const t = limpaTermo(termo);
    const link = "https://shopee.com.br/search?keyword=" + encodeURIComponent(t);
    // A Shopee só entrega a busca para o próprio app/site com assinatura anti-robô: não lemos automaticamente.
    return { ok: false, motivo: "A Shopee não libera a busca para leitura automática. Abra o link e confira; quando você tiver loja, a API oficial resolve.", link };
  }

  async function buscar(termo, pular) {
    const out = {}; pular = pular || [];
    try { out.ml = await ml(termo); } catch (e) { out.ml = { ok: false, motivo: "Mercado Livre não respondeu: " + e.message }; }
    await dorme(600);
    if (pular.includes("amazon")) out.amazon = { ok: false, motivo: "Amazon pausada nesta varredura (pediu verificação antes).", link: "https://www.amazon.com.br/s?k=" + encodeURIComponent(limpaTermo(termo)) };
    else try { out.amazon = await amazon(termo); } catch (e) { out.amazon = { ok: false, motivo: "Amazon não respondeu: " + e.message, link: "https://www.amazon.com.br/s?k=" + encodeURIComponent(limpaTermo(termo)) }; }
    await dorme(600);
    if (pular.includes("magalu")) out.magalu = { ok: false, motivo: "Magalu pausado nesta varredura (recusou antes).", link: "https://www.magazineluiza.com.br/busca/" + encodeURIComponent(limpaTermo(termo)) + "/" };
    else try { out.magalu = await magalu(termo); } catch (e) { out.magalu = { ok: false, motivo: "Magalu não respondeu: " + e.message }; }
    out.shopee = await shopee(termo);
    out.quando = new Date().toISOString();
    return out;
  }
  /* ---------- histórico de um anúncio do ML pelas avaliações (para ver se é sazonal ou vende todo mês) ---------- */
  async function historico(itemId, vendidos, preco) {
    if (!/^MLB\d+$/.test(itemId || "")) return { ok: false, motivo: "anúncio sem código" };
    const C = g.RCK_COLETA, AN = g.RCK_AN;
    const av = await C.avaliacoes(itemId);
    if (!av.lista.length) return { ok: false, motivo: "sem avaliações com data" };
    const h = AN.historicoPorAvaliacoes(av.lista, vendidos, preco, Date.now());
    return { ok: !!h, itemId, meses: h ? h.meses : [], desde: h ? h.desde : null, tendencia: h ? h.tendencia : null, avaliacoes: av.lista.length, paginas: av.paginas, metodo: "ESTIMADO: distribuição mensal das avaliações do anúncio mais vendido, escalada aos vendidos." };
  }
  g.RCK_PRECOS = { buscar, ml, amazon, magalu, shopee, historico, limpaTermo };
})(typeof self !== "undefined" ? self : window);
