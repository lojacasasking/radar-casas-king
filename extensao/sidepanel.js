/* RADAR CASAS KING — painel lateral. Mostra o anúncio da aba ativa, o que o Radar já sabe dele e as ações. */
(function () {
  const $ = (s) => document.querySelector(s);
  const API = self.RCK_API, AN = self.RCK_AN, AD = self.RCK_ADAPT;
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const brl = (v) => (typeof v === "number" && isFinite(v) ? v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }) : "—");
  const pct = (v) => (typeof v === "number" && isFinite(v) ? (v * 100).toFixed(1).replace(".", ",") + "%" : "—");
  const TAG = { real: ["REAL CONFIRMADO", "t-real"], obs: ["OBSERVADO", "t-obs"], est: ["ESTIMADO", "t-est"], sim: ["SIMULADO", "t-sim"], ind: ["INDISPONÍVEL", "t-ind"] };
  const tag = (k, title) => `<span class="tag ${TAG[k][1]}"${title ? ` title="${esc(title)}"` : ""}>${TAG[k][0]}</span>`;

  let tabId = null, info = null, radar = null, radarErro = null, carregandoRadar = false, chaveAtual = null;
  let aba = "resumo", periodo = "30d", pIni = "", pFim = "", grafico = "ambos";
  let lucroEnt = null, envio = null, busca = null, coleta = null;

  /* ---------- modo simples / avançado (o mesmo dado, mais ou menos detalhe) ---------- */
  chrome.storage.local.get("modo").then((o) => setModo(o.modo === "avancado"));
  function setModo(av) { document.body.classList.toggle("avancado", av); $("#mSimples").setAttribute("aria-pressed", !av); $("#mAvancado").setAttribute("aria-pressed", av); chrome.storage.local.set({ modo: av ? "avancado" : "simples" }); }
  $("#mSimples").onclick = () => setModo(false); $("#mAvancado").onclick = () => setModo(true);

  /* ---------- aba ativa do navegador ---------- */
  async function abaAtiva() {
    const forcado = +new URLSearchParams(location.search).get("tab"); // usado nos testes automáticos
    const [t] = forcado ? [{ id: forcado }] : await chrome.tabs.query({ active: true, currentWindow: true });
    tabId = t ? t.id : null;
    let i = null;
    if (tabId != null) {
      try { i = await chrome.tabs.sendMessage(tabId, { tipo: "ler" }); } catch (e) { /* aba fora do Mercado Livre */ }
      if (!i) { const o = await chrome.storage.session.get("aba:" + tabId); i = o["aba:" + tabId] || null; }
    }
    aplica(i);
  }
  function aplica(i) {
    const nova = i && i.tipo === "produto" && i.ids ? i.ids.chave : null;
    info = i;
    if (nova !== chaveAtual) { chaveAtual = nova; radar = null; radarErro = null; envio = null; lucroEnt = null; coleta = null; if (nova) chrome.storage.session.get("coleta:" + nova).then((o) => { coleta = o["coleta:" + nova] || null; desenha(); }); if (aba === "resultados" || !nova) aba = "resumo"; if (nova) carregaRadar(); }
    if (i && i.tipo === "busca") { aba = "resultados"; } else if (aba === "resultados") aba = "resumo";
    desenha();
  }
  async function carregaRadar() {
    if (!info || !info.produto) return;
    carregandoRadar = true; desenha();
    const chave = chaveAtual;
    const r = await API.produto(info.produto.url);
    if (chave !== chaveAtual) return; // usuário já mudou de anúncio
    carregandoRadar = false;
    if (r.ok) { radar = r.dados; radarErro = null; } else { radar = null; radarErro = r; }
    desenha();
    if (r.ok) autoAnalise(chave);
  }
  // abriu o painel num anúncio sem análise completa recente: começa sozinha (uma vez por anúncio)
  const autoFeitos = new Set();
  async function autoAnalise(chave) {
    if (autoFeitos.has(chave) || (coleta && coleta.estado === "rodando")) return;
    const rel = radar && radar.relatorio, ar = rel && rel.analiseRapida;
    const fresca = ar && (ar.versao || 0) >= 3 && Date.now() - Date.parse(ar.quando) < 24 * 3600e3;
    if (fresca) return;
    const o = await chrome.storage.local.get("autoAnalise"); if (o.autoAnalise === false) return;
    autoFeitos.add(chave);
    enviar();
  }
  chrome.tabs.onActivated.addListener(() => { if (!new URLSearchParams(location.search).get("tab")) abaAtiva(); });
  chrome.tabs.onUpdated.addListener((id, ch) => { if (id === tabId && ch.url) setTimeout(abaAtiva, 900); });
  chrome.storage.onChanged.addListener((ch, area) => {
    if (area !== "session") return;
    if (tabId != null && ch["aba:" + tabId]) aplica(ch["aba:" + tabId].newValue);
    if (chaveAtual && ch["coleta:" + chaveAtual]) { const antes = coleta && coleta.estado; coleta = ch["coleta:" + chaveAtual].newValue; if (coleta && coleta.estado === "pronto" && antes !== "pronto") { envio = null; carregaRadar(); } else desenha(); }
  });
  setInterval(() => { if (coleta && coleta.estado === "rodando") { const el = document.getElementById("cTempo"); if (el) el.textContent = Math.round((Date.now() - coleta.inicio) / 1000) + " s"; } }, 1000);

  /* ---------- desenho ---------- */
  const ABAS_PRODUTO = [["resumo", "Resumo"], ["vendas", "Vendas"], ["precos", "Preços"], ["lucro", "Lucro"], ["acoes", "Ações"]];
  function desenha() {
    const nav = $("#abas"), main = $("#conteudo"), barra = $("#barra");
    if (!info || (info.tipo !== "produto" && info.tipo !== "busca")) {
      nav.hidden = true; barra.hidden = true;
      main.innerHTML = `<div class="card"><h2>Abra um anúncio ou uma busca do Mercado Livre</h2><p class="mut">O painel acompanha a aba ativa. Quando você abrir um anúncio, aparecem preço, histórico observado, vendas disponíveis, lucro e o envio ao Radar.</p><p class="mut peq">Hoje a extensão lê o Mercado Livre. Shopee, Amazon, Magalu e TikTok Shop entram nas próximas etapas.</p></div>${sessaoHtml()}`;
      ligaSessao(); return;
    }
    if (info.tipo === "busca") {
      nav.hidden = true; barra.hidden = true; main.innerHTML = buscaHtml(); ligaBusca(); return;
    }
    nav.hidden = false; barra.hidden = false;
    nav.innerHTML = ABAS_PRODUTO.map(([k, t]) => `<button role="tab" aria-selected="${aba === k}" data-aba="${k}">${t}</button>`).join("");
    nav.querySelectorAll("[data-aba]").forEach((b) => (b.onclick = () => { aba = b.dataset.aba; desenha(); }));
    main.innerHTML = { resumo: resumoHtml, vendas: vendasHtml, precos: precosHtml, lucro: lucroHtml, acoes: acoesHtml }[aba]();
    ligaColeta();
    ({ resumo: ligaSessao, vendas: ligaPeriodo, precos: ligaPeriodo, lucro: ligaLucro, acoes: ligaAcoes }[aba] || (() => {}))();
    $("#bAbrir").textContent = radar && radar.relatorio ? "Abrir ficha no Radar" : "Abrir no Radar";
  }

  function produtoTopo() {
    const p = info.produto;
    return `<div class="card prod">${p.imagem ? `<img src="${esc(p.imagem)}" alt="">` : ""}<div><h2>${esc(p.titulo || "Anúncio sem título lido")}</h2>
<div class="row"><span class="big">${brl(p.preco)}</span>${tag("obs", "Lido agora na página aberta")}</div>
<div class="mut peq">Mercado Livre · ${esc(info.ids.anuncio || info.ids.up || info.ids.produto || "")}${p.vendedor ? " · " + esc(p.vendedor) : ""}</div></div></div>`;
  }
  function coletaHtml() {
    if (!coleta) return "";
    if (coleta.estado === "rodando") return `<div class="card aviso" role="status"><b>Análise completa em andamento</b> · <span id="cTempo">${Math.round((Date.now() - coleta.inicio) / 1000)} s</span>
<div style="height:8px;background:#e3ddd0;border-radius:4px;margin:8px 0 4px"><div style="height:8px;width:${Math.round((coleta.etapa / coleta.total) * 100)}%;background:#c9a227;border-radius:4px;transition:width .4s"></div></div>
<div class="peq">Etapa ${coleta.etapa} de ${coleta.total}: ${esc(coleta.texto)}. Costuma levar de 1 a 3 minutos.</div></div>`;
    if (coleta.estado === "pronto") return `<div class="card okc" role="status"><b>${esc(coleta.texto[0].toUpperCase() + coleta.texto.slice(1))}.</b>${coleta.nota != null ? ` Nota ${coleta.nota} (confiança ${coleta.confianca}%).` : ""} <a href="#" id="cAbrir">Abrir ficha completa</a></div>`;
    return `<div class="card erro" role="alert"><b>A análise não terminou:</b> ${esc(coleta.texto)}. <button class="sec" id="cDeNovo">Tentar de novo</button></div>`;
  }
  function ligaColeta() {
    const a = $("#cAbrir"); if (a) a.onclick = (ev) => { ev.preventDefault(); API.abrir(coleta.link); };
    const d = $("#cDeNovo"); if (d) d.onclick = reanalisar;
  }
  async function reanalisar() {
    if (coleta && coleta.estado === "rodando") return;
    coleta = { estado: "rodando", etapa: 0, total: 4, texto: "começando", inicio: Date.now() }; desenha();
    const r = await chrome.runtime.sendMessage({ tipo: "reanalisar", url: info.produto.url, tabId });
    if (!r.ok) { coleta = { estado: "erro", texto: r.erro, inicio: Date.now() }; desenha(); }
  }
  function estadoRadarHtml() {
    if (carregandoRadar) return `<div class="card"><p class="mut">Consultando o Radar…</p></div>`;
    if (radarErro) return `<div class="card erro"><b>Não consegui consultar o Radar.</b><p>${esc(radarErro.erro)}</p>${radarErro.status === 401 ? `<button id="sEntrar">Entrar no Radar</button>` : `<button class="sec" id="sTentar">Tentar de novo</button>`}</div>`;
    if (!radar) return "";
    const r = radar.relatorio, pd = radar.pedido;
    if (r) {
      const n = typeof r.nota === "number" ? r.nota : null;
      const faixa = n == null ? "" : n >= 75 ? "grande potencial" : n >= 60 ? "para analisar" : n >= 40 ? "razoável" : "ruim";
      return `<div class="card okc"><h3>Análise do Radar (${esc(r.data || "")})</h3>
${n != null ? `<p><span class="big">${n}</span>/100 · ${esc(faixa)}${r.notaConfianca != null ? ` · confiança ${r.notaConfianca}%` : ""} ${tag("est", "Nota calculada pelo Radar a partir dos dados do relatório")}</p>` : ""}
${r.veredito ? `<p>${esc(r.veredito)}</p>` : ""}
${Array.isArray(r.riscos) && r.riscos.length ? `<details><summary>Principais riscos (${r.riscos.length})</summary><ul>${r.riscos.map((x) => `<li>${esc(typeof x === "string" ? x : x.t || x.texto || JSON.stringify(x))}</li>`).join("")}</ul></details>` : ""}
${typeof r.custoMax === "number" ? `<p><b>Pagar no máximo ao fornecedor:</b> ${brl(r.custoMax)} ${tag("est")}</p>` : ""}
<p class="mut peq">Nota alta com poucos dados não justifica comprar estoque sozinha: confira a confiança na ficha.</p></div>`;
    }
    if (pd) return `<div class="card aviso"><b>Análise recebida — processamento em andamento.</b><p class="mut peq">Pedido nº ${esc(pd.id)} desde ${esc(AN.dataHoraBR(Date.parse(pd.criado)))} (${esc(pd.status)}). A fila é processada de hora em hora.</p></div>`;
    return `<div class="card aviso"><b>Este anúncio ainda não foi analisado no Radar.</b><p class="mut peq">Clique em <b>Analisar no Radar Casas King</b>: a análise completa sai em 1 a 3 minutos, feita aqui no seu Chrome.</p></div>`;
  }
  function resumoHtml() {
    const p = info.produto;
    const prox = radar && radar.relatorio ? "Abrir a ficha completa e conferir a margem com a cotação do fornecedor." : radar && radar.pedido ? "Aguardar a análise (fila de hora em hora)." : "Enviar ao Radar para a análise completa.";
    return `${produtoTopo()}${coletaHtml()}${envioHtml()}${estadoRadarHtml()}
<div class="card"><h3>O que a página mostra</h3><dl class="kv">
<dt>Condição</dt><dd>${esc(p.condicao || "—")}</dd>
<dt>Vendidos</dt><dd>${esc(p.vendidos || "não exibido")} ${p.vendidos ? tag("obs", "Faixa arredondada e acumulada desde a criação do anúncio") : tag("ind")}</dd>
<dt>Avaliações</dt><dd>${p.avaliacoes != null ? p.avaliacoes.toLocaleString("pt-BR") + (p.nota ? ` · nota ${String(p.nota).replace(".", ",")}` : "") : "—"}</dd>
<dt>Preço riscado</dt><dd>${p.precoOriginal ? brl(p.precoOriginal) + ' <span class="mut peq">(referência do vendedor; não prova preço praticado)</span>' : "—"}</dd>
<dt>Categoria</dt><dd>${esc((p.categoria || []).join(" › ") || "—")}</dd></dl>
<p class="adv mut peq">Fonte: página pública do anúncio, lida em ${esc(AN.dataHoraBR(Date.parse(p.lidoEm)))} (horário de Campo Grande).</p></div>
<div class="card"><h3>Próxima ação</h3><p>${esc(prox)}</p></div>${sessaoHtml(true)}`;
  }
  function envioHtml() {
    if (!envio) return "";
    if (envio.ok) {
      const d = envio.dados;
      return `<div class="card okc" role="status"><b>${esc(d.mensagem)}</b>${d.estado === "pronto" ? ` <a href="#" id="eAbrir">Abrir resultado</a>` : ""}<p class="mut peq">Observação de preço: ${esc(d.observacao)}.</p></div>`;
    }
    return `<div class="card erro" role="alert"><b>Não enviado.</b> ${esc(envio.erro)} ${envio.status === 401 ? `<button id="sEntrar2">Entrar no Radar</button>` : ""}</div>`;
  }

  /* ---------- seletor de período (o mesmo em Vendas e Preços) ---------- */
  function periodoHtml() {
    return `<div class="periodos" role="group" aria-label="Período">${AN.PERIODOS.map(([k, t]) => `<button data-p="${k}" aria-pressed="${periodo === k}">${t}</button>`).join("")}</div>
${periodo === "pers" ? `<div class="grid2" style="margin-bottom:8px"><div><label for="pIni">Data inicial</label><input type="date" id="pIni" value="${esc(pIni)}"></div><div><label for="pFim">Data final</label><input type="date" id="pFim" value="${esc(pFim)}"></div></div>` : ""}`;
  }
  function ligaPeriodo() {
    document.querySelectorAll("[data-p]").forEach((b) => (b.onclick = () => { periodo = b.dataset.p; desenha(); }));
    const i = $("#pIni"), f = $("#pFim");
    if (i) i.onchange = () => { pIni = i.value; desenha(); };
    if (f) f.onchange = () => { pFim = f.value; desenha(); };
    document.querySelectorAll("[data-g]").forEach((b) => (b.onclick = () => { grafico = b.dataset.g; desenha(); }));
    const vb = $("#vBuscar"); if (vb) vb.onclick = enviar;
    document.querySelectorAll("[data-mv]").forEach((b) => (b.onclick = () => { metricaV = b.dataset.mv; desenha(); }));
    ligaSessao();
  }
  const obsTodas = () => (radar && radar.observacoes) || [];
  function cobertura(iv, obs) {
    const desde = radar && radar.historicoDesde ? Date.parse(radar.historicoDesde) : null;
    const dias = new Set(obs.map((o) => AN.dataBR(Date.parse(o.quando)))).size;
    let t = `${obs.length} observação(ões) em ${dias} dia(s) neste período.`;
    if (!desde) t += " Ainda não há histórico salvo para este anúncio.";
    else if (!isFinite(iv.de) || iv.de < desde) t += ` Histórico disponível somente a partir de ${AN.dataBR(desde)}.`;
    if (iv.parcial) t += " O dia de hoje é parcial.";
    return t;
  }

  let metricaV = "un";
  function vendasHtml() {
    const p = info.produto, iv = AN.intervalo(periodo, Date.now(), pIni, pFim);
    const r = radar && radar.relatorio, vd = r && r.vendasDiarias;
    let diaHtml;
    if (vd) {
      const sd = AN.serieDiaria(vd, iv), ivA = AN.anterior(iv);
      const ini = Date.parse(vd.inicio + "T00:00:00-04:00");
      const sa = ivA && ivA.de >= ini ? AN.serieDiaria(vd, ivA) : null;
      const preco = (r && r.preco) || p.preco;
      if (!sd.dias.length) diaHtml = `<p><b>Sem vendas por dia neste período.</b> ${tag("ind")}</p><p class="mut peq">Os dados por dia cobrem de ${AN.dataBR(ini)} até hoje.</p>`;
      else {
        const media = sd.unidades / sd.cobertos;
        const varia = sa && sa.unidades ? (sd.unidades - sa.unidades) / sa.unidades : null;
        diaHtml = `<div class="row" style="gap:16px"><div><div class="mut peq">Unidades</div><span class="big">~${sd.unidades.toLocaleString("pt-BR")}</span></div><div><div class="mut peq">Média por dia</div><span class="big">~${media.toFixed(1).replace(".", ",")}</span></div><div><div class="mut peq">Faturamento</div><span class="big" style="font-size:17px">~${brl(sd.unidades * preco)}</span></div></div>
<p class="peq">${tag("est")} ${varia != null ? `Contra o período anterior: <b class="${varia >= 0 ? "down" : "up"}">${varia >= 0 ? "+" : ""}${pct(varia)}</b> (${sa.unidades.toLocaleString("pt-BR")} un.) · ` : "Sem período anterior comparável · "}${varia == null ? "" : varia > 0.1 ? "tendência de alta" : varia < -0.1 ? "tendência de queda" : "estável"}</p>
<div class="row" role="group" aria-label="Métrica" style="margin:6px 0">${[["un", "Unidades"], ["rs", "Receita"]].map(([k, t]) => `<button class="sec" data-mv="${k}" aria-pressed="${metricaV === k}" style="padding:4px 8px;font-size:12px${metricaV === k ? ";border-color:#1b2a4a" : ""}">${t}</button>`).join("")}</div>
${barrasDia(sd.dias, preco)}
<p class="mut peq">Pedidos não são públicos ${tag("ind")} · ${sd.cobertos} dia(s) com dado${sd.foraDaCobertura ? `; antes de ${AN.dataBR(ini)} não há dado por dia (veja vendas por mês abaixo)` : ""}. Faturamento usa o preço de hoje e não é receita confirmada.</p>
<details class="adv"><summary class="peq">Como foi calculado</summary><p class="peq">${esc(vd.metodo)}</p></details>`;
      }
    } else {
      const obs = AN.noPeriodo(obsTodas(), iv), est = AN.estimativaVendas(obs);
      diaHtml = est && est.unidades != null ? `<p><span class="big">~${est.unidades.toLocaleString("pt-BR")}</span> unidades em ${est.dias.toFixed(0)} dia(s) ${tag("est")}</p><p class="mut peq">Novas avaliações × proporção vendidos÷avaliações.</p>`
        : coleta && coleta.estado === "rodando" ? `<p><b>Buscando as vendas por dia…</b> aparecem aqui em instantes.</p>`
        : `<p><b>Vendas por dia ainda não buscadas para este anúncio</b> ${tag("ind")}</p><button id="vBuscar">Buscar vendas por dia agora</button><p class="mut peq">Lê as avaliações por data e monta as vendas dos últimos meses (1 a 3 minutos).</p>`;
    }
    const h = r && r.historico && Array.isArray(r.historico.meses) ? r.historico : null;
    return `${produtoTopo()}${coletaHtml()}<div class="card"><h3>Vendas por período</h3>${periodoHtml()}${diaHtml}</div>
<div class="card"><h3>Indicadores acumulados</h3><dl class="kv"><dt>Vendidos</dt><dd>${esc(p.vendidos || "não exibido")} ${p.vendidos ? tag("obs", "Acumulado desde a criação; faixa arredondada") : tag("ind")}</dd>
<dt>Avaliações</dt><dd>${p.avaliacoes != null ? p.avaliacoes.toLocaleString("pt-BR") + " " + tag("obs") : "—"}</dd>
<dt>Faturamento total</dt><dd>${h && typeof h.faturamento === "number" ? brl(h.faturamento) + " " + tag("est", "Vendas estimadas × preço; não é receita confirmada") : "não disponível " + tag("ind")}</dd></dl></div>
${h ? `<div class="card"><h3>Vendas por mês</h3>${barrasMes(h.meses)}<p class="mut peq">${tag("est")} ${esc(h.metodo || "")}${h.desde ? " Desde " + esc(h.desde) + "." : ""} Mês com * é parcial.</p></div>` : ""}`;
  }
  function barrasDia(dias, preco) {
    const n = dias.length, grupo = n <= 35 ? "dia" : n <= 120 ? "semana" : "mes";
    const gr = [];
    for (const x of dias) {
      const k = grupo === "dia" ? x.d : grupo === "mes" ? x.d.slice(0, 7) : (() => { const t = Date.parse(x.d + "T12:00:00Z"); const w = new Date(t - ((new Date(t).getUTCDay() + 6) % 7) * 864e5); return w.toISOString().slice(0, 10); })();
      const ult = gr[gr.length - 1];
      if (ult && ult.k === k) { ult.v += x.v; ult.parcial = ult.parcial || x.parcial; ult.fim = x.d; } else gr.push({ k, v: x.v, parcial: x.parcial, ini: x.d, fim: x.d });
    }
    const val = (g) => (metricaV === "rs" ? g.v * preco : g.v);
    const max = Math.max(...gr.map(val), 1), W = 320, H = 120, bw = W / gr.length;
    const rot = (g) => (grupo === "dia" ? g.k.slice(8, 10) + "/" + g.k.slice(5, 7) : grupo === "semana" ? "sem. " + g.ini.slice(8, 10) + "/" + g.ini.slice(5, 7) : g.k.slice(5, 7) + "/" + g.k.slice(2, 4));
    const fmt = (v) => (metricaV === "rs" ? brl(v) : "~" + Math.round(v).toLocaleString("pt-BR") + " un.");
    const passo = Math.ceil(gr.length / 8);
    return `<svg viewBox="0 0 ${W} ${H + 18}" width="100%" role="img" aria-label="Vendas estimadas por ${grupo}">${gr.map((g, i) => { const h = (val(g) / max) * H; return `<g><title>${rot(g)}${g.ini !== g.fim ? " a " + g.fim.slice(8, 10) + "/" + g.fim.slice(5, 7) : ""}: ${fmt(val(g))} · ESTIMADO pelas avaliações${g.parcial ? " · parcial" : ""}</title><rect x="${i * bw + 1}" y="${H - h}" width="${Math.max(1, bw - 2)}" height="${Math.max(h, 0.5)}" fill="${g.parcial ? "#9fc7a9" : "#1f6f43"}"/>${i % passo === 0 ? `<text x="${i * bw + bw / 2}" y="${H + 13}" text-anchor="middle">${rot(g).replace("sem. ", "")}</text>` : ""}</g>`; }).join("")}</svg><p class="mut peq">Barras por ${grupo}; passe o mouse para ver o valor. Barra clara = dia de hoje (parcial).</p>`;
  }
  function barrasMes(meses) {
    const ms = meses.filter((m) => typeof m.v === "number"); if (!ms.length) return "";
    const max = Math.max(...ms.map((m) => m.v)) || 1, W = 300, H = 120, bw = W / ms.length;
    return `<svg viewBox="0 0 ${W} ${H + 18}" width="100%" role="img" aria-label="Vendas estimadas por mês">${ms.map((m, i) => { const h = (m.v / max) * H; return `<g><title>${esc(m.l || m.m)}: ~${m.v.toLocaleString("pt-BR")} unidades (estimado)${m.parcial ? " — parcial" : ""}</title><rect x="${i * bw + 2}" y="${H - h}" width="${bw - 4}" height="${h}" fill="${m.parcial ? "#9fc7a9" : "#1f6f43"}"/><text x="${i * bw + bw / 2}" y="${H + 13}" text-anchor="middle">${esc(String(m.l || m.m).slice(-2))}${m.parcial ? "*" : ""}</text></g>`; }).join("")}</svg>`;
  }

  function precosHtml() {
    const p = info.produto, iv = AN.intervalo(periodo, Date.now(), pIni, pFim);
    const obs = AN.noPeriodo(obsTodas(), iv), st = AN.estatPrecos(obs), alt = AN.alteracoes(obs);
    const ivA = AN.anterior(iv), stA = ivA ? AN.estatPrecos(AN.noPeriodo(obsTodas(), ivA)) : null;
    const comp = st && stA ? `<p class="peq">Preço médio contra o período anterior: ${brl(stA.media)} → ${brl(st.media)} (<span class="${st.media > stA.media ? "up" : "down"}">${pct((st.media - stA.media) / stA.media)}</span>)</p>` : `<p class="mut peq">Sem dados comparáveis no período anterior.</p>`;
    const nomeT = { reduzido: "PREÇO REDUZIDO", aumentado: "PREÇO AUMENTADO", estavel: "PREÇO ESTÁVEL" }, nomeP = { nova_promocao: "NOVA PROMOÇÃO OBSERVADA", promocao_encerrada: "PROMOÇÃO ENCERRADA" };
    return `${produtoTopo()}<div class="card"><h3>Histórico de preços</h3>${periodoHtml()}
${st ? `<dl class="kv"><dt>Atual (página)</dt><dd>${brl(p.preco)}</dd><dt>Menor</dt><dd>${brl(st.min)} <span class="mut peq">${AN.dataBR(Date.parse(st.quandoMin))}</span></dd><dt>Maior</dt><dd>${brl(st.max)} <span class="mut peq">${AN.dataBR(Date.parse(st.quandoMax))}</span></dd><dt>Média</dt><dd>${brl(st.media)}</dd><dt>Mediana</dt><dd>${brl(st.mediana)}</dd><dt class="adv">Volatilidade</dt><dd class="adv">${pct(st.volatilidade)}</dd></dl>${comp}
<div class="row" role="group" aria-label="Gráfico" style="margin:8px 0 4px">${[["ambos", "Preço e vendas"], ["preco", "Só preço"], ["ind", "Só indicador de vendas"]].map(([k, t]) => `<button class="sec" data-g="${k}" aria-pressed="${grafico === k}" style="padding:4px 8px;font-size:12px${grafico === k ? ";border-color:#1b2a4a" : ""}">${t}</button>`).join("")}</div>${grafLinha(obs)}`
      : `<p><b>Sem preços observados neste período.</b> ${tag("ind")}</p>`}
<p class="mut peq">${esc(cobertura(iv, obs))} Mudanças são detectadas entre duas leituras; o momento exato da alteração não é conhecido.</p></div>
<div class="card"><h3>Mudanças observadas (${alt.length})</h3>${alt.length ? `<div style="overflow-x:auto"><table><thead><tr><th>Entre as leituras</th><th class="n">De → para</th><th>Mudança</th><th class="adv">Fonte</th></tr></thead><tbody>${alt.slice().reverse().map((a) => `<tr><td>${AN.dataBR(Date.parse(a.entre))}–${AN.dataBR(Date.parse(a.em))}</td><td class="n">${brl(a.anterior)} → ${brl(a.novo)}</td><td><b class="${a.dif > 0 ? "up" : "down"}">${a.dif > 0 ? "+" : ""}${pct(a.pct)}</b> ${[nomeT[a.tipo], nomeP[a.promo]].filter((x) => x && x !== "PREÇO ESTÁVEL").join(" · ") || "PREÇO ESTÁVEL"}</td><td class="adv">${esc(a.fonte)} ${tag("obs")}</td></tr>`).join("")}</tbody></table></div>` : `<p class="mut">Nenhuma mudança de preço entre as leituras deste período.</p>`}
${p.precoOriginal ? `<p class="mut peq">O preço riscado (${brl(p.precoOriginal)}) é a referência mostrada pelo vendedor. Só conta como queda real se uma leitura anterior registrou esse preço.</p>` : ""}</div>`;
  }
  // linha azul = preço observado; linha verde = avaliações acumuladas (indicador comercial). Escalas separadas; sem pontos inventados.
  function grafLinha(obs) {
    const pts = obs.filter((o) => typeof o.preco === "number" || typeof o.avaliacoes === "number");
    if (pts.length < 2) return `<p class="mut peq">Gráfico aparece a partir de 2 leituras no período.</p>`;
    const W = 320, H = 150, L = 44, R = 44, T = 8, B = 22;
    const ts = pts.map((o) => Date.parse(o.quando)), t0 = Math.min(...ts), t1 = Math.max(...ts) || t0 + 1;
    const X = (t) => L + ((t - t0) / (t1 - t0 || 1)) * (W - L - R);
    const serie = (k) => pts.filter((o) => typeof o[k] === "number").map((o) => [Date.parse(o.quando), o[k], o]);
    const esc2 = (s) => { if (!s.length) return null; const v = s.map((x) => x[1]); let a = Math.min(...v), b = Math.max(...v); if (a === b) { a -= 1; b += 1; } return (y) => T + (1 - (y - a) / (b - a)) * (H - T - B); };
    const sp = serie("preco"), si = serie("avaliacoes"), Yp = esc2(sp), Yi = esc2(si);
    const linha = (s, Y, cor, nome, fmt) => !s.length || !Y ? "" : `<polyline fill="none" stroke="${cor}" stroke-width="2" points="${s.map(([t, v]) => X(t) + "," + Y(v)).join(" ")}"/>` + s.map(([t, v, o]) => `<circle cx="${X(t)}" cy="${Y(v)}" r="3.5" fill="${cor}"><title>${AN.dataHoraBR(t)} · ${nome}: ${fmt(v)} · ${o.fonte} · OBSERVADO</title></circle>`).join("");
    const vp = sp.map((x) => x[1]), vi = si.map((x) => x[1]);
    return `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Evolução de preço e indicador de vendas">
<line x1="${L}" y1="${H - B}" x2="${W - R}" y2="${H - B}" stroke="#e3ddd0"/>
${grafico !== "ind" && vp.length ? `<text x="2" y="${T + 8}" style="fill:#2457a6">${brl(Math.max(...vp)).replace("R$", "").trim()}</text><text x="2" y="${H - B}" style="fill:#2457a6">${brl(Math.min(...vp)).replace("R$", "").trim()}</text>` : ""}
${grafico !== "preco" && vi.length ? `<text x="${W - 2}" y="${T + 8}" text-anchor="end" style="fill:#1f6f43">${Math.max(...vi)}</text><text x="${W - 2}" y="${H - B}" text-anchor="end" style="fill:#1f6f43">${Math.min(...vi)}</text>` : ""}
<text x="${L}" y="${H - 6}">${AN.dataBR(t0)}</text><text x="${W - R}" y="${H - 6}" text-anchor="end">${AN.dataBR(t1)}</text>
${grafico !== "ind" ? linha(sp, Yp, "#2457a6", "preço", brl) : ""}${grafico !== "preco" ? linha(si, Yi, "#1f6f43", "avaliações acumuladas", (v) => v.toLocaleString("pt-BR")) : ""}</svg>
<p class="peq"><span style="color:#2457a6">● Preço observado</span> (escala à esquerda) · <span style="color:#1f6f43">● Avaliações acumuladas</span> (escala à direita, indicador de vendas). Um não prova causa do outro: anúncios pagos, frete, cupons e estoque também mexem nas vendas.</p>`;
  }

  /* ---------- lucro (mesmo motor de taxas do site) ---------- */
  function lucroHtml() {
    const p = info.produto;
    if (!lucroEnt) lucroEnt = { tipo: "ml_classico", preco: p.preco || 0, custo: radar && radar.relatorio && typeof radar.relatorio.custoMax === "number" ? null : null, frete: null, embalagem: 1, ads: 5, perdas: 2, tributos: 0, cupom: 0, alvo: 20 };
    const e = lucroEnt, mp = (self.MARKETPLACES || []).find((m) => m.id === e.tipo);
    const r = e.custo > 0 ? AN.calculaLucro(mp, e) : null;
    const t = mp && e.preco > 0 ? mp.taxa(e.preco, "b") : null;
    const campo = (id, rot, v, step, adv) => `<div${adv ? ' class="adv"' : ""}><label for="${id}">${rot}</label><input id="${id}" type="number" min="0" step="${step || 0.01}" value="${v ?? ""}"></div>`;
    return `${produtoTopo()}<div class="card"><h3>Vale a pena revender?</h3>
<div class="grid2">${campo("lCusto", "Custo unitário de compra (R$)", e.custo)}${campo("lPreco", "Preço de venda (R$)", e.preco)}
<div><label for="lTipo">Tipo de anúncio</label><select id="lTipo"><option value="ml_classico"${e.tipo === "ml_classico" ? " selected" : ""}>Clássico</option><option value="ml_premium"${e.tipo === "ml_premium" ? " selected" : ""}>Premium</option></select></div>
${campo("lAlvo", "Margem alvo (%)", e.alvo, 1)}${campo("lFrete", "Frete pago por você (R$, vazio = tabela)", e.frete, 0.01, true)}${campo("lEmb", "Embalagem (R$)", e.embalagem, 0.01, true)}${campo("lAds", "Publicidade (% do preço)", e.ads, 0.5, true)}${campo("lPerdas", "Perdas e devoluções (%)", e.perdas, 0.5, true)}${campo("lTrib", "Tributos (% do preço)", e.tributos, 0.5, true)}${campo("lCupom", "Cupom/desconto por venda (R$)", e.cupom, 0.01, true)}</div>
${t ? `<p class="mut peq">Taxa usada: ${String(t.pct).replace(".", ",")}% + ${brl(t.fixa)} por venda (${esc(t.nota || "")}). Fonte: ${esc(mp.fonte)}. Confirme no seu painel do ML.</p>` : ""}
<p class="mut peq">MEI no Simples: o DAS é fixo por mês, então tributo por venda fica 0 (ajuste se for diferente). Publicidade, embalagem e perdas estão no modo Avançado.</p></div>
${r ? `<div class="card ${r.margem >= 0 ? (r.margemPct >= e.alvo / 100 ? "okc" : "aviso") : "erro"}"><h3>Resultado ${tag("sim", "Simulação com os valores informados")}</h3><dl class="kv">
<dt>Margem de contribuição</dt><dd>${brl(r.margem)} (${pct(r.margemPct)})</dd><dt>Pagar no máximo</dt><dd>${brl(r.pagarMax)}</dd><dt>Preço mínimo viável</dt><dd>${r.precoMin ? brl(r.precoMin) : "—"}</dd><dt>Publicidade máxima</dt><dd>${brl(r.adsMax)} por venda</dd>
<dt class="adv">Comissão + taxa fixa</dt><dd class="adv">${brl(r.comissao + r.fixa)}</dd><dt class="adv">Frete</dt><dd class="adv">${brl(r.frete)}</dd><dt class="adv">Publicidade + perdas</dt><dd class="adv">${brl(r.ads + r.perdas)}</dd></dl>
${r.riscos.length ? `<ul>${r.riscos.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}
<p class="mut peq">Margem de contribuição não é lucro líquido: ainda paga DAS, internet e demais custos fixos.</p></div>` : `<div class="card"><p class="mut">Informe o custo de compra para calcular.</p></div>`}
<div class="card"><p class="peq">Comparar em todos os marketplaces, com cenários conservador, base e otimista: <a href="#" id="lSite">Lucro por marketplace no Radar</a>.</p></div>`;
  }
  function ligaLucro() {
    const map = { lCusto: "custo", lPreco: "preco", lAlvo: "alvo", lFrete: "frete", lEmb: "embalagem", lAds: "ads", lPerdas: "perdas", lTrib: "tributos", lCupom: "cupom" };
    Object.entries(map).forEach(([id, k]) => { const i = $("#" + id); if (i) i.onchange = () => { const v = parseFloat(String(i.value).replace(",", ".")); lucroEnt[k] = isNaN(v) ? null : v; desenha(); $("#" + id) && $("#" + id).focus(); }; });
    $("#lTipo").onchange = (ev) => { lucroEnt.tipo = ev.target.value; desenha(); };
    $("#lSite").onclick = (ev) => { ev.preventDefault(); API.abrir("/#lucro"); };
  }

  /* ---------- ações ---------- */
  function acoesHtml() {
    const tem = radar && radar.relatorio;
    return `${produtoTopo()}${coletaHtml()}${envioHtml()}<div class="card"><h3>Ações</h3><div class="row" style="flex-direction:column;align-items:stretch">
<button id="aEnviar">Enviar ao Radar Casas King</button>
<button class="sec" id="aRefazer">Refazer a análise completa agora</button>
${tem ? `<button class="sec" id="aFicha">Abrir ficha completa</button>` : ""}
<button class="sec" id="aLucro">Lucro por marketplace no Radar</button>
<button class="sec" id="aFunil">Funil de decisão no Radar</button>
<button class="sec" id="aCopiar">Copiar código do anúncio</button></div>
<p class="mut peq" id="aRes" role="status"></p></div>
<div class="card"><h3>Próximas etapas da extensão</h3><p class="mut peq">Favoritos, monitoramento e alertas, Black Friday e sazonalidade, comparação com concorrentes e outros marketplaces, busca de fornecedor e assistente. Só aparecem como botão quando funcionarem de verdade.</p></div>${sessaoHtml(true)}`;
  }
  function ligaAcoes() {
    $("#aEnviar").onclick = enviar;
    $("#aRefazer").onclick = reanalisar;
    const f = $("#aFicha"); if (f) f.onclick = () => API.abrir(radar.relatorio.link);
    $("#aLucro").onclick = () => API.abrir("/#lucro");
    $("#aFunil").onclick = () => API.abrir("/#funil");
    $("#aCopiar").onclick = async () => { const c = info.ids.anuncio || info.ids.up || info.ids.produto; try { await navigator.clipboard.writeText(c); $("#aRes").textContent = "Copiado: " + c; } catch (e) { $("#aRes").textContent = c; } };
    ligaSessao();
  }

  async function enviar() {
    const b = $("#bEnviar"); if (b.disabled) return;
    b.disabled = true; b.textContent = "Enviando…";
    let fresh = info; try { fresh = (await chrome.tabs.sendMessage(tabId, { tipo: "ler" })) || info; } catch (e) {}
    const r = await chrome.runtime.sendMessage({ tipo: "enviar", url: fresh.produto.url, obs: fresh.produto });
    envio = r; b.disabled = false; b.textContent = "Analisar no Radar Casas King";
    if (r.ok) await carregaRadar(); else desenha();
    const ea = $("#eAbrir"); if (ea) ea.onclick = (ev) => { ev.preventDefault(); API.abrir(r.dados.link); };
  }
  $("#bEnviar").onclick = enviar;
  $("#bAbrir").onclick = () => API.abrir(radar && radar.relatorio ? radar.relatorio.link : "/");

  /* ---------- resultados da busca ---------- */
  function buscaHtml() {
    if (!busca) return `<div class="card"><h2>Busca do Mercado Livre</h2><p>${info.resultados || 0} resultado(s) visíveis nesta página.</p><button id="bBuscar">Analisar resultados visíveis</button><p class="mut peq">Lê só o que já está na tela (até 60 anúncios), sem abrir outras páginas.</p></div>${sessaoHtml()}`;
    const it = busca.itens;
    const pat = it.filter((x) => x.patrocinado).length;
    return `<div class="card"><h2>Resultados visíveis (${it.length})</h2><p class="peq">${pat} patrocinado(s) ${tag("obs")} · preço mediano ${brl(mediana(it.map((x) => x.preco)))}</p>
<div class="row"><button id="bEnviarSel">Enviar selecionados ao Radar</button><button class="sec" id="bBuscar">Ler de novo</button></div><p id="bRes" class="peq" role="status"></p></div>
<div class="card" style="padding:6px"><table><thead><tr><th></th><th>Produto</th><th class="n">Preço</th><th class="adv">Vend.</th></tr></thead><tbody>${it.map((x, i) => `<tr><td>${x.chave ? `<input type="checkbox" data-i="${i}" aria-label="Selecionar ${esc(x.titulo)}" style="width:auto">` : ""}</td>
<td>${x.chave ? `<a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.titulo)}</a>` : esc(x.titulo)}<div class="mut peq">${esc(x.vendedor || "")}${x.nota ? " · " + String(x.nota).replace(".", ",") + "★" : ""}${x.patrocinado ? " · patrocinado" : ""}${!x.chave ? " · abra o anúncio para enviar (link de clique de anúncio)" : ""}</div></td>
<td class="n">${brl(x.preco)}${x.precoOriginal ? `<div class="mut peq"><s>${brl(x.precoOriginal)}</s></div>` : ""}</td><td class="adv">${esc(x.vendidos || "—")}</td></tr>`).join("")}</tbody></table></div>`;
  }
  const mediana = (v) => { const s = v.filter((x) => typeof x === "number").sort((a, b) => a - b); if (!s.length) return null; const n = s.length; return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2; };
  function ligaBusca() {
    const bb = $("#bBuscar");
    if (bb) bb.onclick = async () => { bb.disabled = true; try { busca = await chrome.tabs.sendMessage(tabId, { tipo: "busca", limite: 60 }); } catch (e) { busca = { itens: [] }; } desenha(); };
    const es = $("#bEnviarSel");
    if (es) es.onclick = async () => {
      const sel = [...document.querySelectorAll("[data-i]:checked")].map((c) => busca.itens[+c.dataset.i]).slice(0, 10);
      if (!sel.length) { $("#bRes").textContent = "Marque pelo menos um anúncio (até 10 por vez)."; return; }
      es.disabled = true; const res = [];
      for (const x of sel) { $("#bRes").textContent = `Enviando ${res.length + 1} de ${sel.length}…`; const r = await chrome.runtime.sendMessage({ tipo: "enviar", url: x.url, obs: { titulo: x.titulo, preco: x.preco, precoOriginal: x.precoOriginal, vendidos: x.vendidos, nota: x.nota, vendedor: x.vendedor, imagem: x.imagem } }); res.push(r); }
      const ok = res.filter((r) => r.ok).length;
      $("#bRes").textContent = `${ok} de ${sel.length} recebidos pelo Radar.` + (ok < sel.length ? " Erro: " + (res.find((r) => !r.ok) || {}).erro : "");
      es.disabled = false;
    };
    ligaSessao();
  }

  /* ---------- sessão ---------- */
  let sessao = null;
  function sessaoHtml(compacto) {
    if (!sessao) return "";
    if (sessao.ok) return compacto ? "" : `<div class="card okc"><b>Conectado ao Radar.</b></div>`;
    return `<div class="card erro"><b>Sem conexão com o Radar.</b> <span class="peq">${esc(sessao.erro)}</span> ${sessao.status === 401 ? `<button id="sEntrar3">Entrar no Radar</button>` : ""}</div>`;
  }
  function ligaSessao() {
    ["#sEntrar", "#sEntrar2", "#sEntrar3"].forEach((id) => { const b = $(id); if (b) b.onclick = () => API.abrir("/login"); });
    const t = $("#sTentar"); if (t) t.onclick = carregaRadar;
    const ea = $("#eAbrir"); if (ea) ea.onclick = (ev) => { ev.preventDefault(); API.abrir(envio.dados.link); };
  }
  async function checaSessao() { sessao = await API.sessao(); desenha(); }

  abaAtiva(); checaSessao();
  window.addEventListener("focus", () => { checaSessao(); if (chaveAtual && radarErro) carregaRadar(); });
})();
