/* RADAR CASAS KING — aba Minerador: liga/desliga, filtros, andamento ao vivo e os produtos "ouro" (nota ≥ mínimo). */
(function () {
  const $ = (s, r) => (r || document).querySelector(s);
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const brl = (v) => (typeof v === "number" ? v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }) : "—");
  const num = (v) => (typeof v === "number" ? v.toLocaleString("pt-BR") : "—");
  const quando = (t) => { if (!t) return "—"; const d = new Date(t); return d.toLocaleString("pt-BR", { timeZone: "America/Campo_Grande", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }); };
  const CATS = { MLB1574: "Casa, Móveis e Decoração", MLB263532: "Ferramentas", MLB1071: "Animais (Pet)", MLB5672: "Acessórios para Veículos", MLB1276: "Esportes e Fitness", MLB1384: "Bebês", MLB1500: "Construção", MLB1499: "Indústria e Comércio", MLB1246: "Beleza e Cuidado Pessoal", MLB1132: "Brinquedos e Hobbies", MLB1430: "Calçados, Roupas e Bolsas", MLB5726: "Eletrodomésticos", MLB264586: "Saúde", MLB3937: "Joias e Relógios", MLB1000: "Eletrônicos, Áudio e Vídeo", MLB1953: "Mais Categorias" };
  let dados = null, timer = null, aberto = {}, cfgAberto = false;

  async function carregar() {
    const r = await fetch("/api/minerador", { cache: "no-store" });
    if (!r.ok) throw new Error("O Radar não respondeu (" + r.status + ").");
    dados = await r.json();
  }
  async function salvarCfg(valor) {
    const r = await fetch("/api/minerador", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ tipo: "cfg", valor }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.erro || "erro ao salvar");
    dados.cfg = j.cfg;
  }

  function vivo(st) {
    if (!st || !st.sinal) return { ok: false, txt: "A extensão ainda não deu sinal." };
    const min = (Date.now() - st.sinal) / 60000;
    if (st.ligado && min < 4) return { ok: true, txt: "Minerando agora (último sinal " + quando(st.sinal) + ")" };
    if (min < 4) return { ok: false, txt: "Parado (último sinal " + quando(st.sinal) + ")" };
    return { ok: false, txt: "Sem sinal da extensão desde " + quando(st.sinal) + ". O Chrome está aberto e com a extensão 0.4 instalada?" };
  }

  function statusHtml() {
    const c = dados.cfg, st = dados.status || {};
    const v = vivo(st);
    const horas = st.inicio ? Math.max((Date.now() - st.inicio) / 3600e3, 0.01) : null;
    const ritmo = horas && st.analisados ? Math.round(st.analisados / horas) : null;
    return `<div class="card"><div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;justify-content:space-between">
<div><h3 style="margin:0">${c.ligado ? "Ligado" : "Desligado"} <span class="tag" style="background:${v.ok ? "#1f6f43" : "#8a6d00"};color:#fff">${esc(v.txt)}</span></h3>
<p class="mut" style="margin:4px 0 0">Funciona com o Chrome aberto, a extensão instalada e o computador sem hibernar. Ele lê só páginas públicas do Mercado Livre, uma de cada vez, com pausas curtas para não ser bloqueado.</p></div>
<button id="mnLiga" class="${c.ligado ? "sec" : ""}">${c.ligado ? "Desligar" : "Ligar e deixar minerando"}</button></div>
<div class="kpis" style="margin-top:10px">
<div class="kpi"><span class="l">Categorias lidas</span><b>${num(st.categorias)}</b></div>
<div class="kpi"><span class="l">Mais vendidos vistos</span><b>${num(st.cards)}</b></div>
<div class="kpi"><span class="l">Analisados a fundo</span><b>${num(st.analisados)}</b>${ritmo ? `<span class="l">~${ritmo}/hora</span>` : ""}</div>
<div class="kpi"><span class="l">Ouro (nota ≥ ${esc(c.notaMin)})</span><b>${num(st.aprovados)}</b></div>
<div class="kpi"><span class="l">Na fila</span><b>${num(st.candidatos)}</b><span class="l">${num(st.filaCategorias)} categorias</span></div></div>
${(st.log || []).length ? `<details style="margin-top:8px"><summary>O que ele fez por último</summary><ul class="mut" style="margin:6px 0 0;padding-left:18px">${st.log.slice().reverse().slice(0, 15).map((l) => `<li>${quando(l.q)} · ${esc(l.t)}</li>`).join("")}</ul></details>` : ""}</div>`;
  }

  function cfgHtml() {
    const c = dados.cfg;
    const cats = Object.entries(CATS).map(([id, n]) => `<label style="display:flex;gap:6px;align-items:center"><input type="checkbox" data-cat="${id}" ${c.categorias.includes(id) ? "checked" : ""} style="width:auto"> ${esc(n)}</label>`).join("");
    return `<details id="mnCfg" class="card" style="margin-top:10px" ${cfgAberto ? "open" : ""}><summary><b>Filtros da mineração</b> <span class="mut">(nota mínima ${esc(c.notaMin)}, preço ${brl(c.precoMin)} a ${brl(c.precoMax)})</span></summary>
<div class="calc" style="margin-top:8px">
<div><label for="mnNota">Nota mínima para virar ouro</label><input id="mnNota" type="number" min="50" max="100" value="${esc(c.notaMin)}"></div>
<div><label for="mnPmin">Preço mínimo (R$)</label><input id="mnPmin" type="number" min="0" value="${esc(c.precoMin)}"></div>
<div><label for="mnPmax">Preço máximo (R$)</label><input id="mnPmax" type="number" min="0" value="${esc(c.precoMax)}"></div>
<div><label for="mnVmin">Vendidos mínimos do anúncio</label><input id="mnVmin" type="number" min="0" value="${esc(c.vendasMin)}"></div>
<div><label for="mnProf">Profundidade das subcategorias</label><input id="mnProf" type="number" min="1" max="6" value="${esc(c.profundidade)}"></div></div>
<p style="margin:10px 0 4px"><b>Categorias</b></p><div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:4px">${cats}</div>
<label for="mnExc" style="display:block;margin-top:10px"><b>Não minerar produtos com estas palavras</b> (separadas por vírgula; produtos que exigem registro, marcas grandes, eletrônicos…)</label>
<textarea id="mnExc" rows="3" style="width:100%">${esc(c.excluir || "")}</textarea>
<div class="toolbar"><button id="mnSalvar">Salvar filtros</button><span id="mnMsg" class="mut"></span></div>
<p class="mut">Lojas oficiais (marcas grandes) ficam de fora. Cada produto é analisado igual ao botão Enviar da extensão (anúncio, concorrentes, histórico pelas avaliações, reclamações). Os que chegam perto do corte ganham também a busca de subnichos.</p></details>`;
  }

  function tendHtml(t) {
    if (!t) return `<p class="mut">Tendência: histórico curto demais para projetar.</p>`;
    const cor = t.direcao === "alta" ? "#1f6f43" : t.direcao === "queda" ? "#b3261e" : "#555";
    return `<div class="kpis"><div class="kpi"><span class="l">Hoje (último mês)</span><b>${num(t.base)}/mês</b></div><div class="kpi"><span class="l">Em 30 dias</span><b>${num(t.d30)}/mês</b></div><div class="kpi"><span class="l">Em 60 dias</span><b>${num(t.d60)}/mês</b></div><div class="kpi"><span class="l">Em 90 dias</span><b>${num(t.d90)}/mês</b></div></div>
<p style="margin:4px 0"><b style="color:${cor}">Tendência de ${esc(t.direcao)}</b> (${t.variacaoMes > 0 ? "+" : ""}${esc(t.variacaoMes)}% ao mês)${t.recente30x30 != null ? ` · últimos 30 dias x 30 anteriores: ${t.recente30x30 > 0 ? "+" : ""}${esc(t.recente30x30)}%` : ""} <span class="tag">ESTIMADO</span></p><p class="mut" style="margin:0">${esc(t.metodo)}</p>`;
  }
  function doresHtml(d) {
    if (!d || (!d.reclamacoes.length && !d.elogios.length)) return `<p class="mut">Poucas avaliações com texto para ler as dores.</p>`;
    const lista = (xs) => xs.map((x) => `<li><b>${esc(x.nome)}</b> (${x.n})${x.ex.length ? `<br><span class="mut">${x.ex.map((e) => "“" + esc(e) + "”").join(" · ")}</span>` : ""}</li>`).join("");
    return `<div class="twocol"><div><b>Dores (reclamações, notas 1 a 3)</b><ul style="margin:4px 0;padding-left:18px">${lista(d.reclamacoes) || "<li class='mut'>nenhuma</li>"}</ul></div>
<div><b>Por que compram (elogios, nota 5)</b><ul style="margin:4px 0;padding-left:18px">${lista(d.elogios) || "<li class='mut'>nenhum</li>"}</ul></div></div>
<p class="mut" style="margin:0">${esc(d.metodo)} Lidas: ${d.lidas.negativas} reclamações e ${d.lidas.positivas} elogios.</p>`;
  }
  function subsHtml(s) {
    if (!s || !s.length) return `<p class="mut">Sem subnichos medidos.</p>`;
    return `<div class="scroll"><table class="stack"><thead><tr><th>Subnicho (busca)</th><th class="n">Índice</th><th class="n">Anúncios</th><th class="n">Líder vendeu</th><th class="n">Preço mediano</th><th class="n">Pague até (25%)</th><th class="n">% pagos</th></tr></thead><tbody>
${s.map((x) => `<tr><td><a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.nome)}</a></td><td class="n"><b>${esc(x.indice)}</b></td><td class="n">${num(x.anuncios)}</td><td class="n">+${num(x.liderVendidos)}</td><td class="n">${brl(x.precoMed)}</td><td class="n">${brl(x.custoMax)}</td><td class="n">${esc(x.pctPatrocinado)}%</td></tr>`).join("")}</tbody></table></div>
<p class="mut" style="margin:4px 0 0">OBSERVADO na 1ª página de cada busca do ML. Índice 0–100 = vendas do líder 40% + poucos anúncios 35% + preço bom para margem 15% + pouco anúncio pago/marca 10%. Quanto maior, mais espaço para entrar.</p>`;
  }
  const linksHtml = (xs) => (xs || []).map((l) => `<a class="chip" href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.nome)}</a>`).join(" ");

  function achadoHtml(a) {
    const m = a.minerador || {};
    const ab = aberto[a.id];
    return `<div class="card" style="margin-top:10px"><div style="display:flex;gap:10px;justify-content:space-between;align-items:flex-start;flex-wrap:wrap">
<div style="flex:1;min-width:220px"><b>${esc(a.titulo)}</b><br><span class="mut">${esc(m.categoria || "")}${m.rankMaisVendidos ? ` · ${m.rankMaisVendidos}º mais vendido` : ""} · ${quando(a.atualizado)}</span></div>
<div style="text-align:right"><span style="font-size:26px;font-weight:800;color:#1b2a4a">${esc(a.nota)}</span><span class="mut">/100</span><br><span class="mut">confiança ${esc(a.confianca)}%</span></div></div>
<p style="margin:8px 0"><b>Por que entrou:</b> ${esc(m.porque || "—")} <span class="tag">texto automático</span></p>
<p class="mut" style="margin:0">Preço ${brl(a.preco)} · pague até ${brl(a.custoMax)} ao fornecedor (25% de margem) · ${num(a.anuncios)} anúncios · ${esc(a.vendaDia || "")}</p>
<div class="toolbar"><button class="sec" data-abre="${esc(a.id)}">${ab ? "Fechar detalhes" : "Ver tudo: tendência, dores, subnichos, fornecedores"}</button><a class="btn sec" href="#p/${encodeURIComponent(a.id)}">Ficha completa</a><a class="btn sec" href="${esc(a.url)}" target="_blank" rel="noopener">Anúncio no ML</a></div>
${ab ? `<h4 style="margin:12px 0 4px">Tendência 30 / 60 / 90 dias</h4>${tendHtml(m.tendencia)}
<h4 style="margin:12px 0 4px">Dor que ele resolve (palavras dos compradores)</h4>${doresHtml(m.dores)}
<h4 style="margin:12px 0 4px">Subnichos com menos concorrência</h4>${subsHtml(m.subnichos)}
<h4 style="margin:12px 0 4px">Riscos</h4>${(a.riscos || []).length ? `<ul style="margin:0;padding-left:18px">${a.riscos.map((r) => `<li>${esc(r)}</li>`).join("")}</ul>` : `<p class="mut">Nenhum risco automático apontado.</p>`}
<h4 style="margin:12px 0 4px">Fornecedores (fábricas, indústrias, atacado) <span class="tag">a conferir</span></h4><p style="margin:0">${linksHtml(m.links && m.links.fornecedores)}</p>
<p class="mut" style="margin:4px 0 0">Buscas prontas para achar quem fabrica. Fornecedor confirmado (CNPJ, preço, NF) entra na ficha e sobe a nota.</p>
<h4 style="margin:12px 0 4px">Potencial em outros marketplaces e tendência de busca <span class="tag">a conferir</span></h4><p style="margin:0">${linksHtml(m.links && m.links.marketplaces)} ${linksHtml(m.links && m.links.tendencias)}</p>
<p class="mut" style="margin:4px 0 0">Mercado Livre é medido. Shopee, Magalu, Amazon, TikTok Shop e Google Trends abrem com a busca pronta; leitura automática deles ainda não está ligada.</p>` : ""}</div>`;
  }

  function analisadosHtml() {
    const vistos = new Map();
    for (const x of dados.analisados || []) if (!vistos.has(x.chave)) vistos.set(x.chave, x);
    const xs = [...vistos.values()].slice(0, 60);
    if (!xs.length) return "";
    return `<details class="card" style="margin-top:10px"><summary><b>Todos os analisados recentes</b> <span class="mut">(${xs.length}; inclusive os que ficaram abaixo do corte)</span></summary><div class="scroll"><table class="stack"><thead><tr><th>Produto</th><th>Categoria</th><th class="n">Preço</th><th class="n">Nota</th><th class="n">Confiança</th><th>Quando</th></tr></thead><tbody>
${xs.map((x) => `<tr><td><a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(String(x.titulo || x.chave).slice(0, 70))}</a>${x.aprovado ? ' <span class="tag" style="background:#c9a227;color:#1b2a4a">OURO</span>' : ""}</td><td>${esc(String(x.categoria || "").split(" › ").slice(-1)[0])}</td><td class="n">${brl(x.preco)}</td><td class="n">${esc(x.nota)}</td><td class="n">${esc(x.confianca)}%</td><td>${quando(x.quando)}</td></tr>`).join("")}</tbody></table></div></details>`;
  }

  function desenhar() {
    const el = $("#vMinerador");
    const d0 = $("#mnCfg"); if (d0) cfgAberto = d0.open;
    const ouro = (dados.achados || []).filter((a) => a.aprovado !== false);
    el.innerHTML = `<h2>Minerador de produtos</h2>
<p class="mut">Deixe ligado (de preferência a noite toda). Ele percorre os Mais vendidos do Mercado Livre por categoria e subcategoria, analisa cada candidato a fundo e guarda aqui só os que passam da nota mínima, com o porquê, a dor que resolvem, a tendência de 30/60/90 dias, subnichos com menos concorrência e onde procurar fornecedores.</p>
${statusHtml()}${cfgHtml()}
<h3 style="margin-top:16px">Ouro encontrado (${ouro.length})</h3>
${ouro.length ? ouro.map(achadoHtml).join("") : `<div class="card empty">Nenhum produto passou da nota ${esc(dados.cfg.notaMin)} ainda. A nota 76+ é rara de propósito: só entra o que tem demanda, margem e concorrência boas ao mesmo tempo.</div>`}
${analisadosHtml()}`;
    $("#mnLiga").onclick = async (e) => { e.target.disabled = true; try { await salvarCfg({ ligado: !dados.cfg.ligado }); } catch (x) { alert(x.message); } desenhar(); };
    $("#mnSalvar").onclick = async () => {
      const cats = [...el.querySelectorAll("[data-cat]")].filter((i) => i.checked).map((i) => i.dataset.cat);
      try {
        await salvarCfg({ notaMin: +$("#mnNota").value, precoMin: +$("#mnPmin").value, precoMax: +$("#mnPmax").value, vendasMin: +$("#mnVmin").value, profundidade: +$("#mnProf").value, categorias: cats, excluir: $("#mnExc").value });
        $("#mnMsg").textContent = "Filtros salvos. A extensão aplica em até 1 minuto.";
      } catch (x) { $("#mnMsg").textContent = x.message; }
    };
    el.querySelectorAll("[data-abre]").forEach((b) => (b.onclick = () => { aberto[b.dataset.abre] = !aberto[b.dataset.abre]; desenhar(); }));
  }

  async function render() {
    const el = $("#vMinerador");
    if (!dados) el.innerHTML = `<h2>Minerador de produtos</h2><p class="mut">Carregando…</p>`;
    try { await carregar(); desenhar(); } catch (e) { el.innerHTML = `<h2>Minerador de produtos</h2><div class="card">${esc(e.message)}</div>`; }
    clearInterval(timer);
    timer = setInterval(async () => {
      if ($('[data-view="minerador"]').hidden) return clearInterval(timer);
      if (document.activeElement && /INPUT|TEXTAREA/.test(document.activeElement.tagName)) return; // não atrapalhar quem está editando filtros
      try { await carregar(); desenhar(); } catch (e) {}
    }, 30000);
  }
  window.RadarMinerador = { render };
})();
