/* RADAR CASAS KING — cálculos da extensão (puros, testáveis em node: tests/extensao.test.mjs).
   Nada aqui inventa dado: sem observação no período, o resultado é "indisponível". */
(function (g) {
  const TZ = "America/Campo_Grande"; // UTC-4 o ano todo (sem horário de verão desde 2019)
  const OFF = -4 * 3600e3;
  const DIA = 86400e3;
  const PERIODOS = [
    ["hoje", "Hoje", 1], ["7d", "7 dias", 7], ["15d", "15 dias", 15], ["30d", "30 dias", 30], ["90d", "90 dias", 90],
    ["6m", "6 meses", 182], ["12m", "12 meses", 365], ["24m", "24 meses", 730], ["tudo", "Todo o histórico", null], ["pers", "Personalizado", null],
  ];
  // início do dia local (Campo Grande) de um instante, em ms UTC
  const inicioDia = (ms) => Math.floor((ms + OFF) / DIA) * DIA - OFF;
  function intervalo(chave, agora, ini, fim) {
    agora = agora || Date.now();
    if (chave === "tudo") return { de: -Infinity, ate: agora, parcial: true };
    if (chave === "pers") {
      const de = ini ? Date.parse(ini + "T00:00:00-04:00") : -Infinity, ate = fim ? Date.parse(fim + "T23:59:59.999-04:00") : agora;
      return { de, ate: Math.min(ate, agora), parcial: ate >= inicioDia(agora) };
    }
    const p = PERIODOS.find((x) => x[0] === chave); const n = p ? p[2] : 30;
    return { de: inicioDia(agora) - (n - 1) * DIA, ate: agora, parcial: true };
  }
  const anterior = (iv) => (isFinite(iv.de) ? { de: iv.de - (iv.ate - iv.de), ate: iv.de - 1 } : null);
  const noPeriodo = (obs, iv) => obs.filter((o) => { const t = Date.parse(o.quando); return t >= iv.de && t <= iv.ate; });
  const dataBR = (ms) => new Date(ms).toLocaleDateString("pt-BR", { timeZone: TZ });
  const dataHoraBR = (ms) => new Date(ms).toLocaleString("pt-BR", { timeZone: TZ, dateStyle: "short", timeStyle: "short" });

  function estatPrecos(obs) {
    const v = obs.map((o) => o.preco).filter((p) => typeof p === "number");
    if (!v.length) return null;
    const s = [...v].sort((a, b) => a - b), n = s.length;
    const media = v.reduce((a, b) => a + b, 0) / n;
    const mediana = n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
    const dp = Math.sqrt(v.reduce((a, b) => a + (b - media) ** 2, 0) / n);
    const iMin = obs.findIndex((o) => o.preco === s[0]), iMax = obs.findIndex((o) => o.preco === s[n - 1]);
    return { n, min: s[0], max: s[n - 1], media, mediana, volatilidade: media ? dp / media : 0, quandoMin: obs[iMin].quando, quandoMax: obs[iMax].quando };
  }
  // mudanças entre observações consecutivas (data exata da mudança é desconhecida: fica entre as duas leituras)
  function alteracoes(obs) {
    const out = []; let ant = null;
    for (const o of obs) {
      if (typeof o.preco !== "number") continue;
      if (ant) {
        const d = o.preco - ant.preco;
        const tipo = Math.abs(d) < 0.005 ? "estavel" : d < 0 ? "reduzido" : "aumentado";
        const conhece = ant.precoOriginal !== undefined && o.precoOriginal !== undefined;
        const promoAntes = typeof ant.precoOriginal === "number" && ant.precoOriginal > ant.preco, promoAgora = typeof o.precoOriginal === "number" && o.precoOriginal > o.preco;
        const promo = !conhece ? null : promoAgora && !promoAntes ? "nova_promocao" : promoAntes && !promoAgora ? "promocao_encerrada" : null;
        if (tipo !== "estavel" || promo) out.push({ entre: ant.quando, em: o.quando, anterior: ant.preco, novo: o.preco, dif: d, pct: ant.preco ? d / ant.preco : null, tipo, promo, fonte: o.fonte, confianca: o.confianca });
      }
      ant = o;
    }
    return out;
  }
  // vendidos "+10 mil" é faixa acumulada; avaliações são exatas. Estimativa = Δavaliações × (vendidos ÷ avaliações). Só com 2 leituras separadas por ≥ 1 dia.
  function faixaVendidos(s) {
    if (s == null) return null; if (typeof s === "number") return s;
    const m = String(s).replace(/\s/g, "").match(/([\d.,]+)(mil)?/i); if (!m) return null;
    const v = parseFloat(m[1].replace(/\./g, "").replace(",", ".")); return m[2] ? v * 1000 : v;
  }
  function estimativaVendas(obs) {
    const c = obs.filter((o) => typeof o.avaliacoes === "number");
    if (c.length < 2) return null;
    const a = c[0], b = c[c.length - 1];
    const dias = (Date.parse(b.quando) - Date.parse(a.quando)) / DIA;
    if (dias < 1) return null;
    const dAv = b.avaliacoes - a.avaliacoes;
    const vend = faixaVendidos(b.vendidos);
    if (dAv < 0 || !vend || !b.avaliacoes) return { dias, novasAvaliacoes: dAv, unidades: null, motivo: "faltam vendidos ou avaliações para a proporção" };
    const razao = vend / b.avaliacoes;
    return { dias, novasAvaliacoes: dAv, razao, unidades: Math.round(dAv * razao), porDia: (dAv * razao) / dias, de: a.quando, ate: b.quando };
  }

  /* Lucro: mesmo motor do site (taxas de window.MARKETPLACES; fórmula igual a multi.js > calcula). */
  function custos(mp, preco, e) {
    const t = mp.taxa(preco, "b");
    let comissao = (preco * t.pct) / 100; if (t.minimo && comissao < t.minimo) comissao = t.minimo;
    const frete = e.frete != null ? e.frete : mp.freteVendedor ? mp.freteVendedor(preco) : 0;
    const ads = (preco * (e.ads || 0)) / 100, perdas = (preco * (e.perdas || 0)) / 100, tributos = (preco * (e.tributos || 0)) / 100;
    const variaveis = comissao + t.fixa + frete + ads + perdas + tributos + (e.embalagem || 0) + (e.cupom || 0);
    return { t, comissao, fixa: t.fixa, frete, ads, perdas, tributos, variaveis };
  }
  function calculaLucro(mp, e) {
    if (!mp || !mp.taxa || !(e.preco > 0)) return null;
    const k = custos(mp, e.preco, e);
    const margem = e.preco - k.variaveis - (e.custo || 0);
    const alvo = (e.alvo || 0) / 100;
    const pagarMax = e.preco - k.variaveis - alvo * e.preco;
    let precoMin = null;
    if (e.custo > 0) for (let p = 1; p <= 5000; p += 0.1) { const kk = custos(mp, p, e); if (p - kk.variaveis - e.custo >= alvo * p) { precoMin = Math.round(p * 100) / 100; break; } }
    const adsMax = Math.max(0, e.preco - (k.variaveis - k.ads) - (e.custo || 0) - alvo * e.preco);
    const riscos = [];
    if (margem < 0) riscos.push("Prejuízo por venda com estes valores.");
    else if (margem / e.preco < alvo) riscos.push("Margem abaixo do alvo.");
    if ((k.comissao + k.fixa) / e.preco > 0.2) riscos.push("Taxas do canal passam de 20% do preço.");
    if (e.preco < 79 && e.preco >= 19 && k.fixa > 0) riscos.push("Abaixo de R$ 79 a taxa fixa por venda pesa no preço.");
    return { ...k, margem, margemPct: margem / e.preco, pagarMax, precoMin, adsMax, riscos };
  }


  const brl = (v) => (typeof v === "number" && isFinite(v) ? v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }) : "—");
  const mesLocal = (ms) => new Date(ms + OFF).toISOString().slice(0, 7);
  /* Vendas por mês de UM anúncio: datas reais das avaliações dão o formato da curva; o total é escalado para os vendidos que o ML mostra.
     Usa as notas 1–3 (alcançam meses antigos) quando houver pelo menos 15; senão todas. É estimativa. */
  function historicoPorAvaliacoes(lista, total, preco, agora) {
    if (!lista || !lista.length || !total) return null;
    agora = agora || Date.now();
    const baixas = lista.filter((x) => x.r <= 3), amostra = baixas.length >= 15 ? baixas : lista;
    const cont = {}; for (const x of amostra) { const k = x.d.slice(0, 7); cont[k] = (cont[k] || 0) + 1; }
    const desdeD = amostra.map((x) => x.d).sort()[0];
    const atual = mesLocal(agora);
    const meses = []; let [y, m] = desdeD.slice(0, 7).split("-").map(Number);
    while (true) { const k = `${y}-${String(m).padStart(2, "0")}`; meses.push(k); if (k >= atual || meses.length > 60) break; m++; if (m > 12) { m = 1; y++; } }
    const soma = meses.reduce((a, k) => a + (cont[k] || 0), 0) || 1;
    const out = meses.map((k) => ({ m: k, v: Math.round(((cont[k] || 0) / soma) * total), ...(k === atual ? { parcial: true } : {}) }));
    const cheios = out.filter((x) => !x.parcial).map((x) => x.v);
    let tendencia = null;
    if (cheios.length >= 6) { const a = cheios.slice(-3).reduce((p, q) => p + q, 0), b = cheios.slice(-6, -3).reduce((p, q) => p + q, 0); tendencia = b ? a / b - 1 : null; }
    const nomes = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
    const desde = nomes[+desdeD.slice(5, 7) - 1] + "/" + desdeD.slice(0, 4);
    return { desde, meses: out, tendencia, amostra: amostra.length, faturamento: typeof preco === "number" ? Math.round(out.reduce((a, x) => a + x.v, 0) * preco) : null,
      metodo: `Estimativa: datas reais de ${amostra.length} avaliações ${amostra === baixas ? "de 1 a 3 estrelas" : ""} lidas no ML dão o formato da curva; o total foi escalado para os vendidos que o ML mostra (${total.toLocaleString("pt-BR")}, arredondado). Faturamento usa o preço de hoje. Supõe que a proporção de avaliações por venda é estável.`.replace("  ", " ") };
  }

  /* Vendas por dia de UM anúncio: avaliações (todas as notas) por dia × proporção vendidos ÷ avaliações. As avaliações chegam alguns dias depois da compra.
     Cobertura: do primeiro dia inteiro lido até hoje; antes disso, sem dado (não é zero). */
  const diaLocal = (ms) => new Date(ms + OFF).toISOString().slice(0, 10);
  function vendasPorDia(datasISO, vendidos, avaliacoes, agora, completo) {
    if (!datasISO || !datasISO.length || !vendidos || !avaliacoes) return null;
    agora = agora || Date.now();
    const contagem = {}; let min = Infinity;
    for (const iso of datasISO) { const t = Date.parse(iso); if (isNaN(t)) continue; min = Math.min(min, t); const k = diaLocal(t); contagem[k] = (contagem[k] || 0) + 1; }
    if (!isFinite(min)) return null;
    const inicio = completo ? diaLocal(min) : diaLocal(inicioDia(min) + DIA); // o dia mais antigo pode estar incompleto
    for (const k of Object.keys(contagem)) if (k < inicio) delete contagem[k];
    const razao = Math.round((vendidos / avaliacoes) * 100) / 100;
    return { inicio, ate: diaLocal(agora), contagem, razao, avaliacoesLidas: datasISO.length,
      metodo: `Estimativa: avaliações publicadas por dia (todas as notas, ${datasISO.length} lidas) × ${String(razao).replace(".", ",")} vendas por avaliação (vendidos ${vendidos.toLocaleString("pt-BR")} arredondado ÷ ${avaliacoes.toLocaleString("pt-BR")} avaliações). A avaliação chega alguns dias depois da compra, então o dia exato pode variar.` };
  }
  // série do período: só dias cobertos; dias fora da cobertura ficam fora (não viram zero)
  function serieDiaria(vd, iv) {
    if (!vd) return null;
    const ini = Math.max(isFinite(iv.de) ? iv.de : -Infinity, Date.parse(vd.inicio + "T00:00:00-04:00")), fim = Math.min(iv.ate, Date.parse(vd.ate + "T23:59:59-04:00"));
    const dias = [];
    for (let t = inicioDia(ini); t <= fim; t += DIA) { const k = diaLocal(t); dias.push({ d: k, av: vd.contagem[k] || 0, v: Math.round((vd.contagem[k] || 0) * vd.razao * 10) / 10, parcial: k === diaLocal(Date.now()) }); }
    const pedidoDias = isFinite(iv.de) ? Math.round((iv.ate - iv.de) / DIA) : null;
    return { dias, unidades: Math.round(dias.reduce((a, x) => a + x.v, 0)), cobertos: dias.length, pedidos: pedidoDias, foraDaCobertura: isFinite(iv.de) && iv.de < Date.parse(vd.inicio + "T00:00:00-04:00") };
  }
  g.RCK_AN = { TZ, PERIODOS, intervalo, anterior, noPeriodo, dataBR, dataHoraBR, estatPrecos, alteracoes, faixaVendidos, estimativaVendas, calculaLucro, inicioDia, historicoPorAvaliacoes, brl, vendasPorDia, serieDiaria, diaLocal };
})(typeof self !== "undefined" ? self : globalThis);
