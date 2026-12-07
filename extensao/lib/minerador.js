/* RADAR CASAS KING — Minerador: roda sozinho (a noite toda, com o Chrome aberto) procurando produtos com nota alta.
   Caminho: Mais vendidos do ML por categoria e subcategoria → filtro rápido → análise completa de cada candidato
   (anúncio, concorrentes, histórico, dores dos compradores) → subnichos (buscas reais) → nota no servidor.
   Só lê páginas públicas, uma de cada vez, com pequenas pausas para o ML não bloquear. Nada é inventado:
   o que é estimativa vai marcado como ESTIMADO, e o que é só link para conferir vai como "a conferir". */
(function (g) {
  const AN = g.RCK_AN, CO = g.RCK_COLETA;
  const dorme = (ms) => new Promise((r) => setTimeout(r, ms));
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const lerp = (x, a, b) => clamp((x - a) / (b - a), 0, 1);
  const semAcento = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

  const PADRAO = {
    ligado: false, notaMin: 76, confMin: 60, precoMin: 30, precoMax: 350, vendasMin: 500, notaCompradorMin: 4.0, profundidade: 4,
    categorias: ["MLB1574", "MLB263532", "MLB1071", "MLB5672", "MLB1276", "MLB1384", "MLB1500", "MLB1499"],
    excluir: "remédio, medicamento, suplemento, whey, creatina, perfume, celular, smartphone, notebook, iphone, samsung, apple, xiaomi, cerveja, vinho, alimento, ração, fralda, pneu, arma, airsoft, cigarro, vape, tinta para cabelo, anabol",
    pausaProduto: 3, // segundos entre produtos
    subnichos: 6,
  };
  const NOMES_CAT = { MLB1574: "Casa, Móveis e Decoração", MLB263532: "Ferramentas", MLB1071: "Animais (Pet)", MLB5672: "Acessórios para Veículos", MLB1276: "Esportes e Fitness", MLB1384: "Bebês", MLB1500: "Construção", MLB1499: "Indústria e Comércio", MLB1246: "Beleza e Cuidado Pessoal", MLB1132: "Brinquedos e Hobbies", MLB1430: "Calçados, Roupas e Bolsas", MLB5726: "Eletrodomésticos", MLB1953: "Mais Categorias", MLB264586: "Saúde", MLB3937: "Joias e Relógios", MLB1000: "Eletrônicos, Áudio e Vídeo" };

  /* ---------- leitura de uma página de Mais vendidos ---------- */
  function lerCategoriaHtml(h, cat) {
    const filhos = [];
    for (const m of h.matchAll(/href="https:\/\/www\.mercadolivre\.com\.br\/mais-vendidos\/(MLB\d+)"[^>]*>([\s\S]{0,200}?)<\/a>/g)) {
      const nome = m[2].replace(/<[^>]+>/g, "").trim();
      if (nome && !filhos.some((f) => f.id === m[1])) filhos.push({ id: m[1], nome });
    }
    // a lista de links começa pela própria categoria; as que vêm depois dela são as subcategorias
    const i = filhos.findIndex((f) => f.id === cat);
    const sub = i >= 0 ? filhos.slice(i + 1) : [];
    const nome = i >= 0 ? filhos[i].nome : null;
    const cards = [], vistos = new Set();
    for (const seg of h.split('{"unique_id":').slice(1)) {
      const id = (seg.match(/"metadata":\{"id":"(MLB\d{6,})"/) || [])[1];
      if (!id || vistos.has(id)) continue;
      let s = {}; try { s = JSON.parse((seg.match(/"signal":(\{[^{}]*\})/) || [])[1]); } catch (e) {}
      if (s.section && !/best-seller/.test(s.section)) continue;
      vistos.add(id);
      const t = (seg.match(/"type":"title","id":"title","title":\{"text":"((?:[^"\\]|\\.)*)"/) || [])[1];
      const rank = (seg.match(/"text":"(\d+)º MAIS VENDIDO"/) || [])[1];
      let titulo = null; try { titulo = t ? JSON.parse('"' + t + '"') : null; } catch (e) { titulo = t; }
      cards.push({ id, titulo, preco: typeof s.prc === "number" ? s.prc : null, vendas: typeof s.sales === "number" ? s.sales : null, nota: s.reviews_rating ?? null, oficial: !!s.official_store, full: s.ship_logistics === "full", rank: rank ? +rank : null });
    }
    return { nome, sub, cards };
  }

  function passaFiltro(c, cfg, excl) {
    if (c.preco == null || c.preco < cfg.precoMin || c.preco > cfg.precoMax) return "preço fora da faixa";
    if (c.oficial) return "loja oficial (marca grande)";
    if ((c.vendas || 0) < cfg.vendasMin) return "vendas abaixo do mínimo";
    if (c.nota != null && c.nota < cfg.notaCompradorMin) return "nota dos compradores baixa";
    const t = semAcento(c.titulo);
    const w = excl.find((x) => x && t.includes(x));
    if (w) return "palavra excluída: " + w;
    return null;
  }
  // ordem de análise: mais vendas, melhor colocação, preço na faixa boa para margem
  const preNota = (c) => Math.log10(Math.max(c.vendas || 1, 1)) * 2 + (c.rank ? (21 - Math.min(c.rank, 20)) / 10 : 0) + (c.preco >= 79 && c.preco <= 200 ? 1 : 0);

  /* ---------- dores e motivos de compra (texto real dos compradores, sem nomes) ---------- */
  const TEMAS_NEG = [
    ["Qualidade / material fraco", /qualidade|fraco|fragil|fina|fino|vagabund|ruim|pessim|material|plastico duro|barat/],
    ["Quebrou, rasgou ou soltou", /quebr|rasg|solt|descol|desfi|rompeu|furou|estrag|trinc|partiu|arrebent|descost|desmanch/],
    ["Tamanho / medida errada", /tamanho|pequen|grande demais|medida|nao serv|nao cabe|apertad|largo|curto|comprido/],
    ["Diferente do anúncio / foto", /diferente|foto|anuncio|descri|propaganda|engan|nao e o mesmo|nao corresponde/],
    ["Não funciona como prometido", /nao funciona|nao funcionou|parou|nao gruda|nao segura|nao adere|nao veda|nao impermea|nao aquece|nao liga|nao resolve|vaza|vazou|nao serve pra nada/],
    ["Durou pouco", /durou|pouco tempo|primeiro uso|primeira lavagem|uma semana|dois dias|1 semana|poucos dias/],
    ["Entrega / embalagem / faltando peça", /entrega|chegou|embalag|amassad|faltando|falta|veio sem|incomplet|atras/],
    ["Cheiro / acabamento", /cheiro|odor|acabamento|rebarba|mancha|cor diferente|desbot/],
    ["Difícil de usar / instalar", /dificil|complicad|instala|montag|manual|nao consegui/],
    ["Preço x valor", /caro|nao vale|preco alto|custo beneficio ruim/],
  ];
  const TEMAS_POS = [
    ["Resolve o problema / funciona", /funciona|resolve|resolveu|cumpre|eficaz|otimo resultado|serve muito bem|faz o que promete/],
    ["Qualidade boa", /qualidade|resistente|firme|reforcad|bem feito|acabamento|durav/],
    ["Preço / custo-benefício", /preco|barat|custo beneficio|vale a pena|em conta/],
    ["Prático / fácil de usar", /pratic|facil|simples|rapido de|leve/],
    ["Bonito / igual à foto", /bonit|lind|igual a foto|conforme|como no anuncio|elegante/],
    ["Entrega rápida", /entrega|chegou rapido|chegou antes|rapidez/],
  ];
  function temas(lista, dic) {
    const out = dic.map(([nome, re]) => ({ nome, n: 0, ex: [] }));
    for (const x of lista) {
      const t = semAcento(x.t);
      dic.forEach(([, re], i) => { if (re.test(t)) { out[i].n++; if (out[i].ex.length < 2 && x.t.length >= 12 && !out[i].ex.includes(x.t.replace(/\s+/g, " ").slice(0, 160))) out[i].ex.push(x.t.replace(/\s+/g, " ").slice(0, 160)); } });
    }
    return out.filter((x) => x.n).sort((a, b) => b.n - a.n).slice(0, 5);
  }
  function dores(textos) {
    if (!textos) return null;
    const neg = temas(textos.neg || [], TEMAS_NEG), pos = temas(textos.pos || [], TEMAS_POS);
    return { reclamacoes: neg, elogios: pos, lidas: { negativas: (textos.neg || []).length, positivas: (textos.pos || []).length },
      metodo: "OBSERVADO: textos reais de avaliações públicas do anúncio no Mercado Livre (notas 1–3 = reclamações, nota 5 = elogios), agrupados por palavras-chave. Sem nomes de compradores." };
  }

  /* ---------- tendência 30/60/90 dias (ESTIMADO a partir do histórico pelas avaliações) ---------- */
  function tendencia(d) {
    const ms = ((d.historico && d.historico.meses) || []).filter((m) => !m.parcial);
    if (ms.length < 3) return null;
    const base = ms[ms.length - 1].v;
    const k = Math.min(3, Math.floor(ms.length / 2));
    const a = ms.slice(-k).reduce((s, m) => s + m.v, 0) / k, b = ms.slice(-2 * k, -k).reduce((s, m) => s + m.v, 0) / k;
    let r = b ? Math.pow(a / b, 1 / k) - 1 : 0; r = clamp(r, -0.3, 0.3); // variação por mês, limitada a ±30%
    // sazonalidade: se o histórico tem o mesmo período do ano passado, aplica a variação que aconteceu lá
    let saz = null;
    if (ms.length >= 15) { const ult = ms.length - 1, ref = ms[ult - 12].v; if (ref) saz = [1, 2, 3].map((i) => (ms[ult - 12 + i] ? ms[ult - 12 + i].v / ref : null)); }
    const proj = [1, 2, 3].map((i) => Math.max(0, Math.round(base * (saz && saz[i - 1] ? saz[i - 1] : Math.pow(1 + r, i)))));
    let recente = null;
    const c = d.vendasDiarias && d.vendasDiarias.contagem;
    if (c) { const hoje = Date.now(), dia = 864e5; let u = 0, p = 0; for (const [k2, v] of Object.entries(c)) { const t = Date.parse(k2 + "T12:00:00-04:00"); const age = (hoje - t) / dia; if (age <= 30) u += v; else if (age <= 60) p += v; } if (p >= 5) recente = Math.round((u / p - 1) * 100); }
    const dir = r > 0.05 ? "alta" : r < -0.05 ? "queda" : "estável";
    return { base, d30: proj[0], d60: proj[1], d90: proj[2], variacaoMes: Math.round(r * 100), direcao: dir, recente30x30: recente, sazonal: !!saz,
      metodo: `ESTIMADO: vendas/mês do próprio anúncio (histórico pelas avaliações × vendidos/avaliações), projetadas com a variação média dos últimos ${k} meses${saz ? " ajustada pela sazonalidade do ano anterior" : ""}. Não é previsão garantida.` };
  }

  /* ---------- subnichos: buscas reais mais específicas, com concorrência e margem medidas ---------- */
  const PARADAS = new Set(["de", "da", "do", "das", "dos", "para", "com", "e", "em", "a", "o", "p", "c", "kit", "un", "und", "unidades", "cm", "ml", "tam", "ao", "promocao", "oferta", "original", "novo", "envio", "imediato", "frete", "gratis", "mais", "por", "sem", "ate", "pronta", "entrega", "premium", "qualidade", "top", "linha", "modelo", "cor", "cores", "pecas", "pcs", "unid", "x", "produto", "produtos", "item", "itens", "peca", "unidade"]);
  const palavras = (t) => semAcento(t).replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter((w) => w.length > 2 && !PARADAS.has(w) && !/^\d+$/.test(w));
  function termosSubnicho(d, max) {
    const base = palavras(d.titulo).slice(0, 2);
    if (base.length < 2) return [];
    const freq = {};
    const fontes = [d.titulo, ...((d.top10 || []).map((x) => x.titulo))];
    for (const t of fontes) for (const w of new Set(palavras(t))) if (!base.includes(w)) freq[w] = (freq[w] || 0) + 1;
    // modificadores que aparecem em vários anúncios (material, uso, público, tamanho…) viram buscas mais específicas
    const mods = Object.entries(freq).filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).map(([w]) => w).slice(0, max);
    return mods.map((m) => base.join(" ") + " " + m);
  }
  async function lerSubnicho(termo) {
    const h = await CO.texto("https://lista.mercadolivre.com.br/" + encodeURIComponent(termo.replace(/ /g, "-")), 20000);
    const b = CO.lerBuscaHtml(h);
    const rows = b.rows.filter((r) => r.preco != null);
    if (!rows.length) return null;
    const s = [...rows].sort((a, c) => (c.vendas || 0) - (a.vendas || 0));
    const lider = s[0].vendas || 0, top5 = s.slice(0, 5).reduce((a, r) => a + (r.vendas || 0), 0);
    const precos = rows.map((r) => r.preco).sort((a, c) => a - c), med = precos[Math.floor(precos.length / 2)];
    const pctAds = Math.round((100 * rows.filter((r) => r.ads).length) / rows.length), oficiais = s.slice(0, 10).filter((r) => r.oficial).length, full = s.slice(0, 10).filter((r) => r.full).length;
    const lucro = AN.calculaLucro((g.MARKETPLACES || []).find((m) => m.id === "ml_classico"), { preco: med, custo: 0, embalagem: 1, ads: 5, perdas: 2, alvo: 25 });
    const custoMax = lucro ? Math.max(0, Math.round(lucro.pagarMax * 100) / 100) : null;
    const total = b.total || rows.length;
    // índice 0–100: demanda (vendas do líder) 40% · pouca concorrência (nº de anúncios) 35% · margem (preço mediano) 15% · espaço sem anúncio pago/marca 10%
    const fD = lerp(Math.log10(Math.max(lider, 1)), Math.log10(50), Math.log10(5000));
    const fC = 1 - lerp(Math.log10(Math.max(total, 1)), Math.log10(80), Math.log10(4000));
    const fM = lerp(med, 35, 150);
    const fE = 1 - clamp(pctAds / 60 + oficiais / 20, 0, 1);
    const indice = Math.round(100 * (0.4 * fD + 0.35 * fC + 0.15 * fM + 0.1 * fE));
    return { nome: termo, indice, anuncios: total, precoMed: med, liderVendidos: lider, top5Vendidos: top5, pctPatrocinado: pctAds, lojasOficiaisTop10: oficiais, fullTop10: full, custoMax,
      leitura: `${total.toLocaleString("pt-BR")} anúncios; líder com +${lider.toLocaleString("pt-BR")} vendidos; preço mediano ${AN.brl(med)}; ${pctAds}% patrocinados; para 25% de margem pague até ${custoMax != null ? AN.brl(custoMax) : "—"}.`,
      url: "https://lista.mercadolivre.com.br/" + encodeURIComponent(termo.replace(/ /g, "-")) };
  }

  /* ---------- onde conferir fornecedores, outros marketplaces e tendências (links, "a conferir") ---------- */
  function links(termo) {
    const q = encodeURIComponent(termo);
    return {
      fornecedores: [
        { nome: "Google: fabricante / indústria", url: "https://www.google.com/search?q=" + encodeURIComponent(termo + " fabricante indústria CNPJ atacado") },
        { nome: "Google: atacado em MS e região", url: "https://www.google.com/search?q=" + encodeURIComponent(termo + " atacado distribuidor Mato Grosso do Sul OR São Paulo OR Paraná") },
        { nome: "Alibaba (importação)", url: "https://www.alibaba.com/trade/search?SearchText=" + q },
        { nome: "Mercado Livre: atacado", url: "https://lista.mercadolivre.com.br/" + encodeURIComponent((termo + " atacado").replace(/ /g, "-")) },
      ],
      marketplaces: [
        { nome: "Shopee", url: "https://shopee.com.br/search?keyword=" + q },
        { nome: "Magalu", url: "https://www.magazineluiza.com.br/busca/" + encodeURIComponent(termo) + "/" },
        { nome: "Amazon", url: "https://www.amazon.com.br/s?k=" + q },
        { nome: "TikTok Shop (vídeos e loja)", url: "https://www.tiktok.com/search?q=" + q },
      ],
      tendencias: [
        { nome: "Google Trends (Brasil, 12 meses)", url: "https://trends.google.com.br/trends/explore?geo=BR&q=" + q },
        { nome: "Google Trends por estado", url: "https://trends.google.com.br/trends/explore?geo=BR-MS&q=" + q },
        { nome: "Tendências do Mercado Livre", url: "https://tendencias.mercadolivre.com.br/" },
      ],
    };
  }

  /* ---------- "por que entrou" (texto automático montado só com números medidos) ---------- */
  function porque(d, tend, dr, subs) {
    const p = [];
    const vm = tend ? tend.base : null;
    if (vm) p.push(`vende ~${vm.toLocaleString("pt-BR")} por mês só neste anúncio (estimado)`);
    if (tend) p.push(tend.direcao === "alta" ? `vendas subindo ~${tend.variacaoMes}% ao mês` : tend.direcao === "queda" ? `vendas caindo ~${Math.abs(tend.variacaoMes)}% ao mês` : "vendas estáveis");
    if (d.anuncios != null) p.push(`${d.anuncios.toLocaleString("pt-BR")} anúncios concorrentes`);
    if (d.custoMax != null) p.push(`para 25% de margem dá para pagar até ${AN.brl(d.custoMax)} ao fornecedor (preço ${AN.brl(d.preco)})`);
    const melhor = (subs || []).slice().sort((a, b) => b.indice - a.indice)[0];
    if (melhor && melhor.indice >= 55) p.push(`subnicho "${melhor.nome}" tem índice ${melhor.indice}/100`);
    const dor = dr && dr.reclamacoes && dr.reclamacoes[0];
    if (dor) p.push(`principal reclamação dos compradores: ${dor.nome.toLowerCase()} — quem resolver isso se destaca`);
    return p.join("; ") + ".";
  }

  /* ---------- estado e laço ---------- */
  const CHAVE = "minerador";
  async function carrega() { const o = await chrome.storage.local.get(CHAVE); return o[CHAVE] || { fila: [], catVistas: {}, candidatos: [], vistos: {}, stats: null, log: [] }; }
  async function salva(st) {
    const ids = Object.keys(st.vistos); if (ids.length > 6000) { ids.sort((a, b) => st.vistos[a] - st.vistos[b]).slice(0, ids.length - 5000).forEach((k) => delete st.vistos[k]); }
    st.log = (st.log || []).slice(-60);
    await chrome.storage.local.set({ [CHAVE]: st });
  }
  function anota(st, texto) { st.log = st.log || []; st.log.push({ q: Date.now(), t: texto }); st.stats.ultimo = { texto, quando: Date.now() }; }
  function novasStats(cfg) { return { inicio: Date.now(), categorias: 0, cards: 0, filtrados: 0, analisados: 0, aprovados: 0, erros: 0, ciclo: 1, ultimo: null, cfgNota: cfg.notaMin }; }

  let rodando = false, parar = false;
  async function espera(ms) { const fim = Date.now() + ms; while (!parar && Date.now() < fim) await dorme(Math.min(5000, fim - Date.now())); }
  async function rodar(ctx) {
    if (rodando) return; rodando = true; parar = false;
    const vivo = setInterval(() => chrome.runtime.getPlatformInfo(() => {}), 20000);
    let ultimoStatus = 0, ultimaCfg = 0, cfg = null;
    try {
      while (!parar) {
        if (Date.now() - ultimaCfg > 60000 || !cfg) {
          const r = await ctx.API.minerador();
          if (r.ok) { cfg = { ...PADRAO, ...(r.dados.cfg || {}) }; ultimaCfg = Date.now(); }
          else if (!cfg) { await dorme(30000); continue; }
          if (!cfg.chrome) break; // ajudante do Chrome: ligado separado do minerador do servidor
        }
        if (ctx.ocupado()) { await dorme(5000); continue; } // análises pedidas por você têm prioridade
        const st = await carrega();
        if (!st.stats) st.stats = novasStats(cfg);
        st.stats.ligado = true;
        const excl = String(cfg.excluir || "").split(",").map((x) => semAcento(x).trim()).filter(Boolean);
        try {
          if (!st.candidatos.length) {
            if (!st.fila.length) {
              if (st.stats.categorias) {
                // volta completa sem nada novo: espera 30 min antes de recomeçar (não fica martelando o ML)
                const novos = st.stats.analisados - (st.stats.analisadosNoCiclo || 0);
                if (!novos) { anota(st, "Volta completa sem produto novo. Recomeço em 30 minutos."); await salva(st); await espera(1800e3); if (parar) break; }
                st.stats.ciclo++; st.stats.analisadosNoCiclo = st.stats.analisados;
                anota(st, `Volta ${st.stats.ciclo}: recomeçando pelas categorias (produtos já analisados nos últimos 7 dias são pulados).`);
              }
              st.catVistas = {}; st.fila = (cfg.categorias || PADRAO.categorias).map((id) => [id, NOMES_CAT[id] || id, 0]);
            }
            const [cat, caminho, dep] = st.fila.shift();
            if (!st.catVistas[cat]) {
              st.catVistas[cat] = 1;
              const h = await CO.texto("https://www.mercadolivre.com.br/mais-vendidos/" + cat, 20000);
              const c = lerCategoriaHtml(h, cat);
              const nome = caminho;
              let nSub = 0;
              if (dep < cfg.profundidade) for (const s of c.sub) if (!st.catVistas[s.id] && !st.fila.some((f) => f[0] === s.id)) { st.fila.push([s.id, nome + " › " + s.nome, dep + 1]); nSub++; }
              st.stats.categorias++; st.stats.cards += c.cards.length;
              let bons = 0;
              for (const k of c.cards) {
                if (st.vistos[k.id] && Date.now() - st.vistos[k.id] < 7 * 864e5) continue;
                const motivo = passaFiltro(k, cfg, excl);
                if (motivo) { st.stats.filtrados++; continue; }
                st.candidatos.push({ ...k, caminho: nome, pre: preNota(k) }); bons++;
              }
              st.candidatos.sort((a, b) => b.pre - a.pre);
              anota(st, `Categoria ${nome}: ${c.cards.length} mais vendidos, ${bons} passaram no filtro, ${nSub} subcategorias novas na fila.`);
              await salva(st); await dorme(1500);
            } else await salva(st);
          } else {
            const k = st.candidatos.shift();
            st.vistos[k.id] = Date.now();
            await salva(st);
            const url = "https://produto.mercadolivre.com.br/" + k.id.replace(/^MLB/, "MLB-");
            ctx.setTrabalho(k.id);
            try {
              const d = await CO.analisar(url, (n, t) => ctx.progresso && ctx.progresso(k, n, t));
              const tend = tendencia(d), dr = dores(d._textos);
              let r = await ctx.API.mineradorResultado(url, d, { categoria: k.caminho, rank: k.rank, final: false });
              if (!r.ok) throw new Error(r.erro);
              let nota = r.dados.nota, conf = r.dados.confianca, aprovado = false;
              // só quem chega perto do corte ganha a parte cara (subnichos = várias buscas)
              if (nota >= cfg.notaMin - 8) {
                const subs = [];
                for (const t of termosSubnicho(d, cfg.subnichos)) { try { const s = await lerSubnicho(t); if (s) subs.push(s); } catch (e) {} await dorme(1200); }
                subs.sort((a, b) => b.indice - a.indice);
                const termo = CO.termoBusca(d.titulo);
                const extra = { categoria: k.caminho, rank: k.rank, final: true,
                  minerador: { quando: new Date().toISOString(), categoria: k.caminho, rankMaisVendidos: k.rank, termo, tendencia: tend, dores: dr, subnichos: subs, links: links(termo), porque: porque(d, tend, dr, subs) } };
                r = await ctx.API.mineradorResultado(url, d, extra);
                if (!r.ok) throw new Error(r.erro);
                nota = r.dados.nota; conf = r.dados.confianca; aprovado = r.dados.aprovado;
              }
              st.stats.analisados++; if (aprovado) st.stats.aprovados++;
              const st2 = await carrega(); st2.stats = st.stats; st2.log = st.log;
              anota(st2, `${aprovado ? "OURO" : "Analisado"}: ${String(d.titulo).slice(0, 70)} — nota ${nota} (confiança ${conf}%).`);
              await salva(st2);
            } catch (e) {
              const msg = String(e.message || e);
              const st2 = await carrega(); st2.stats = st.stats; st2.stats.erros++; st2.log = st.log;
              anota(st2, `Erro em ${k.id}: ${msg.slice(0, 90)}`);
              await salva(st2);
              if (/403|429|verifica/.test(msg)) { const s3 = await carrega(); anota(s3, "O Mercado Livre pediu calma: pausa de 5 minutos e continua sozinho."); await salva(s3); await espera(300000); }
            } finally { ctx.setTrabalho(null); }
            await dorme((cfg.pausaProduto || 3) * 1000);
          }
        } catch (e) {
          const msg = String(e.message || e);
          st.stats.erros++; anota(st, "Erro: " + msg.slice(0, 100)); await salva(st);
          await espera(/403|429|verifica/.test(msg) ? 300000 : 10000);
        }
        if (Date.now() - ultimoStatus > 60000) { ultimoStatus = Date.now(); const s = await carrega(); ctx.API.mineradorStatus(resumo(s)).catch(() => {}); }
      }
    } finally {
      clearInterval(vivo); rodando = false;
      const s = await carrega(); if (s.stats) { s.stats.ligado = false; await salva(s); ctx.API.mineradorStatus(resumo(s)).catch(() => {}); }
    }
  }
  function resumo(s) {
    return { ...(s.stats || {}), ligado: rodando && !parar, filaCategorias: (s.fila || []).length, candidatos: (s.candidatos || []).length,
      proximos: (s.candidatos || []).slice(0, 5).map((c) => ({ titulo: c.titulo, preco: c.preco, vendas: c.vendas })), log: (s.log || []).slice(-25), sinal: Date.now() };
  }
  async function zerar() { await chrome.storage.local.remove(CHAVE); }

  g.RCK_MINER = { PADRAO, NOMES_CAT, lerCategoriaHtml, passaFiltro, dores, tendencia, termosSubnicho, links, porque, rodar, resumo, carrega, zerar,
    parar: () => { parar = true; }, rodando: () => rodando };
})(typeof self !== "undefined" ? self : globalThis);
