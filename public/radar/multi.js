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
    const linhas = window.MARKETPLACES.filter((mp) => !(mp.nicho && !mp.taxa)).map((mp) => ({ mp, r: calcula(mp, ent, cen) }));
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

  /* ---------------- Central de integrações: marketplaces ---------------- */
  // Marketplaces e tarifas cadastrados pelo usuário (servidor: config "marketplaces_extra" = {lista:[...]})
  let extras = [], extrasCarregados = null;
  function taxaFixa(pctV, fixaV, obs) { return () => ({ pct: pctV, fixa: fixaV, nota: obs || "tarifa cadastrada por você" }); }
  function aplicaExtras() {
    const mps = window.MARKETPLACES;
    for (let i = mps.length - 1; i >= 0; i--) if (mps[i].extra_usuario) mps.splice(i, 1);
    for (const x of extras) {
      const ex = mps.find((m) => m.id === x.id);
      const taxa = x.pct != null ? taxaFixa(x.pct, x.fixa || 0, x.obs) : null;
      if (ex) { if (taxa) { ex.taxa = taxa; ex.tarifaUsuario = x; } continue; }
      mps.push({ id: x.id, nome: x.nome, grupo: x.nome, site: x.site || "", tipo: "Cadastrado por você", status: "manual", nicho: true, extra_usuario: true,
        dados: "Preços registrados por você.", integracao: "Sem integração automática.", taxa, tarifaUsuario: x, freteNota: "Frete não cadastrado; informe na tabela de lucro.",
        fonte: x.site || "", verificado: x.quando || null, prioridade: 30 });
      if (!window.MP_CONEXAO[x.id]) window.MP_CONEXAO[x.id] = window.MP_CONEXAO.olx;
    }
  }
  function carregaExtras() {
    if (!extrasCarregados) extrasCarregados = fetch("/api/estado?chave=marketplaces_extra").then((r) => (r.ok ? r.json() : {})).catch(() => ({}))
      .then((j) => { extras = Array.isArray(j.lista) ? j.lista : []; aplicaExtras(); });
    return extrasCarregados;
  }
  async function salvaExtras() {
    const r = await fetch("/api/estado", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chave: "marketplaces_extra", valor: { lista: extras } }) });
    if (!r.ok) throw new Error("não salvou (" + r.status + ")");
    aplicaExtras();
  }

  // estado real do ML vem do servidor; os demais vêm do cadastro (nunca "conectado" sem teste)
  let ml = null, mlErro = "";
  async function statusML(testar) {
    try {
      const r = await fetch("/api/integracoes" + (testar ? "?testar=1" : ""), { cache: "no-store" });
      if (!r.ok) throw new Error("servidor respondeu " + r.status);
      ml = (await r.json()).ml; mlErro = "";
    } catch (e) { ml = { estado: "erro", detalhe: "Não consegui consultar o servidor do Radar: " + e.message }; mlErro = e.message; }
  }
  function cartoes() {
    const vistos = new Set(), out = [];
    for (const m of window.MARKETPLACES) {
      if (vistos.has(m.grupo)) continue; vistos.add(m.grupo);
      const cx = window.MP_CONEXAO[m.id] || {};
      let estado = cx.modo === "oauth" ? (ml ? ml.estado : "aguardando") : cx.modo === "requisitos" ? "requisitos" : "sem_api";
      out.push({ m, cx, estado, nome: m.grupo === "Mercado Livre" ? "Mercado Livre" : m.nome });
    }
    return out;
  }
  const FILTROS = [
    ["todos", "Todos", () => true],
    ["conectados", "Conectados", (c) => c.estado === "conectado"],
    ["nao", "Não conectados", (c) => ["nao_conectado", "aguardando", "requisitos"].includes(c.estado)],
    ["parcial", "Conexões parciais", (c) => c.estado === "parcial"],
    ["erro", "Com problemas", (c) => c.estado === "erro"],
    ["sem_api", "Sem API disponível", (c) => c.estado === "sem_api"],
  ];
  let filtro = "todos";
  const sigla = (nome) => nome.replace(/\(.*?\)/g, "").split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join("").toUpperCase();
  const dataBR = (iso) => { if (!iso) return null; const d = new Date(iso); return isNaN(d) ? null : d.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Campo_Grande" }); };
  const MSG_ML = {
    conectado: ["c", "Mercado Livre conectado e testado."],
    negado: ["b", "A autorização foi recusada na tela do Mercado Livre. Nada foi conectado."],
    estado_invalido: ["b", "A volta do Mercado Livre não bateu com o pedido de conexão (segurança). Tente conectar de novo."],
    erro: ["b", "O Mercado Livre respondeu, mas o teste da conexão falhou. Tente reconectar."],
    sem_app: ["e", "O aplicativo do Radar no Mercado Livre ainda não foi criado (aguardando aprovação do ML). A conexão fica disponível depois disso."],
  };

  async function renderCentral() {
    const el = $("#vMarketplaces");
    if (!el.dataset.ok) {
      el.dataset.ok = 1;
      el.innerHTML = `<h2>Central de integrações · Marketplaces</h2>
<p class="mut">Cada marketplace com o estado real da conexão. Clique em um cartão para ver o que ele libera, o que precisa e como conectar. Nenhum canal aparece como conectado sem teste.</p>
<div id="ciMsg"></div><div class="toolbar" id="ciFiltros" role="group" aria-label="Filtrar marketplaces"></div>
<div class="grid" id="ciGrid"><p class="mut">Consultando conexões…</p></div>
<div class="toolbar" style="margin-top:14px"><button class="sec" id="ciNovo">Adicionar marketplace ou cadastrar tarifa</button></div>
<dialog id="ciDlg" class="ci-dlg"><div id="ciDlgCorpo"></div></dialog>`;
      $("#ciNovo").onclick = () => abreCadastro();
      const q = new URLSearchParams(location.search).get("ml");
      if (q && MSG_ML[q]) {
        $("#ciMsg").innerHTML = `<div class="card ci-aviso ${MSG_ML[q][0]}" role="status">${esc(MSG_ML[q][1])}</div>`;
        history.replaceState(null, "", location.pathname + location.hash);
      }
    }
    await Promise.all([carregaExtras(), statusML(false)]);
    desenhaCentral();
  }
  function desenhaCentral() {
    const cs = cartoes();
    $("#ciFiltros").innerHTML = FILTROS.map(([k, t, f]) => `<button class="${filtro === k ? "" : "sec"}" data-f="${k}" aria-pressed="${filtro === k}">${t} (${cs.filter(f).length})</button>`).join("");
    $("#ciFiltros").querySelectorAll("[data-f]").forEach((b) => (b.onclick = () => { filtro = b.dataset.f; desenhaCentral(); }));
    const f = FILTROS.find((x) => x[0] === filtro)[2];
    const lista = cs.filter(f);
    $("#ciGrid").innerHTML = lista.length ? lista.map((c) => {
      const E = window.MP_ESTADOS[c.estado];
      const dado = c.estado === "conectado" ? (c.cx.conectado || [])[0] : (c.cx.publico || [])[0];
      const sync = c.cx.modo === "oauth" ? dataBR(ml && ml.ultimaSync) || "nunca" : "sem conexão automática";
      return `<button class="card ci-card" data-mp="${esc(c.m.id)}" aria-label="${esc(c.nome)}: ${esc(E.t)}">
<span class="ci-top"><span class="ci-logo" aria-hidden="true">${esc(sigla(c.nome))}</span><span><b class="ci-nome">${esc(c.nome)}</b><span class="tag ${E.cor}" style="margin-left:0">${esc(E.t)}</span></span></span>
<span class="ci-l"><b>Dados:</b> ${esc(dado || "—")}</span>
<span class="ci-l mut">Última sincronização: ${esc(sync)}${c.m.tarifaUsuario ? " · tarifa cadastrada" : ""}</span>
<span class="ci-btn">${esc(E.botao)} ›</span></button>`;
    }).join("") : `<p class="mut">Nenhum marketplace neste filtro.</p>`;
    $("#ciGrid").querySelectorAll("[data-mp]").forEach((b) => (b.onclick = () => abreDetalhe(b.dataset.mp)));
  }
  const lst = (t, a) => (a && a.length ? `<h4>${t}</h4><ul>${a.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : "");
  function abreDetalhe(id) {
    const c = cartoes().find((x) => x.m.id === id); if (!c) return;
    const E = window.MP_ESTADOS[c.estado], cx = c.cx, oauth = cx.modo === "oauth";
    let acoes = "", situacao = "";
    if (oauth) {
      situacao = `<p><b>Situação:</b> ${esc(ml ? ml.detalhe : "verificando")}${ml && ml.conta ? ` · conta ${esc(ml.conta)}` : ""}</p><p class="mut">Última sincronização: ${esc(dataBR(ml && ml.ultimaSync) || "nunca")}</p>`;
      if (c.estado === "conectado") acoes = `<button id="ciTestar">Testar conexão</button><button class="sec" id="ciRevogar">Desconectar</button>`;
      else if (c.estado === "aguardando") acoes = `<button id="ciTestar">Verificar autorização</button>`;
      else acoes = `<a class="btn" href="/api/ml/conectar">${c.estado === "erro" ? "Reconectar" : "Conectar com o Mercado Livre"}</a><button class="sec" id="ciTestar">Testar conexão</button>`;
    } else {
      situacao = `<p><b>Situação:</b> ${esc(E.t)}. ${cx.modo === "requisitos" ? "A API oficial existe, mas exige os requisitos abaixo; o Radar ainda não tem acesso." : "Este canal não oferece integração automática aberta para o Radar."}</p>`;
      if (cx.portal) acoes += `<a class="btn sec" href="${esc(cx.portal)}" target="_blank" rel="noopener">Abrir portal oficial</a>`;
      if (!c.m.taxa || c.m.tarifaUsuario) acoes += `<button class="sec" id="ciTarifa">${c.m.tarifaUsuario ? "Editar tarifa" : "Cadastrar tarifa"}</button>`;
      if (c.m.extra_usuario) acoes += `<button class="sec" id="ciRemover">Remover da lista</button>`;
    }
    $("#ciDlgCorpo").innerHTML = `<div class="ci-top"><span class="ci-logo" aria-hidden="true">${esc(sigla(c.nome))}</span><div><h3 style="margin:0">${esc(c.nome)}</h3><span class="tag ${E.cor}" style="margin-left:0">${esc(E.t)}</span></div></div>
${situacao}
<p><b>Precisa de conta de vendedor?</b> ${cx.contaVendedor ? "Sim" : "Não"}. ${cx.contaVendedor ? "A conexão de vendedor libera dados da SUA loja, não dados privados dos concorrentes." : ""}</p>
${lst("Sem conexão, o Radar já consegue", cx.publico)}${lst("Com a conexão", cx.conectado)}${lst("Requisitos", cx.requisitos)}${lst("Permissões pedidas", cx.permissoes)}${lst("Alimenta no Radar", cx.alimenta)}${lst("Alternativas permitidas", cx.alternativas)}
${c.m.tarifaUsuario ? `<p><b>Tarifa cadastrada:</b> ${String(c.m.tarifaUsuario.pct).replace(".", ",")}% + ${brl(c.m.tarifaUsuario.fixa || 0)} por venda${c.m.tarifaUsuario.obs ? ` (${esc(c.m.tarifaUsuario.obs)})` : ""}</p>` : ""}
${oauth ? `<p class="mut">A senha do Mercado Livre é digitada só na página oficial do ML. O Radar recebe uma chave de acesso que fica guardada no servidor, nunca no navegador. Desconectar apaga essa chave e mantém todo o histórico já coletado.</p>` : ""}
<p id="ciRes" role="status" class="mut"></p>
<div class="toolbar">${acoes}<button class="sec" id="ciFechar">Fechar</button></div>`;
    const dlg = $("#ciDlg");
    $("#ciFechar").onclick = () => dlg.close();
    const res = $("#ciRes");
    const t = $("#ciTestar");
    if (t) t.onclick = async () => { t.disabled = true; res.textContent = "Testando com o Mercado Livre…"; await statusML(true); desenhaCentral(); abreDetalhe(id); $("#ciRes").textContent = ml.estado === "conectado" ? "Conexão testada agora: funcionando." : "Resultado: " + ml.detalhe; };
    const rv = $("#ciRevogar");
    if (rv) rv.onclick = async () => {
      if (rv.dataset.conf !== "1") { rv.dataset.conf = "1"; rv.textContent = "Confirmar desconexão"; res.textContent = "O histórico coletado continua salvo. Clique de novo para confirmar."; return; }
      rv.disabled = true;
      const r = await fetch("/api/ml/revogar", { method: "POST" }).catch(() => null);
      await statusML(false); desenhaCentral(); abreDetalhe(id);
      $("#ciRes").textContent = r && r.ok ? "Desconectado. O histórico foi mantido." : "Não consegui desconectar agora. Tente de novo.";
    };
    const tf = $("#ciTarifa"); if (tf) tf.onclick = () => abreCadastro(c.m);
    const rm = $("#ciRemover");
    if (rm) rm.onclick = async () => {
      if (rm.dataset.conf !== "1") { rm.dataset.conf = "1"; rm.textContent = "Confirmar remoção"; return; }
      extras = extras.filter((x) => x.id !== c.m.id);
      try { await salvaExtras(); dlg.close(); desenhaCentral(); } catch (e) { res.textContent = "Erro: " + e.message; }
    };
    if (!dlg.open) dlg.showModal();
    const h = $("#ciDlgCorpo h3"); h.tabIndex = -1; h.focus(); dlg.scrollTop = 0;
  }
  function abreCadastro(m) {
    const x = (m && m.tarifaUsuario) || {};
    $("#ciDlgCorpo").innerHTML = `<h3 style="margin-top:0">${m ? "Tarifa de " + esc(m.grupo) : "Adicionar marketplace"}</h3>
<p class="mut">Use a tarifa publicada pelo marketplace ou a do seu contrato. Ela entra no Lucro por marketplace e fica marcada como "cadastrada por você".</p>
<div class="calc">${m ? "" : `<div><label for="ciNome">Nome do marketplace</label><input id="ciNome" maxlength="60"></div><div><label for="ciSite">Site (opcional)</label><input id="ciSite" type="url" placeholder="https://"></div>`}
<div><label for="ciPct">Comissão (%)</label><input id="ciPct" type="number" min="0" max="60" step="0.1" value="${x.pct ?? ""}"></div>
<div><label for="ciFixa">Taxa fixa por venda (R$)</label><input id="ciFixa" type="number" min="0" step="0.01" value="${x.fixa ?? ""}"></div>
<div style="grid-column:1/-1"><label for="ciObs">De onde veio a tarifa</label><input id="ciObs" maxlength="140" value="${esc(x.obs || "")}" placeholder="ex.: tabela do contrato, página de ajuda do canal"></div></div>
<p id="ciRes" role="status" class="mut"></p><div class="toolbar"><button id="ciSalvar">Salvar</button><button class="sec" id="ciFechar">Cancelar</button></div>`;
    const dlg = $("#ciDlg");
    $("#ciFechar").onclick = () => dlg.close();
    $("#ciSalvar").onclick = async () => {
      const num = (s) => { const v = parseFloat(String($(s).value).replace(",", ".")); return isNaN(v) ? null : v; };
      const pctV = num("#ciPct"), fixaV = num("#ciFixa") || 0, res = $("#ciRes");
      let id = m && m.id, nome = m && m.grupo, site = m && m.site;
      if (!m) {
        nome = $("#ciNome").value.trim(); site = $("#ciSite").value.trim();
        if (!nome) { res.textContent = "Informe o nome."; return; }
        if (site && !/^https:\/\//i.test(site)) { res.textContent = "O site precisa começar com https://"; return; }
        id = "u_" + nome.toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 30);
        if (window.MARKETPLACES.some((k) => k.id === id || k.grupo.toLowerCase() === nome.toLowerCase())) { res.textContent = "Esse marketplace já está na lista; abra o cartão dele para cadastrar a tarifa."; return; }
      }
      if (pctV == null && m) { res.textContent = "Informe a comissão."; return; }
      if (pctV != null && (pctV < 0 || pctV > 60)) { res.textContent = "Comissão entre 0 e 60%."; return; }
      const reg = { id, nome, site, pct: pctV, fixa: fixaV, obs: $("#ciObs").value.trim(), quando: new Date().toISOString().slice(0, 10) };
      extras = extras.filter((k) => k.id !== id).concat(reg);
      try { await salvaExtras(); res.textContent = "Salvo."; dlg.close(); desenhaCentral(); } catch (e) { res.textContent = "Erro: " + e.message; }
    };
    if (!dlg.open) dlg.showModal();
    const h = $("#ciDlgCorpo h3"); h.tabIndex = -1; h.focus(); dlg.scrollTop = 0;
  }
  carregaExtras();

  /* ---------------- extensão do Chrome ---------------- */
  function renderExtensao() {
    const el = $("#vExtensao"); if (el.dataset.ok) return; el.dataset.ok = 1;
    el.innerHTML = `<h2>Extensão do Chrome</h2>
<p class="mut">Analise anúncios do Mercado Livre na própria página e envie ao Radar com um clique. Versão 0.7.1 (preços também da Shopee, mais vendidos primeiro, numa aba do seu Chrome logado): análise completa em 1 a 3 minutos, feita no seu Chrome, com vendas estimadas por dia; ajudante opcional do Minerador; e varredura de preços no Mercado Livre, Amazon e Magalu para o Scanner de catálogos. Atualizou? Em chrome://extensions clique no botão de recarregar a extensão e recarregue o Radar.</p>
<div class="card"><h3>Instalar</h3><ol style="margin:6px 0 0;padding-left:20px;line-height:1.7">
<li><a href="/downloads/radar-casas-king-extensao.zip" download>Baixar a extensão (.zip)</a> e descompactar (botão direito &gt; Extrair tudo).</li>
<li>No Chrome, abrir <b>chrome://extensions</b> (digite na barra de endereço).</li>
<li>Ligar <b>Modo do desenvolvedor</b>, no canto de cima à direita.</li>
<li>Clicar em <b>Carregar sem compactação</b> e escolher a pasta <b>radar-casas-king-extensao</b>.</li>
<li>Fixar o ícone <b>RK</b> na barra (ícone de quebra-cabeça).</li></ol>
<p class="mut" style="margin-top:8px">Já tem a versão anterior? Substitua a pasta pelos arquivos novos e clique em recarregar (seta circular) na extensão em chrome://extensions.</p>
<p class="mut" style="margin-top:8px">Não apague a pasta depois de instalar. A extensão usa o login deste site: se aparecer "Não conectado", clique em Entrar no Radar.</p></div>
<div class="card" style="margin-top:10px"><h3>Usar</h3><p style="margin:4px 0">Abra um anúncio do Mercado Livre: no canto de baixo aparece <b>Analisar no Radar | Enviar</b>. <b>Enviar</b> faz a análise completa na hora (1 a 3 minutos), e links colados aqui no site também são analisados pela extensão enquanto o Chrome estiver aberto. O painel lateral tem Resumo, Vendas, Preços (com períodos de hoje a 24 meses), Lucro e Ações. Botão direito num link de anúncio também envia. Na busca, o painel lista os resultados visíveis para enviar até 10 de uma vez.</p>
<p class="mut" style="margin:6px 0 0">Todo número vem marcado como observado, estimado, simulado ou indisponível. O histórico de preços começa na primeira leitura (monitor diário ou envio pela extensão); nada é inventado para trás.</p></div>`;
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
    ["Pronto", "Produtos analisados com nota, confiança e ficha; funil de decisão com histórico; monitor diário de 400 produtos; pedido de análise por link; lucro por marketplace com 3 cenários e onde vender; Central de integrações (18 marketplaces, estado real, cadastro de tarifas); extensão do Chrome para o Mercado Livre (análise na página, envio com um clique, histórico de preços por período); scanner de catálogos (Excel e CSV); exportar para Excel; pesos da nota; glossário."],
    ["Próximo", "Extensão: Black Friday e datas comerciais, comparação de vendedores e de marketplaces, alertas, favoritos e monitoramento; Scanner lendo PDF e foto de tabela; ficha com preço lido em cada canal e origem de cada dado; comparar produtos lado a lado."],
    ["Depois da API do ML (~16/12)", "Botão Conectar do Mercado Livre liberado; Tendências de busca, comissão exata por categoria, visitas; coleta automática no servidor."],
    ["Em seguida", "Histórico de preços e alertas; pesquisa multicanal com correspondência de produtos (EAN, marca, modelo); fornecedores de MS; Assistente Radar."],
    ["Execução", "Compra-teste, kits, frete, calculadora de marketing, ponto de equilíbrio, primeiras vendas."],
  ];
  function renderRoteiro() {
    const el = $("#vRoteiro"); if (el.dataset.ok) return; el.dataset.ok = 1;
    el.innerHTML = `<h2>Roteiro do Radar</h2><p class="mut">O que já funciona e o que vem a seguir. Só aparece no menu o que já funciona.</p>${ROT.map(([e, d], i) => `<div class="card" style="margin-top:10px;${i === 0 ? "border-left:6px solid var(--ok)" : ""}"><h3>${esc(e)}</h3><p style="margin:6px 0 0">${esc(d)}</p></div>`).join("")}`;
  }

  window.RadarMulti = {
    render(v, reports) {
      if (v === "lucro") carregaExtras().then(() => renderLucro(reports || []));
      else if (v === "marketplaces") renderCentral();
      else if (v === "extensao") renderExtensao();
      else if (v === "config") renderConfig();
      else if (v === "glossario") renderGlossario();
      else if (v === "roteiro") renderRoteiro();
    },
    _calcula: calcula, _CEN: CEN,
  };
})();
