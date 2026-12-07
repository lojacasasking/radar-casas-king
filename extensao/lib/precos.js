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
        url: s.item_id ? "https://produto.mercadolivre.com.br/" + s.item_id.replace(/^MLB/, "MLB-") : null };
    }).filter((x) => x.titulo);
    return { ok: true, termo: t, link: url, itens: itens.slice(0, 8), ...resumo(itens), fonte: "1ª página da busca do Mercado Livre", vendasMetodo: "vendidos arredondados mostrados pelo ML" };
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
    return { ok: true, termo: t, link: url, itens: itens.slice(0, 8), ...resumo(itens), fonte: "1ª página da busca da Amazon", vendasMetodo: "“compras no mês passado” mostrado pela Amazon (nem todo produto mostra)" };
  }

  /* ---------- Shopee ---------- */
  async function shopee(termo) {
    const t = limpaTermo(termo);
    const link = "https://shopee.com.br/search?keyword=" + encodeURIComponent(t);
    // A Shopee só entrega a busca para o próprio app/site com assinatura anti-robô: não lemos automaticamente.
    return { ok: false, motivo: "A Shopee não libera a busca para leitura automática. Abra o link e confira; quando você tiver loja, a API oficial resolve.", link };
  }

  async function buscar(termo) {
    const out = {};
    try { out.ml = await ml(termo); } catch (e) { out.ml = { ok: false, motivo: "Mercado Livre não respondeu: " + e.message }; }
    await dorme(600);
    try { out.amazon = await amazon(termo); } catch (e) { out.amazon = { ok: false, motivo: "Amazon não respondeu: " + e.message, link: "https://www.amazon.com.br/s?k=" + encodeURIComponent(limpaTermo(termo)) }; }
    out.shopee = await shopee(termo);
    out.quando = new Date().toISOString();
    return out;
  }
  g.RCK_PRECOS = { buscar, ml, amazon, shopee, limpaTermo };
})(typeof self !== "undefined" ? self : window);
