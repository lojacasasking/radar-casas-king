/* RADAR CASAS KING — análise completa em minutos, feita pela extensão no seu Chrome.
   Lê só páginas públicas do Mercado Livre, uma de cada vez e com limite de páginas, e grava o resultado no Radar.
   Etapas: 1 anúncio · 2 concorrentes da busca · 3 histórico pelas avaliações · 4 cálculo e gravação. */
(function (g) {
  const AN = g.RCK_AN, AD = g.RCK_ADAPT;
  const PAUSA = 250; // ms entre páginas de avaliações (não sobrecarregar o ML)
  const dorme = (ms) => new Promise((r) => setTimeout(r, ms));

  async function texto(url, timeout) {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), timeout || 20000);
    try { const r = await fetch(url, { credentials: "include", signal: ctl.signal }); if (!r.ok) throw new Error("ML respondeu " + r.status); return await r.text(); }
    catch (e) { throw new Error(e.name === "AbortError" ? "o Mercado Livre demorou demais" : e.message); }
    finally { clearTimeout(t); }
  }

  /* ---------- 1. anúncio ---------- */
  function lerAnuncioHtml(h, url) {
    const out = { url };
    for (const m of h.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/g)) {
      try {
        const j = JSON.parse(m[1]);
        if (j && j.offers && j.name && !out.titulo) { const off = Array.isArray(j.offers) ? j.offers[0] : j.offers; out.titulo = j.name; out.preco = typeof off.price === "number" ? off.price : null; }
        if (j && j["@type"] === "BreadcrumbList") out.categoria = (j.itemListElement || []).map((x) => x.item && x.item.name).filter(Boolean);
      } catch (e) {}
    }
    const n = (re) => { const m = h.match(re); return m ? m[1] : null; };
    out.itemId = AD.idsDe(url).anuncio || n(/"item_id":"(MLB\d{5,})"/);
    const sq = n(/"sold_quantity":(\d+)/), rc = n(/"reviews_count":(\d+)/);
    out.vendidosArredondado = sq ? +sq : null; out.avaliacoes = rc ? +rc : null;
    const sub = n(/class="ui-pdp-subtitle"[^>]*>([^<]{1,80})</);
    const v = sub && sub.match(/\+?\s*[\d.,]+\s*(mil)?\s*vendid[oa]s?/i); out.vendidos = v ? v[0].replace(/\s+/g, " ").trim() : null;
    const nt = n(/class="ui-pdp-review__rating"[^>]*>([\d.,]+)</); out.nota = nt ? parseFloat(nt.replace(",", ".")) : null;
    out.vendedor = n(/class="ui-pdp-seller__link-trigger[^"]*"[^>]*>([^<]{1,80})</);
    if (!out.titulo) throw new Error("não consegui ler o anúncio (página mudou ou pediu verificação)");
    return out;
  }

  /* ---------- 2. concorrentes (1ª página da busca) ---------- */
  const PARADAS = new Set(["de", "da", "do", "das", "dos", "para", "com", "e", "em", "a", "o", "p", "c", "kit", "un", "und", "unidades", "cm", "ml", "tam", "ao", "promoção", "oferta", "original", "novo", "envio", "imediato"]);
  function termoBusca(titulo) {
    const ws = String(titulo || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter((w) => w.length > 1 && !PARADAS.has(w) && !/^\d+$/.test(w));
    return ws.slice(0, 4).join(" ");
  }
  function lerBuscaHtml(h) {
    const sc = [...h.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]).find((x) => x.includes("POLYCARD"));
    if (!sc) throw new Error("a página de busca não trouxe os anúncios");
    const str = JSON.parse(sc.slice(sc.indexOf('("') + 1, sc.lastIndexOf('")') + 1));
    const total = (str.match(/"text":"([\d.]+) resultados?"/) || [])[1];
    const rows = str.split('"id":"POLYCARD"').slice(1).map((p, i) => {
      let s = {}; try { s = JSON.parse((p.match(/"signal":(\{[^{}]*\})/) || [])[1]); } catch (e) {}
      const k = p.indexOf('"type":"seller"'); let vend = null, of = !!s.official_store;
      if (k >= 0) { const seg = p.slice(k, k + 900); const m = seg.match(/"key":"label","type":"label","label":\{"text":"([^"]+)"/); vend = m ? m[1] : null; of = of || /Loja oficial/.test(seg); }
      const t = (p.match(/"type":"title"[^}]*"text":"([^"]+)"/) || [])[1];
      return { pos: i + 1, id: s.item_id || null, titulo: t ? t.replace(/\\u002F/g, "/") : null, preco: typeof s.prc === "number" ? s.prc : null, vendas: typeof s.sales === "number" ? s.sales : null,
        nota: s.reviews_rating ?? null, ads: !!s.ads, fg: !!s.ship_fs, full: s.ship_logistics === "full", oficial: of, vendedor: vend };
    });
    return { total: total ? +total.replace(/\./g, "") : null, rows };
  }
  const fmtV = (v) => (v == null ? null : "+" + (v >= 1000 ? (v / 1000).toLocaleString("pt-BR") + " mil" : v));
  const med = (v) => { const s = v.filter((x) => typeof x === "number").sort((a, b) => a - b); if (!s.length) return null; const n = s.length; return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2; };
  function resumoBusca(b, termo, meuId) {
    const rows = b.rows.filter((r) => r.preco != null);
    const top = [...rows].sort((a, c) => (c.vendas || 0) - (a.vendas || 0) || a.pos - c.pos).slice(0, 10);
    const maxV = top.length ? top[0].vendas : null;
    const lideres = rows.filter((r) => r.vendas === maxV && maxV);
    const ads = rows.filter((r) => r.ads), primeiros = rows.slice(0, 12).filter((r) => r.ads).length;
    const pct = rows.length ? Math.round((100 * ads.length) / rows.length) : null;
    const hoje = AN.dataBR(Date.now());
    return {
      anuncios: b.total, termo,
      posicao: meuId ? (rows.find((r) => r.id === meuId) || {}).pos || null : null,
      precos: { min: { v: Math.min(...rows.map((r) => r.preco)), onde: "1ª página da busca" }, max: { v: Math.max(...rows.map((r) => r.preco)), onde: "1ª página da busca" }, med: { v: med(rows.map((r) => r.preco)), onde: `${rows.length} anúncios da 1ª página` },
        maisVende: { v: med(lideres.map((r) => r.preco)), onde: `${lideres.length} anúncio(s) com ${fmtV(maxV)} vendidos` }, nota: `Busca "${termo}" no Mercado Livre em ${hoje}. Pode misturar variações (tamanho, kit); confira o top 10.` },
      top10: top.map((r) => ({ pos: r.pos, titulo: r.titulo, preco: r.preco, vendidos: fmtV(r.vendas), nota: r.nota, ads: r.ads, fg: r.fg, full: r.full, oficial: r.oficial, vendedor: r.vendedor || "", url: r.id ? "https://produto.mercadolivre.com.br/" + r.id.replace(/^MLB/, "MLB-") : null })),
      ads: { pctPatrocinado: pct, vagas: ads.length, top12: primeiros, patrocinadores: [...new Set(ads.map((r) => r.vendedor).filter(Boolean))].slice(0, 10),
        leitura: `${ads.length} de ${rows.length} anúncios da 1ª página são patrocinados (${primeiros} entre os 12 primeiros). ${top.filter((r) => r.ads).length} dos 10 que mais vendem aparecem patrocinados.`,
        metodo: `Contagem real da marcação de anúncio pago na busca "${termo}" em ${hoje}. Quanto cada concorrente gasta não é público.` },
      lideres: { vendas: maxV, full: top.filter((r) => r.full).length, oficial: top.filter((r) => r.oficial).length, notaMedia: med(top.map((r) => r.nota).filter((x) => x != null)) },
    };
  }

  /* ---------- 3. histórico pelas avaliações ---------- */
  async function avaliacoes(itemId, progresso) {
    const base = `https://www.mercadolivre.com.br/noindex/catalog/reviews/${itemId}/search?objectId=${itemId}&denounce_item_id=${itemId}&siteId=MLB&isItem=true&limit=15&x-is-webview=false&source_platform=%2Fweb%2Fdesktop&vppViewType=upp&order=dateCreated`;
    const vistos = {}; let paginas = 0;
    const recentes = []; let completo = false;
    async function filtro(r, maxPag) {
      for (let p = 0; p < maxPag; p++) {
        let j; try { j = JSON.parse(await texto(base + (r ? "&rating=" + r : "") + "&offset=" + p * 15, 15000)); } catch (e) { break; }
        const rv = j.reviews || []; paginas++;
        for (const x of rv) { const e = x.actions && x.actions[0] && x.actions[0].track && x.actions[0].track.event_data && x.actions[0].track.event_data.review; if (e) { const tx = x.comment && x.comment.content && x.comment.content.text; vistos[e.review_id] = { d: e.created_date.slice(0, 10), r: e.rate, t: tx ? String(tx).slice(0, 400) : null }; if (!r) recentes.push(e.created_date); } }
        if (rv.length < 15) { if (!r) completo = true; break; }
        if (progresso && paginas % 5 === 0) progresso(paginas);
        await dorme(PAUSA);
      }
    }
    // notas 1–3 são poucas e alcançam meses antigos: dão o formato da curva com poucas páginas
    // todas as notas, das mais novas para as mais antigas (o ML entrega ~300): vendas por dia dos últimos meses
    await Promise.all([filtro(0, 30), filtro(1, 40), filtro(2, 40), filtro(3, 40)]);
    const todos = Object.values(vistos);
    // textos dos compradores (sem nome): usados para achar as dores (notas 1–3) e os motivos de compra (nota 5)
    const textos = { neg: todos.filter((v) => v.t && v.r <= 3).slice(0, 120).map((v) => ({ t: v.t, r: v.r, d: v.d })), pos: todos.filter((v) => v.t && v.r === 5).slice(0, 80).map((v) => ({ t: v.t, r: v.r, d: v.d })) };
    return { lista: todos.map((v) => ({ d: v.d, r: v.r })), recentes, completo, paginas, textos };
  }

  /* ---------- 4. montar o relatório ---------- */
  function montar(anuncio, busca, hist, agora) {
    const total = anuncio.vendidosArredondado || AN.faixaVendidos(anuncio.vendidos);
    const h = AN.historicoPorAvaliacoes(hist.lista, total, anuncio.preco, agora);
    const lucro = AN.calculaLucro((g.MARKETPLACES || []).find((m) => m.id === "ml_classico"), { preco: anuncio.preco, custo: 0, embalagem: 1, ads: 5, perdas: 2, alvo: 25 });
    const custoMax = lucro ? Math.max(0, Math.round(lucro.pagarMax * 100) / 100) : null;
    const vm = h && h.meses.filter((m) => !m.parcial).slice(-1)[0];
    const vd = AN.vendasPorDia(hist.recentes, total, anuncio.avaliacoes, agora, hist.completo);
    const riscos = [];
    if (anuncio.preco < 79) riscos.push("Abaixo de R$ 79 a taxa fixa do ML pesa no preço.");
    if (busca && busca.ads.pctPatrocinado >= 40) riscos.push(`${busca.ads.pctPatrocinado}% dos anúncios da busca são pagos: vender vai exigir investir em anúncios.`);
    if (busca && busca.anuncios >= 2000) riscos.push(`Concorrência alta: ${busca.anuncios.toLocaleString("pt-BR")} anúncios na busca.`);
    if (busca && busca.lideres.full >= 6) riscos.push("A maioria dos que mais vendem usa Full (entrega rápida): difícil competir em prazo.");
    if (h && h.tendencia != null && h.tendencia < -0.2) riscos.push(`Vendas estimadas em queda (${Math.round(h.tendencia * 100)}% nos últimos meses).`);
    if (busca && busca.lideres.notaMedia != null && busca.lideres.notaMedia < 4.4) riscos.push(`Nota média dos líderes ${String(busca.lideres.notaMedia).replace(".", ",")}: risco de reclamação e devolução.`);
    const partes = [];
    if (vm) partes.push(`este anúncio vende ~${vm.v.toLocaleString("pt-BR")} por mês (estimado)`);
    if (busca) partes.push(`${(busca.anuncios || 0).toLocaleString("pt-BR")} anúncios concorrentes`, busca.precos.maisVende.v ? `preço que mais vende ~${AN.brl(busca.precos.maisVende.v)}` : null);
    if (custoMax != null) partes.push(`para 25% de margem, pague no máximo ${AN.brl(custoMax)} ao fornecedor`);
    return {
      titulo: anuncio.titulo, preco: anuncio.preco, anuncios: busca ? busca.anuncios : null,
      vendaDia: vm ? `~${Math.round(vm.v / 30)}/dia (este anúncio, ${vm.m})` : null,
      vendasDiarias: vd,
      historico: h ? { desde: h.desde, meses: h.meses, metodo: h.metodo, faturamento: h.faturamento } : null,
      precos: busca ? busca.precos : null, top10: busca ? busca.top10 : null, ads: busca ? busca.ads : null,
      custoMax, custoMaxBase: "ML Clássico, 25% de margem, 5% anúncios, 2% perdas, R$ 1 embalagem",
      marketplaces: busca ? [{ canal: "Mercado Livre", fonte: "c", min: busca.precos.min.v, med: busca.precos.med.v, max: busca.precos.max.v, vendas: busca.top10[0] ? `líder ${busca.top10[0].vendidos} vendidos` : null, vendedores: `${(busca.anuncios || 0).toLocaleString("pt-BR")} anúncios` }, { canal: "Shopee", fonte: "n" }, { canal: "Magalu", fonte: "n" }, { canal: "Amazon", fonte: "n" }] : null,
      riscos,
      veredito: "Resumo automático: " + partes.filter(Boolean).join("; ") + ".",
      anuncio: { itemId: anuncio.itemId, vendidos: anuncio.vendidos, vendidosArredondado: anuncio.vendidosArredondado, avaliacoes: anuncio.avaliacoes, nota: anuncio.nota, vendedor: anuncio.vendedor, categoria: anuncio.categoria, posicaoNaBusca: busca ? busca.posicao : null },
    };
  }

  async function analisar(url, aviso) {
    const t0 = Date.now(), etapas = [];
    const passo = async (n, nome, fn) => { aviso(n, nome); const t = Date.now(); const r = await fn(); etapas.push({ n, nome, seg: Math.round((Date.now() - t) / 1000) }); return r; };
    const anuncio = await passo(1, "lendo o anúncio", async () => lerAnuncioHtml(await texto(url), url));
    let busca = null, erroBusca = null;
    const termo = termoBusca(anuncio.titulo);
    try { busca = await passo(2, "lendo os concorrentes", async () => resumoBusca(lerBuscaHtml(await texto("https://lista.mercadolivre.com.br/" + encodeURIComponent(termo.replace(/ /g, "-")))), termo, anuncio.itemId)); }
    catch (e) { erroBusca = e.message; }
    let hist = { lista: [], recentes: [], paginas: 0 };
    if (anuncio.itemId) hist = await passo(3, "lendo o histórico de vendas", () => avaliacoes(anuncio.itemId, (p) => aviso(3, `lendo o histórico de vendas (${p} páginas)`)));
    aviso(4, "calculando e salvando");
    const dados = montar(anuncio, busca, hist, Date.now());
    if (hist.textos) Object.defineProperty(dados, "_textos", { value: hist.textos, enumerable: false }); // não vai para o servidor
    dados.analiseRapida = { versao: 3, quando: new Date().toISOString(), duracaoSeg: Math.round((Date.now() - t0) / 1000), etapas, paginasAvaliacoes: hist.paginas, termoBusca: termo, erroBusca, metodo: "Coletado pela extensão RADAR CASAS KING a partir das páginas públicas do Mercado Livre" };
    return dados;
  }

  g.RCK_COLETA = { analisar, avaliacoes, texto, lerAnuncioHtml, lerBuscaHtml, resumoBusca, termoBusca, montar };
})(typeof self !== "undefined" ? self : globalThis);
