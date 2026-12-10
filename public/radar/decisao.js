/* Radar Casas King — funil de decisão de compra, exportação CSV e scanner de catálogos.
   Estado salvo em /api/estado (tabela config). Usa window.RADAR, window.RadarMulti, window.MARKETPLACES. */
(function () {
  const $ = (s, el) => (el || document).querySelector(s);
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const brl = (v) => (v == null || isNaN(v) ? "—" : Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }));
  const hoje = () => new Date().toLocaleDateString("pt-BR");

  const ESTADOS = ["Descoberto", "Em investigação", "Aguardando fornecedor", "Aguardando cotação", "Em análise financeira", "Aprovado para compra-teste", "Compra-teste realizada", "Anúncio publicado", "Monitorando resultados", "Reabastecer", "Descartar"];

  /* ---------------- persistência ---------------- */
  const cache = {};
  async function ler(chave) {
    if (cache[chave]) return cache[chave];
    try { const r = await fetch("/api/estado?chave=" + chave); cache[chave] = r.ok ? await r.json() : {}; } catch (e) { cache[chave] = {}; }
    return cache[chave];
  }
  async function salvar(chave, valor) {
    cache[chave] = valor;
    const r = await fetch("/api/estado", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chave, valor }) });
    if (!r.ok) throw new Error("falha ao salvar");
  }

  /* ---------------- exportar CSV (abre no Excel) ---------------- */
  function baixarCSV(nome, cab, linhas) {
    const cel = (v) => { const s = v == null ? "" : typeof v === "number" ? String(v).replace(".", ",") : String(v); return /[;"\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    const txt = "﻿" + [cab, ...linhas].map((l) => l.map(cel).join(";")).join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([txt], { type: "text/csv;charset=utf-8" }));
    a.download = nome; document.body.appendChild(a); a.click(); a.remove();
  }
  function ligarExport() {
    const R = window.RADAR;
    const er = $("#expRank"), em = $("#expMon");
    if (er && !er.dataset.ok) {
      er.dataset.ok = 1;
      er.onclick = async () => {
        const { reports } = R.dados(); const dec = await ler("decisoes");
        baixarCSV(`radar-produtos-${new Date().toISOString().slice(0, 10)}.csv`,
          ["Produto", "Data", "Nota", "Confiança %", "Faixa", "Preço líder (R$)", "Vendas/mês (est.)", "Pagar no máx. (R$)", "Anúncios", "Estado da decisão", "Link", ...Object.values(R.NOMES)],
          reports.map((r) => { const s = R.calcNota(r); const f = R.faixa(s.nota, s.confianca); const vm = R.vendasMes(r);
            return [r.titulo, r.data, s.nota, s.confianca, f.t, r.preco, vm ? Math.round(vm) : "", r.custoMax, r.anuncios, ((dec.itens || {})["r:" + r.id] || {}).estado || "", r.url, ...s.partes.map((p) => (p.v == null ? "sem dado" : Math.round(p.v * 10) / 10))]; }));
      };
    }
    if (em && !em.dataset.ok) {
      em.dataset.ok = 1;
      em.onclick = () => { const { mon } = R.dados();
        baixarCSV(`radar-monitor-${new Date().toISOString().slice(0, 10)}.csv`, ["Produto", "Categoria", "Preço (R$)", "Avaliações", "Vendidos (faixa ML)", "Venda/dia (est.)", "Pagar no máx. 25% (R$)", "Link"],
          mon.map((m) => [m.t, m.c, m.p, m.a, m.s, m.vd ?? "", m.cm, m.u])); };
    }
  }

  /* ---------------- funil ---------------- */
  async function mudarEstado(id, dadosItem, estado, nota) {
    const dec = await ler("decisoes"); dec.itens = dec.itens || {};
    const it = dec.itens[id] || { ...dadosItem, historico: [] };
    Object.assign(it, dadosItem, { estado });
    it.historico = [...(it.historico || []), { estado, data: hoje(), nota: nota || "" }];
    dec.itens[id] = it;
    await salvar("decisoes", dec);
    return it;
  }
  async function renderFunil(reports) {
    const el = $("#vFunil");
    el.innerHTML = `<h2>Funil de decisão de compra</h2><p class="mut">Cada produto passa de "Descoberto" até "Reabastecer" ou "Descartar". Mude o estado na ficha do produto ou aqui; cada mudança fica no histórico com data e motivo.</p><div id="fnLista"><div class="empty">Carregando…</div></div>`;
    const dec = await ler("decisoes"); const itens = Object.entries(dec.itens || {});
    if (!itens.length) { $("#fnLista").innerHTML = `<div class="empty">Nenhum produto no funil ainda. Abra um produto analisado e escolha "Em investigação", ou envie itens do Scanner de catálogos.</div>`; return; }
    const R = window.RADAR;
    $("#fnLista").innerHTML = ESTADOS.map((e) => { const g = itens.filter(([, it]) => it.estado === e); if (!g.length) return "";
      return `<div class="card" style="margin-top:12px"><h3>${esc(e)} <span class="mut" style="font-weight:400">(${g.length})</span></h3><div class="scroll"><table class="stack"><thead><tr><th>Produto</th><th>Origem</th><th class="n">Nota</th><th>Último motivo</th><th>Mudar para</th></tr></thead><tbody>${g.map(([id, it]) => {
        const r = it.relId ? reports.find((x) => x.id === it.relId) : null; const s = r ? R.calcNota(r) : null; const ult = (it.historico || []).slice(-1)[0] || {};
        return `<tr><td>${r ? `<a href="#p/${esc(r.id)}">${esc(it.titulo)}</a>` : esc(it.titulo)}</td><td>${esc(it.origem || "")}</td><td class="n">${s ? s.nota + ` <span class="mut">(${s.confianca}%)</span>` : "—"}</td><td>${esc(ult.data || "")} ${esc(ult.nota || "")}</td><td><select data-fn="${esc(id)}" aria-label="Mudar estado">${ESTADOS.map((x) => `<option ${x === it.estado ? "selected" : ""}>${esc(x)}</option>`).join("")}</select></td></tr>`; }).join("")}</tbody></table></div></div>`; }).join("");
    el.querySelectorAll("[data-fn]").forEach((sel) => (sel.onchange = async () => { await mudarEstado(sel.dataset.fn, {}, sel.value, "mudado no funil"); renderFunil(reports); }));
  }
  async function ficha(r, s) {
    const det = $("#det"); if (!det) return;
    const hero = det.querySelector(".card"); if (!hero) return;
    const box = document.createElement("div");
    box.className = "card"; box.style.marginTop = "10px";
    box.innerHTML = `<div style="display:flex;gap:10px;flex-wrap:wrap;align-items:end"><div><label class="mut" for="dcEstado" style="display:block">Decisão de compra</label><select id="dcEstado">${ESTADOS.map((e) => `<option>${esc(e)}</option>`).join("")}</select></div>
<div style="flex:1 1 220px"><label class="mut" for="dcNota" style="display:block">Motivo (opcional)</label><input id="dcNota" style="width:100%" placeholder="ex.: pedir cotação com NF à Ke Home"></div>
<button id="dcSalvar">Salvar decisão</button><button class="sec" id="dcLucro">Ver lucro em cada marketplace</button></div><p class="mut" id="dcHist" style="margin:8px 0 0"></p>`;
    hero.after(box);
    $("#dcLucro").onclick = () => { window.__lucroRel = r.id; location.hash = "lucro"; };
    const dec = await ler("decisoes"); const it = (dec.itens || {})["r:" + r.id];
    if (it) { $("#dcEstado").value = it.estado; $("#dcHist").textContent = "Histórico: " + (it.historico || []).map((h) => `${h.data} ${h.estado}${h.nota ? " (" + h.nota + ")" : ""}`).join(" → "); }
    else $("#dcHist").textContent = "Ainda fora do funil.";
    $("#dcSalvar").onclick = async () => {
      try { const x = await mudarEstado("r:" + r.id, { titulo: r.titulo, relId: r.id, origem: "Produto analisado" }, $("#dcEstado").value, $("#dcNota").value.trim()); $("#dcNota").value = "";
        $("#dcHist").textContent = "Salvo. Histórico: " + x.historico.map((h) => `${h.data} ${h.estado}${h.nota ? " (" + h.nota + ")" : ""}`).join(" → "); window.RADAR && cards(window.RADAR.dados().reports); }
      catch (e) { $("#dcHist").textContent = "Não consegui salvar. Tente de novo."; }
    };
  }
  async function cards() {
    const dec = await ler("decisoes"); const itens = dec.itens || {};
    document.querySelectorAll(".pc[data-id]").forEach((b) => { const it = itens["r:" + b.dataset.id]; let c = b.querySelector(".dchip");
      if (!it) { if (c) c.remove(); return; }
      if (!c) { c = document.createElement("span"); c.className = "chip dchip"; c.style.alignSelf = "flex-start"; b.appendChild(c); }
      c.textContent = "Decisão: " + it.estado; });
  }

  /* ---------------- scanner de catálogos ---------------- */
  const CAMPOS = [
    ["codigo", "Código", /^(c[oó]d(igo)?|ref(er[eê]ncia)?|sku|item)\b/i],
    ["produto", "Produto", /(produto|descri|nome|mercadoria)/i],
    ["marca", "Marca", /marca|fabricante/i],
    ["modelo", "Modelo", /modelo/i],
    ["ean", "EAN/GTIN", /ean|gtin|barra/i],
    ["ncm", "NCM", /ncm/i],
    ["preco", "Preço de compra (R$)", /(pre[cç]o|valor|unit|custo)/i],
    ["minimo", "Pedido mínimo", /(m[ií]n|qtd|quant|m[uú]lt)/i],
    ["unidade", "Unidade/embalagem", /(unid|^un$|emb|cx)/i],
    ["venda", "Preço de venda esperado (R$)", /(venda|sugerid|pvp)/i],
    ["fornecedor", "Fornecedor/catálogo", /^fornecedor\/cat[aá]logo$/i],
  ];
  const numBR = (v) => { if (v == null || v === "") return null; if (typeof v === "number") return v; const s = String(v).replace(/[^\d,.-]/g, ""); const t = s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s; const n = parseFloat(t); return isNaN(n) ? null : n; };
  let scan = { linhas: [], cab: [], mapa: {}, fornecedor: "", arquivo: "" };

  function parseCSV(txt) {
    const amostra = txt.split(/\r?\n/).slice(0, 20); const conta = (c) => Math.max(0, ...amostra.map((l) => l.split(c).length - 1));
    const sep = [";", "\t", ","].sort((a, b) => conta(b) - conta(a))[0];
    const out = []; let row = [], cur = "", q = false;
    for (let i = 0; i < txt.length; i++) { const ch = txt[i];
      if (q) { if (ch === '"') { if (txt[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; }
      else if (ch === '"') q = true; else if (ch === sep) { row.push(cur); cur = ""; } else if (ch === "\n") { row.push(cur.replace(/\r$/, "")); out.push(row); row = []; cur = ""; } else cur += ch; }
    if (cur || row.length) { row.push(cur); out.push(row); }
    return out.filter((r) => r.some((c) => String(c).trim()));
  }
  async function carregaXLSX() {
    if (window.XLSX) return window.XLSX;
    await new Promise((ok, err) => { const sc = document.createElement("script"); sc.src = "https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js"; sc.onload = ok; sc.onerror = err; document.head.appendChild(sc); });
    return window.XLSX;
  }
  function achaCabecalho(rows) {
    // a linha de cabeçalho é a primeira (nas 15 primeiras) com mais campos reconhecidos
    let best = 0, bi = 0;
    rows.slice(0, 15).forEach((r, i) => { const k = CAMPOS.filter(([, , re]) => r.some((c) => re.test(String(c).trim()))).length; if (k > best) { best = k; bi = i; } });
    return bi;
  }
  function autoMapa(cab) {
    const m = {}; const usados = new Set();
    // preço de compra: entre várias colunas de preço, prefere ATACADO / À VISTA / CNPJ e evita VAREJO, SUGERIDO, prazo (30/60/90) e CPF
    const nota = (c) => { const t = norm(c); return (/atacado/.test(t) ? 3 : 0) + (/a vista|avista/.test(t) ? 2 : 0) + (/cnpj/.test(t) ? 1 : 0) - (/varejo|sugerid|venda|consumidor|prazo|\b(30|60|90)\b|cpf/.test(t) ? 3 : 0); };
    for (const [k, , re] of CAMPOS) {
      const idx = cab.map((c, j) => j).filter((j) => !usados.has(j) && re.test(String(cab[j]).trim()));
      if (!idx.length) continue;
      const i = k === "preco" ? idx.sort((a, b) => nota(cab[b]) - nota(cab[a]) || a - b)[0] : idx[0];
      m[k] = i; usados.add(i);
    }
    return m;
  }
  /* ---------- PDF: lê o texto no navegador (pdf.js hospedado no próprio Radar) ---------- */
  let pdfjs = null;
  async function carregaPDF() {
    if (pdfjs) return pdfjs;
    pdfjs = await import("/radar/pdfjs/pdf.min.js");
    pdfjs.GlobalWorkerOptions.workerSrc = "/radar/pdfjs/pdf.worker.min.js";
    return pdfjs;
  }
  const RE_PRECO = /(?:R\$\s*)?\d{1,3}(?:\.\d{3})*,\d{2}(?!\d)/;
  // junta os pedaços de texto de cada página em linhas e "blocos" (separados por espaço grande na horizontal)
  async function textoPDF(file, progresso) {
    const P = await carregaPDF();
    const doc = await P.getDocument({ data: await file.arrayBuffer() }).promise;
    const paginas = [];
    for (let n = 1; n <= doc.numPages; n++) {
      if (progresso) progresso(n, doc.numPages);
      const pg = await doc.getPage(n), tc = await pg.getTextContent();
      const itens = tc.items.filter((i) => i.str && i.str.trim()).map((i) => ({ x: i.transform[4], y: i.transform[5], w: i.width, h: Math.abs(i.transform[3]) || 8, t: i.str }));
      itens.sort((a, b) => b.y - a.y || a.x - b.x);
      const linhas = [];
      for (const it of itens) { const l = linhas.find((L) => Math.abs(L.y - it.y) <= Math.max(2, it.h * 0.4)); if (l) l.itens.push(it); else linhas.push({ y: it.y, itens: [it] }); }
      const blocos = [];
      for (const L of linhas) {
        L.itens.sort((a, b) => a.x - b.x);
        let cur = null;
        for (const it of L.itens) {
          if (cur && it.x - (cur.x2) < Math.max(10, it.h * 0.7)) { cur.t += (it.x - cur.x2 > 1 ? " " : "") + it.t; cur.x2 = it.x + it.w; }
          else { cur = { x: it.x, x2: it.x + it.w, y: L.y, h: it.h, t: it.t }; blocos.push(cur); }
        }
      }
      let imagens = [];
      try { imagens = await fotosDaPagina(P, pg); } catch (e) { imagens = []; }
      paginas.push({ linhas, imagens, blocos: blocos.map((b) => ({ ...b, t: b.t.replace(/\s+/g, " ").trim() })).filter((b) => b.t) });
      pg.cleanup();
    }
    return paginas;
  }
  // fotos dos produtos: posição de cada imagem desenhada na página (lista de operações do PDF) + recorte da página renderizada
  let totalFotos = 0;
  async function fotosDaPagina(P, pg) {
    if (totalFotos > 600) return [];
    const ops = await pg.getOperatorList(), O = P.OPS;
    const mul = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
    let ctm = [1, 0, 0, 1, 0, 0]; const pilha = []; const caixas = [];
    const vp1 = pg.getViewport({ scale: 1 }), areaPag = vp1.width * vp1.height;
    for (let i = 0; i < ops.fnArray.length; i++) {
      const fn = ops.fnArray[i], a = ops.argsArray[i];
      if (fn === O.save) pilha.push(ctm);
      else if (fn === O.restore) ctm = pilha.pop() || [1, 0, 0, 1, 0, 0];
      else if (fn === O.transform) ctm = mul(ctm, a);
      else if (fn === O.paintFormXObjectBegin) { pilha.push(ctm); if (a && a[0]) ctm = mul(ctm, a[0]); }
      else if (fn === O.paintFormXObjectEnd) ctm = pilha.pop() || [1, 0, 0, 1, 0, 0];
      else if (fn === O.paintImageXObject || fn === O.paintInlineImageXObject || fn === O.paintImageXObjectRepeat) {
        const xs = [ctm[4], ctm[0] + ctm[4], ctm[2] + ctm[4], ctm[0] + ctm[2] + ctm[4]], ys = [ctm[5], ctm[1] + ctm[5], ctm[3] + ctm[5], ctm[1] + ctm[3] + ctm[5]];
        const b = { x1: Math.min(...xs), x2: Math.max(...xs), y1: Math.min(...ys), y2: Math.max(...ys) };
        const w = b.x2 - b.x1, h = b.y2 - b.y1;
        if (w >= 25 && h >= 25 && w * h < areaPag * 0.6) caixas.push(b);
      }
    }
    if (!caixas.length) return [];
    const esc = Math.min(2, 1100 / vp1.width), vp = pg.getViewport({ scale: esc });
    const cv = document.createElement("canvas"); cv.width = Math.ceil(vp.width); cv.height = Math.ceil(vp.height);
    await pg.render({ canvasContext: cv.getContext("2d"), viewport: vp }).promise;
    const out = [];
    for (const b of caixas.slice(0, 80)) {
      const r = vp.convertToViewportRectangle([b.x1, b.y1, b.x2, b.y2]);
      const x = Math.max(0, Math.min(r[0], r[2])), y = Math.max(0, Math.min(r[1], r[3])), w = Math.min(cv.width - x, Math.abs(r[2] - r[0])), h = Math.min(cv.height - y, Math.abs(r[3] - r[1]));
      if (w < 10 || h < 10) continue;
      const k = Math.min(1, 160 / Math.max(w, h)), t = document.createElement("canvas"); t.width = Math.round(w * k); t.height = Math.round(h * k);
      const cx = t.getContext("2d"); cx.fillStyle = "#fff"; cx.fillRect(0, 0, t.width, t.height); cx.drawImage(cv, x, y, w, h, 0, 0, t.width, t.height);
      out.push({ ...b, foto: t.toDataURL("image/jpeg", 0.75) }); totalFotos++;
    }
    cv.width = cv.height = 0;
    return out;
  }
  function fotoPara(pg, P) {
    let melhor = null, dm = 1e9;
    for (const I of pg.imagens || []) {
      const ov = Math.min(P.x2, I.x2) - Math.max(P.x1, I.x1), mw = Math.min(P.x2 - P.x1, I.x2 - I.x1) || 1;
      let d = null;
      if (ov > 0.3 * mw && I.y1 >= P.yBot - 10 && I.y1 - P.yTop < 300) d = Math.max(0, I.y1 - P.yTop); // acima do nome
      else if (I.x2 <= P.x1 + 10 && P.x1 - I.x2 < 250 && Math.min(P.yTop, I.y2) - Math.max(P.yBot, I.y1) > -10) d = P.x1 - I.x2; // à esquerda, mesma faixa
      if (d != null && d < dm) { dm = d; melhor = I; }
    }
    return melhor ? melhor.foto : null;
  }
  // 1º tenta achar uma tabela (cabeçalho reconhecido); senão, modo catálogo: cada preço vira um produto com o texto logo acima/ao lado
  function rowsDoPDF(paginas) {
    const tab = [];
    for (const pg of paginas) for (const L of pg.linhas) {
      const cel = []; let cur = null;
      for (const it of L.itens) { if (cur && it.x - cur.x2 < Math.max(12, it.h * 1.5)) { cur.t += " " + it.t; cur.x2 = it.x + it.w; } else { cur = { x2: it.x + it.w, t: it.t }; cel.push(cur); } }
      const row = cel.map((c) => c.t.replace(/\s+/g, " ").trim());
      const I = (pg.imagens || []).find((im) => L.y >= im.y1 - 6 && L.y <= im.y2 + 6);
      if (I) row.foto = I.foto;
      tab.push(row);
    }
    const hi = achaCabecalho(tab);
    const cab = tab[hi] || [];
    const reconhecidos = CAMPOS.filter(([, , re]) => cab.some((c) => re.test(String(c).trim()))).length;
    if (reconhecidos >= 2 && tab.slice(hi + 1).filter((r) => r.length >= 2 && r.some((c) => RE_PRECO.test(c))).length >= 3) return { rows: tab.slice(hi), modo: "tabela" };
    const out = [["Código", "Produto", "Preço"]];
    // se o catálogo escreve "R$" nos preços, só isso conta como preço (evita ler medidas como 0,80x1,80)
    const comR = paginas.reduce((n, pg) => n + pg.blocos.filter((b) => /R\$\s*\d/.test(b.t)).length, 0);
    const RE_P = comR >= 5 ? /R\$\s*\d{1,3}(?:\.\d{3})*,\d{2}(?!\d)/ : /(?<![\dxX×]\s?)(?:R\$\s*)?\d{1,3}(?:\.\d{3})*,\d{2}(?!\d|\s*[xX×])/;
    const MEDIDA = /\d+(?:[.,]\d+)?\s*[xX×]\s*\d|\b\d+(?:[.,]\d+)?\s*(?:cm|mm|m|ml|l|lt|g|kg|pcs|p[çc]s|pe[çc]as|un|unid|fios)\b/i;
    const sobrepoe = (o, b) => o.x < b.x2 + 40 && o.x2 > b.x - 40;
    const cx = (o) => (o.x + o.x2) / 2;
    for (const pg of paginas) {
      for (const b of pg.blocos) {
        const m = b.t.match(RE_P); if (!m) continue;
        let nome = b.t.replace(m[0], "").replace(/R\$|por|apenas|cada|unid\.?|un\.?/gi, " ").replace(/\s+/g, " ").trim();
        const P = { x1: b.x, x2: b.x2, yTop: b.y + b.h, yBot: b.y };
        if (nome.replace(/[^a-zà-ú]/gi, "").length < 4) {
          // sobe linha a linha enquanto o texto está colado (nome em 2–3 linhas, ex.: "Toalha de Banho" / "Folha"); para no preço de cima ou num título maior
          const cands = pg.blocos.filter((o) => o !== b && o.y > b.y && sobrepoe(o, b)).sort((x, y) => x.y - y.y);
          const acima = []; let topo = b.y + b.h, hRef = null;
          for (const o of cands) {
            if (RE_P.test(o.t)) break;
            if (o.y - topo > Math.max(14, (hRef || b.h) * 1.2)) break;
            if (hRef && o.h > hRef * 1.35) break;
            // dois textos na mesma linha (produtos lado a lado): fica o mais centralizado com o preço
            if (acima.length && Math.abs(o.y - acima[acima.length - 1].y) < Math.max(2, o.h * 0.4)) { const l = acima[acima.length - 1]; if (Math.abs(cx(o) - cx(b)) < Math.abs(cx(l) - cx(b))) acima[acima.length - 1] = o; continue; }
            acima.push(o); topo = o.y + o.h; hRef = hRef || o.h;
            if (acima.length >= 4) break;
          }
          if (!acima.length) { const o = cands.find((o) => !RE_P.test(o.t) && o.y - (b.y + b.h) < b.h * 8 && o.t.replace(/[^a-zà-ú]/gi, "").length >= 4); if (o) acima.push(o); }
          acima.sort((x, y) => y.y - x.y || x.x - y.x);
          nome = acima.map((o) => o.t).join(" ").trim();
          for (const o of acima) { P.x1 = Math.min(P.x1, o.x); P.x2 = Math.max(P.x2, o.x2); P.yTop = Math.max(P.yTop, o.y + o.h); }
          // medida logo abaixo do preço (ex.: 0,80x1,80)
          const abaixo = pg.blocos.filter((o) => o !== b && o.y < b.y && b.y - (o.y + o.h) < Math.max(14, b.h * 1.5) && sobrepoe(o, b) && MEDIDA.test(o.t) && !RE_P.test(o.t)).sort((x, y) => y.y - x.y || Math.abs(cx(x) - cx(b)) - Math.abs(cx(y) - cx(b)))[0];
          if (abaixo && !nome.includes(abaixo.t)) nome += " " + abaixo.t;
        }
        // variação de tamanho ("Lençol Queen", "Casal") sem o nome do produto: junta o título do grupo acima (ex.: "JG Cama 300 Fios Ricamo")
        const VAR = /\b(casal|queen|king|super king|solteir\w*|berco|ber[çc]o|p|m|g|gg|\d+\s*cad\w*)\b/i;
        if (nome && VAR.test(nome) && (nome.match(/[a-zà-ú]{4,}/gi) || []).filter((w) => !/^(len[çc]ol|len[çc][óo]is|jogo|cama|casal|queen|king|super|solteir\w*|fronha|fronhas|elastico|el[áa]stico|com|sem|pe[çc]as|cozinha|cadeiras?)$/i.test(w)).length < 1) {
          const hN = Math.min(...[b, ...pg.blocos.filter((o) => o.y > b.y && o.y < P.yTop + 1 && sobrepoe(o, b))].map((o) => o.h));
          const cab = pg.blocos.filter((o) => o.y > P.yTop && o.h >= hN * 1.15 && !RE_P.test(o.t) && /[a-zà-ú]{3,}/i.test(o.t) && !VAR.test(o.t)).sort((x, y) => x.y - y.y)[0];
          if (cab) {
            const grupo = [cab]; let top = cab.y + cab.h;
            for (const o of pg.blocos.filter((o) => o.y > cab.y && !RE_P.test(o.t)).sort((x, y) => x.y - y.y)) { if (o.y - top > cab.h * 1.2 || o.h < cab.h * 0.7) break; grupo.push(o); top = o.y + o.h; if (grupo.length >= 3) break; }
            const titulo = grupo.sort((x, y) => y.y - x.y).map((o) => o.t).join(" ");
            if (!norm(nome).includes(norm(titulo))) { const tw = new Set(expande(titulo).split(/\s+/)); const resto = nome.split(/\s+/); while (resto.length > 1 && tw.has(expande(resto[0]))) resto.shift(); nome = titulo + " " + resto.join(" "); }
          }
        }
        // nome fraco ("Banho: 0,80x1,50", "Queen", "5 Peças", "CONTÉM: …"): herda o último nome forte da página
        const palavras = (t) => (t.match(/[a-zà-ú]{4,}/gi) || []).filter((w) => !/^(banho|rosto|piso|lavabo|social|queen|casal|solteir\w*|king|pe[çc]as|cont[ée]m|toalhas?)$/i.test(w));
        if (nome && palavras(nome).length < 1 && pg.titulo === undefined) { const t = pg.blocos.filter((o) => !RE_P.test(o.t) && /[a-zà-ú]{4,}/i.test(o.t)).sort((x, y) => y.h - x.h)[0]; pg.titulo = t && t.h >= b.h * 1.2 ? t.t.replace(/^toalhas$/i, "Toalha").replace(/^len[çc][óo]is$/i, "Lençol") : null; }
        if (nome && palavras(nome).length < 1 && (pg.ultimoForte || pg.titulo)) {
          const base = (pg.ultimoForte || pg.titulo).replace(/\s*\d+[.,]?\d*\s*[xX×].*$/, "").trim(), fraco = nome.replace(/:/g, " ").replace(/\s+/g, " ").trim();
          const tipo = (fraco.match(/^(banho|rosto|piso|lavabo)\b/i) || [])[1];
          nome = tipo && /\b(banho|rosto|piso|lavabo)\b/i.test(base) ? base.replace(/\b(banho|rosto|piso|lavabo)\b/i, tipo.toLowerCase()) + fraco.slice(tipo.length) : base + " " + fraco;
        } else if (nome && palavras(nome).length < 1 && /^(banho|rosto|piso|lavabo)\b/i.test(nome)) nome = "Toalha de " + nome.replace(/:/g, " ").replace(/\s+/g, " ").trim();
        else if (nome && palavras(nome).length >= 1) pg.ultimoForte = nome;
        if (!nome || nome.replace(/[^a-zà-ú]/gi, "").length < 3) continue;
        const cod = (nome.match(/(?:c[óo]d(?:igo)?|ref)\.?\s*[:\-]?\s*([A-Z0-9][\w\-./]*)/i) || [])[1] || "";
        if (cod) nome = nome.replace(/(?:c[óo]d(?:igo)?|ref)\.?\s*[:\-]?\s*[A-Z0-9][\w\-./]*/i, " ").replace(/\s+/g, " ").trim();
        const row = [cod, nome.slice(0, 200), m[0]]; const f = fotoPara(pg, P); if (f) row.foto = f;
        out.push(row);
      }
    }
    return { rows: out, modo: "catalogo" };
  }
  /* ---------- leitura de um arquivo (PDF, Excel ou CSV) em linhas ---------- */
  async function lerRows(file, progresso) {
    const nome = file.name.toLowerCase();
    if (nome.endsWith(".pdf")) {
      const pgs = await textoPDF(file, progresso);
      const chars = pgs.reduce((s, p) => s + p.blocos.reduce((a, b) => a + b.t.length, 0), 0);
      if (chars < 30) throw new Error("pdf-imagem");
      const r = rowsDoPDF(pgs);
      if (r.rows.length < 2) throw new Error("pdf-sem-preco");
      r.texto = pgs.map((p) => p.blocos.map((b) => b.t).join("\n")).join("\n").slice(0, 400000);
      return r;
    }
    const comTexto = (rows) => ({ rows, modo: "tabela", texto: rows.slice(0, 3000).map((r) => r.join(" ")).join("\n") });
    if (nome.endsWith(".csv") || nome.endsWith(".txt")) return comTexto(parseCSV(await file.text()));
    if (/\.xlsx?$/.test(nome)) { const X = await carregaXLSX(); const wb = X.read(await file.arrayBuffer()); const ws = wb.Sheets[wb.SheetNames[0]]; return comTexto(X.utils.sheet_to_json(ws, { header: 1, raw: true, defval: "" })); }
    throw new Error("formato");
  }
  const KEYS = CAMPOS.map(([k]) => k);
  // vários catálogos: cada arquivo tem suas colunas; tudo vira uma lista única no formato padrão
  async function lerArquivos(files, progresso) {
    totalFotos = 0;
    const linhas = [], erros = [], nomes = [], ufsLidas = {};
    const forn = (scan.fornecedor || "").trim();
    let modoPDF = null;
    for (let k = 0; k < files.length; k++) {
      const f = files[k], base = f.name.replace(/\.[^.]+$/, "");
      try {
        const r = await lerRows(f, (n, t) => progresso && progresso(`Arquivo ${k + 1} de ${files.length} (${f.name}): página ${n} de ${t}…`));
        const uf = detectaUF(r.texto);
        if (files.length === 1) { // um arquivo só: mantém as colunas originais (dá para corrigir o mapeamento)
          const hi = achaCabecalho(r.rows); const cab = r.rows[hi].map((c) => String(c).trim());
          scan = { cab, mapa: autoMapa(cab), linhas: r.rows.slice(hi + 1).filter((x) => x.some((c) => String(c).trim())), fornecedor: scan.fornecedor, arquivo: f.name, modoPDF: r.modo, arquivos: [f.name], ufs: {}, ufAuto: {} };
          const nomeF = scan.fornecedor || f.name; if (uf) { scan.ufs[nomeF] = uf; scan.ufAuto[nomeF] = true; }
          return { erros };
        }
        if (uf) { ufsLidas[forn ? `${forn} · ${base}` : base] = uf; }
        const hi = achaCabecalho(r.rows); const cab = r.rows[hi].map((c) => String(c).trim()); const m = autoMapa(cab);
        for (const row of r.rows.slice(hi + 1)) {
          if (!row.some((c) => String(c).trim())) continue;
          const a = KEYS.map((key) => (key === "fornecedor" ? (forn ? `${forn} · ${base}` : base) : m[key] != null ? row[m[key]] ?? "" : ""));
          if (row.foto) a.foto = row.foto;
          linhas.push(a);
        }
        if (r.modo === "catalogo") modoPDF = "catalogo";
        nomes.push(f.name);
      } catch (e) { erros.push(f.name + ": " + msgErro(e)); }
    }
    scan = { cab: CAMPOS.map(([, t]) => t), mapa: Object.fromEntries(KEYS.map((key, i) => [key, i])), linhas, fornecedor: scan.fornecedor, arquivo: `${nomes.length} catálogos`, arquivos: nomes, modoPDF, ufs: { ...ufsLidas }, ufAuto: Object.fromEntries(Object.keys(ufsLidas).map((x) => [x, true])) };
    return { erros };
  }
  const msgErro = (err) => { const m = (err && err.message) || "";
    return /pdf-imagem/.test(m) ? "PDF é imagem (escaneado), sem texto para ler: mande no chat do projeto."
      : /pdf-sem-preco/.test(m) ? "não achei preços no formato R$ 0,00."
      : /formato/.test(m) ? "formato não aceito (use PDF, .xlsx, .xls ou .csv)." : "não consegui ler o arquivo."; };
  function itensDoScan() {
    const m = scan.mapa;
    return scan.linhas.map((r, i) => { const g = (k) => (m[k] != null ? r[m[k]] : ""); return { i, foto: r.foto || null, codigo: String(g("codigo")), produto: String(g("produto")).trim(), marca: String(g("marca")), modelo: String(g("modelo")), ean: String(g("ean")), ncm: String(g("ncm")), preco: numBR(g("preco")), minimo: numBR(g("minimo")), unidade: String(g("unidade")), venda: scan.venda?.[i] ?? numBR(g("venda")), fornecedor: String(g("fornecedor") || scan.fornecedor || scan.arquivo || "") }; }).filter((x) => x.produto);
  }

  /* ---------- premissas de custo (editáveis, guardadas neste navegador) ---------- */
  // custos da Casas King (MEI/SIMEI em Campo Grande-MS). Tudo editável na tela; ESTIMADO até o contador confirmar.
  const CUSTO_PADRAO = { uf: "??", icmsOn: 0, internaMS: 17, frete: 5, emb: 2, ads: 10, adsShopee: 8, adsAmazon: 10, adsMagalu: 5, perdas: 3, alvo: 25, das: 82.05, fixos: 250, unidMes: 200, aprofundar: 15, completos: 60, quebra: 1, gasolina: 150, freteKg: 2 };
  // v2 (08/12): padrões definitivos do Anderson; valores salvos antes disso para estes campos são trocados pelos novos
  const custos = () => { try { const sv = JSON.parse(localStorage.getItem("rck-scan-custos") || "{}"); if ((sv.v || 0) < 2) { ["ads", "fixos", "uf", "perdas"].forEach((x) => delete sv[x]); } if ((sv.v || 0) < 3) delete sv.icmsOn; return { ...CUSTO_PADRAO, ...sv, v: 3 }; } catch (e) { return { ...CUSTO_PADRAO, v: 3 }; } };
  // Anúncios por canal (% do preço): ML 10 (vendedor novo), Shopee 8, Amazon 10, Magalu 5 — editáveis
  const adsDe = (mp) => { const k = custos(), id = (mp && mp.id) || ""; return id.startsWith("ml") ? k.ads : id === "shopee" ? k.adsShopee : id === "amazon" ? k.adsAmazon : id === "magalu" ? k.adsMagalu : k.ads; };
  const UFS = "?? AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO".split(" ");
  // alíquota interestadual de ICMS para MS: origem Sul/Sudeste (exceto ES) = 7%; demais = 12%; dentro de MS = sem diferença
  const interestadual = (uf) => (uf === "MS" ? null : uf === "??" || ["SP", "RJ", "MG", "PR", "SC", "RS"].includes(uf) ? 7 : 12); // estado desconhecido: conta o pior caso (17% − 7% = 10%)
  const ufDe = (it) => ((scan.ufs || {})[it.fornecedor] || custos().uf || "??").toUpperCase();
  function icmsPct(uf) { const k = custos(); if (!k.icmsOn) return 0; const i = interestadual(uf); return i == null ? 0 : Math.max(0, k.internaMS - i); }
  // custo real por unidade = (catálogo + frete) + ICMS de entrada sobre (catálogo + frete) + custos fixos da empresa rateados
  // peso ESTIMADO por tipo de produto (kg por unidade; "un" = multiplica pela quantidade do jogo/kit)
  const PESOS = [[/toalha de (banho|banhao)|toalha banhao|banhao/, 0.45], [/toalha de rosto|toalha rosto/, 0.15], [/toalha de piso|piso/, 0.25], [/toalha de mesa/, 0.6], [/jogo (de )?toalhas?/, 0.4, "un"],
    [/edredom|edredon/, 2.2], [/colcha|cobre leito|cobreleito/, 2], [/cobertor/, 1.8], [/manta/, 1.5], [/jogo (de )?cama.*king|lencol.*king/, 1.6], [/jogo (de )?cama.*queen|lencol.*queen/, 1.4], [/jogo (de )?cama|lencol.*casal/, 1.2], [/lencol/, 0.9], [/travesseiro/, 0.7], [/fronha/, 0.15],
    [/cortina.*blackout|blackout/, 1.8], [/cortina/, 1.2], [/passadeira/, 0.6], [/tapete/, 0.8], [/capa de sofa/, 1.2], [/capa de almofada/, 0.15], [/almofada/, 0.4], [/caminho de mesa/, 0.3], [/jogo americano/, 0.3],
    [/pano de (prato|copa)|cobre tudo/, 0.08, "un"], [/jogo (de )?cozinha|capa.*(eletro|cozinha)/, 0.5], [/capa de cadeira|capas de cadeira/, 0.15, "un"], [/pote/, 0.3, "un"], [/copo|taca/, 0.3, "un"], [/garrafa/, 0.6], [/travessa/, 0.8], [/faca/, 0.1, "un"], [/cesta/, 0.4, "un"], [/porta tempero/, 0.08, "un"]];
  function pesoDe(it) {
    const t = expande(it.produto);
    for (const [re, kg, un] of PESOS) if (re.test(t)) return +(kg * (un ? qtd(it.produto) || 1 : 1)).toFixed(2);
    return null;
  }
  function custoParte(it) {
    if (!it.preco) return null;
    const k = custos(), peso = pesoDe(it), porKg = k.freteKg > 0 && peso != null;
    const uf = ufDe(it), fr = porKg ? k.freteKg * peso : it.preco * (k.frete / 100), ic = (it.preco + fr) * (icmsPct(uf) / 100), fx = k.unidMes > 0 ? (k.das + k.fixos) / k.unidMes : 0, gs = k.unidMes > 0 ? k.gasolina / k.unidMes : 0;
    return { catalogo: it.preco, frete: fr, peso, freteTxt: porKg ? `${peso} kg × ${brl(k.freteKg)}/kg, peso estimado` : `${k.frete}% da compra`, icms: ic, icmsPct: icmsPct(uf), uf, fixo: fx, gasolina: gs, total: it.preco + fr + ic + fx + gs };
  }
  const custoReal = (it) => { const c = custoParte(it); return c ? c.total : null; };
  // descobre a UF do fornecedor pelo texto do catálogo: CEP, " - GO", "/GO", capitais e cidades grandes
  const CEP_UF = [[1000, 19999, "SP"], [20000, 28999, "RJ"], [29000, 29999, "ES"], [30000, 39999, "MG"], [40000, 48999, "BA"], [49000, 49999, "SE"], [50000, 56999, "PE"], [57000, 57999, "AL"], [58000, 58999, "PB"], [59000, 59999, "RN"], [60000, 63999, "CE"], [64000, 64999, "PI"], [65000, 65999, "MA"], [66000, 68899, "PA"], [68900, 68999, "AP"], [69000, 69299, "AM"], [69300, 69399, "RR"], [69400, 69899, "AM"], [69900, 69999, "AC"], [70000, 73699, "DF"], [72800, 76799, "GO"], [76800, 76999, "RO"], [77000, 77999, "TO"], [78000, 78899, "MT"], [79000, 79999, "MS"], [80000, 87999, "PR"], [88000, 89999, "SC"], [90000, 99999, "RS"]];
  const CIDADES = { GO: /goi[aâ]nia|an[aá]polis|aparecida de goi|rio verde|senador canedo|trindade|catal[aã]o|itumbiara|jata[ií]/i, SP: /s[aã]o paulo|campinas|guarulhos|santo andr[eé]|osasco|ribeir[aã]o preto|sorocaba|s[aã]o bernardo/i, MG: /belo horizonte|uberl[aâ]ndia|contagem|juiz de fora|betim|divin[oó]polis/i, PR: /curitiba|londrina|maring[aá]|cascavel/i, SC: /florian[oó]polis|joinville|blumenau|brusque|itaja[ií]/i, RJ: /rio de janeiro|niter[oó]i|duque de caxias|nova igua[cç]u/i, RS: /porto alegre|caxias do sul|novo hamburgo/i, MS: /campo grande|dourados|tr[eê]s lagoas/i, DF: /bras[ií]lia|taguatinga|ceil[aâ]ndia/i, MT: /cuiab[aá]|v[aá]rzea grande|rondon[oó]polis/i, CE: /fortaleza/i, PE: /recife|caruaru|toritama|santa cruz do capibaribe/i, BA: /salvador|feira de santana/i, ES: /vit[oó]ria|vila velha|serra - es/i };
  function detectaUF(texto) {
    if (!texto) return null;
    const v = {}; const soma = (uf, p) => (v[uf] = (v[uf] || 0) + p);
    for (const m of texto.matchAll(/\b(\d{2})\.?(\d{3})-(\d{3})\b/g)) { const n = +(m[1] + m[2]); const f = CEP_UF.filter(([a, b]) => n >= a && n <= b).pop(); if (f) soma(f[2], 3); }
    for (const m of texto.matchAll(/(?:\s[-–]\s?|\/)\s?([A-Z]{2})(?=[\s,.;)]|$)/g)) if (UFS.includes(m[1])) soma(m[1], 2);
    for (const [uf, re] of Object.entries(CIDADES)) { const n = (texto.match(new RegExp(re.source, "gi")) || []).length; if (n) soma(uf, 2 * Math.min(n, 3)); }
    const best = Object.entries(v).sort((a, b) => b[1] - a[1])[0];
    return best ? best[0] : null;
  }
  // preço de venda sugerido no canal: menor preço que deixa a margem alvo depois de tudo (busca binária)
  function precoSugerido(it, mpId) {
    const cr = custoReal(it), mp = (window.MARKETPLACES || []).find((m) => m.id === mpId);
    if (!cr || !mp || !window.RadarMulti) return null;
    const k = custos(), ok = (p) => { const r = window.RadarMulti._calcula(mp, { preco: p, custo: 0, freteCompra: 0, embalagem: k.emb, ads: adsDe(mp), perdas: k.perdas + k.quebra, alvo: k.alvo, precoCanal: {}, freteManual: {} }, "b"); return r && r.margem - cr >= (k.alvo / 100) * p; };
    let lo = cr, hi = cr * 4 + 30; if (!ok(hi)) { hi = cr * 20 + 100; if (!ok(hi)) return null; }
    for (let j = 0; j < 30; j++) { const m = (lo + hi) / 2; if (ok(m)) hi = m; else lo = m; }
    return Math.ceil(hi * 10) / 10 - 0.1 >= hi ? Math.ceil(hi) - 0.1 : Math.ceil(hi * 10) / 10; // arredonda para cima (centavos de 10)
  }

  /* ---------- achar o MESMO item na busca (nome + números como 6 peças, 350 ml) ---------- */
  const PARA = new Set("de da do das dos para com sem em ao aos as os um uma por the and kit jogo conjunto jg pcs pecas peca unidade unidades und un cada novo nova original promocao oferta cor cores sortido sortida".split(" "));
  const norm = (t) => String(t || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ç/g, "c");
  const stem = (w) => (w.length > 4 && w.endsWith("s") ? w.slice(0, -1) : w);
  // abreviações comuns de catálogo
  const ABREV = [[/\bjg\b/g, "jogo"], [/\bcoz\b/g, "cozinha"], [/\bcads?\b/g, "cadeiras"], [/\bp[cç]s\b/g, "pecas"], [/\best\b/g, "estampada"], [/\bsolt\b/g, "solteiro"], [/\bcx\b/g, "caixa"], [/\bjgo\b/g, "jogo"]];
  const expande = (t) => ABREV.reduce((a, [re, v]) => a.replace(re, v), norm(t));
  // quantidade do anúncio/produto: kit 10, 12 unidades, jogo 6, pack 3, 6 cadeiras (null = não diz)
  function qtd(t) {
    const x = expande(t);
    const m = x.match(/\bkit\s*(?:c\/|com|de)?\s*(\d{1,3})\b(?!\s*(?:cm|mm|ml|l|m|g|kg|x)\b)/) || x.match(/\b(\d{1,3})\s*(?:unidades|unids?|und|un)\b/) || x.match(/\bpack\s*(?:c\/|com|de)?\s*(\d{1,3})\b/) || x.match(/\bjogo\s*(?:c\/|com|de)?\s*(\d{1,3})\b(?!\s*(?:cm|mm|ml|l|m|g|kg|x)\b)/) || x.match(/\b(\d{1,3})\s*(?:pecas|cadeiras|lugares|toalhas|panos|potes|tacas|copos|facas|pares|tapetes)\b/) || x.match(/\bc\/\s*(\d{1,3})\b/);
    const ini = !m && x.match(/^\s*(\d{1,2})\s+(?!x\b|cm\b|m\b|mm\b|ml\b|l\b|g\b|kg\b|fios\b|lugares\b|cadeiras\b)[a-z]/);
    return m ? +m[1] : ini ? +ini[1] : null;
  }
  // medidas "AxB" normalizadas em cm, sem ordem (0,50x0,80 = 50x80 = 80x50)
  function medidas(t) {
    const out = new Set();
    for (const m of norm(t).matchAll(/(\d+(?:[.,]\d+)?)\s*(?:m|cm)?\s*x\s*(\d+(?:[.,]\d+)?)/g)) {
      const v = [m[1], m[2]].map((n) => { let x = parseFloat(n.replace(",", ".")); if (x < 10) x *= 100; return Math.round(x); }).sort((a, b) => a - b);
      out.add(v.join("x"));
    }
    return out;
  }
  // palavras que querem dizer a mesma coisa nos anúncios (já sem acento e no singular)
  const SIN = { cozinha: ["eletrodomestico", "eletro"], banhao: ["banho", "gigante"], lencol: ["lencoi"], lencoi: ["lencol"], cortina: ["cortinado"], tapete: ["capacho"], completao: ["completo"], cadeira: ["cadeiras"], cadeiras: ["cadeira"], estampada: ["estampado", "estampa"], toalha: ["toalhas"] };
  const MATERIAL = /\b(tear|antiderrapante|algodao|microfibra|poliester|malha|oxford|jacquard|jacquar|vidro|inox|aco|plastico|acrilico|bambu|ceramica|porcelana|madeira|silicone|croche|veludo|felpudo|percal|cetim|linho|sisal|juta|vinil|pvc|aluminio|ferro)\b/g;
  // o anúncio é o MESMO item? nome (≥50% das palavras), números e quantidade iguais
  function bate(it, x, ts, ns) {
    if (x.preco == null) return 0;
    const tc = new Set(toks(x.titulo)), nc = new Set(nums(x.titulo));
    const tem = (w) => tc.has(w) || (SIN[w] || []).some((v) => tc.has(v));
    const score = ts.filter(tem).length / ts.length;
    if (score < 0.5) return 0;
    if (ns.length && ns.filter((n) => nc.has(n)).length / ns.length < 0.5) return 0;
    const qs = qtd(it.produto) || 1, ql = qtd(x.titulo) || 1;
    if (qs !== ql) return 0; // kit/pacote ou jogo de outro tamanho não é o mesmo item
    const ms = medidas(it.produto), ml = medidas(x.titulo);
    if (ms.size && ml.size && ![...ms].some((v) => ml.has(v))) return 0; // medida diferente (ex.: cortina 1,80x2,80 x 2,80x1,40)
    const mats = (t) => new Set((expande(t).match(MATERIAL) || []).map((w) => w.replace(/s$/, "")));
    const mp1 = mats(it.produto), mp2 = mats(x.titulo);
    if (mp1.size && mp2.size && ![...mp1].some((w) => mp2.has(w))) return 0; // material diferente (ex.: tapete de tear x antiderrapante)
    const cr = custoReal(it);
    if (cr && (x.preco > cr * 12 || (x.preco > cr * 5 && score < 0.8))) return 0; // preço muito acima do custo com nome só parecido: outro produto (ex.: cadeiras de jantar)
    return score;
  }
  const toks = (t) => [...new Set(expande(t).replace(/[^a-z0-9]+/g, " ").split(" ").filter((w) => w.length >= 3 && !PARA.has(w) && !/^\d/.test(w)).map(stem))];
  const nums = (t) => [...new Set((norm(t).match(/\d+(?:[.,]\d+)?/g) || []).map((n) => n.replace(",", ".")).filter((n) => n.length <= 5))];
  function casar(it, canal) {
    if (!canal || !canal.ok || !canal.itens) return null;
    const ts = toks(it.produto + " " + it.marca + " " + it.modelo).slice(0, 7), ns = nums(it.produto);
    if (!ts.length) return null;
    const cands = canal.itens.map((x) => ({ x, score: Math.round(bate(it, x, ts, ns) * 100) })).filter((c) => c.score);
    if (!cands.length) return null;
    const topo = Math.max(...cands.map((c) => c.score));
    let melhor = null;
    let pool = cands.filter((c) => c.score >= topo - 15);
    // loja oficial da própria marca costuma anunciar caro: se houver vendedor comum do mesmo item, a referência é ele
    if (pool.some((c) => !c.x.oficial)) pool = pool.filter((c) => !c.x.oficial);
    for (const c of pool) { // entre os mais parecidos, o que mais vende
      const x = c.x;
      if (!melhor || (x.vendas || 0) > (melhor.x.vendas || 0) || ((x.vendas || 0) === (melhor.x.vendas || 0) && c.score > melhor.score)) melhor = c;
    }
    return melhor;
  }
  // preços dos concorrentes do MESMO item na 1ª página: mais vendido, menor e mediana
  function concorrentes(it, c) {
    const r = (scan.precos || {})[it.i], ch = r && r[c]; if (!ch || !ch.ok || !ch.itens) return null;
    const ts = toks(it.produto + " " + it.marca + " " + it.modelo).slice(0, 7), ns = nums(it.produto); if (!ts.length) return null;
    const ps = ch.itens.filter((x) => bate(it, x, ts, ns)).map((x) => x.preco).sort((a, b) => a - b);
    if (!ps.length) return null;
    const m = casar(it, ch);
    return { mais: m ? m.x.preco : null, min: ps[0], med: ps[Math.floor((ps.length - 1) / 2)], n: ps.length };
  }
  const MP_CANAL = { ml: "ml_classico", shopee: "shopee", amazon: "amazon", magalu: "magalu" };
  // compara o preço sugerido com o concorrente (preço do mais vendido; senão mediana)
  function sugestao(it, c) {
    const sug = precoSugerido(it, MP_CANAL[c]); if (!sug) return null;
    const cc = concorrentes(it, c), ref = cc ? cc.mais ?? cc.med : null;
    const dif = ref ? sug / ref - 1 : null;
    const k = custos(), mp = (window.MARKETPLACES || []).find((m) => m.id === MP_CANAL[c]);
    const t = mp && window.RadarMulti._calcula(mp, { preco: sug, custo: 0, freteCompra: 0, embalagem: k.emb, ads: adsDe(mp), perdas: k.perdas + k.quebra, alvo: k.alvo, precoCanal: {}, freteManual: {} }, "b");
    const mk = t ? { comissao: t.comissao || 0, fixa: t.fixa || 0, frete: t.frete || 0, extra: (t.extra && t.extra.v) || 0, ads: t.ads || 0, total: (t.comissao || 0) + (t.fixa || 0) + (t.frete || 0) + ((t.extra && t.extra.v) || 0) } : null;
    const lucro = t ? sug - t.variaveis - custoReal(it) : null;
    return { sug, cc, ref, dif, mk, lucro, txt: dif == null ? "sem concorrente lido" : dif <= 0 ? "competitivo (abaixo do concorrente)" : dif <= 0.1 ? `${Math.round(dif * 100)}% acima: dá para brigar` : `${Math.round(dif * 100)}% acima do concorrente` };
  }
  const CANAL_NOMES = { ml: "Mercado Livre", amazon: "Amazon", magalu: "Magalu", shopee: "Shopee" };
  // preço por canal: o que você confirmou > o mesmo item achado automaticamente
  function precoCanal(it, c) {
    const man = ((scan.manual || {})[it.i] || {})[c];
    if (man != null) return { v: man, fonte: "confirmado por você" };
    if (c === "ml" && it.venda != null) return { v: it.venda, fonte: "seu preço de venda" };
    const r = (scan.precos || {})[it.i]; const m = r ? casar(it, r[c]) : null;
    if (!m) return null;
    const cc = concorrentes(it, c), v = cc && cc.med < m.x.preco ? cc.med : m.x.preco; // preço realista: o menor entre o mais vendido e a mediana do mesmo item
    return { v, fonte: `automático (mesmo item ${m.score}%${v !== m.x.preco ? ", mediana" : ""})`, auto: m };
  }
  // lucro por canal com o custo real (catálogo + frete + diferença de ICMS)
  function canaisScan(it) {
    if (!it.preco || !window.RadarMulti) return [];
    const k = custos(), cr = custoReal(it), out = [];
    const alvo = [["ml_classico", "ml"], ["ml_premium", "ml"], ["shopee", "shopee"], ["amazon", "amazon"], ["magalu", "magalu"]];
    const autos = ["ml", "shopee", "amazon", "magalu"].map((c) => precoCanal(it, c)).filter((p) => p && p.auto).map((p) => p.v);
    const piso = autos.length >= 2 ? Math.min(...autos) : null;
    for (const [id, c] of alvo) {
      const p = precoCanal(it, c); if (!p || !p.v) continue;
      if (p.auto && piso && p.v > piso * 2.2) continue; // preço fora da curva (provável kit ou outro produto): fica fora da conta
      const mp = window.MARKETPLACES.find((m) => m.id === id); if (!mp) continue;
      const r = window.RadarMulti._calcula(mp, { preco: p.v, custo: 0, freteCompra: 0, embalagem: k.emb, ads: adsDe(mp), perdas: k.perdas + k.quebra, alvo: k.alvo, precoCanal: {}, freteManual: {} }, "b");
      if (!r) continue;
      const margem = r.margem - cr;
      out.push({ ...r, canal: c, fonte: p.fonte, score: p.auto ? p.auto.score : 100, margem, margemPct: r.preco ? margem / r.preco : null, pagarMax: cr && it.preco ? it.preco * (r.pagarMax / cr) : null });
    }
    return out.sort((x, y) => y.margem - x.margem);
  }
  const melhorCanal = (it) => canaisScan(it)[0] || null;

  /* ---------- análise do produto: margem, demanda, saturação, sazonalidade → nota e decisão ---------- */
  const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
  function sazonal(h) {
    if (!h || !h.ok || !h.meses) return null;
    const full = h.meses.filter((m) => !m.parcial).slice(-12);
    const tot = full.reduce((a, m) => a + m.v, 0);
    if (full.length < 6 || !tot) return { tipo: "histórico curto", txt: `só ${full.length} meses de histórico`, mensal: full.length ? full[full.length - 1].v : null };
    const ord = [...full].sort((a, b) => b.v - a.v), top3 = (ord[0].v + (ord[1] || { v: 0 }).v + (ord[2] || { v: 0 }).v) / tot;
    const ativos = full.filter((m) => m.v > 0).length / full.length, picos = ord.slice(0, 3).map((m) => MESES[+m.m.slice(5, 7) - 1]);
    const mensal = Math.round(tot / full.length);
    if (full.length >= 10 && top3 > 0.55) return { tipo: "sazonal", txt: `${Math.round(top3 * 100)}% das vendas em ${picos.join(", ")}`, picos, mensal };
    if (ativos >= 0.8) return { tipo: "vende o ano todo", txt: `vende em ${Math.round(ativos * 100)}% dos meses; média ~${mensal}/mês`, mensal };
    return { tipo: "irregular", txt: `vendas em ${Math.round(ativos * 100)}% dos meses`, mensal };
  }
  function saturacaoML(ml) {
    if (!ml || !ml.ok) return null;
    let p = 0; const mot = [];
    if (ml.anuncios != null) { if (ml.anuncios > 2000) { p += 2; } else if (ml.anuncios > 500) p += 1; mot.push(`${ml.anuncios.toLocaleString("pt-BR")} anúncios`); }
    // patrocinados só aparecem na página renderizada; 0% na leitura por fetch = "não visto", nunca "ninguém investe"
    if (ml.pctPatrocinado) { if (ml.pctPatrocinado > 40) p += 2; else if (ml.pctPatrocinado > 20) p += 1; mot.push(`${ml.pctPatrocinado}% patrocinados`); } else mot.push("anúncios patrocinados: não vistos");
    if (ml.oficiais >= 3) { p++; mot.push(`${ml.oficiais} lojas oficiais`); }
    if (ml.min != null && ml.mediana && ml.min < ml.mediana * 0.7) { p++; mot.push(`guerra de preço (${brl(ml.min)} x mediana ${brl(ml.mediana)})`); }
    const nivel = ml.anuncios == null && !ml.pctPatrocinado ? "indeterminada" : p <= 1 ? "baixa" : p <= 3 ? "moderada" : "alta";
    return { nivel, txt: mot.join(", ") };
  }
  const lerp = (x, a, b) => Math.max(0, Math.min(1, (x - a) / (b - a)));
  const FORA_NICHO = /calcinha|cueca|suti[aã]|lingerie|samba cancao|pijama|panela eletrica|chaleira|processador|liquidi?fi?cador|mixer|batedeira|ventilador|air ?fryer|fritadeira|cafeteira|sanduicheira|ferro de passar|eletric|127v|220v|bivolt/;
  const MARCAS_3 = /\b(teka|jolitex|bene casa|mafratex|buddemeyer|santista|dohler|karsten|altenburg|camesa|tramontina|mondial|britania|philco|arno|oster|lepper|corttex|sultan|trussardi|kacyumara|cannon|atlantica|ricardo eletro|electrolux|multilaser|hello kitty|disney|marvel|barbie|frozen|mickey|minnie|harry potter|pokemon|star wars|patrulha canina|turma da monica)\b/;
  // catálogo sem preço: quanto dá para pagar no fornecedor e ainda ter a margem alvo no ML (preço realista do mesmo item)
  function custoMaxSemPreco(it, alvoPct) {
    const r = (scan.precos || {})[it.i]; if (!r || !window.RadarMulti) return null;
    const pc = precoCanal(it, "ml"); if (!pc || !pc.v) return null;
    const mp = (window.MARKETPLACES || []).find((m) => m.id === "ml_classico"); if (!mp) return null;
    const k = custos(), t = window.RadarMulti._calcula(mp, { preco: pc.v, custo: 0, freteCompra: 0, embalagem: k.emb, ads: adsDe(mp), perdas: k.perdas + k.quebra, alvo: k.alvo, precoCanal: {}, freteManual: {} }, "b"); if (!t) return null;
    const peso = pesoDe(it), ic = icmsPct(ufDe(it)) / 100, fx = k.unidMes > 0 ? (k.das + k.fixos + k.gasolina) / k.unidMes : 0;
    const alvo = alvoPct ?? k.alvo;
    const sobra = t.margem - (alvo / 100) * pc.v - fx - (k.freteKg > 0 && peso != null ? k.freteKg * peso * (1 + ic) : 0);
    const div = (1 + ic) * (k.freteKg > 0 && peso != null ? 1 : 1 + k.frete / 100);
    const max = sobra / div;
    return max > 0 ? { max, preco: pc.v } : { max: 0, preco: pc.v };
  }
  function analise(it) {
    const k = custos(), r = (scan.precos || {})[it.i] || null, h = (scan.hist || {})[it.i] || null;
    const cs = canaisScan(it), b = cs[0] || null;
    const mlm = r ? casar(it, r.ml) : null;
    const sz = sazonal(h), sat = r ? saturacaoML(r.ml) : null;
    const partes = {}, motivos = [], alertas = [];
    if (b) { partes.margem = [35, lerp(b.margemPct, 0.05, 0.35)]; motivos.push(`${b.mp.nome}: lucro ${brl(b.margem)}/un. (${pct(b.margemPct)})`); }
    let dem = null, demTxt = "";
    if (sz && sz.mensal != null && sz.tipo !== "histórico curto") { dem = lerp(Math.log10(Math.max(1, sz.mensal)), 1, 3); demTxt = `~${sz.mensal}/mês (mais vendido do mesmo item)`; }
    else if (mlm && mlm.x.vendas) { dem = lerp(Math.log10(mlm.x.vendas), 2, 4.7); demTxt = `${mlm.x.vendasTxt} no total (mais vendido do mesmo item no ML)`; }
    if (dem != null) { partes.demanda = [25, dem]; motivos.push(demTxt); }
    if (sat && sat.nivel !== "indeterminada") { partes.saturacao = [20, { baixa: 1, moderada: 0.6, alta: 0.15 }[sat.nivel]]; motivos.push(`saturação ${sat.nivel}: ${sat.txt}`); }
    if (sz && sz.tipo !== "histórico curto") { partes.sazonal = [10, { "vende o ano todo": 1, irregular: 0.5, sazonal: 0.3 }[sz.tipo]]; motivos.push(`${sz.tipo}: ${sz.txt}`); }
    if (r) partes.match = [10, mlm ? mlm.score / 100 : (precoCanal(it, "ml") ? 0.7 : 0)];
    let soma = 0, peso = 0; for (const [w, v] of Object.values(partes)) { soma += w * v; peso += w; }
    const nota = peso ? Math.round((100 * soma) / peso) : null, conf = peso;
    let decisao = "Sem dados", cls = "n";
    const fora = FORA_NICHO.test(norm(it.produto)) ? "fora do nicho (moda íntima ou eletro)" : MARCAS_3.test(norm(it.produto + " " + it.marca)) ? "marca de terceiro ou licenciada (revenda; risco de denúncia no ML; regra: só fábrica)" : null;
    const doisItens = (() => { const w = norm(it.produto).split(/\s+/).filter((x) => x.length > 1); return w.length >= 4 && w.slice(2).join(" ").includes(w.slice(0, 2).join(" ")); })();
    const vj = (scan.varejo || {})[it.fornecedor];
    if (fora) { decisao = "Fora da regra"; alertas.push(fora); }
    else if (vj && !cs.length) { decisao = "Fora da regra"; alertas.push(`fornecedor vende quase a preço de varejo (custo ≈ ${Math.round(vj.razao * 100)}% do preço no ML em ${vj.n} amostras): avulso não dá 10% no ML; só vale negociando ou em kit`); }
    else if (!it.preco) {
      const cm = custoMaxSemPreco(it);
      if (cm && cm.max <= 0) { decisao = "Descartar"; alertas.push(`catálogo sem preço e nem de graça dá ${k.alvo}% no ML vendendo a ${brl(cm.preco)}`); }
      else if (cm) { decisao = "Negociar"; cls = "e"; const c10 = custoMaxSemPreco(it, 10), c20 = custoMaxSemPreco(it, 20); alertas.push(`catálogo sem preço: pague no máximo ${brl(cm.max)} por unidade para ter ${k.alvo}% no Mercado Livre vendendo a ${brl(cm.preco)} (mesmo item)`); if (c10 && c20) alertas.push(`tetos no ML: ${brl(Math.max(0, c20.max))} p/ 20% · ${brl(Math.max(0, c10.max))} p/ 10%`); motivos.push(`custo máximo p/ ${k.alvo}% no ML: ${brl(cm.max)}`); }
      else { decisao = "Sem custo"; alertas.push("o catálogo não trouxe o preço de compra"); }
    }
    else if (!r && !cs.length) { decisao = "Não comparado"; }
    else if (b && b.margemPct < 0.1) { decisao = "Descartar"; cls = "n"; alertas.push(`margem abaixo de 10% mesmo no melhor canal (${pct(b.margemPct)})`); }
    else if (b && sat && sat.nivel === "alta" && b.margemPct < 0.2) { decisao = "Descartar"; cls = "n"; alertas.push("mercado saturado e margem abaixo de 20%"); }
    else if (!cs.length) { decisao = "Conferir na mão"; cls = "e"; alertas.push("não achei o mesmo item nos marketplaces: confira pelos links e use “É o mesmo: usar”"); }
    else if (b && b.margemPct >= 0.1 && b.margemPct < 0.2) {
      decisao = "Margem apertada"; cls = "e";
      const vend = mlm && mlm.x.vendas ? mlm.x.vendas : 0;
      const papel = b.margem < 7 ? "Complemento de frete: só vale junto de outro item ou em Shopee/TikTok" : sz && sz.tipo === "sazonal" ? "Giro sazonal: compre perto do pico" : b.margem >= 15 && vend >= 1000 ? "Giro: lucro bom por venda e vende muito" : "Isca p/ kit: sozinho é fraco, use para completar um kit";
      alertas.push(`margem ${pct(b.margemPct)} no ${b.mp.nome.replace(" (Clássico)", "")} (entre 10% e 20%) · papel: ${papel}`);
      if (b.margem < 5) alertas.push(`lucro de ${brl(b.margem)} por venda: uma devolução come várias vendas`);
      if (b.score < 70) alertas.push(`semelhança ${b.score}%: confira se é o mesmo item`);
    }
    else if (b && b.score < 70) { decisao = "Conferir na mão"; cls = "e"; alertas.push(`semelhança ${b.score}% no ${b.mp.nome}: confira se é o mesmo item antes de confiar no lucro`); }
    else if (doisItens) { decisao = "Conferir na mão"; cls = "e"; alertas.push("o nome lido do PDF parece ter 2 produtos juntos: confira nome e preço no catálogo"); }
    else if (nota >= 65 && conf >= 60) { decisao = "Promissor"; cls = "c"; }
    else { decisao = "Analisar"; cls = "e"; if (conf < 60) alertas.push("faltam dados para uma nota firme"); }
    if (sz && sz.tipo === "sazonal") alertas.push(`sazonal: pico em ${sz.picos.join(", ")}`);
    if (mlm && mlm.score < 70) alertas.push(`confira se é o mesmo item no ML (semelhança ${mlm.score}%)`);
    const mlc = cs.find((c) => c.mp.id === "ml_classico"), outros = cs.filter((c) => c.canal !== "ml" && c.margemPct >= 0.1);
    const faixaDe = (m) => m == null ? null : m < 0.1 ? null : m < 0.155 ? "10–15%" : m < 0.205 ? "16–20%" : m < 0.255 ? "21–25%" : "26%+";
    const faixa = mlc ? faixaDe(mlc.margemPct) : null;
    const soFora = !faixa && outros.length ? `só fora do ML: ${outros.map((c) => `${c.mp.nome} ${pct(c.margemPct)}`).join(", ")}` : null;
    if (soFora) alertas.push(soFora);
    return { nota, conf, decisao, cls, motivos, alertas, b, cs, mlm, sz, sat, custoReal: custoReal(it), k, faixa, soFora };
  }
  const pct = (v) => (v == null || !isFinite(v) ? "—" : (v * 100).toFixed(1).replace(".", ",") + "%");

  /* ---------- guarda no próprio navegador (IndexedDB): fotos e o catálogo aberto, para não perder ao recarregar ---------- */
  function idb() { return new Promise((ok, err) => { const r = indexedDB.open("rck-scanner", 1); r.onupgradeneeded = () => r.result.createObjectStore("kv"); r.onsuccess = () => ok(r.result); r.onerror = () => err(r.error); }); }
  async function idbPut(k, v) { try { const d = await idb(); await new Promise((ok, err) => { const t = d.transaction("kv", "readwrite"); t.objectStore("kv").put(v, k); t.oncomplete = ok; t.onerror = () => err(t.error); }); } catch (e) {} }
  async function idbGet(k) { try { const d = await idb(); return await new Promise((ok) => { const q = d.transaction("kv").objectStore("kv").get(k); q.onsuccess = () => ok(q.result); q.onerror = () => ok(null); }); } catch (e) { return null; } }
  let tAtual = null;
  function salvaAtual() {
    clearTimeout(tAtual);
    tAtual = setTimeout(() => { if (!scan.cab.length) return; const { linhas, ...resto } = scan; idbPut("atual", { ...resto, linhas: linhas.map((r) => [...r]), fotos: linhas.map((r) => r.foto || null) }); }, 600);
  }
  function restaura(v) {
    const linhas = (v.linhas || []).map((r, k) => { const a = [...r]; if (v.fotos && v.fotos[k]) a.foto = v.fotos[k]; return a; });
    const { fotos, ...resto } = v; scan = { ...resto, linhas };
  }

  /* ---------- conversa com a extensão do Chrome ---------- */
  const EXT_MIN = "0.7.0";
  const extVersao = () => document.documentElement.dataset.rck || "";
  const extOk = () => { const v = extVersao().split(".").map(Number), m = EXT_MIN.split(".").map(Number); for (let i = 0; i < 3; i++) { if ((v[i] || 0) !== m[i]) return (v[i] || 0) > m[i]; } return true; };
  let seqPedido = 0;
  function pedirExt(dados, ms) {
    return new Promise((ok) => {
      const id = "p" + ++seqPedido + "_" + Date.now();
      const fim = (r) => { window.removeEventListener("message", ouvir); clearTimeout(t); ok(r); };
      const ouvir = (e) => { if (e.source === window && e.data && e.data.rck === "resposta" && e.data.id === id) fim(e.data.r || { erro: "sem resposta" }); };
      const t = setTimeout(() => fim({ erro: "A extensão demorou demais." }), ms || 60000);
      window.addEventListener("message", ouvir);
      window.postMessage({ rck: "pedido", id, ...dados }, location.origin);
    });
  }
  function avisoExt(botao) {
    const msg = `A extensão do Chrome ${EXT_MIN} não foi encontrada nesta página${extVersao() ? ` (está a ${extVersao()})` : ""}. Baixe o zip novo em Sistema › Extensão do Chrome, troque a pasta, clique em recarregar em chrome://extensions e recarregue o Radar (F5).`;
    $("#scMsg").textContent = msg;
    if (botao) { const p = document.createElement("div"); p.className = "mut"; p.style.cssText = "font-size:12px;margin-top:4px;color:var(--bad,#b3261e);max-width:220px"; p.innerHTML = `Extensão ${EXT_MIN} não encontrada. <a href="#extensao">Como atualizar</a>`; if (!botao.nextElementSibling || !botao.nextElementSibling.classList.contains("mut")) botao.after(p); }
  }
  // termo de busca: abreviações do catálogo por extenso (JG Coz 11 Pçs → jogo cozinha 11 pecas), sem medida de rosto quando houver 2
  const termoDe = (it) => expande([it.produto, it.modelo].filter(Boolean).join(" ")).replace(/\bc\/\s*/g, "com ").replace(/\s+/g, " ").trim().slice(0, 90);
  let pular = [];
  async function comparar(i, botao, semDesenho, soMl) {
    const it = itensDoScan().find((x) => x.i === i); if (!it) return;
    if (!extOk()) { avisoExt(botao); return false; }
    if (botao) { botao.disabled = true; botao.textContent = "Buscando…"; }
    const r = await pedirExt({ tipo: "precos", termo: termoDe(it), pular: soMl ? ["amazon", "magalu", "shopee"] : pular });
    if (r && soMl) r.parcial = true;
    // se Amazon ou Magalu pedirem verificação, para de chamar até o fim desta varredura (não insiste)
    if (!soMl) for (const c of ["amazon", "magalu", "shopee"]) if (r && r[c] && !r[c].ok && (r[c].bloqueio || /verifica|captcha|recus/i.test(r[c].motivo || "")) && !pular.includes(c)) pular.push(c);
    scan.precos = scan.precos || {}; scan.precos[i] = r;
    if (botao) { scan.aberto = scan.aberto || {}; scan.aberto[i] = true; }
    if (!semDesenho) desenhaScan();
    return true;
  }
  async function aprofundar(it) {
    const a = analise(it); if (!a.mlm || !a.mlm.x.itemId) return false;
    const h = await pedirExt({ tipo: "historico", itemId: a.mlm.x.itemId, vendidos: a.mlm.x.vendas, preco: a.mlm.x.preco }, 180000);
    scan.hist = scan.hist || {}; scan.hist[it.i] = h; return true;
  }
  let parar = false, rodando = false; const progresso = { feito: 0, total: 0 };
  async function varredura() {
    if (rodando) { parar = true; return; }
    if (!extOk()) { avisoExt(null); $("#scMsg").scrollIntoView({ block: "center" }); return; }
    rodando = true; parar = false; pular = [];
    const bt = $("#scVarre"); if (bt) bt.textContent = "■ Parar varredura";
    const msg = (t) => { const m = $("#scMsg"); if (m) m.textContent = t; };
    try {
      // etapa 1: só Mercado Livre
      const fila = itensDoScan().filter((x) => !(scan.precos || {})[x.i] || (scan.precos[x.i] || {}).erro);
      let t0 = Date.now(), feitos = 0;
      progresso.total = fila.length; progresso.feito = 0;
      const fala1 = () => { const resta = feitos ? Math.round(((Date.now() - t0) / feitos) * (fila.length - feitos) / 60000) : null; msg(`Etapa 1 de 3 · preço no Mercado Livre: ${feitos} de ${fila.length}${resta != null ? ` · faltam ~${resta} min` : ""}. Deixe esta aba aberta.`); };
      // 1 busca por vez, com pausa de 3–6 s (o ML põe verificação se a busca for rápida demais). Se pedir verificação, para: nunca resolvemos captcha.
      // fornecedor que vende quase a preço de varejo (custo ≥ 55% do preço do mesmo item no ML em 12+ amostras): pula o resto dele
      scan.varejo = scan.varejo || {};
      const amostra = {};
      let bloqueios = 0;
      for (const it of fila) {
        if (parar) break;
        if (scan.varejo[it.fornecedor]) { feitos++; progresso.feito = feitos; continue; }
        await comparar(it.i, null, true, true); feitos++; progresso.feito = feitos; fala1();
        const r = scan.precos[it.i];
        if (r && r.ml && !r.ml.ok && /verifica|captcha/i.test(r.ml.motivo || "")) {
          bloqueios++; delete scan.precos[it.i];
          if (bloqueios >= 2) { parar = true; msg("O Mercado Livre pediu verificação. Abra o ML no Chrome, confirme que é você e clique em Varredura completa de novo: ela continua de onde parou."); break; }
          msg("O Mercado Livre pediu verificação: esperando 5 minutos antes de tentar de novo…"); await new Promise((ok) => setTimeout(ok, 300000)); continue;
        }
        const pc = it.preco ? precoCanal(it, "ml") : null;
        if (pc && pc.v) { const a2 = (amostra[it.fornecedor] = amostra[it.fornecedor] || []); a2.push(it.preco / pc.v);
          if (a2.length >= 12) { const m = [...a2].sort((x, y) => x - y)[Math.floor(a2.length / 2)]; if (m >= 0.55) scan.varejo[it.fornecedor] = { razao: m, n: a2.length }; } }
        if (feitos % 10 === 0) desenhaScan();
        await new Promise((ok) => setTimeout(ok, 3000 + Math.random() * 3000));
      }
      desenhaScan();
      // etapa 2: Shopee, Amazon e Magalu só para os melhores do ML (e os que o ML não achou ficam para conferir)
      if (!parar) {
        const k = custos();
        const top = itensDoScan().map((it) => ({ it, a: analise(it) })).filter((x) => (scan.precos || {})[x.it.i] && scan.precos[x.it.i].parcial && x.a.mlm && !["Descartar", "Sem custo", "Fora da regra"].includes(x.a.decisao))
          .sort((x, y) => (y.a.nota ?? 0) - (x.a.nota ?? 0)).slice(0, k.completos);
        t0 = Date.now();
        progresso.total = top.length; progresso.feito = 0;
        for (let j = 0; j < top.length && !parar; j++) {
          const resta = j ? Math.round(((Date.now() - t0) / j) * (top.length - j) / 60000) : null;
          msg(`Etapa 2 de 3 · Shopee, Amazon e Magalu para os ${top.length} melhores: ${j + 1} de ${top.length}${resta != null ? ` · faltam ~${resta} min` : ""}.`);
          await comparar(top[j].it.i, null, true); progresso.feito = j + 1;
          if (j % 3 === 2 || j === top.length - 1) desenhaScan();
          await new Promise((r) => setTimeout(r, 3000 + Math.random() * 2000));
        }
      }
      if (!parar) {
        const k = custos();
        const cands = itensDoScan().map((it) => ({ it, a: analise(it) })).filter((x) => x.a.mlm && x.a.mlm.x.itemId && !["Descartar", "Sem custo", "Fora da regra"].includes(x.a.decisao) && !(scan.hist || {})[x.it.i])
          .sort((x, y) => (y.a.nota ?? 0) - (x.a.nota ?? 0)).slice(0, k.aprofundar);
        for (let j = 0; j < cands.length && !parar; j++) {
          msg(`Etapa 3 de 3 · aprofundando os melhores (vende todo mês ou é sazonal?): ${j + 1} de ${cands.length} · ~30 s cada.`);
          await aprofundar(cands[j].it); desenhaScan();
        }
      }
      msg(parar ? "Varredura parada. Clique de novo para continuar de onde parou." : `Varredura concluída${pular.length ? ` (${pular.map((c) => CANAL_NOMES[c]).join(" e ")} pediu verificação e foi pausado)` : ""}. Baixe o relatório Excel.`);
    } finally { rodando = false; progresso.total = 0; const b2 = $("#scVarre"); if (b2) b2.textContent = "🔎 Varredura completa"; desenhaScan(); }
  }

  /* ---------- painel de comparação de um produto ---------- */
  function painelCanal(nome, c, it, chave) {
    const i = it.i, man = ((scan.manual || {})[i] || {})[chave];
    const campo = `<div style="margin-top:6px"><label class="mut" style="font-size:12px">Preço que você viu (R$) <input data-man="${i}:${chave}" type="number" step="0.01" style="width:90px" value="${man ?? ""}"></label></div>`;
    if (!c) return "";
    if (!c.ok) return `<div class="cmp-canal"><b>${nome}</b> <span class="tag n">não lido</span><p class="mut" style="margin:4px 0">${esc(c.motivo || "")}</p>${c.link ? `<a href="${esc(c.link)}" target="_blank" rel="noopener">Abrir busca</a>` : ""}${campo}</div>`;
    const mv = c.maisVendido, m = casar(it, c);
    const lista = [];
    if (m) lista.push(m.x);
    if (mv && !lista.some((x) => x.url === mv.url)) lista.push(mv);
    for (const x of c.itens || []) { if (lista.length >= 6) break; if (!lista.some((y) => y.url === x.url)) lista.push(x); }
    const cards = lista.map((x) => `<div class="cmp-card${m && x.url === m.x.url ? " mv" : ""}">${m && x.url === m.x.url ? `<span class="tag c" style="align-self:flex-start">mesmo item? ${m.score}%</span>` : mv && x.url === mv.url ? '<span class="tag e" style="align-self:flex-start">mais vendido da busca</span>' : ""}<a href="${esc(x.url || c.link)}" target="_blank" rel="noopener" title="${esc(x.titulo)}" style="color:inherit;text-decoration:none;display:flex;flex-direction:column;gap:2px">${x.foto ? `<img src="${esc(x.foto)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : '<span class="sem">sem foto</span>'}<b>${brl(x.preco)}</b><span>${esc(x.vendasTxt || "vendas não exibidas")}</span><small>${esc((x.titulo || "").slice(0, 70))}</small></a>${x.preco != null ? `<button class="sec" data-usar="${i}:${chave}:${x.preco}" style="min-height:28px;padding:2px 6px;font-size:12px;margin-top:4px">É o mesmo: usar</button>` : ""}</div>`).join("");
    return `<div class="cmp-canal"><b>${nome}</b> <span class="tag c">observado</span>
<p style="margin:4px 0">${m ? `Mais vendido do <b>mesmo item</b>: <b>${brl(m.x.preco)}</b> · ${esc(m.x.vendasTxt || "")}${m.x.vendedor ? " · " + esc(m.x.vendedor) : ""}` : `<span class="tag e">mesmo item não encontrado</span> ${mv ? `mais vendido da busca: ${brl(mv.preco)} · ${esc(mv.vendasTxt || "")}` : ""}`}<br><span class="mut">Confira na foto (kit, medida, marca). Faixa ${brl(c.min)} a ${brl(c.max)} · mediana ${brl(c.mediana)} · busca “${esc(c.termo)}”${chave === "magalu" ? " · Magalu não mostra vendas: ordenado por avaliações" : ""}</span></p>
<div class="cmp-cards">${cards}</div>${campo}</div>`;
  }
  function blocoComparacao(it, a) {
    const r = (scan.precos || {})[it.i];
    if (!r || !(scan.aberto || {})[it.i]) return "";
    if (r.erro) return `<tr class="cmp"><td colspan="10" data-l=""><span class="tag n">erro</span> ${esc(r.erro)}</td></tr>`;
    const h = (scan.hist || {})[it.i];
    return `<tr class="cmp"><td colspan="10" data-l="">${a.motivos.length || a.alertas.length ? `<p style="margin:0 0 8px"><b>${esc(a.decisao)}</b>${a.nota != null ? ` · nota ${a.nota} (${a.conf}% dos dados)` : ""}${a.motivos.length ? "<br>" + a.motivos.map(esc).join(" · ") : ""}${a.alertas.length ? `<br><span style="color:var(--bad,#b3261e)">${a.alertas.map(esc).join(" · ")}</span>` : ""}</p>` : ""}
<div class="cmp-grid">${it.foto ? `<div class="cmp-canal" style="flex:0 0 150px"><b>Fornecedor</b><img src="${it.foto}" alt="" style="width:140px;height:140px;object-fit:contain;background:#fff;border-radius:8px;display:block;margin-top:6px"><span class="mut">${brl(it.preco)} · real ${brl(a.custoReal)}</span></div>` : ""}${painelCanal("Mercado Livre", r.ml, it, "ml")}${painelCanal("Amazon", r.amazon, it, "amazon")}${painelCanal("Magalu", r.magalu, it, "magalu")}${painelCanal("Shopee", r.shopee, it, "shopee")}</div>
${h && h.ok ? `<p class="mut" style="margin:6px 0 0">Vendas por mês do mesmo item no ML (estimado pelas avaliações): ${h.meses.filter((m) => !m.parcial).slice(-12).map((m) => `${MESES[+m.m.slice(5, 7) - 1]} ${m.v}`).join(" · ")}</p>` : h ? `<p class="mut" style="margin:6px 0 0">Histórico: ${esc(h.motivo || h.erro || "não lido")}</p>` : ""}
<p class="mut" style="margin:6px 0 0">Lido em ${new Date(r.quando || Date.now()).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}. <a href="#scanner" data-fechar="${it.i}">fechar</a></p></td></tr>`;
  }

  /* ---------- relatório Excel ---------- */
  async function relatorioExcel() {
    const X = await carregaXLSX(), k = custos(), its = itensDoScan(), linhas = its.map((it) => ({ it, a: analise(it) }));
    const ordem = { Promissor: 0, "Margem apertada": 0.5, Analisar: 1, Negociar: 1.5, "Conferir na mão": 2, "Não comparado": 3, "Sem custo": 4, Descartar: 5, "Fora da regra": 6, "Sem dados": 6 };
    linhas.sort((x, y) => (ordem[x.a.decisao] ?? 9) - (ordem[y.a.decisao] ?? 9) || (y.a.nota ?? -1) - (x.a.nota ?? -1));
    const canal = (it, c) => { const r = (scan.precos || {})[it.i]; const m = r ? casar(it, r[c]) : null; const man = ((scan.manual || {})[it.i] || {})[c]; return { preco: man ?? (m ? m.x.preco : ""), vendas: m ? m.x.vendasTxt || "" : "", link: m ? m.x.url || "" : (r && r[c] && r[c].link) || "", sim: man != null ? "confirmado" : m ? m.score + "%" : "" }; };
    const cab = ["Decisão", "Faixa de lucro no ML", "Nota (0-100)", "Dados usados (%)", "Produto", "Fornecedor/catálogo", "Código", "EAN", "Custo no catálogo (R$)", "UF fornecedor", "Peso estimado (kg)", "Frete (R$)", "ICMS entrada (R$)", "ICMS %", "DAS/fixos rateados (R$)", "Gasolina rateada (R$)", "Custo real (R$)", "Pedido mínimo",
      "ML preço (mesmo item)", "ML vendidos", "ML semelhança", "ML link", "Amazon preço", "Amazon compras", "Amazon link", "Magalu preço", "Magalu avaliações", "Magalu link", "Shopee preço confirmado por você",
       ...["ml", "shopee", "amazon", "magalu"].flatMap((c) => [`${CANAL_NOMES[c]}: preço sugerido`, `${CANAL_NOMES[c]}: taxa do marketplace no sugerido (R$)`, `${CANAL_NOMES[c]}: lucro no sugerido (R$)`, `${CANAL_NOMES[c]}: concorrente mais vendido`, `${CANAL_NOMES[c]}: menor concorrente`, `${CANAL_NOMES[c]}: sugerido x concorrente`]), "Melhor canal", "Lucro/un. (R$)", "Margem %", `Custo máx. no catálogo p/ ${k.alvo}%`, "Anúncios no ML", "% patrocinados ML", "Saturação", "Sazonalidade", "Média vendas/mês (ML)", "Motivos", "Alertas"];
    const dados = linhas.map(({ it, a }) => { const ml = canal(it, "ml"), am = canal(it, "amazon"), mg = canal(it, "magalu"), sh = ((scan.manual || {})[it.i] || {}).shopee; const r = (scan.precos || {})[it.i] || {};
      return [a.decisao, a.faixa || (a.soFora ? "só fora do ML" : ""), a.nota ?? "", a.conf || "", it.produto, it.fornecedor, it.codigo, it.ean, it.preco ?? "", ...(() => { const cp = custoParte(it); return cp ? [cp.uf, cp.peso ?? "", +cp.frete.toFixed(2), +cp.icms.toFixed(2), cp.icmsPct, +cp.fixo.toFixed(2), +cp.gasolina.toFixed(2), +cp.total.toFixed(2)] : [ufDe(it), "", "", "", "", "", "", ""]; })(), it.minimo ?? "",
        ml.preco, ml.vendas, ml.sim, ml.link, am.preco, am.vendas, am.link, mg.preco, mg.vendas, mg.link, sh ?? "",
        ...["ml", "shopee", "amazon", "magalu"].flatMap((c) => { const g = sugestao(it, c); return g ? [+g.sug.toFixed(2), g.mk ? +g.mk.total.toFixed(2) : "", g.lucro != null ? +g.lucro.toFixed(2) : "", g.cc && g.cc.mais != null ? g.cc.mais : "", g.cc ? g.cc.min : "", g.txt] : ["", "", "", "", "", ""]; }),
        a.b ? a.b.mp.nome : "", a.b ? +a.b.margem.toFixed(2) : "", a.b ? +(a.b.margemPct * 100).toFixed(1) : "", a.b ? +a.b.pagarMax.toFixed(2) : "",
        r.ml && r.ml.anuncios != null ? r.ml.anuncios : "", r.ml && r.ml.pctPatrocinado ? r.ml.pctPatrocinado : "não visto", a.sat ? a.sat.nivel : "", a.sz ? `${a.sz.tipo} (${a.sz.txt})` : "não aprofundado", a.sz && a.sz.mensal != null ? a.sz.mensal : "", a.motivos.join(" | "), a.alertas.join(" | ")]; });
    const wb = X.utils.book_new();
    const cont = (d) => linhas.filter((x) => x.a.decisao === d).length;
    const resumo = [["Relatório do Scanner de catálogos — RADAR CASAS KING"], ["Gerado em", new Date().toLocaleString("pt-BR")], ["Catálogos", (scan.arquivos || [scan.arquivo]).join(", ")], ["Produtos", its.length],
      ["Promissores", cont("Promissor")], ["Analisar", cont("Analisar")], ["Conferir na mão", cont("Conferir na mão")], ["Descartar", cont("Descartar")], ["Fora da regra (moda íntima, eletro, marca de terceiro)", cont("Fora da regra")], ["Não comparados", cont("Não comparado")], [],
      ["PREMISSAS (edite no Radar se mudar)"], ...[...new Set(its.map((x) => x.fornecedor))].map((f) => { const uf = ufDe({ fornecedor: f }); return ["UF de " + f, `${uf} — ICMS de entrada ${icmsPct(uf)}% ${(scan.ufAuto || {})[f] ? "(achado no catálogo)" : "(escolhido/padrão)"}`]; }),
      ["ICMS de entrada", k.icmsOn ? `ligado: ${k.internaMS}% (MS) − interestadual (7% Sul/Sudeste exceto ES, 12% demais)` : "0%: MEI dispensado do ICMS Equalização em MS (Decreto 13.115/2011 art. 1º II, red. Decreto 15.184/2019). Pode haver ICMS-ST em NCM específica."], ["DAS MEI por mês (R$)", k.das], ["Outros custos fixos por mês (R$)", k.fixos], ["Gasolina por mês (R$)", k.gasolina], ["Embalagem por unidade (R$)", k.emb], ["Devoluções (%)", k.perdas], ["Quebra/avaria (%)", k.quebra], ["Unidades vendidas por mês (rateio)", k.unidMes], ["Frete do fornecedor (% da compra)", k.frete + " — ESTIMADO, troque pelo frete real"],
      ["Embalagem por unidade (R$)", k.emb], ["Anúncios (% do preço)", k.ads], ["Perdas/devoluções (%)", k.perdas], ["Margem alvo (%)", k.alvo], ["Taxas dos marketplaces", "referência nov/2026 cadastrada no Radar (confirmar no painel de cada canal)"], [],
      ["COMO LER"], ["Preço do mesmo item", "OBSERVADO: 1ª página da busca de cada marketplace; o Radar escolhe o anúncio mais vendido cujo nome e números (peças, ml) batem com o do catálogo. Semelhança < 70% = confira."],
      ["Vendidos ML", "OBSERVADO: número arredondado que o ML mostra (total desde a criação do anúncio)."], ["Magalu", "Não mostra vendas: usamos o número de avaliações."], ["Shopee", "OBSERVADO: lida numa aba do seu Chrome (precisa estar logado na Shopee); se pedir verificação, o Radar pula e você confere na mão."],
      ["Preço sugerido", "ESTIMADO: menor preço no canal que deixa a margem alvo depois de taxas, anúncios, perdas, embalagem e custo real. 'Sugerido x concorrente' compara com o mais vendido do mesmo item."], ["Sazonalidade", "ESTIMADO: avaliações por mês do anúncio mais vendido do mesmo item no ML (só para os melhores, etapa 2)."], ["Saturação", "Anúncios no ML (>500 = 1 ponto, >2.000 = 2), patrocinados (>20% = 1, >40% = 2), 3+ lojas oficiais (1), guerra de preço (1). 0–1 baixa, 2–3 moderada, 4+ alta."],
      ["Nota", "Margem 35 · demanda 25 · saturação 20 · sazonalidade 10 · certeza do mesmo item 10. Sem dado = fora da conta (ver 'Dados usados')."],
      ["Decisão", "Promissor = nota ≥ 65 com ≥ 60% dos dados. Descartar = margem < 10% no melhor canal, ou saturação alta com margem < 20%. Sem dado nunca descarta: vira 'Analisar' ou 'Conferir na mão'."]];
    const w1 = X.utils.aoa_to_sheet(resumo); w1["!cols"] = [{ wch: 34 }, { wch: 110 }]; X.utils.book_append_sheet(wb, w1, "Resumo");
    const mk = (rows) => { const w = X.utils.aoa_to_sheet([cab, ...rows]); w["!cols"] = cab.map((c, i) => ({ wch: i === 4 ? 45 : /link/i.test(c) ? 30 : /Motivos|Alertas/.test(c) ? 60 : 14 })); w["!autofilter"] = { ref: X.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: rows.length, c: cab.length - 1 } }) }; return w; };
    X.utils.book_append_sheet(wb, mk(dados.filter((d) => d[0] === "Promissor" || d[0] === "Analisar")), "Melhores");
    X.utils.book_append_sheet(wb, mk(dados.filter((d) => d[0] === "Margem apertada")), "Margem 10-20%");
    X.utils.book_append_sheet(wb, mk(dados), "Todos (ranking)");
    X.utils.book_append_sheet(wb, mk(dados.filter((d) => d[0] === "Descartar" || d[0] === "Fora da regra")), "Descartados");
    X.writeFile(wb, `radar-catalogos-${new Date().toISOString().slice(0, 10)}.xlsx`);
  }

  /* ---------- modo simples: um cartão por produto ---------- */
  function tile(it, a, c) {
    const r = (scan.precos || {})[it.i], ch = r && r[c], man = ((scan.manual || {})[it.i] || {})[c];
    const lu = a.cs.find((x) => x.canal === c && x.mp.id !== "ml_premium");
    const lucro = lu ? `<div class="sc-lucro" style="color:${lu.margemPct >= 0.2 ? "var(--ok)" : lu.margem >= 0 ? "var(--est)" : "var(--bad)"}">lucro ${brl(lu.margem)} (${pct(lu.margemPct)})</div>` : "";
    const nome = `<b>${CANAL_NOMES[c]}</b>`;
    const sg = sugestao(it, c);
    const sugH = sg ? `<div class="sc-sug" style="font-size:12px;margin-top:4px;border-top:1px dashed var(--line,#ddd);padding-top:4px">Preço sugerido <b>${brl(sg.sug)}</b> <span class="tag e" title="ESTIMADO: menor preço que deixa ${custos().alvo}% de margem depois de taxas, anúncios, perdas, embalagem, impostos e custos fixos">p/ ${custos().alvo}%</span>${sg.mk ? `<div class="mut" style="font-size:11px">taxa do canal ${brl(sg.mk.total)} (comissão ${brl(sg.mk.comissao)}${sg.mk.fixa ? ` + tarifa ${brl(sg.mk.fixa)}` : ""}${sg.mk.frete ? ` + frete ${brl(sg.mk.frete)}` : ""}${sg.mk.extra ? ` + outras ${brl(sg.mk.extra)}` : ""}) · anúncios ${brl(sg.mk.ads)} · lucro ${brl(sg.lucro)}</div>` : ""}${sg.cc ? `<div class="mut" style="font-size:11px" title="mediana ${brl(sg.cc.med)} · ${sg.cc.n} anúncios do mesmo item">concorrente ${brl(sg.cc.mais ?? sg.cc.med)} · menor ${brl(sg.cc.min)}</div>` : ""}<div style="font-size:11px;color:${sg.dif == null ? "inherit" : sg.dif <= 0 ? "var(--ok)" : sg.dif <= 0.1 ? "var(--est)" : "var(--bad)"}">${esc(sg.txt)}</div></div>` : "";
    if (!r) return `<div class="sc-tile vazio">${nome}<span class="mut">aguardando busca</span>${sugH}</div>`;
    if (r.parcial && c !== "ml" && man == null) return `<div class="sc-tile vazio">${nome}<span class="mut" style="font-size:12px">só os melhores do ML são buscados aqui. Use "Buscar agora" se quiser este.</span>${sugH}</div>`;
    if (man != null) return `<div class="sc-tile">${nome}<span class="tag c">confirmado</span><div class="sc-preco">${brl(man)}</div>${lucro}${ch && ch.link ? `<a href="${esc(ch.link)}" target="_blank" rel="noopener">ver busca</a>` : ""}${sugH}</div>`;
    if (!ch || !ch.ok) return `<div class="sc-tile vazio">${nome}<span class="mut" style="font-size:12px">${esc((ch && ch.motivo) || "não lido")}</span>${ch && ch.link ? `<a href="${esc(ch.link)}" target="_blank" rel="noopener">abrir busca</a>` : ""}${sugH}</div>`;
    const m = casar(it, ch);
    if (!m) return `<div class="sc-tile vazio">${nome}<span class="mut" style="font-size:12px">mesmo item não encontrado</span><a href="${esc(ch.link)}" target="_blank" rel="noopener">abrir busca</a>${sugH}</div>`;
    const x = m.x;
    return `<div class="sc-tile">${nome}<a href="${esc(x.url || ch.link)}" target="_blank" rel="noopener" title="${esc(x.titulo)}">${x.foto ? `<img src="${esc(x.foto)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : '<span class="sem">sem foto</span>'}</a><div class="sc-preco">${brl(x.preco)}</div><div class="mut" style="font-size:12px">${esc(x.vendasTxt || "vendas não exibidas")}</div>${lucro}<div class="mut" style="font-size:11px">${m.score < 70 ? "⚠ confira: " : ""}semelhança ${m.score}% · ${x.oficial ? "<b>médio</b> (quem vende é marca/loja oficial)" : m.score >= 70 && (x.vendas || 0) >= (c === "magalu" ? 20 : 100) ? "<b>confirmado</b>" : "<b>fraco</b> (o igual vende pouco)"}</div>${sugH}</div>`;
  }
  // conta completa de 1 unidade vendida no Mercado Livre Clássico, no preço sugerido (ou no preço que você confirmou)
  function contaML(it) {
    const cp = custoParte(it), g = sugestao(it, "ml"); if (!cp || !g) return "";
    const k = custos(), man = ((scan.manual || {})[it.i] || {}).ml, pv = man ?? g.sug;
    const mp = (window.MARKETPLACES || []).find((m) => m.id === "ml_classico");
    const t = window.RadarMulti._calcula(mp, { preco: pv, custo: 0, freteCompra: 0, embalagem: k.emb, ads: adsDe(mp), perdas: 0, alvo: k.alvo, precoCanal: {}, freteManual: {} }, "b"); if (!t) return "";
    const dev = pv * k.perdas / 100, qb = pv * k.quebra / 100, ex = (t.extra && t.extra.v) || 0;
    const L = [["Comissão do ML (" + (t.t && t.t.pct != null ? t.t.pct + "%" : "") + ")", t.comissao], ["Tarifa fixa do ML", t.fixa], ["Frete pago pelo vendedor", t.frete], ["Outras taxas do ML", ex], [`Anúncios (${adsDe(mp)}%)`, t.ads], [`Devoluções (${k.perdas}%)`, dev], [`Quebra/avaria (${k.quebra}%)`, qb], ["Embalagem", k.emb],
      ["Produto no catálogo", cp.catalogo], [`Frete do fornecedor (${cp.freteTxt})`, cp.frete], [`ICMS de entrada ${cp.uf}→MS (${cp.icmsPct}%)`, cp.icms], ["DAS + custos fixos (rateio)", cp.fixo], ["Gasolina (rateio)", cp.gasolina]].filter((x) => x[1]);
    const tot = L.reduce((s2, x) => s2 + x[1], 0), lucro = pv - tot;
    return `<details class="sc-conta" style="margin-top:6px"><summary style="cursor:pointer"><b>Conta completa no Mercado Livre</b> · vendendo a ${brl(pv)} sobra <b style="color:${lucro >= 0 ? "var(--ok)" : "var(--bad)"}">${brl(lucro)}</b> (${pct(lucro / pv)})</summary>
<table style="font-size:13px;margin-top:4px"><tbody><tr><td>Preço de venda ${man != null ? "(confirmado)" : "(sugerido p/ " + k.alvo + "%)"}</td><td class="n">${brl(pv)}</td></tr>${L.map(([n, v]) => `<tr><td class="mut">− ${esc(n)}</td><td class="n">${brl(v)}</td></tr>`).join("")}<tr><td><b>= Lucro por unidade</b></td><td class="n"><b>${brl(lucro)}</b></td></tr></tbody></table>
<p class="mut" style="font-size:11px;margin:4px 0 0"><span class="tag e">estimado</span> taxas do ML de referência (confira no seu painel); devolução, quebra, gasolina e fixos são os valores de "Custos da empresa e impostos".</p></details>`;
  }
  function cartao(it, a) {
    const b = a.b;
    return `<div class="sc-card">
<div class="sc-forn">${it.foto ? `<img src="${it.foto}" alt="">` : '<span class="sem">sem foto</span>'}<div><b>${esc(it.produto)}</b><div class="mut" style="font-size:12px">${esc([it.codigo && "cód. " + it.codigo, it.fornecedor].filter(Boolean).join(" · "))}</div>${(() => { const cp = custoParte(it); return cp ? `<div style="margin-top:4px">Custo real <b>${brl(cp.total)}</b>/un.${it.minimo ? ` · <span title="pedido mínimo do fornecedor">mínimo ${esc(String(it.minimo))} ${esc(it.unidade || "un.")}</span>` : ""}</div><div class="mut" style="font-size:12px">catálogo ${brl(cp.catalogo)} + frete ${brl(cp.frete)} + ICMS ${cp.icmsPct}% (${esc(cp.uf)}→MS) ${brl(cp.icms)} + DAS/fixos ${brl(cp.fixo)} + gasolina ${brl(cp.gasolina)}</div>` : `<div class="mut" style="margin-top:4px">sem preço de compra</div>`; })()}</div></div>
<div class="sc-veredito"><span class="tag ${a.cls}" style="font-size:15px">${esc(a.decisao)}</span>${a.faixa ? `<div style="font-size:12px;margin-top:2px">lucro no ML: <b>${a.faixa}</b></div>` : a.soFora ? `<div style="font-size:12px;margin-top:2px"><b>só fora do ML</b></div>` : ""}${a.nota != null ? `<div style="font-size:22px;font-weight:700">${a.nota}<span class="mut" style="font-size:12px;font-weight:400">/100</span></div>` : ""}${b ? `<div style="font-size:13px">Melhor: <b>${esc(b.mp.nome.replace(" (Clássico)", ""))}</b><br>lucro <b>${brl(b.margem)}</b>/un. (${pct(b.margemPct)})</div>` : ""}${a.sz ? `<div class="mut" style="font-size:12px">${esc(a.sz.tipo)}</div>` : ""}${a.sat ? `<div class="mut" style="font-size:12px">saturação ${esc(a.sat.nivel)}</div>` : ""}</div>
<div class="sc-tiles">${["ml", "shopee", "amazon", "magalu"].map((c) => tile(it, a, c)).join("")}</div>
${contaML(it)}
${a.alertas.length ? `<div class="sc-alerta">${a.alertas.map(esc).join(" · ")}</div>` : ""}
<div class="sc-acoes"><button class="sec" data-cmp="${it.i}">${(scan.precos || {})[it.i] ? ((scan.aberto || {})[it.i] ? "Buscar de novo" : "Não é o mesmo? Escolher o anúncio certo") : "Buscar agora"}</button><button class="sec" data-funil="${it.i}">Investigar</button></div>
${(scan.aberto || {})[it.i] ? `<table class="sc-det"><tbody>${blocoComparacao(it, a)}</tbody></table>` : ""}</div>`;
  }

  /* ---------- tela ---------- */
  function desenhaScan() {
    const el = $("#scResultado"); if (!scan.cab.length) { el.innerHTML = ""; return; }
    salvaAtual();
    const k = custos();
    const itens = itensDoScan();
    const avancado = document.body.classList.contains("avancado");
    const mapaHTML = (scan.arquivos || []).length > 1 ? "" : `<details class="sec" ${avancado ? "open" : ""}><summary>Colunas reconhecidas (corrija se algo estiver errado)</summary><div><div class="calc">${CAMPOS.map(([key, t]) => `<div><label class="mut" for="mp_${key}">${esc(t)}</label><select id="mp_${key}" data-map="${key}" style="width:100%"><option value="">(não tem)</option>${scan.cab.map((c, i) => `<option value="${i}" ${scan.mapa[key] === i ? "selected" : ""}>${esc(c || "coluna " + (i + 1))}</option>`).join("")}</select></div>`).join("")}</div></div></details>`;
    const an = itens.map((it) => ({ it, a: analise(it) }));
    const ordSel = scan.ordem || (avancado ? "catalogo" : "nota"), filtro = scan.filtro || "";
    let ord = an.filter((x) => !filtro || x.a.decisao === filtro);
    if (ordSel === "nota") ord = [...ord].sort((x, y) => (y.a.nota ?? -1) - (x.a.nota ?? -1));
    const LIM = scan.limite || 100, mostra = ord.slice(0, LIM);
    const cont = {}; an.forEach((x) => (cont[x.a.decisao] = (cont[x.a.decisao] || 0) + 1));
    const comparados = itens.filter((it) => (scan.precos || {})[it.i]).length;
    el.innerHTML = `${mapaHTML}
${scan.modoPDF === "catalogo" ? '<p class="mut" style="margin:10px 0 0"><span class="tag e">lido do PDF</span> Catálogo sem tabela: cada preço encontrado virou um produto, com o texto que está logo acima ou ao lado. Confira nome e preço antes de usar.</p>' : ""}
<p style="margin:14px 0 6px"><b>${itens.length} produtos lidos</b> de ${esc(scan.arquivo)}${(scan.arquivos || []).length > 1 ? ` (${esc(scan.arquivos.join(", "))})` : ""}. ${comparados} comparados.</p>
<details class="card" style="margin:8px 0"><summary><b>Custos da empresa e impostos</b> <span class="mut">· ${(() => { const fs = [...new Set(itens.map((x) => x.fornecedor))]; return fs.slice(0, 4).map((f) => { const uf = ufDe({ fornecedor: f }); return `${esc(f.length > 28 ? f.slice(0, 26) + "…" : f)}: ${esc(uf)} (ICMS ${icmsPct(uf)}%)`; }).join(" · ") + (fs.length > 4 ? ` · +${fs.length - 4}` : ""); })()} · frete ${k.frete}% · DAS ${brl(k.das)}/mês · anúncios ${k.ads}% · alvo ${k.alvo}%</span></summary>
<p style="margin:8px 0 4px"><b>Estado de cada fornecedor</b> <span class="mut">(lido do catálogo: CEP, cidade ou "– UF"; troque se estiver errado)</span></p>
<div class="calc">${[...new Set(itens.map((x) => x.fornecedor))].map((f) => { const uf = ufDe({ fornecedor: f }), auto = (scan.ufAuto || {})[f] && (scan.ufs || {})[f]; return `<div><label class="mut" style="display:block">${esc(f)} <span class="tag ${auto ? "b" : (scan.ufs || {})[f] ? "c" : "e"}">${auto ? "achado no catálogo" : (scan.ufs || {})[f] ? "você escolheu" : "padrão"}</span></label><select data-ufforn="${esc(f)}" style="width:100%">${UFS.map((u) => `<option${u === uf ? " selected" : ""}>${u}</option>`).join("")}</select><span class="mut" style="font-size:12px">ICMS na entrada: ${icmsPct(uf)}%${interestadual(uf) != null ? ` (${k.internaMS}% MS − ${interestadual(uf)}% interestadual)` : " (mesmo estado)"}</span></div>`; }).join("")}</div>
<p style="margin:10px 0 4px"><b>Custos da Casas King</b></p>
<div class="calc">${[["uf", "UF padrão (fornecedor sem estado achado)", "uf"], ["icmsOn", "Cobrar ICMS na entrada (0 = MEI dispensado; 1 = se sair do MEI)"], ["internaMS", "Alíquota interna de MS (%)"], ["freteKg", "Frete do fornecedor por kg (R$; 0 = usar %)"], ["frete", "Frete do fornecedor (% da compra, quando não sei o peso)"], ["emb", "Embalagem por unidade (R$)"], ["ads", "Anúncios no Mercado Livre (%)"], ["adsShopee", "Anúncios na Shopee (%)"], ["adsAmazon", "Anúncios na Amazon (%)"], ["adsMagalu", "Anúncios na Magalu (%)"], ["perdas", "Devoluções (% do preço)"], ["quebra", "Quebra/avaria (% do preço)"], ["das", "DAS MEI por mês (R$)"], ["gasolina", "Gasolina por mês (R$: correio, coleta, fornecedor)"], ["fixos", "Outros custos fixos por mês (R$: marketing, internet, contador…)"], ["unidMes", "Unidades vendidas por mês (para ratear)"], ["alvo", "Margem alvo (%)"], ["completos", "Quantos buscar na Shopee, Amazon e Magalu"], ["aprofundar", "Quantos aprofundar (sazonalidade)"]].map(([key, t, tp]) => `<div><label class="mut" style="display:block">${t}</label>${tp === "uf" ? `<select data-cus="uf" style="width:100%">${UFS.map((u) => `<option${u === k.uf ? " selected" : ""}>${u}</option>`).join("")}</select>` : `<input data-cus="${key}" type="number" step="0.01" value="${esc(k[key])}" style="width:100%">`}</div>`).join("")}</div>
<p class="mut" style="margin:6px 0 0"><span class="tag e">estimado</span> Custo real por unidade = catálogo + frete + ICMS de entrada sobre (catálogo + frete) + (DAS + fixos) ÷ unidades do mês. Taxas de cada marketplace, anúncios, perdas e embalagem saem do preço de venda. DAS MEI 2026 = R$ 81,05 de INSS + R$ 1 de ICMS (comércio). ICMS de entrada: o MEI optante do Simples é <b>dispensado</b> do ICMS Equalização em MS (Decreto MS 13.115/2011, art. 1º, II, redação do Decreto 15.184/2019), por isso o padrão é 0. Se a empresa sair do MEI, ponha 1 em "Cobrar ICMS": aí conta 17% menos a interestadual (GO 5%, Sul/Sudeste 10%, estado desconhecido 10%). Atenção: alguns NCM têm ICMS-ST, que não entra nesta conta.</p></details>
<div class="toolbar"><button id="scVarre">${rodando ? "■ Parar varredura" : "🔎 Varredura completa"}</button><button class="sec" id="scXlsx">📊 Baixar relatório Excel</button><button class="sec" id="scSalvar">Salvar catálogo</button><span class="mut" id="scMsg"></span></div>
${rodando || progresso.total ? `<div class="sc-prog"><div style="width:${progresso.total ? Math.round(100 * progresso.feito / progresso.total) : 0}%"></div></div>` : ""}
<p class="mut" style="margin:4px 0 8px">A varredura tem 3 etapas: 1) preço do <b>mesmo item</b> no Mercado Livre para todos (um por vez, com pausa, para o ML não bloquear); 2) Shopee, Amazon e Magalu para os ${k.completos} melhores (a Shopee abre numa aba do seu Chrome); 3) aprofunda os ${k.aprofundar} melhores (sazonal ou vende todo mês). Deixe a aba aberta. ${extOk() ? `<span class="tag c">extensão ${esc(extVersao())} ativa</span>` : `<span class="tag n">extensão ${EXT_MIN} não encontrada</span> atualize em <a href="#extensao">Extensão do Chrome</a> e recarregue esta página.`}</p>
<div class="chips" style="display:flex;gap:6px;flex-wrap:wrap;margin:6px 0">${["", "Promissor", "Margem apertada", "Analisar", "Negociar", "Conferir na mão", "Descartar", "Fora da regra", "Não comparado"].map((d) => `<button class="${filtro === d ? "" : "sec"}" data-filtro="${esc(d)}" style="min-height:30px;padding:2px 10px;font-size:13px">${d || "Todos"} (${d ? cont[d] || 0 : itens.length})</button>`).join("")}
<label class="mut" style="margin-left:auto">Ordem <select id="scOrd"><option value="catalogo"${ordSel === "catalogo" ? " selected" : ""}>do catálogo</option><option value="nota"${ordSel === "nota" ? " selected" : ""}>maior nota</option></select></label></div>
${!avancado ? `<div class="sc-lista">${mostra.map(({ it, a }) => cartao(it, a)).join("")}</div>${ord.length > LIM ? `<p style="text-align:center"><button class="sec" id="scMais">Mostrar mais ${Math.min(100, ord.length - LIM)} de ${ord.length - LIM}</button></p>` : ""}` : `<div class="card scroll"><table class="stack"><thead><tr><th>Foto do fornecedor</th><th>Produto</th><th class="n">Custo no fornecedor</th><th class="n">Mínimo</th><th class="n">Seu preço de venda (ML)</th><th>Lucro por canal (já tirando taxas)</th><th>Preço sugerido x concorrente</th><th>Análise</th><th>Comparar</th><th></th></tr></thead><tbody>${mostra.map(({ it, a }) => `<tr><td>${it.foto ? `<img src="${it.foto}" alt="" style="width:84px;height:84px;object-fit:contain;background:#fff;border:1px solid var(--line,#ddd);border-radius:8px">` : '<span class="mut">sem foto</span>'}</td><td><b>${esc(it.produto)}</b><br><span class="mut">${esc([it.codigo && "cód. " + it.codigo, it.marca, it.modelo, it.ean && "EAN " + it.ean, (scan.arquivos || []).length > 1 && it.fornecedor].filter(Boolean).join(" · "))}</span></td>
<td class="n">${brl(it.preco)}${a.custoReal ? `<br><span class="mut" style="font-size:12px">real ${brl(a.custoReal)}</span>` : ""}</td><td class="n">${it.minimo ?? "—"} ${esc(it.unidade)}</td>
<td class="n"><input data-venda="${it.i}" type="number" step="0.01" style="width:96px" value="${it.venda ?? ""}" placeholder="R$" aria-label="Seu preço de venda no ML"></td>
<td style="min-width:230px">${a.cs.length ? a.cs.filter((c) => c.mp.id !== "ml_premium").slice(0, 3).map((c, j) => `<div style="margin-bottom:3px;font-size:${j ? 13 : 14}px" title="${esc(c.fonte)}"><b style="color:${c.margemPct >= 0.2 ? "var(--ok)" : c.margem >= 0 ? "var(--est)" : "var(--bad)"}">${esc(c.mp.nome.replace(" (Clássico)", ""))}: ${brl(c.margem)} (${pct(c.margemPct)})</b> <span class="mut">a ${brl(c.preco)}${/autom/.test(c.fonte) ? " ≈" : ""}</span></div>`).join("") + `<span class="mut" style="font-size:12px">lucro por unidade · ≈ = preço achado automaticamente · custo máx. ${brl(a.b.pagarMax)}</span>` : `<span class="mut">${it.preco ? "falta preço de venda" : "falta preço de compra"}</span>`}</td>
<td style="min-width:250px;font-size:13px">${["ml", "shopee", "amazon", "magalu"].map((c) => { const g = sugestao(it, c); return g ? `<div style="margin-bottom:4px"><b>${CANAL_NOMES[c]}:</b> ${brl(g.sug)} <span class="mut">· taxa ${g.mk ? brl(g.mk.total) : "—"}</span><br><span class="mut">concorrente ${g.ref != null ? brl(g.ref) : "não lido"}</span> <span style="color:${g.dif == null ? "inherit" : g.dif <= 0 ? "var(--ok)" : g.dif <= 0.1 ? "var(--est)" : "var(--bad)"}">${g.dif == null ? "" : g.dif <= 0 ? "competitivo" : `+${Math.round(g.dif * 100)}%`}</span></div>` : ""; }).join("") || `<span class="mut">falta custo</span>`}</td>
<td><span class="tag ${a.cls}">${esc(a.decisao)}</span>${a.nota != null ? `<br><b>${a.nota}</b> <span class="mut">(${a.conf}% dos dados)</span>` : ""}${a.sz ? `<br><span class="mut" style="font-size:12px">${esc(a.sz.tipo)}</span>` : ""}${a.sat ? `<br><span class="mut" style="font-size:12px">saturação ${esc(a.sat.nivel)}</span>` : ""}</td>
<td><button data-cmp="${it.i}" style="min-height:32px;padding:4px 10px;font-size:13px">${(scan.precos || {})[it.i] ? ((scan.aberto || {})[it.i] ? "Comparar de novo" : "Ver comparação") : "Comparar preços"}</button></td>
<td><button class="sec" data-funil="${it.i}" style="min-height:32px;padding:4px 10px;font-size:13px">Investigar</button></td></tr>${blocoComparacao(it, a)}`).join("")}</tbody></table>
${ord.length > LIM ? `<p style="text-align:center"><button class="sec" id="scMais">Mostrar mais ${Math.min(100, ord.length - LIM)} de ${ord.length - LIM}</button></p>` : ""}</div>`}
<p class="mut">Lucro = preço do canal − taxas do canal − anúncios − perdas − embalagem − custo real. O preço de cada canal vem do mesmo item achado automaticamente (confira a semelhança) ou do que você confirmou.</p>`;
    el.querySelectorAll("[data-map]").forEach((s2) => (s2.onchange = () => { const v = s2.value; if (v === "") delete scan.mapa[s2.dataset.map]; else scan.mapa[s2.dataset.map] = +v; desenhaScan(); }));
    el.querySelectorAll("[data-cus]").forEach((inp) => (inp.onchange = () => { const c = custos(); c[inp.dataset.cus] = inp.dataset.cus === "uf" ? inp.value.trim().toUpperCase().slice(0, 2) : numBR(inp.value) ?? CUSTO_PADRAO[inp.dataset.cus]; localStorage.setItem("rck-scan-custos", JSON.stringify(c)); desenhaScan(); }));
    el.querySelectorAll("[data-ufforn]").forEach((sel) => (sel.onchange = () => { scan.ufs = scan.ufs || {}; scan.ufAuto = scan.ufAuto || {}; scan.ufs[sel.dataset.ufforn] = sel.value; scan.ufAuto[sel.dataset.ufforn] = false; desenhaScan(); }));
    el.querySelectorAll("[data-venda]").forEach((inp) => (inp.onchange = () => { scan.venda = scan.venda || {}; scan.venda[inp.dataset.venda] = numBR(inp.value); desenhaScan(); }));
    el.querySelectorAll("[data-cmp]").forEach((b) => (b.onclick = () => { const i = +b.dataset.cmp; if ((scan.precos || {})[i] && !(scan.aberto || {})[i]) { scan.aberto = scan.aberto || {}; scan.aberto[i] = true; desenhaScan(); } else comparar(i, b); }));
    el.querySelectorAll("[data-fechar]").forEach((b) => (b.onclick = (e) => { e.preventDefault(); delete (scan.aberto || {})[b.dataset.fechar]; desenhaScan(); }));
    el.querySelectorAll("[data-filtro]").forEach((b) => (b.onclick = () => { scan.filtro = b.dataset.filtro; scan.limite = 100; desenhaScan(); }));
    $("#scOrd").onchange = (e) => { scan.ordem = e.target.value; desenhaScan(); };
    if ($("#scMais")) $("#scMais").onclick = () => { scan.limite = LIM + 100; desenhaScan(); };
    el.querySelectorAll("[data-usar]").forEach((b) => (b.onclick = () => { const [i, c, v] = b.dataset.usar.split(":"); scan.manual = scan.manual || {}; scan.manual[i] = scan.manual[i] || {}; scan.manual[i][c] = +v; desenhaScan(); }));
    el.querySelectorAll("[data-man]").forEach((inp) => (inp.onchange = () => { const [i, c] = inp.dataset.man.split(":"); scan.manual = scan.manual || {}; scan.manual[i] = scan.manual[i] || {}; const v = numBR(inp.value); if (v == null) delete scan.manual[i][c]; else scan.manual[i][c] = v; desenhaScan(); }));
    $("#scVarre").onclick = () => varredura();
    $("#scXlsx").onclick = async () => { try { await relatorioExcel(); $("#scMsg").textContent = "Relatório baixado. Pode trazer o arquivo no chat do projeto para analisarmos."; } catch (e) { $("#scMsg").textContent = "Não consegui gerar o Excel: " + e.message; } };
    el.querySelectorAll("[data-funil]").forEach((b) => (b.onclick = async () => { const it = itens.find((x) => x.i === +b.dataset.funil);
      await mudarEstado("c:" + (it.fornecedor || scan.arquivo) + ":" + (it.codigo || it.produto), { titulo: it.produto, origem: "Catálogo " + (it.fornecedor || scan.arquivo), custo: it.preco, minimo: it.minimo, ean: it.ean }, "Em investigação", "veio do scanner de catálogos");
      b.textContent = "No funil ✓"; b.disabled = true; }));
    $("#scSalvar").onclick = async () => { try { const c = await ler("catalogos"); c.lista = c.lista || [];
      const id = "cat" + Date.now(), its = itensDoScan();
      c.lista.unshift({ id, fornecedor: scan.fornecedor || "", arquivo: scan.arquivo, data: hoje(), itens: its.map(({ foto, i, ...x }) => ({ ...x, manual: (scan.manual || {})[i] || undefined })) });
      await idbPut("fotos:" + id, its.map((x) => x.foto || null)); // fotos ficam neste navegador (pesadas para o banco)
      c.lista = c.lista.slice(0, 20); await salvar("catalogos", c); $("#scMsg").textContent = "Catálogo salvo."; listaSalvos(); } catch (e) { $("#scMsg").textContent = "Não consegui salvar (arquivo grande demais?)."; } };
  }
  async function listaSalvos() {
    const c = await ler("catalogos"); const l = c.lista || []; const el = $("#scSalvos"); if (!el) return;
    el.innerHTML = l.length ? `<h3 style="margin-top:20px">Catálogos salvos</h3>${l.map((x) => `<div class="chip" style="margin:4px 6px 0 0;display:inline-flex;gap:6px;align-items:center">${esc(x.fornecedor || x.arquivo)} · ${x.itens.length} itens · ${esc(x.data)} <button class="sec" data-abrir="${esc(x.id)}" style="min-height:26px;padding:0 8px;font-size:12px">abrir</button></div>`).join("")}` : "";
    el.querySelectorAll("[data-abrir]").forEach((b) => (b.onclick = async () => { const x = l.find((y) => y.id === b.dataset.abrir);
      const fotos = (await idbGet("fotos:" + x.id)) || [];
      const manual = {}; x.itens.forEach((it, k) => { if (it.manual) manual[k] = it.manual; });
      scan = { cab: CAMPOS.map(([, t]) => t), mapa: Object.fromEntries(KEYS.map((key, i) => [key, i])), linhas: x.itens.map((it, k) => { const a = KEYS.map((kk) => it[kk] ?? ""); if (fotos[k]) a.foto = fotos[k]; return a; }), fornecedor: x.fornecedor, arquivo: x.arquivo, manual };
      $("#scForn").value = x.fornecedor || ""; desenhaScan(); }));
  }
  function renderScanner() {
    const el = $("#vScanner"); if (el.dataset.ok) { listaSalvos(); return; } el.dataset.ok = 1;
    el.innerHTML = `<h2>Scanner de catálogos de fornecedores</h2>
<p class="mut">Envie um ou vários catálogos (PDF ou Excel) de uma vez. O Radar lê todos os produtos, busca o mesmo item no Mercado Livre, Amazon e Magalu, calcula o lucro com frete e ICMS e gera um relatório Excel com os melhores.</p>
<div class="card"><div class="calc"><div style="grid-column:span 2"><label for="scForn">Fornecedor (opcional)</label><input id="scForn" placeholder="ex.: Importec GO" style="width:100%"></div>
<div style="grid-column:span 2"><label for="scArq">Catálogos (pode escolher vários: PDF, .xlsx, .xls ou .csv)</label><input id="scArq" type="file" multiple accept=".pdf,.csv,.txt,.xlsx,.xls,application/pdf" style="width:100%"></div></div>
<div class="toolbar" style="margin-top:12px"><button id="scIr" disabled>▶ Começar análise</button><span id="scErro" class="mut" role="status">Escolha os arquivos e clique em Começar análise.</span></div>
<p class="mut" style="margin:8px 0 0">Os arquivos são lidos só no seu navegador; nada é enviado a terceiros. PDF escaneado (foto da página, sem texto) não dá para ler aqui: mande no chat do projeto.</p></div>
<div id="scResultado"></div><div id="scSalvos"></div>`;
    $("#scForn").oninput = (e) => (scan.fornecedor = e.target.value.trim());
    let modoAv = document.body.classList.contains("avancado");
    new MutationObserver(() => { const m = document.body.classList.contains("avancado"); if (m !== modoAv) { modoAv = m; if (scan.cab.length) desenhaScan(); } }).observe(document.body, { attributes: true, attributeFilter: ["class"] });
    idbGet("atual").then((v) => { if (v && v.cab && v.cab.length && !scan.cab.length) { restaura(v); $("#scForn").value = scan.fornecedor || ""; $("#scErro").textContent = `Continuando de onde você parou: ${scan.arquivo || "catálogo"}.`; desenhaScan(); } });
    let arquivos = [];
    $("#scArq").onchange = (e) => { arquivos = [...(e.target.files || [])]; $("#scIr").disabled = !arquivos.length;
      const mb = arquivos.reduce((a, f) => a + f.size, 0) / 1e6;
      $("#scErro").textContent = arquivos.length ? `${arquivos.length} arquivo(s), ${mb.toFixed(1).replace(".", ",")} MB. Clique em Começar análise.` : "Escolha os arquivos e clique em Começar análise."; };
    $("#scIr").onclick = async () => {
      if (!arquivos.length) return;
      const grande = arquivos.find((f) => f.size > 100e6);
      if (grande) { $("#scErro").textContent = `${grande.name} tem mais de 100 MB. Divida o PDF ou mande no chat.`; return; }
      const bt = $("#scIr"); bt.disabled = true; bt.textContent = "Lendo…"; $("#scErro").textContent = "Lendo os arquivos…";
      try {
        const r = await lerArquivos(arquivos, (t) => { $("#scErro").textContent = t; });
        if (!scan.linhas.length) { $("#scErro").textContent = "Nenhum produto lido. " + r.erros.join(" "); desenhaScan(); return; }
        $("#scErro").textContent = r.erros.length ? `Pronto, mas ${r.erros.length} arquivo(s) não foram lidos: ${r.erros.join(" · ")}` : `${itensDoScan().length} produtos lidos. Buscando preços…`;
        desenhaScan(); $("#scResultado").scrollIntoView({ behavior: "smooth", block: "start" });
        if (extOk()) setTimeout(() => varredura(), 300); // começa a busca sozinha
      } catch (err) { $("#scErro").textContent = msgErro(err); }
      finally { bt.disabled = false; bt.textContent = "▶ Começar análise"; }
    };
    listaSalvos();
  }

  window.RadarDecisao = {
    render(v, reports) { ligarExport(); if (v === "funil") renderFunil(reports || []); else if (v === "scanner") renderScanner(); },
    ficha, cards,
    _parseCSV: parseCSV, _autoMapa: autoMapa, _achaCabecalho: achaCabecalho, _numBR: numBR,
  };
})();
