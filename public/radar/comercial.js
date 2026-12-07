/* Radar Casas King — motor comercial: Central de decisão, Compra inteligente, Saturação e oportunidades,
   Anúncios pagos e Espião de concorrentes. Tudo sai dos relatórios já gravados no Radar (nada inventado).
   Cotações e pedidos mínimos que você digita ficam em /api/estado?chave=comercial.
   Usa window.RADAR (index.html), window.RadarMulti._calcula e window.MARKETPLACES. */
(function () {
  const $ = (s, el) => (el || document).querySelector(s);
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const brl = (v) => (v == null || !isFinite(v) ? "—" : Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }));
  const pct = (v) => (v == null || !isFinite(v) ? "—" : (v * 100).toFixed(1).replace(".", ",") + "%");
  const int = (v) => (v == null || !isFinite(v) ? "—" : Math.round(v).toLocaleString("pt-BR"));
  const toNum = (v) => { if (v == null || v === "") return null; if (typeof v === "number") return isFinite(v) ? v : null; const s = String(v).replace(/\./g, "").replace(",", ".").match(/-?[\d.]+/); return s ? +s[0] : null; };
  const lerNum = (el) => { if (!el) return null; const v = parseFloat(String(el.value).replace(",", ".")); return isNaN(v) ? null : v; };
  const T = {
    real: '<span class="tag c">real confirmado</span>', obs: '<span class="tag c">observado</span>', est: '<span class="tag e">estimado</span>',
    sim: '<span class="tag e">simulado</span>', ind: '<span class="tag n">indisponível</span>', voce: '<span class="tag c">informado por você</span>',
  };
  const CANAIS = ["ml_classico", "ml_premium", "shopee", "amazon"]; // canais escolhidos para começar (07/12)
  const mp = (id) => (window.MARKETPLACES || []).find((m) => m.id === id);
  const PADRAO = { capital: 7000, reserva: 30, alvo: 25, embalagem: 1, perdas: 2, ads: 5, lucroMin: 10, fatia: 3 };

  /* ---------- estado salvo (cotações, pedido mínimo, frete do lote, escolhas) ---------- */
  let est = null, carregando = null;
  async function carrega() {
    if (est) return est;
    if (!carregando) carregando = fetch("/api/estado?chave=comercial", { cache: "no-store" }).then((r) => (r.ok ? r.json() : {})).catch(() => ({})).then((v) => (est = { itens: {}, cfg: {}, ...(v || {}) }));
    return carregando;
  }
  let salvarT = null;
  function salva() {
    clearTimeout(salvarT);
    salvarT = setTimeout(() => fetch("/api/estado", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chave: "comercial", valor: est }) }).catch(() => {}), 500);
  }
  const cfg = () => ({ ...PADRAO, ...((est && est.cfg) || {}) });
  const item = (id) => (est.itens[id] = est.itens[id] || {});

  /* ---------- leitura dos relatórios ---------- */
  function custoDe(r) {
    const i = est.itens[r.id] || {};
    if (i.custo != null) return { v: i.custo, t: T.voce, fonte: "cotação informada por você" + (i.quando ? " em " + new Date(i.quando).toLocaleDateString("pt-BR") : "") };
    const pf = toNum(r.precoFornecedor);
    if (pf != null) return { v: pf, t: T.real, fonte: "cotação registrada no relatório" };
    return null;
  }
  const vendasMes = (r) => (window.RADAR && RADAR.vendasMes ? RADAR.vendasMes(r) : null);
  const notaDe = (r) => (window.RADAR && RADAR.calcNota ? RADAR.calcNota(r) : { nota: r.nota || 0, confianca: r.notaConfianca ?? null });
  function entrada(r, preco, custo, o) {
    const c = cfg();
    return { preco, custo: custo || 0, freteCompra: o && o.freteUn != null ? o.freteUn : 0, embalagem: c.embalagem, ads: o && o.ads != null ? o.ads : c.ads, perdas: c.perdas, alvo: o && o.alvo != null ? o.alvo : c.alvo, precoCanal: precosCanal(r), freteManual: {} };
  }
  function precosCanal(r) {
    const out = {}, mapa = { "mercado livre": ["ml_classico", "ml_premium"], shopee: ["shopee"], magalu: ["magalu"], amazon: ["amazon"], "tiktok shop": ["tiktok"], shein: ["shein"] };
    for (const m of (r && r.marketplaces) || []) { const v = toNum(m.med ?? m.min); if (v == null) continue; (mapa[String(m.canal || "").toLowerCase()] || []).forEach((id) => (out[id] = v)); }
    return out;
  }
  function calc(id, r, custo, cen, o) {
    const m = mp(id), preco = toNum(r.preco);
    if (!m || !window.RadarMulti || !RadarMulti._calcula || !preco) return null;
    // custo 0 evita a busca lenta de preço mínimo do Lucro; a margem é ajustada aqui (pagarMax não depende do custo)
    const x = RadarMulti._calcula(m, entrada(r, preco, 0, o), cen || "b");
    if (!x) return null;
    const margem = x.margem - (custo || 0);
    return { ...x, margem, margemPct: x.preco ? margem / x.preco : null };
  }
  function doresDe(r) {
    const d = r.dores;
    if (!d) return [];
    const lista = Array.isArray(d) ? d : Array.isArray(d.reclamacoes) ? d.reclamacoes : [];
    return lista.map((x) => (typeof x === "string" ? { nome: x, n: null } : { nome: x.nome || x.t || "", n: x.n ?? null, ex: x.ex || [] })).filter((x) => x.nome);
  }
  const ordenados = (reports) => reports.slice().sort((a, b) => notaDe(b).nota - notaDe(a).nota);
  function seletor(idSel, reports, atual) {
    return `<select id="${idSel}" style="max-width:100%">${ordenados(reports).map((r) => `<option value="${esc(r.id)}"${r.id === atual ? " selected" : ""}>${esc((r.titulo || r.id).slice(0, 70))} · nota ${notaDe(r).nota}</option>`).join("")}</select>`;
  }

  /* =================== 1. Central de decisão =================== */
  function decide(r) {
    const c = cfg(), n = notaDe(r), custo = custoDe(r), preco = toNum(r.preco), vm = vendasMes(r);
    const falta = [];
    if (!custo) falta.push(["Cotação do fornecedor (custo por unidade com nota fiscal)", "Sem isso a compra fica bloqueada."]);
    if (toNum(r.anuncios) == null && !(r.top10 && r.top10.length)) falta.push(["Concorrência medida (anúncios e top 10)", "Use “Medir concorrência” no Minerador ou envie o link pela extensão."]);
    if (vm == null) falta.push(["Vendas por mês", "Sem histórico de vendas do anúncio líder."]);
    if (!Array.isArray(r.riscos)) falta.push(["Riscos avaliados", "Ver se o produto pede certificação, registro ou tem muita devolução."]);
    if (!(r.logistica || r.operacao)) falta.push(["Peso e tamanho (frete)", "Frete pode mudar a margem; confira no anúncio do fornecedor."]);
    if (!preco) falta.push(["Preço de venda", "O relatório não tem preço."]);
    const canais = CANAIS.map((id) => {
      const x = calc(id, r, custo ? custo.v : 0, "b", { alvo: c.alvo });
      return x && { id, nome: mp(id).nome, preco: x.preco, pagarMax: x.pagarMax, margem: custo ? x.margem : null, margemPct: custo ? x.margemPct : null, origem: precosCanal(r)[id] != null ? "preço observado nesse canal" : "mesmo preço do ML (sem leitura nesse canal)" };
    }).filter(Boolean);
    const melhor = canais.slice().sort((a, b) => (custo ? (b.margem ?? -1e9) - (a.margem ?? -1e9) : (b.pagarMax ?? 0) - (a.pagarMax ?? 0)))[0];
    let v, cls, porque;
    if (!preco) { v = "Sem dados para decidir"; cls = "n"; porque = "O relatório não tem preço de venda."; }
    else if (!custo) { v = "Bloqueado: falta o custo do fornecedor"; cls = "n"; porque = `O Radar não aprova compra sem cotação real. Para valer a pena, pague no máximo ${brl(melhor && melhor.pagarMax)} por unidade (margem de ${c.alvo}% no ${esc(melhor ? melhor.nome : "canal")}).`; }
    else if (melhor.margemPct < 0.1) { v = "Não comprar"; cls = "n"; porque = `Com custo de ${brl(custo.v)} a margem fica em ${pct(melhor.margemPct)} no melhor canal. Só volta a valer com custo até ${brl(melhor.pagarMax)}.`; }
    else if (n.confianca != null && n.confianca < 60) { v = "Talvez: dados ainda preliminares"; cls = "e"; porque = `Margem de ${pct(melhor.margemPct)} no ${esc(melhor.nome)}, mas a nota tem só ${n.confianca}% de confiança. Complete o que falta antes de comprar.`; }
    else if (melhor.margemPct >= c.alvo / 100 * 0.8 && n.nota >= 60) { v = "Sim, vale uma compra-teste"; cls = "c"; porque = `Margem de ${pct(melhor.margemPct)} no ${esc(melhor.nome)} e nota ${n.nota} (${n.confianca}% de confiança).`; }
    else { v = "Talvez: margem ou nota no limite"; cls = "e"; porque = `Margem de ${pct(melhor.margemPct)} no ${esc(melhor.nome)} e nota ${n.nota}. Negocie o custo para até ${brl(melhor.pagarMax)}.`; }
    // compra-teste: ~2 semanas de venda supondo que você pegue uma fatia pequena das vendas do líder
    let qtd = null, regra = "";
    if (custo && vm) {
      const porMes = vm * c.fatia / 100;
      const tetoCapital = Math.floor((c.capital * 0.15) / custo.v);
      qtd = Math.max(10, Math.min(Math.round(porMes / 2), tetoCapital));
      const moq = (est.itens[r.id] || {}).moq; if (moq && qtd < moq) qtd = moq;
      regra = `≈ 2 semanas de venda se você ficar com ${c.fatia}% das ~${int(vm)} vendas/mês do líder (${int(porMes)}/mês), mínimo 10, no máximo 15% do capital (${int(tetoCapital)} un.)${moq ? `, respeitando o pedido mínimo de ${int(moq)}` : ""}.`;
    }
    return { n, custo, preco, vm, falta, canais, melhor, v, cls, porque, qtd, regra };
  }
  function renderDecisao(reports) {
    const el = $("#vDecisao"); if (!el) return;
    if (!reports.length) { el.innerHTML = '<div class="card">Nenhum produto analisado ainda. Cole um link em Produtos analisados ou ligue o Minerador.</div>'; return; }
    const sel = el.dataset.sel && reports.some((r) => r.id === el.dataset.sel) ? el.dataset.sel : ordenados(reports)[0].id;
    el.dataset.sel = sel;
    const r = reports.find((x) => x.id === sel), d = decide(r), c = cfg(), i = est.itens[r.id] || {};
    const linhas = ordenados(reports).map((x) => { const k = decide(x); return `<tr><td><a href="#decisao" data-dc="${esc(x.id)}">${esc((x.titulo || x.id).slice(0, 60))}</a></td><td class="n">${k.n.nota} <span class="mut">(${k.n.confianca ?? "—"}%)</span></td><td><span class="tag ${k.cls}">${esc(k.v)}</span></td><td>${k.falta.length ? k.falta.length + " item(ns)" : "nada"}</td></tr>`; }).join("");
    el.innerHTML = `<h2>Central de decisão</h2>
<p class="mut">Uma resposta por produto: vale comprar, quanto pagar, quantas unidades, onde vender e o que falta. Sem cotação real do fornecedor o Radar não aprova compra.</p>
<div class="card"><label class="mut" for="dcSel">Produto</label><br>${seletor("dcSel", reports, sel)}</div>
<div class="card">
 <h3 style="margin-top:0">${esc(r.titulo || r.id)}</h3>
 <p style="font-size:1.15em;margin:.3em 0"><span class="tag ${d.cls}" style="font-size:1em">${esc(d.v)}</span></p>
 <p>${d.porque}</p>
 <div class="kpis">
  <div class="kpi"><span>Nota ${T.est}</span><b>${d.n.nota}</b><span>confiança ${d.n.confianca ?? "—"}%</span></div>
  <div class="kpi"><span>Preço de venda ${T.obs}</span><b>${brl(d.preco)}</b><span>líder no ML</span></div>
  <div class="kpi"><span>Pagar no máximo ${T.sim}</span><b>${brl(d.melhor && d.melhor.pagarMax)}</b><span>para ${c.alvo}% de margem no ${esc(d.melhor ? d.melhor.nome : "—")}</span></div>
  <div class="kpi"><span>Custo do fornecedor ${d.custo ? d.custo.t : T.ind}</span><b>${brl(d.custo && d.custo.v)}</b><span>${d.custo ? esc(d.custo.fonte) : "falta cotação"}</span></div>
  <div class="kpi"><span>Compra-teste ${d.qtd ? T.sim : T.ind}</span><b>${d.qtd ? int(d.qtd) + " un." : "—"}</b><span>${d.qtd ? "≈ " + brl(d.qtd * d.custo.v) : d.custo ? "sem vendas/mês do líder" : "precisa do custo"}</span></div>
 </div>
 ${d.qtd ? `<p class="mut">Como cheguei nas unidades: ${esc(d.regra)}</p>` : ""}
 <h3>Onde vender ${d.custo ? T.sim : T.est}</h3>
 <div class="scroll"><table class="stack"><thead><tr><th>Canal</th><th class="n">Preço</th><th class="n">Lucro/un.</th><th class="n">Margem</th><th class="n">Pagar no máx.</th><th>Preço usado</th></tr></thead><tbody>
 ${d.canais.map((k) => `<tr${k === d.melhor ? ' style="font-weight:600"' : ""}><td>${esc(k.nome)}${k === d.melhor ? ' <span class="tag c">melhor</span>' : ""}</td><td class="n">${brl(k.preco)}</td><td class="n">${brl(k.margem)}</td><td class="n">${pct(k.margemPct)}</td><td class="n">${brl(k.pagarMax)}</td><td class="mut">${esc(k.origem)}</td></tr>`).join("")}
 </tbody></table></div>
 <p class="mut">Conta com taxas de referência de cada canal, ${c.ads}% de anúncios, ${c.perdas}% de perdas e ${brl(c.embalagem)} de embalagem. Frete do comprador e taxas mudam: confira no painel do canal.</p>
 <h3>O que falta</h3>
 ${d.falta.length ? `<ul>${d.falta.map(([a, b]) => `<li><b>${esc(a)}</b>: ${esc(b)}</li>`).join("")}</ul>` : '<p>Nada essencial faltando.</p>'}
 <h3>Registrar cotação do fornecedor</h3>
 <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:end">
  <div><label class="mut" for="dcCusto" style="display:block">Custo por unidade (R$)</label><input id="dcCusto" inputmode="decimal" style="width:130px" value="${i.custo ?? ""}"></div>
  <div><label class="mut" for="dcMoq" style="display:block">Pedido mínimo (un.)</label><input id="dcMoq" inputmode="numeric" style="width:110px" value="${i.moq ?? ""}"></div>
  <div><label class="mut" for="dcForn" style="display:block">Fornecedor</label><input id="dcForn" style="width:200px" value="${esc(i.fornecedor || "")}"></div>
  <button class="btn" id="dcSalvar">Salvar cotação</button><span class="mut" id="dcMsg"></span>
 </div>
 <p class="mut">Próximo passo: ${d.custo ? (d.falta.length ? "complete o que falta e" : "") + ` mude o estado no <a href="#p/${encodeURIComponent(r.id)}">detalhe do produto</a> (funil de decisão).` : "peça a cotação com nota fiscal e registre aqui."} <a href="#compra">Montar compra</a> · <a href="#lucro">Lucro detalhado</a></p>
</div>
<div class="card scroll"><h3 style="margin-top:0">Todos os produtos</h3><table class="stack"><thead><tr><th>Produto</th><th class="n">Nota</th><th>Decisão</th><th>Falta</th></tr></thead><tbody>${linhas}</tbody></table></div>`;
    $("#dcSel").onchange = (e) => { el.dataset.sel = e.target.value; renderDecisao(reports); };
    el.querySelectorAll("[data-dc]").forEach((a) => (a.onclick = (e) => { e.preventDefault(); el.dataset.sel = a.dataset.dc; renderDecisao(reports); scrollTo(0, 0); }));
    $("#dcSalvar").onclick = () => {
      const it = item(r.id), cu = lerNum($("#dcCusto")), mo = lerNum($("#dcMoq"));
      if (cu != null && cu <= 0) { $("#dcMsg").textContent = "Custo precisa ser maior que zero."; return; }
      it.custo = cu; it.moq = mo != null ? Math.round(mo) : null; it.fornecedor = $("#dcForn").value.trim().slice(0, 120); it.quando = new Date().toISOString();
      if (cu == null) { delete it.custo; delete it.quando; }
      salva(); renderDecisao(reports); $("#dcMsg").textContent = "Salvo.";
    };
  }

  /* =================== 2. Compra inteligente =================== */
  function renderCompra(reports) {
    const el = $("#vCompra"); if (!el) return;
    const c = cfg();
    est.cfg.escolhidos = (est.cfg.escolhidos || []).filter((id) => reports.some((r) => r.id === id));
    if (!est.cfg.escolhidos.length) est.cfg.escolhidos = ordenados(reports).filter((r) => custoDe(r)).slice(0, 3).map((r) => r.id);
    const esc_ = est.cfg.escolhidos;
    const orcamento = c.capital * (1 - c.reserva / 100);
    const linhas = esc_.map((id) => {
      const r = reports.find((x) => x.id === id), i = est.itens[id] || {}, cu = custoDe(r), vm = vendasMes(r);
      if (!cu) return { r, bloqueado: true };
      const k = decide(r);
      const qtd = Math.max(i.qtd || k.qtd || 10, i.moq || 0);
      const freteLote = i.freteLote || 0, freteUn = qtd ? freteLote / qtd : 0;
      const canal = i.canal && CANAIS.includes(i.canal) ? i.canal : (k.melhor ? k.melhor.id : "ml_classico");
      const cen = {}; ["c", "b", "o"].forEach((s) => { const x = calc(canal, r, cu.v, s, { freteUn }); cen[s] = x ? { un: x.margem, tot: x.margem * qtd, pct: x.margemPct } : null; });
      const porMes = vm ? vm * c.fatia / 100 : null;
      return { r, cu, qtd, freteLote, canal, invest: qtd * cu.v + freteLote, cen, meses: porMes ? qtd / porMes : null, moq: i.moq };
    });
    const ok = linhas.filter((x) => !x.bloqueado), total = ok.reduce((s, x) => s + x.invest, 0);
    const sobra = orcamento - total;
    const opts = ordenados(reports).map((r) => `<label style="display:block;margin:.2em 0"><input type="checkbox" data-cp="${esc(r.id)}"${esc_.includes(r.id) ? " checked" : ""}> ${esc((r.titulo || r.id).slice(0, 70))} <span class="mut">· nota ${notaDe(r).nota}${custoDe(r) ? " · custo " + brl(custoDe(r).v) : " · sem custo"}</span></label>`).join("");
    el.innerHTML = `<h2>Compra inteligente</h2>
<p class="mut">Divide o capital entre 2 ou 3 produtos em compra-teste, guarda uma reserva e mostra o resultado em 3 cenários. É simulação: os números dependem das cotações que você registrar.</p>
<div class="card"><div style="display:flex;gap:12px;flex-wrap:wrap;align-items:end">
 <div><label class="mut" for="cpCap" style="display:block">Capital (R$)</label><input id="cpCap" inputmode="decimal" style="width:120px" value="${c.capital}"></div>
 <div><label class="mut" for="cpRes" style="display:block">Reserva de caixa (%)</label><input id="cpRes" inputmode="numeric" style="width:90px" value="${c.reserva}"></div>
 <div><label class="mut" for="cpFat" style="display:block">Sua fatia das vendas do líder (%)</label><input id="cpFat" inputmode="decimal" style="width:90px" value="${c.fatia}"></div>
 <div><span class="mut" style="display:block">Para comprar</span><b>${brl(orcamento)}</b></div>
</div></div>
<details class="card"${esc_.length ? "" : " open"}><summary><b>Escolher produtos (${esc_.length} escolhido(s), ideal 2 ou 3)</b></summary>${opts}</details>
${linhas.length ? linhas.map((x) => x.bloqueado ? `<div class="card"><b>${esc(x.r.titulo || x.r.id)}</b><br><span class="tag n">bloqueado</span> Falta o custo do fornecedor. <a href="#decisao" data-ir="${esc(x.r.id)}">Registrar cotação</a></div>` : `<div class="card">
 <b>${esc(x.r.titulo || x.r.id)}</b> <span class="mut">· custo ${brl(x.cu.v)} ${x.cu.t}</span>
 <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:end;margin:.5em 0">
  <div><label class="mut" style="display:block">Unidades</label><input data-q="${esc(x.r.id)}" inputmode="numeric" style="width:90px" value="${x.qtd}"></div>
  <div><label class="mut" style="display:block">Pedido mínimo</label><input data-m="${esc(x.r.id)}" inputmode="numeric" style="width:90px" value="${x.moq ?? ""}"></div>
  <div><label class="mut" style="display:block">Frete do lote (R$)</label><input data-f="${esc(x.r.id)}" inputmode="decimal" style="width:100px" value="${x.freteLote || ""}"></div>
  <div><label class="mut" style="display:block">Canal</label><select data-c="${esc(x.r.id)}">${CANAIS.map((id) => `<option value="${id}"${id === x.canal ? " selected" : ""}>${esc(mp(id).nome)}</option>`).join("")}</select></div>
  <div><span class="mut" style="display:block">Investimento</span><b>${brl(x.invest)}</b></div>
 </div>
 ${x.moq && x.qtd < x.moq ? '<p class="tag n">abaixo do pedido mínimo</p>' : ""}
 <div class="scroll"><table class="stack"><thead><tr><th>Cenário ${T.sim}</th><th class="n">Lucro/un.</th><th class="n">Margem</th><th class="n">Lucro se vender tudo</th></tr></thead><tbody>
 ${[["c", "Conservador"], ["b", "Base"], ["o", "Otimista"]].map(([s, nm]) => `<tr><td>${nm}</td><td class="n">${brl(x.cen[s] && x.cen[s].un)}</td><td class="n">${pct(x.cen[s] && x.cen[s].pct)}</td><td class="n">${brl(x.cen[s] && x.cen[s].tot)}</td></tr>`).join("")}
 </tbody></table></div>
 <p class="mut">Tempo para vender tudo ${T.est}: ${x.meses != null ? (x.meses < 1 ? "menos de 1 mês" : "~" + x.meses.toFixed(1).replace(".", ",") + " meses") + ` (se você vender ${c.fatia}% do que o líder vende)` : "sem vendas/mês do líder"}.</p>
</div>`).join("") : '<div class="card">Escolha produtos acima.</div>'}
<div class="card"><div class="kpis">
 <div class="kpi"><span>Total da compra ${T.sim}</span><b>${brl(total)}</b><span>${ok.length} produto(s)</span></div>
 <div class="kpi"><span>Reserva guardada</span><b>${brl(c.capital - orcamento)}</b><span>${c.reserva}% do capital</span></div>
 <div class="kpi"><span>${sobra >= 0 ? "Sobra para reabastecer" : "Passou do orçamento"}</span><b style="color:${sobra >= 0 ? "inherit" : "var(--r0)"}">${brl(Math.abs(sobra))}</b><span>${sobra >= 0 ? "fica em caixa até vender" : "tire um produto ou reduza unidades"}</span></div>
 <div class="kpi"><span>Lucro base se vender tudo ${T.sim}</span><b>${brl(ok.reduce((s, x) => s + (x.cen.b ? x.cen.b.tot : 0), 0))}</b><span>conservador ${brl(ok.reduce((s, x) => s + (x.cen.c ? x.cen.c.tot : 0), 0))}</span></div>
</div>
<p class="mut">Regra: comece pequeno, venda, e só reabasteça o que girou. ${ok.length > 3 ? "Mais de 3 produtos espalha demais o capital." : ""}</p></div>`;
    const re = () => { salva(); renderCompra(reports); };
    const lerCfg = (sel, k) => { const v = lerNum($(sel)); if (v != null && v >= 0) est.cfg[k] = v; };
    ["#cpCap", "#cpRes", "#cpFat"].forEach((s, j) => ($(s).onchange = () => { lerCfg(s, ["capital", "reserva", "fatia"][j]); est.cfg.reserva = Math.min(90, est.cfg.reserva ?? c.reserva); re(); }));
    el.querySelectorAll("[data-cp]").forEach((b) => (b.onchange = () => { const id = b.dataset.cp; est.cfg.escolhidos = b.checked ? [...esc_, id] : esc_.filter((x) => x !== id); re(); }));
    el.querySelectorAll("[data-q]").forEach((b) => (b.onchange = () => { const v = lerNum(b); item(b.dataset.q).qtd = v && v > 0 ? Math.round(v) : null; re(); }));
    el.querySelectorAll("[data-m]").forEach((b) => (b.onchange = () => { const v = lerNum(b); item(b.dataset.m).moq = v && v > 0 ? Math.round(v) : null; re(); }));
    el.querySelectorAll("[data-f]").forEach((b) => (b.onchange = () => { const v = lerNum(b); item(b.dataset.f).freteLote = v && v > 0 ? v : null; re(); }));
    el.querySelectorAll("[data-c]").forEach((b) => (b.onchange = () => { item(b.dataset.c).canal = b.value; re(); }));
    el.querySelectorAll("[data-ir]").forEach((a) => (a.onclick = () => { $("#vDecisao").dataset.sel = a.dataset.ir; }));
  }

  /* =================== 3. Saturação e oportunidades =================== */
  function saturacao(r) {
    const an = toNum(r.anuncios), pp = r.ads ? toNum(r.ads.pctPatrocinado) : null, t = r.top10 || [];
    const motivos = []; let p = 0, medidos = 0;
    if (an != null) { medidos++; if (an > 2000) { p += 2; motivos.push(`${int(an)} anúncios`); } else if (an > 500) { p += 1; motivos.push(`${int(an)} anúncios`); } else motivos.push(`só ${int(an)} anúncios`); }
    if (pp != null) { medidos++; if (pp > 40) { p += 2; motivos.push(`${pp}% das vagas patrocinadas`); } else if (pp > 20) { p += 1; motivos.push(`${pp}% patrocinadas`); } else motivos.push(`${pp}% patrocinadas`); }
    if (t.length) {
      medidos++;
      const of = t.filter((x) => x.oficial).length, fu = t.filter((x) => x.full).length;
      if (of >= 3) { p++; motivos.push(`${of} lojas oficiais no top 10`); }
      if (fu >= 6) { p++; motivos.push(`${fu} no Full no top 10`); }
      const ps = t.map((x) => toNum(x.preco)).filter((x) => x > 0).sort((a, b) => a - b);
      if (ps.length >= 4) { const med = ps[Math.floor(ps.length / 2)]; if (ps[0] < med * 0.7) { p++; motivos.push(`guerra de preço (mais barato ${brl(ps[0])} x mediana ${brl(med)})`); } }
    }
    const nivel = !medidos ? "Indeterminado" : p <= 1 ? "Baixo" : p <= 3 ? "Moderado" : "Alto";
    return { nivel, cls: { Baixo: "c", Moderado: "e", Alto: "n", Indeterminado: "n" }[nivel], motivos, medidos };
  }
  function renderMercado(reports) {
    const el = $("#vMercado"); if (!el) return;
    const rows = reports.map((r) => {
      const s = saturacao(r), vm = vendasMes(r), d = doresDe(r), tend = r.tendencia;
      const opo = s.nivel !== "Alto" && s.nivel !== "Indeterminado" && vm != null && vm >= 300 && d.length;
      return { r, s, vm, d, tend, opo };
    }).sort((a, b) => (b.opo ? 1 : 0) - (a.opo ? 1 : 0) || { Baixo: 0, Moderado: 1, Indeterminado: 2, Alto: 3 }[a.s.nivel] - { Baixo: 0, Moderado: 1, Indeterminado: 2, Alto: 3 }[b.s.nivel]);
    const opos = rows.filter((x) => x.opo);
    el.innerHTML = `<h2>Saturação e oportunidades</h2>
<p class="mut">Saturação = quantos vendem, quanto pagam em anúncio, lojas oficiais e guerra de preço (dados observados nos relatórios). Oportunidade escondida = produto que vende bem, mercado não saturado e compradores reclamando de algo que você pode resolver.</p>
<div class="card"><h3 style="margin-top:0">Oportunidades escondidas ${T.est}</h3>
${opos.length ? opos.map((x) => `<p><a href="#p/${encodeURIComponent(x.r.id)}"><b>${esc(x.r.titulo || x.r.id)}</b></a> · ~${int(x.vm)} vendas/mês · risco de saturação ${x.s.nivel.toLowerCase()}<br>Reclamação mais comum ${T.obs}: <b>${esc(x.d[0].nome)}</b>${x.d[0].n ? ` (${x.d[0].n} avaliações)` : ""}. Se o seu fornecedor resolver isso, dá para se destacar.${x.d[0].ex && x.d[0].ex[0] ? `<br><span class="mut">“${esc(x.d[0].ex[0])}”</span>` : ""}</p>`).join("") : '<p class="mut">Nenhuma ainda. Precisa de produto com vendas (≥ 300/mês), saturação baixa ou moderada e reclamações lidas. O Minerador vai preenchendo isso.</p>'}
</div>
<div class="card scroll"><table class="stack"><thead><tr><th>Produto</th><th>Saturação ${T.est}</th><th>Por quê ${T.obs}</th><th class="n">Vendas/mês</th><th>Tendência</th><th>Principal reclamação</th></tr></thead><tbody>
${rows.map((x) => `<tr><td><a href="#p/${encodeURIComponent(x.r.id)}">${esc((x.r.titulo || x.r.id).slice(0, 60))}</a></td><td><span class="tag ${x.s.cls}">${x.s.nivel}</span></td><td class="mut">${x.s.medidos ? esc(x.s.motivos.join(", ")) : "concorrência ainda não medida"}</td><td class="n">${x.vm != null ? int(x.vm) : "—"}</td><td>${x.tend && x.tend.direcao ? esc(x.tend.direcao) + (x.tend.variacaoMes != null ? ` (${x.tend.variacaoMes > 0 ? "+" : ""}${x.tend.variacaoMes}%/mês)` : "") : "—"}</td><td>${x.d.length ? esc(x.d[0].nome) : '<span class="mut">não lidas</span>'}</td></tr>`).join("")}
</tbody></table></div>
<p class="mut">Regra da saturação: anúncios (&gt;500 = 1 ponto, &gt;2.000 = 2), vagas patrocinadas (&gt;20% = 1, &gt;40% = 2), 3+ lojas oficiais no top 10 (1), 6+ no Full (1), mais barato 30% abaixo da mediana (1). 0–1 baixo, 2–3 moderado, 4+ alto.</p>`;
  }

  /* =================== 4. Anúncios pagos =================== */
  function renderAds(reports) {
    const el = $("#vAds"); if (!el) return;
    const c = cfg(), canal = est.cfg.adsCanal && CANAIS.includes(est.cfg.adsCanal) ? est.cfg.adsCanal : "ml_classico";
    const rows = ordenados(reports).map((r) => {
      const cu = custoDe(r), x = cu ? calc(canal, r, cu.v, "b", { ads: 0 }) : null;
      if (!x) return { r, cu };
      const antes = x.margem, lucroMin = (c.lucroMin / 100) * x.preco, cpa = antes - lucroMin;
      return { r, cu, preco: x.preco, antes, cpaMax: antes, cpaAlvo: cpa, roasEq: antes > 0 ? x.preco / antes : null, roasAlvo: cpa > 0 ? x.preco / cpa : null, acos: antes > 0 ? antes / x.preco : null, pp: r.ads ? toNum(r.ads.pctPatrocinado) : null };
    });
    const com = rows.filter((x) => x.preco), sem = rows.filter((x) => !x.preco);
    el.innerHTML = `<h2>Anúncios pagos</h2>
<p class="mut">Quanto você pode gastar em anúncio por venda sem ter prejuízo. Precisa do custo do fornecedor; a conta é simulada com as taxas de referência do canal, sem anúncio.</p>
<div class="card"><div style="display:flex;gap:12px;flex-wrap:wrap;align-items:end">
 <div><label class="mut" for="adCanal" style="display:block">Canal</label><select id="adCanal">${CANAIS.map((id) => `<option value="${id}"${id === canal ? " selected" : ""}>${esc(mp(id).nome)}</option>`).join("")}</select></div>
 <div><label class="mut" for="adLucro" style="display:block">Lucro mínimo que você quer (% do preço)</label><input id="adLucro" inputmode="decimal" style="width:90px" value="${c.lucroMin}"></div>
</div>
<p class="mut" style="margin-bottom:0"><b>Custo máximo por venda</b>: o que dá para gastar em anúncio por unidade vendida e empatar. <b>ROAS de equilíbrio</b>: quanto cada R$ 1 de anúncio precisa trazer em vendas para não perder dinheiro. <b>ACOS máximo</b>: gasto em anúncio ÷ vendas, no limite.</p></div>
${com.length ? `<div class="card scroll"><table class="stack"><thead><tr><th>Produto</th><th class="n">Preço</th><th class="n">Lucro sem anúncio</th><th class="n">Custo máx./venda (empate)</th><th class="n">Custo máx./venda (com ${c.lucroMin}% de lucro)</th><th class="n">ROAS equilíbrio</th><th class="n">ROAS alvo</th><th class="n">ACOS máx.</th><th>Concorrentes ${T.obs}</th></tr></thead><tbody>
${com.map((x) => `<tr><td><a href="#p/${encodeURIComponent(x.r.id)}">${esc((x.r.titulo || x.r.id).slice(0, 55))}</a><br><span class="mut">custo ${brl(x.cu.v)}</span></td><td class="n">${brl(x.preco)}</td><td class="n">${brl(x.antes)}</td><td class="n">${x.cpaMax > 0 ? brl(x.cpaMax) : '<span class="tag n">sem margem</span>'}</td><td class="n">${x.cpaAlvo > 0 ? brl(x.cpaAlvo) : '<span class="tag n">não sobra</span>'}</td><td class="n">${x.roasEq ? x.roasEq.toFixed(1).replace(".", ",") : "—"}</td><td class="n">${x.roasAlvo ? x.roasAlvo.toFixed(1).replace(".", ",") : "—"}</td><td class="n">${pct(x.acos)}</td><td class="mut">${x.pp != null ? x.pp + "% das vagas da busca são patrocinadas" : "não medido"}</td></tr>`).join("")}
</tbody></table></div>` : ""}
${sem.length ? `<div class="card"><b>Sem custo do fornecedor (${sem.length})</b> ${T.ind}<br><span class="mut">Registre a cotação na <a href="#decisao">Central de decisão</a> para calcular: ${sem.slice(0, 8).map((x) => esc((x.r.titulo || x.r.id).slice(0, 40))).join(" · ")}${sem.length > 8 ? " …" : ""}</span></div>` : ""}
<p class="mut">Quanto os concorrentes gastam em anúncio não é público: o Radar só vê quantas vagas são patrocinadas. Referência de mercado: 5% a 15% do faturamento ${T.est}.</p>`;
    $("#adCanal").onchange = (e) => { est.cfg.adsCanal = e.target.value; salva(); renderAds(reports); };
    $("#adLucro").onchange = () => { const v = lerNum($("#adLucro")); if (v != null && v >= 0 && v < 90) est.cfg.lucroMin = v; salva(); renderAds(reports); };
  }

  /* =================== 5. Espião de concorrentes =================== */
  function grafico(obs) {
    const ps = obs.filter((o) => o.preco != null);
    if (ps.length < 2) return "";
    const W = 640, H = 140, P = 24, t0 = Date.parse(ps[0].quando), t1 = Date.parse(ps[ps.length - 1].quando) || t0 + 1;
    const vs = ps.map((o) => o.preco), mn = Math.min(...vs), mx = Math.max(...vs), dy = mx - mn || 1;
    const X = (o) => P + ((Date.parse(o.quando) - t0) / (t1 - t0 || 1)) * (W - 2 * P), Y = (v) => H - P - ((v - mn) / dy) * (H - 2 * P);
    return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;max-width:${W}px;height:auto" role="img" aria-label="Preço ao longo do tempo"><polyline fill="none" stroke="var(--r3,#c9a227)" stroke-width="2" points="${ps.map((o) => X(o).toFixed(1) + "," + Y(o.preco).toFixed(1)).join(" ")}"/>${ps.map((o) => `<circle cx="${X(o).toFixed(1)}" cy="${Y(o.preco).toFixed(1)}" r="3" fill="#1b2a4a"><title>${new Date(o.quando).toLocaleDateString("pt-BR")}: ${brl(o.preco)}</title></circle>`).join("")}<text x="${P}" y="14" font-size="11" fill="currentColor">${brl(mx)}</text><text x="${P}" y="${H - 6}" font-size="11" fill="currentColor">${brl(mn)}</text></svg>`;
  }
  const cacheObs = {};
  function renderEspiao(reports) {
    const el = $("#vEspiao"); if (!el) return;
    if (!reports.length) { el.innerHTML = '<div class="card">Nenhum produto analisado ainda.</div>'; return; }
    const sel = el.dataset.sel && reports.some((r) => r.id === el.dataset.sel) ? el.dataset.sel : ordenados(reports)[0].id;
    el.dataset.sel = sel;
    const r = reports.find((x) => x.id === sel);
    const mon = (window.RADAR && RADAR.dados ? RADAR.dados().mon : []) || [];
    const chave = (u) => { const m = String(u || "").match(/MLBU?-?\d+/i); return m ? m[0].replace("-", "").toUpperCase() : null; };
    const noMon = (u) => { const k = chave(u); return k ? mon.find((m) => chave(m.u) === k) : null; };
    const t = r.top10 || [], vh = r.versoesHistorico || [];
    el.innerHTML = `<h2>Espião de concorrentes</h2>
<p class="mut">Linha do tempo de preço, vendas e avaliações do produto e dos concorrentes. Só aparece o que o Radar já leu: a linha começa na primeira leitura, nada antes disso é inventado.</p>
<div class="card"><label class="mut" for="epSel">Produto</label><br>${seletor("epSel", reports, sel)}</div>
<div class="card"><h3 style="margin-top:0">Linha do tempo do anúncio ${T.obs}</h3><div id="epObs" class="mut">Carregando leituras…</div></div>
${vh.length ? `<div class="card scroll"><h3 style="margin-top:0">Reavaliações do Minerador ${T.est}</h3><table class="stack"><thead><tr><th>Quando</th><th class="n">Vendidos (histórico)</th><th>Método</th></tr></thead><tbody>${vh.map((v) => `<tr><td>${new Date(v.quando).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Campo_Grande" })}</td><td class="n">${int(v.historico && toNum(v.historico.vendidos))}</td><td class="mut">${esc((v.historico && v.historico.metodo) || "avaliações públicas")}</td></tr>`).join("")}</tbody></table></div>` : ""}
<div class="card scroll"><h3 style="margin-top:0">Concorrentes do top 10 ${t.length ? T.obs : T.ind}</h3>
${t.length ? `<table class="stack"><thead><tr><th>Anúncio</th><th>Vendedor</th><th class="n">Preço na análise</th><th class="n">Preço hoje (monitor)</th><th>Vendidos</th><th>Patrocinado</th></tr></thead><tbody>${t.map((x) => { const m = noMon(x.url); const dif = m && m.p != null && toNum(x.preco) ? m.p - toNum(x.preco) : null; return `<tr><td><a href="${esc(window.RADAR && RADAR.safeUrl ? RADAR.safeUrl(x.url) : "#")}" target="_blank" rel="noopener">${esc((x.titulo || "").slice(0, 60))}</a></td><td>${esc(x.vendedor || "não exibido")}${x.oficial ? ' <span class="tag c">loja oficial</span>' : ""}</td><td class="n">${brl(toNum(x.preco))}</td><td class="n">${m ? brl(m.p) + (dif ? ` <span class="mut">(${dif > 0 ? "+" : ""}${brl(dif)})</span>` : "") : '<span class="mut">fora do monitor</span>'}</td><td>${esc(x.vendidos ?? "—")}</td><td>${x.ads ? '<span class="tag e">sim</span>' : "não"}</td></tr>`; }).join("")}</tbody></table>
<p class="mut">“Preço hoje” só aparece para concorrentes que estão no monitor diário (19h23). Data da análise: ${esc(r.data || "—")}.</p>` : '<p class="mut">Este relatório não tem top 10. Envie o link pela extensão ou use “Medir concorrência” no Minerador.</p>'}
</div>`;
    $("#epSel").onchange = (e) => { el.dataset.sel = e.target.value; renderEspiao(reports); };
    const box = $("#epObs");
    if (!r.url) { box.innerHTML = "Relatório sem link do anúncio."; return; }
    const mostra = (v) => {
      const obs = (v && v.observacoes) || [];
      if (!obs.length) { box.innerHTML = `Nenhuma leitura guardada ainda ${T.ind}. As leituras entram pelo monitor diário, pela extensão e pela prévia.`; return; }
      let ant = null;
      box.classList.remove("mut");
      box.innerHTML = `${grafico(obs)}<div class="scroll"><table class="stack"><thead><tr><th>Quando</th><th class="n">Preço</th><th>Promoção</th><th>Vendidos</th><th class="n">Avaliações</th><th class="n">Novas avaliações</th><th>Fonte</th></tr></thead><tbody>${obs.slice(-60).map((o) => { const a = toNum(o.avaliacoes), d = ant != null && a != null ? a - ant : null; if (a != null) ant = a; return `<tr><td>${new Date(o.quando).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Campo_Grande" })}</td><td class="n">${brl(o.preco)}</td><td>${o.precoOriginal ? `de <s>${brl(toNum(o.precoOriginal))}</s>` : "—"}</td><td>${esc(o.vendidos ?? "—")}</td><td class="n">${int(a)}</td><td class="n">${d != null ? (d > 0 ? "+" : "") + int(d) : "—"}</td><td class="mut">${esc(o.fonte || "")}</td></tr>`; }).join("")}</tbody></table></div><p class="mut">Desde ${new Date(obs[0].quando).toLocaleDateString("pt-BR")} · ${obs.length} leitura(s). Novas avaliações entre leituras indicam ritmo de venda.</p>`;
    };
    if (cacheObs[r.url]) return mostra(cacheObs[r.url]);
    fetch("/api/extensao/produto?url=" + encodeURIComponent(r.url), { cache: "no-store" })
      .then((x) => (x.ok ? x.json() : Promise.reject(x.status)))
      .then((v) => { cacheObs[r.url] = v; if (el.dataset.sel === sel) mostra(v); })
      .catch(() => { if (el.dataset.sel === sel) box.textContent = "Não consegui ler o histórico agora. Tente de novo mais tarde."; });
  }

  /* ---------- entrada ---------- */
  const VIEWS = { decisao: renderDecisao, compra: renderCompra, mercado: renderMercado, ads: renderAds, espiao: renderEspiao };
  window.RadarComercial = {
    async render(v, reports) {
      const f = VIEWS[v]; if (!f) return;
      await carrega();
      try { f(reports || []); } catch (e) { const el = document.querySelector('[data-view="' + v + '"] > div'); if (el) el.innerHTML = '<div class="card">Erro ao montar esta tela: ' + esc(e.message) + "</div>"; console.error(e); }
    },
    _decide: decide, _saturacao: saturacao,
  };
})();
