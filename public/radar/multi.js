/* Radar Casas King — módulos multimarketplace (lucro por canal, onde vender, marketplaces,
   pesos da nota, glossário, roteiro). Usa window.MARKETPLACES e window.RADAR (index.html). */
(function () {
  const $ = (s, el) => (el || document).querySelector(s);
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const brl = (v) => (v == null || isNaN(v) ? "—" : Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }));
  const pct = (v) => (v == null || isNaN(v) ? "—" : (v * 100).toFixed(1).replace(".", ",") + "%");
  const n = (id) => { const v = parseFloat(String($(id).value).replace(",", ".")); return isNaN(v) ? 0 : v; };
  const STATUS_COR = { integrado: "c", parcial: "e", manual: "n", aguardando: "n", sem_acesso: "n" };
  const stTag = (k) => `<span class="tag ${STATUS_COR[k] || "n"}">${esc((window.MP_STATUS[k] || {}).t || k)}</span>`;

  /* ---------------- cálculo de lucro por marketplace ---------------- */
  const CEN = {
    c: { nome: "Conservador", preco: 0.92, ads: +3, desc: "preço 8% menor, comissão no teto da faixa, +3 p.p. de publicidade" },
    b: { nome: "Base", preco: 1, ads: 0, desc: "preço informado, comissão típica" },
    o: { nome: "Otimista", preco: 1, ads: -2, desc: "comissão no piso da faixa (ou campanha), −2 p.p. de publicidade" },
  };
  function custosCanal(mp, preco, ent, cen) {
    const t = mp.taxa(preco, cen);
    let comissao = (preco * t.pct) / 100;
    if (t.minimo && comissao < t.minimo) comissao = t.minimo;
    const ex = mp.extra ? mp.extra(preco, cen) : { v: 0 };
    const frete = ent.freteManual[mp.id] != null ? ent.freteManual[mp.id] : mp.freteVendedor ? mp.freteVendedor(preco) : 0;
    const adsPct = Math.max(0, ent.ads + CEN[cen].ads) / 100;
    const ads = preco * adsPct, perdas = (preco * ent.perdas) / 100;
    const taxas = comissao + t.fixa + ex.v;
    const variaveis = taxas + frete + ads + perdas + ent.embalagem + ent.freteCompra;
    return { t, comissao, fixa: t.fixa, extra: ex, frete, ads, perdas, taxas, variaveis, adsPct };
  }
  function calcula(mp, ent, cen) {
    if (!mp.taxa) return null;
    const base = ent.precoCanal[mp.id] != null ? ent.precoCanal[mp.id] : ent.preco;
    if (!base) return null;
    const preco = +(base * CEN[cen].preco).toFixed(2);
    const k = custosCanal(mp, preco, ent, cen);
    const margem = preco - k.variaveis - ent.custo;
    const pagarMax = preco - k.variaveis - (ent.alvo / 100) * preco;
    // preço mínimo para a margem alvo (busca simples, taxas mudam por faixa de preço)
    let precoMin = null;
    if (ent.custo > 0) for (let p = 1; p <= 3000; p += 0.1) { const kk = custosCanal(mp, p, ent, cen); if (p - kk.variaveis - ent.custo >= (ent.alvo / 100) * p) { precoMin = p; break; } }
    const adsMax = Math.max(0, preco - (k.variaveis - k.ads) - ent.custo - (ent.alvo / 100) * preco);
    return { mp, preco, ...k, margem, margemPct: preco ? margem / preco : null, pagarMax, precoMin, adsMax };
  }

  let estado = { relId: "", cen: "b" };
  function entradas() {
    const ent = { preco: n("#lpPreco"), custo: n("#lpCusto"), freteCompra: n("#lpFc"), embalagem: n("#lpEmb"), ads: n("#lpAds"), perdas: n("#lpPerdas"), alvo: n("#lpAlvo"), precoCanal: {}, freteManual: {} };
    document.querySelectorAll("[data-pc]").forEach((i) => { if (i.value !== "") ent.precoCanal[i.dataset.pc] = parseFloat(i.value.replace(",", ".")); });
    document.querySelectorAll("[data-fr]").forEach((i) => { if (i.value !== "") ent.freteManual[i.dataset.fr] = parseFloat(i.value.replace(",", ".")); });
    return ent;
  }
  // preços por canal vindos do relatório (mesmo produto em outros marketplaces)
  function precosDoRelatorio(r) {
    const out = {};
    if (!r) return out;
    const mapa = { "mercado livre": ["ml_classico", "ml_premium"], shopee: ["shopee"], magalu: ["magalu"], amazon: ["amazon"], "tiktok shop": ["tiktok"], shein: ["shein"], aliexpress: ["aliexpress"], "casas bahia": ["casasbahia"], americanas: ["americanas"], carrefour: ["carrefour"] };
    for (const m of r.marketplaces || []) {
      const v = m.med ?? m.min; if (v == null) continue;
      const ids = mapa[String(m.canal || "").toLowerCase()]; if (ids) ids.forEach((id) => (out[id] = { v, fonte: m.fonte }));
    }
    return out;
  }

  function renderLucro(reports) {
    const el = $("#vLucro");
    if (!el.dataset.ok) {
      el.dataset.ok = 1;
      el.innerHTML = `<h2>Lucro por marketplace e onde vender</h2>
<p class="mut">Mesmo produto, todos os canais lado a lado. Taxas de referência (nov/2026): confirme no painel de cada marketplace antes de comprar. Nada aqui é cotação real de frete ou de fornecedor.</p>
<div class="card"><div class="calc">
<div style="grid-column:1/-1"><label for="lpRel">Produto analisado (opcional, preenche preços)</label><select id="lpRel" style="width:100%"><option value="">Digitar valores à mão</option></select></div>
<div><label for="lpPreco">Preço de venda (R$)</label><input id="lpPreco" type="number" step="0.01" value="39.90"></div>
<div><label for="lpCusto">Custo do produto (R$)</label><input id="lpCusto" type="number" step="0.01" value="12"></div>
<div><label for="lpAlvo">Margem alvo (%)</label><input id="lpAlvo" type="number" step="1" value="20"></div>
<div class="adv"><label for="lpFc">Frete de compra por unidade (R$)</label><input id="lpFc" type="number" step="0.01" value="0"></div>
<div class="adv"><label for="lpEmb">Embalagem (R$)</label><input id="lpEmb" type="number" step="0.01" value="2"></div>
<div class="adv"><label for="lpAds">Publicidade (% do preço)</label><input id="lpAds" type="number" step="0.5" value="5"></div>
<div class="adv"><label for="lpPerdas">Devoluções e perdas (% do preço)</label><input id="lpPerdas" type="number" step="0.5" value="2"></div>
</div>
<div class="toolbar" role="group" aria-label="Cenário" id="lpCen">${Object.entries(CEN).map(([k, c]) => `<button class="sec" data-c="${k}" aria-pressed="${k === estado.cen}">${c.nome}</button>`).join("")}</div>
<p class="mut" id="lpCenDesc"></p>
<p class="mut">Tributos: como MEI, o DAS (R$ 82,05/mês) é fixo e não entra por unidade; dilua pelas vendas do mês. Margem aqui = margem de contribuição, não lucro líquido.</p></div>
<div id="lpOnde"></div>
<div class="card scroll" style="margin-top:14px"><table class="stack" id="lpTab"></table></div>
<p class="mut adv">Clique em "editar" numa linha para usar outro preço ou outro frete naquele canal.</p>`;
      el.addEventListener("input", (e) => { if (e.target.matches("input:not([data-pc]):not([data-fr])")) desenhaLucro(); });
      el.addEventListener("change", (e) => { if (e.target.matches("[data-pc],[data-fr]")) desenhaLucro(); });
      $("#lpRel", el).addEventListener("change", (e) => { estado.relId = e.target.value; aplicaRelatorio(reports); });
      $("#lpCen", el).addEventListener("click", (e) => { const b = e.target.closest("button[data-c]"); if (!b) return; estado.cen = b.dataset.c; el.querySelectorAll("#lpCen button").forEach((x) => x.setAttribute("aria-pressed", x === b)); desenhaLucro(); });
      el.addEventListener("click", (e) => { const b = e.target.closest("button[data-ed]"); if (!b) return; const row = $(`tr[data-row="${b.dataset.ed}"] .edit`, el); if (row) row.hidden = !row.hidden; });
    }
    const sel = $("#lpRel");
    const cur = window.__lucroRel || sel.value;
    sel.innerHTML = `<option value="">Digitar valores à mão</option>` + reports.map((r) => `<option value="${esc(r.id)}">${esc(r.titulo)}</option>`).join("");
    sel.value = cur;
    if (window.__lucroRel) { window.__lucroRel = null; estado.relId = cur; aplicaRelatorio(reports); return; }
    desenhaLucro();
  }
  let precoFonte = {};
  function aplicaRelatorio(reports) {
    const r = reports.find((x) => x.id === estado.relId);
    precoFonte = precosDoRelatorio(r);
    if (r) {
      if (r.preco) $("#lpPreco").value = r.preco;
      const pf = parseFloat(String(r.precoFornecedor ?? "").replace(",", "."));
      if (!isNaN(pf)) $("#lpCusto").value = pf;
    }
    document.querySelectorAll("[data-pc]").forEach((i) => (i.value = precoFonte[i.dataset.pc] ? precoFonte[i.dataset.pc].v : ""));
    desenhaLucro();
  }
  function desenhaLucro() {
    const ent = entradas(), cen = estado.cen;
    $("#lpCenDesc").textContent = `Cenário ${CEN[cen].nome.toLowerCase()}: ${CEN[cen].desc}.`;
    const linhas = window.MARKETPLACES.map((mp) => ({ mp, r: calcula(mp, ent, cen) }));
    const ok = linhas.filter((l) => l.r).sort((a, b) => b.r.margem - a.r.margem);
    const sem = linhas.filter((l) => !l.r);
    const tab = $("#lpTab");
    // guarda valores editados antes de redesenhar
    const keepP = {}, keepF = {};
    tab.querySelectorAll("[data-pc]").forEach((i) => (keepP[i.dataset.pc] = i.value));
    tab.querySelectorAll("[data-fr]").forEach((i) => (keepF[i.dataset.fr] = i.value));
    const abertos = new Set([...tab.querySelectorAll("tr[data-row] .edit:not([hidden])")].map((e) => e.closest("tr").dataset.row));
    tab.innerHTML = `<thead><tr><th>Marketplace</th><th class="n">Preço</th><th class="n adv">Taxas do canal</th><th class="n adv">Frete</th><th class="n adv">Public. + perdas</th><th class="n">Margem</th><th class="n">Pagar no máx.</th><th class="n adv">Preço mín.</th><th class="adv">Dados</th></tr></thead><tbody>${ok.map(({ mp, r }) => {
      const cor = r.margemPct >= ent.alvo / 100 ? "var(--ok)" : r.margem >= 0 ? "var(--est)" : "var(--bad)";
      const pf = precoFonte[mp.id];
      return `<tr data-row="${mp.id}"><td><b>${esc(mp.nome)}</b><br><span class="mut adv" style="font-size:12px">${esc(r.t.nota || "")}${r.extra.v ? "; " + esc(r.extra.nota) : ""}</span>
<div class="edit" ${abertos.has(mp.id) ? "" : "hidden"}><label class="mut">Preço neste canal <input data-pc="${mp.id}" type="number" step="0.01" style="width:110px" value="${esc(keepP[mp.id] ?? (pf ? pf.v : ""))}" placeholder="${ent.preco}"></label><label class="mut">Frete pago por você <input data-fr="${mp.id}" type="number" step="0.01" style="width:100px" value="${esc(keepF[mp.id] ?? "")}" placeholder="${r.frete.toFixed(2)}"></label></div></td>
<td class="n">${brl(r.preco)}<br><span class="mut" style="font-size:12px">${pf || ent.precoCanal[mp.id] != null ? "preço deste canal" : "preço informado"}</span></td>
<td class="n adv">${brl(r.taxas)}<br><span class="mut">${String(r.t.pct).replace(".", ",")}%${r.fixa ? " + " + brl(r.fixa) : ""}${r.extra.v ? " + " + brl(r.extra.v) : ""}</span></td>
<td class="n adv">${brl(r.frete)}</td>
<td class="n adv">${brl(r.ads + r.perdas)}</td>
<td class="n" style="color:${cor}"><b>${brl(r.margem)}</b><br>${pct(r.margemPct)}</td>
<td class="n">${brl(r.pagarMax)}<br><span class="mut">para ${ent.alvo}%</span></td>
<td class="n adv">${r.precoMin ? brl(r.precoMin) : "—"}</td>
<td class="adv">${stTag(mp.status)} <button class="sec" style="min-height:30px;padding:2px 8px;font-size:12px" data-ed="${mp.id}">editar</button></td></tr>`;
    }).join("")}${sem.map(({ mp }) => `<tr><td><b>${esc(mp.nome)}</b><br><span class="mut">${esc(mp.freteNota || "Taxas não publicadas")}</span></td><td colspan="8" class="mut">Dados insuficientes: taxas deste canal não foram encontradas em fonte pública. Próximo passo: pedir a tabela ao marketplace.</td></tr>`).join("")}</tbody>`;
    // reaplica foco/valores
    // onde vender
    const bons = ok.filter((l) => l.r.margemPct >= ent.alvo / 100);
    const positivos = ok.filter((l) => l.r.margem >= 0 && !bons.includes(l));
    const ruins = ok.filter((l) => l.r.margem < 0);
    const temDemandaId = (mp) => /^ml_|shopee/.test(mp.id);
    const melhor = bons.find((l) => temDemandaId(l.mp)) || bons[0] || positivos.find((l) => temDemandaId(l.mp)) || positivos[0];
    const temDemanda = (mp) => /^ml_|shopee/.test(mp.id);
    const linha = (l) => `${esc(l.mp.nome)}: margem ${brl(l.r.margem)} (${pct(l.r.margemPct)})`;
    $("#lpOnde").innerHTML = `<div class="card" style="margin-top:14px;border-left:6px solid var(--gold)"><h3>Onde vender este produto?</h3>${
      !ent.custo ? `<p class="mut">Informe o custo do produto para comparar a margem.</p>` :
      melhor ? `<p style="margin:8px 0 4px"><b>Investigar primeiro: ${esc(melhor.mp.nome)}</b>, ${brl(melhor.r.margem)} por unidade (${pct(melhor.r.margemPct)}) no cenário ${CEN[cen].nome.toLowerCase()}.</p>
<p class="mut" style="margin:0">${temDemanda(melhor.mp) ? "Este canal tem sinais de demanda no Radar (vendas lidas nas páginas)." : "Atenção: o Radar não tem dados de demanda neste canal; margem boa não garante venda. Confirme a procura antes de comprar."}</p>
${[...bons, ...positivos].filter((l) => l !== melhor).length ? `<p style="margin:10px 0 2px"><b>Alternativas:</b> ${[...bons, ...positivos].filter((l) => l !== melhor).slice(0, 4).map((l) => linha(l) + (temDemanda(l.mp) ? "" : " (sem dado de demanda)")).join(" · ")}</p>` : ""}
${ruins.length ? `<p style="margin:6px 0 0"><b>Menos adequados agora (prejuízo):</b> ${ruins.map((l) => esc(l.mp.nome)).join(", ")}</p>` : ""}`
      : `<p><b>Nenhum canal dá lucro com estes valores.</b> Para chegar a ${ent.alvo}% de margem, o custo precisa cair para no máximo ${brl(Math.max(...ok.map((l) => l.r.pagarMax)))} (melhor canal).</p>`
    }<p class="mut" style="margin:10px 0 0">A recomendação prefere canais onde o Radar mede demanda (Mercado Livre e Shopee). Canais sem preço lido usam o preço informado acima; ajuste em Avançado > editar.</p></div>`;
  }

  /* ---------------- marketplaces e integrações ---------------- */
  function renderMarketplaces() {
    const el = $("#vMarketplaces");
    if (el.dataset.ok) return;
    el.dataset.ok = 1;
    const mps = window.MARKETPLACES;
    const cont = {};
    mps.forEach((m) => (cont[m.status] = (cont[m.status] || 0) + 1));
    el.innerHTML = `<h2>Marketplaces e integrações</h2>
<p class="mut">O que o Radar consegue ler em cada canal, por qual caminho e com que limite. Nenhum canal aparece como integrado sem conexão testada.</p>
<div class="legend">${Object.entries(window.MP_STATUS).map(([k, s]) => `<span class="chip" title="${esc(s.d)}">${esc(s.t)}: <b>${cont[k] || 0}</b></span>`).join("")}</div>
<div class="grid">${mps.map((m) => `<div class="card"><div style="display:flex;justify-content:space-between;gap:8px;align-items:start"><h3>${esc(m.nome)}</h3>${stTag(m.status)}</div>
<p class="mut" style="margin:4px 0 8px">${esc(m.tipo)}</p>
<p style="margin:0 0 6px;font-size:14px"><b>Dados:</b> ${esc(m.dados)}</p>
<p style="margin:0 0 6px;font-size:14px"><b>Integração:</b> ${esc(m.integracao)}</p>
<p style="margin:0;font-size:14px"><b>Taxa de referência:</b> ${m.taxa ? esc(m.taxa(39.9, "b").nota || "") + ` (ex.: produto de R$ 39,90 paga ${String(m.taxa(39.9, "b").pct).replace(".", ",")}% + ${brl(m.taxa(39.9, "b").fixa)})` : "não publicada"}</p>
<p class="mut adv" style="margin:8px 0 0">Fonte: <a href="${esc(m.fonte)}" target="_blank" rel="noopener">${esc(new URL(m.fonte).hostname)}</a>${m.verificado ? ` · verificado em ${m.verificado.split("-").reverse().join("/")}` : ""}</p></div>`).join("")}</div>
<p class="mut" style="margin-top:14px">Marketplaces de nicho (Netshoes, Dafiti, MadeiraMadeira, Mobly, Leroy Merlin, OLX, Enjoei) entram aqui quando um produto da Casas King se encaixar na categoria deles.</p>`;
  }

  /* ---------------- pesos da nota ---------------- */
  function renderConfig() {
    const el = $("#vConfig");
    const R = window.RADAR, w = R.pesos();
    el.innerHTML = `<h2>Pesos da nota</h2>
<p class="mut">A nota de 0 a 100 é a média ponderada destes critérios. Critério sem dado não entra na conta; a parte que faltou vira a <b>confiança</b>. Abaixo de 60% de confiança a nota aparece como "preliminar".</p>
<div class="card"><div class="calc">${Object.keys(R.PESOS_PADRAO).map((k) => `<div><label for="w_${k}">${esc(R.NOMES[k])}</label><input id="w_${k}" data-w="${k}" type="number" min="0" max="100" step="1" value="${w[k]}"></div>`).join("")}</div>
<p id="wSoma" class="mut"></p><div class="toolbar"><button id="wSalvar">Salvar pesos</button><button class="sec" id="wPadrao">Voltar ao padrão</button></div>
<p class="mut">Faixas: abaixo de 40 ruim · 40 a 59 razoável · 60 a 74 para analisar · 75 ou mais grande potencial. Os pesos ficam salvos neste aparelho.</p></div>`;
    const soma = () => { let s = 0; el.querySelectorAll("[data-w]").forEach((i) => (s += +i.value || 0)); $("#wSoma").textContent = `Soma dos pesos: ${s} (não precisa dar 100; a nota é proporcional).`; };
    el.addEventListener("input", soma); soma();
    $("#wSalvar").onclick = () => { const o = {}; el.querySelectorAll("[data-w]").forEach((i) => (o[i.dataset.w] = Math.max(0, +i.value || 0))); localStorage.setItem("radarPesos", JSON.stringify(o)); window.dispatchEvent(new Event("radar:pesos")); $("#wSoma").textContent = "Pesos salvos. As notas foram recalculadas."; };
    $("#wPadrao").onclick = () => { localStorage.removeItem("radarPesos"); window.dispatchEvent(new Event("radar:pesos")); renderConfig(); };
  }

  /* ---------------- glossário ---------------- */
  const GLOSS = [
    ["Margem de contribuição", "O que sobra do preço depois de taxas, frete, embalagem, publicidade, perdas e custo do produto. Paga os custos fixos (DAS, internet) e o lucro. Não é lucro líquido."],
    ["Pagar no máximo", "Maior custo de compra do produto que ainda deixa a margem alvo. Compare com a cotação do fornecedor."],
    ["Preço mínimo", "Menor preço de venda que ainda dá a margem alvo com o custo informado."],
    ["Confiança dos dados", "Quanto dos critérios da nota tem dado de verdade. 100% = todos medidos."],
    ["Demanda", "Quanto o produto vende. No ML vem das avaliações e do \"+X vendidos\"; é estimativa."],
    ["Concorrência", "Quantos anúncios disputam o mesmo produto e quanto o líder domina."],
    ["Comissão", "Percentual que o marketplace cobra sobre o preço de venda."],
    ["Taxa fixa", "Valor em reais cobrado por item vendido, além da comissão (pesa mais em produto barato)."],
    ["CAC", "Custo para conquistar um cliente (gasto em anúncio ÷ clientes novos)."],
    ["ROAS", "Receita gerada por real investido em anúncio. ROAS alto não garante lucro: depende da margem."],
    ["ROI", "Retorno sobre o investimento: lucro ÷ valor investido."],
    ["CPC / CTR / CPM", "Custo por clique / taxa de cliques / custo por mil exibições de um anúncio."],
    ["Conversão", "Percentual de visitas que viram venda."],
    ["Sazonalidade", "Variação de procura conforme a época do ano."],
    ["NCM", "Código fiscal do produto (8 dígitos) usado na NF-e."],
    ["CFOP", "Código da operação na NF-e (ex.: 5102 venda dentro do MS, 6102 para fora)."],
    ["SKU", "Código interno que você dá a cada produto/variação."],
    ["EAN/GTIN", "Código de barras do produto; ajuda a achar o mesmo item em vários marketplaces."],
    ["Patrocinado", "Anúncio pago que aparece na busca. A porcentagem de vagas pagas é medida; o gasto dos concorrentes não é público."],
  ];
  function renderGlossario() {
    const el = $("#vGlossario"); if (el.dataset.ok) return; el.dataset.ok = 1;
    el.innerHTML = `<h2>Glossário</h2><div class="card"><dl style="margin:0">${GLOSS.map(([t, d]) => `<dt style="font-weight:700;margin-top:10px">${esc(t)}</dt><dd style="margin:2px 0 0">${esc(d)}</dd>`).join("")}</dl></div>`;
  }

  /* ---------------- roteiro ---------------- */
  const ROT = [
    ["Pronto", "Produtos analisados com nota, confiança e ficha; funil de decisão com histórico; monitor diário de 400 produtos; pedido de análise por link; lucro por marketplace com 3 cenários e onde vender; marketplaces e integrações; scanner de catálogos (Excel e CSV); exportar para Excel; pesos da nota; glossário."],
    ["Próximo", "Scanner lendo PDF e foto de tabela; ficha com preço lido em cada canal e origem de cada dado; comparar produtos lado a lado."],
    ["Depois da API do ML (~16/12)", "Tendências de busca, comissão exata por categoria, visitas; coleta automática no servidor."],
    ["Em seguida", "Histórico de preços e alertas; pesquisa multicanal com correspondência de produtos (EAN, marca, modelo); fornecedores de MS; Assistente Radar."],
    ["Execução", "Compra-teste, kits, frete, calculadora de marketing, ponto de equilíbrio, primeiras vendas."],
  ];
  function renderRoteiro() {
    const el = $("#vRoteiro"); if (el.dataset.ok) return; el.dataset.ok = 1;
    el.innerHTML = `<h2>Roteiro do Radar</h2><p class="mut">O que já funciona e o que vem a seguir. Só aparece no menu o que já funciona.</p>${ROT.map(([e, d], i) => `<div class="card" style="margin-top:10px;${i === 0 ? "border-left:6px solid var(--ok)" : ""}"><h3>${esc(e)}</h3><p style="margin:6px 0 0">${esc(d)}</p></div>`).join("")}`;
  }

  window.RadarMulti = {
    render(v, reports) {
      if (v === "lucro") renderLucro(reports || []);
      else if (v === "marketplaces") renderMarketplaces();
      else if (v === "config") renderConfig();
      else if (v === "glossario") renderGlossario();
      else if (v === "roteiro") renderRoteiro();
    },
    _calcula: calcula, _CEN: CEN,
  };
})();
