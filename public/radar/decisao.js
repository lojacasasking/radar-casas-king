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
    for (const [k, , re] of CAMPOS) { const i = cab.findIndex((c, j) => !usados.has(j) && re.test(String(c).trim())); if (i >= 0) { m[k] = i; usados.add(i); } }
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
          if (cur && it.x - (cur.x2) < Math.max(12, it.h * 1.5)) { cur.t += (it.x - cur.x2 > 1 ? " " : "") + it.t; cur.x2 = it.x + it.w; }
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
    for (const pg of paginas) {
      for (const b of pg.blocos) {
        const m = b.t.match(RE_PRECO); if (!m) continue;
        let nome = b.t.replace(m[0], "").replace(/R\$|por|apenas|cada|unid\.?|un\.?/gi, " ").replace(/\s+/g, " ").trim();
        const P = { x1: b.x, x2: b.x2, yTop: b.y + b.h, yBot: b.y };
        if (nome.replace(/[^a-zà-ú]/gi, "").length < 4) {
          // texto acima (até ~4 linhas) que se sobrepõe na horizontal
          const acima = pg.blocos.filter((o) => o !== b && o.y > b.y && o.y - b.y < 70 && o.x < b.x2 + 40 && o.x2 > b.x - 40 && !RE_PRECO.test(o.t)).sort((a, c) => a.y - c.y).slice(0, 4).reverse();
          nome = acima.map((o) => o.t).join(" ").trim();
          for (const o of acima) { P.x1 = Math.min(P.x1, o.x); P.x2 = Math.max(P.x2, o.x2); P.yTop = Math.max(P.yTop, o.y + o.h); }
        }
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
      return r;
    }
    if (nome.endsWith(".csv") || nome.endsWith(".txt")) return { rows: parseCSV(await file.text()), modo: "tabela" };
    if (/\.xlsx?$/.test(nome)) { const X = await carregaXLSX(); const wb = X.read(await file.arrayBuffer()); const ws = wb.Sheets[wb.SheetNames[0]]; return { rows: X.utils.sheet_to_json(ws, { header: 1, raw: true, defval: "" }), modo: "tabela" }; }
    throw new Error("formato");
  }
  const KEYS = CAMPOS.map(([k]) => k);
  // vários catálogos: cada arquivo tem suas colunas; tudo vira uma lista única no formato padrão
  async function lerArquivos(files, progresso) {
    totalFotos = 0;
    const linhas = [], erros = [], nomes = [];
    const forn = (scan.fornecedor || "").trim();
    let modoPDF = null;
    for (let k = 0; k < files.length; k++) {
      const f = files[k], base = f.name.replace(/\.[^.]+$/, "");
      try {
        const r = await lerRows(f, (n, t) => progresso && progresso(`Arquivo ${k + 1} de ${files.length} (${f.name}): página ${n} de ${t}…`));
        if (files.length === 1) { // um arquivo só: mantém as colunas originais (dá para corrigir o mapeamento)
          const hi = achaCabecalho(r.rows); const cab = r.rows[hi].map((c) => String(c).trim());
          scan = { cab, mapa: autoMapa(cab), linhas: r.rows.slice(hi + 1).filter((x) => x.some((c) => String(c).trim())), fornecedor: scan.fornecedor, arquivo: f.name, modoPDF: r.modo, arquivos: [f.name] };
          return { erros };
        }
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
    scan = { cab: CAMPOS.map(([, t]) => t), mapa: Object.fromEntries(KEYS.map((key, i) => [key, i])), linhas, fornecedor: scan.fornecedor, arquivo: `${nomes.length} catálogos`, arquivos: nomes, modoPDF };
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
  const CUSTO_PADRAO = { uf: "GO", icms: 5, frete: 5, emb: 2, ads: 5, perdas: 2, alvo: 20, aprofundar: 15 };
  const custos = () => { try { return { ...CUSTO_PADRAO, ...JSON.parse(localStorage.getItem("rck-scan-custos") || "{}") }; } catch (e) { return { ...CUSTO_PADRAO }; } };
  const custoReal = (it) => (it.preco ? it.preco * (1 + (custos().icms + custos().frete) / 100) : null);

  /* ---------- achar o MESMO item na busca (nome + números como 6 peças, 350 ml) ---------- */
  const PARA = new Set("de da do das dos para com sem em ao aos as os um uma por the and kit jogo conjunto jg pcs pecas peca unidade unidades und un cada novo nova original promocao oferta cor cores sortido sortida".split(" "));
  const norm = (t) => String(t || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ç/g, "c");
  const stem = (w) => (w.length > 4 && w.endsWith("s") ? w.slice(0, -1) : w);
  const toks = (t) => [...new Set(norm(t).replace(/[^a-z0-9]+/g, " ").split(" ").filter((w) => w.length >= 3 && !PARA.has(w) && !/^\d/.test(w)).map(stem))];
  const nums = (t) => [...new Set((norm(t).match(/\d+(?:[.,]\d+)?/g) || []).map((n) => n.replace(",", ".")).filter((n) => n.length <= 5))];
  function casar(it, canal) {
    if (!canal || !canal.ok || !canal.itens) return null;
    const ts = toks(it.produto + " " + it.marca + " " + it.modelo).slice(0, 7), ns = nums(it.produto);
    if (!ts.length) return null;
    let melhor = null;
    for (const x of canal.itens) {
      if (x.preco == null) continue;
      const tc = new Set(toks(x.titulo)), nc = new Set(nums(x.titulo));
      const score = ts.filter((w) => tc.has(w)).length / ts.length;
      const numOk = !ns.length || ns.filter((n) => nc.has(n)).length / ns.length >= 0.5;
      if (score < 0.5 || !numOk) continue;
      const c = { x, score: Math.round(score * 100) };
      if (!melhor || (x.vendas || 0) > (melhor.x.vendas || 0) || ((x.vendas || 0) === (melhor.x.vendas || 0) && c.score > melhor.score)) melhor = c;
    }
    return melhor;
  }
  const CANAL_NOMES = { ml: "Mercado Livre", amazon: "Amazon", magalu: "Magalu", shopee: "Shopee" };
  // preço por canal: o que você confirmou > o mesmo item achado automaticamente
  function precoCanal(it, c) {
    const man = ((scan.manual || {})[it.i] || {})[c];
    if (man != null) return { v: man, fonte: "confirmado por você" };
    if (c === "ml" && it.venda != null) return { v: it.venda, fonte: "seu preço de venda" };
    const r = (scan.precos || {})[it.i]; const m = r ? casar(it, r[c]) : null;
    return m ? { v: m.x.preco, fonte: `automático (mesmo item ${m.score}%)`, auto: m } : null;
  }
  // lucro por canal com o custo real (catálogo + frete + diferença de ICMS)
  function canaisScan(it) {
    if (!it.preco || !window.RadarMulti) return [];
    const k = custos(), cr = custoReal(it), out = [];
    const alvo = [["ml_classico", "ml"], ["ml_premium", "ml"], ["shopee", "shopee"], ["amazon", "amazon"], ["magalu", "magalu"]];
    for (const [id, c] of alvo) {
      const p = precoCanal(it, c); if (!p || !p.v) continue;
      const mp = window.MARKETPLACES.find((m) => m.id === id); if (!mp) continue;
      const r = window.RadarMulti._calcula(mp, { preco: p.v, custo: 0, freteCompra: 0, embalagem: k.emb, ads: k.ads, perdas: k.perdas, alvo: k.alvo, precoCanal: {}, freteManual: {} }, "b");
      if (!r) continue;
      const margem = r.margem - cr;
      out.push({ ...r, canal: c, fonte: p.fonte, margem, margemPct: r.preco ? margem / r.preco : null, pagarMax: r.pagarMax / (1 + (k.icms + k.frete) / 100) });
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
    if (ml.pctPatrocinado != null) { if (ml.pctPatrocinado > 40) p += 2; else if (ml.pctPatrocinado > 20) p += 1; mot.push(`${ml.pctPatrocinado}% patrocinados`); }
    if (ml.oficiais >= 3) { p++; mot.push(`${ml.oficiais} lojas oficiais`); }
    if (ml.min != null && ml.mediana && ml.min < ml.mediana * 0.7) { p++; mot.push(`guerra de preço (${brl(ml.min)} x mediana ${brl(ml.mediana)})`); }
    const nivel = ml.anuncios == null && ml.pctPatrocinado == null ? "indeterminada" : p <= 1 ? "baixa" : p <= 3 ? "moderada" : "alta";
    return { nivel, txt: mot.join(", ") };
  }
  const lerp = (x, a, b) => Math.max(0, Math.min(1, (x - a) / (b - a)));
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
    if (!it.preco) { decisao = "Sem custo"; alertas.push("o catálogo não trouxe o preço de compra"); }
    else if (!r && !cs.length) { decisao = "Não comparado"; }
    else if (b && b.margemPct < 0.1) { decisao = "Descartar"; cls = "n"; alertas.push(`margem abaixo de 10% mesmo no melhor canal (${pct(b.margemPct)})`); }
    else if (b && sat && sat.nivel === "alta" && b.margemPct < 0.2) { decisao = "Descartar"; cls = "n"; alertas.push("mercado saturado e margem abaixo de 20%"); }
    else if (!cs.length) { decisao = "Conferir na mão"; cls = "e"; alertas.push("não achei o mesmo item nos marketplaces: confira pelos links e use “É o mesmo: usar”"); }
    else if (nota >= 65 && conf >= 60) { decisao = "Promissor"; cls = "c"; }
    else { decisao = "Analisar"; cls = "e"; if (conf < 60) alertas.push("faltam dados para uma nota firme"); }
    if (sz && sz.tipo === "sazonal") alertas.push(`sazonal: pico em ${sz.picos.join(", ")}`);
    if (mlm && mlm.score < 70) alertas.push(`confira se é o mesmo item no ML (semelhança ${mlm.score}%)`);
    return { nota, conf, decisao, cls, motivos, alertas, b, cs, mlm, sz, sat, custoReal: custoReal(it), k };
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
  const EXT_MIN = "0.6.0";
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
  const termoDe = (it) => [it.produto, it.marca, it.modelo].filter(Boolean).join(" ").slice(0, 90);
  let pular = [];
  async function comparar(i, botao, semDesenho) {
    const it = itensDoScan().find((x) => x.i === i); if (!it) return;
    if (!extOk()) { avisoExt(botao); return false; }
    if (botao) { botao.disabled = true; botao.textContent = "Buscando…"; }
    const r = await pedirExt({ tipo: "precos", termo: termoDe(it), pular });
    // se Amazon ou Magalu pedirem verificação, para de chamar até o fim desta varredura (não insiste)
    for (const c of ["amazon", "magalu"]) if (r && r[c] && !r[c].ok && /verifica|captcha|recus/i.test(r[c].motivo || "") && !pular.includes(c)) pular.push(c);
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
  let parar = false, rodando = false;
  async function varredura() {
    if (rodando) { parar = true; return; }
    if (!extOk()) { avisoExt(null); $("#scMsg").scrollIntoView({ block: "center" }); return; }
    rodando = true; parar = false; pular = [];
    const bt = $("#scVarre"); if (bt) bt.textContent = "■ Parar varredura";
    const msg = (t) => { const m = $("#scMsg"); if (m) m.textContent = t; };
    try {
      const fila = itensDoScan().filter((x) => !(scan.precos || {})[x.i] || (scan.precos[x.i] || {}).erro);
      const t0 = Date.now();
      for (let k = 0; k < fila.length && !parar; k++) {
        const resta = k ? Math.round(((Date.now() - t0) / k) * (fila.length - k) / 60000) : null;
        msg(`Etapa 1 de 2 · comparando preços: ${k + 1} de ${fila.length}${resta != null ? ` · faltam ~${resta} min` : ""}. Deixe esta aba aberta.`);
        await comparar(fila[k].i, null, true);
        if (k % 5 === 4 || k === fila.length - 1) desenhaScan();
        await new Promise((r) => setTimeout(r, 1200));
      }
      if (!parar) {
        const k = custos();
        const cands = itensDoScan().map((it) => ({ it, a: analise(it) })).filter((x) => x.a.mlm && x.a.mlm.x.itemId && !["Descartar", "Sem custo"].includes(x.a.decisao) && !(scan.hist || {})[x.it.i])
          .sort((x, y) => (y.a.nota ?? 0) - (x.a.nota ?? 0)).slice(0, k.aprofundar);
        for (let j = 0; j < cands.length && !parar; j++) {
          msg(`Etapa 2 de 2 · aprofundando os melhores (vende todo mês ou é sazonal?): ${j + 1} de ${cands.length} · ~30 s cada.`);
          await aprofundar(cands[j].it); desenhaScan();
        }
      }
      msg(parar ? "Varredura parada. Clique de novo para continuar de onde parou." : `Varredura concluída${pular.length ? ` (${pular.map((c) => CANAL_NOMES[c]).join(" e ")} pediu verificação e foi pausado)` : ""}. Baixe o relatório Excel.`);
    } finally { rodando = false; const b2 = $("#scVarre"); if (b2) b2.textContent = "🔎 Varredura completa"; desenhaScan(); }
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
    if (r.erro) return `<tr class="cmp"><td colspan="9" data-l=""><span class="tag n">erro</span> ${esc(r.erro)}</td></tr>`;
    const h = (scan.hist || {})[it.i];
    return `<tr class="cmp"><td colspan="9" data-l="">${a.motivos.length || a.alertas.length ? `<p style="margin:0 0 8px"><b>${esc(a.decisao)}</b>${a.nota != null ? ` · nota ${a.nota} (${a.conf}% dos dados)` : ""}${a.motivos.length ? "<br>" + a.motivos.map(esc).join(" · ") : ""}${a.alertas.length ? `<br><span style="color:var(--bad,#b3261e)">${a.alertas.map(esc).join(" · ")}</span>` : ""}</p>` : ""}
<div class="cmp-grid">${it.foto ? `<div class="cmp-canal" style="flex:0 0 150px"><b>Fornecedor</b><img src="${it.foto}" alt="" style="width:140px;height:140px;object-fit:contain;background:#fff;border-radius:8px;display:block;margin-top:6px"><span class="mut">${brl(it.preco)} · real ${brl(a.custoReal)}</span></div>` : ""}${painelCanal("Mercado Livre", r.ml, it, "ml")}${painelCanal("Amazon", r.amazon, it, "amazon")}${painelCanal("Magalu", r.magalu, it, "magalu")}${painelCanal("Shopee", r.shopee, it, "shopee")}</div>
${h && h.ok ? `<p class="mut" style="margin:6px 0 0">Vendas por mês do mesmo item no ML (estimado pelas avaliações): ${h.meses.filter((m) => !m.parcial).slice(-12).map((m) => `${MESES[+m.m.slice(5, 7) - 1]} ${m.v}`).join(" · ")}</p>` : h ? `<p class="mut" style="margin:6px 0 0">Histórico: ${esc(h.motivo || h.erro || "não lido")}</p>` : ""}
<p class="mut" style="margin:6px 0 0">Lido em ${new Date(r.quando || Date.now()).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}. <a href="#scanner" data-fechar="${it.i}">fechar</a></p></td></tr>`;
  }

  /* ---------- relatório Excel ---------- */
  async function relatorioExcel() {
    const X = await carregaXLSX(), k = custos(), its = itensDoScan(), linhas = its.map((it) => ({ it, a: analise(it) }));
    const ordem = { Promissor: 0, Analisar: 1, "Conferir na mão": 2, "Não comparado": 3, "Sem custo": 4, Descartar: 5, "Sem dados": 6 };
    linhas.sort((x, y) => (ordem[x.a.decisao] ?? 9) - (ordem[y.a.decisao] ?? 9) || (y.a.nota ?? -1) - (x.a.nota ?? -1));
    const canal = (it, c) => { const r = (scan.precos || {})[it.i]; const m = r ? casar(it, r[c]) : null; const man = ((scan.manual || {})[it.i] || {})[c]; return { preco: man ?? (m ? m.x.preco : ""), vendas: m ? m.x.vendasTxt || "" : "", link: m ? m.x.url || "" : (r && r[c] && r[c].link) || "", sim: man != null ? "confirmado" : m ? m.score + "%" : "" }; };
    const cab = ["Decisão", "Nota (0-100)", "Dados usados (%)", "Produto", "Fornecedor/catálogo", "Código", "EAN", "Custo no catálogo (R$)", "Custo real c/ frete+ICMS (R$)", "Pedido mínimo",
      "ML preço (mesmo item)", "ML vendidos", "ML semelhança", "ML link", "Amazon preço", "Amazon compras", "Amazon link", "Magalu preço", "Magalu avaliações", "Magalu link", "Shopee preço (informado)",
      "Melhor canal", "Lucro/un. (R$)", "Margem %", `Custo máx. no catálogo p/ ${k.alvo}%`, "Anúncios no ML", "% patrocinados ML", "Saturação", "Sazonalidade", "Média vendas/mês (ML)", "Motivos", "Alertas"];
    const dados = linhas.map(({ it, a }) => { const ml = canal(it, "ml"), am = canal(it, "amazon"), mg = canal(it, "magalu"), sh = ((scan.manual || {})[it.i] || {}).shopee; const r = (scan.precos || {})[it.i] || {};
      return [a.decisao, a.nota ?? "", a.conf || "", it.produto, it.fornecedor, it.codigo, it.ean, it.preco ?? "", a.custoReal != null ? +a.custoReal.toFixed(2) : "", it.minimo ?? "",
        ml.preco, ml.vendas, ml.sim, ml.link, am.preco, am.vendas, am.link, mg.preco, mg.vendas, mg.link, sh ?? "",
        a.b ? a.b.mp.nome : "", a.b ? +a.b.margem.toFixed(2) : "", a.b ? +(a.b.margemPct * 100).toFixed(1) : "", a.b ? +a.b.pagarMax.toFixed(2) : "",
        r.ml && r.ml.anuncios != null ? r.ml.anuncios : "", r.ml && r.ml.pctPatrocinado != null ? r.ml.pctPatrocinado : "", a.sat ? a.sat.nivel : "", a.sz ? `${a.sz.tipo} (${a.sz.txt})` : "não aprofundado", a.sz && a.sz.mensal != null ? a.sz.mensal : "", a.motivos.join(" | "), a.alertas.join(" | ")]; });
    const wb = X.utils.book_new();
    const cont = (d) => linhas.filter((x) => x.a.decisao === d).length;
    const resumo = [["Relatório do Scanner de catálogos — RADAR CASAS KING"], ["Gerado em", new Date().toLocaleString("pt-BR")], ["Catálogos", (scan.arquivos || [scan.arquivo]).join(", ")], ["Produtos", its.length],
      ["Promissores", cont("Promissor")], ["Analisar", cont("Analisar")], ["Conferir na mão", cont("Conferir na mão")], ["Descartar", cont("Descartar")], ["Não comparados", cont("Não comparado")], [],
      ["PREMISSAS (edite no Radar se mudar)"], ["UF do fornecedor", k.uf], ["Diferença de ICMS na entrada (%)", k.icms + " — ESTIMADO, confirmar com o contador (MEI em MS comprando de " + k.uf + ")"], ["Frete do fornecedor (% da compra)", k.frete + " — ESTIMADO, troque pelo frete real"],
      ["Embalagem por unidade (R$)", k.emb], ["Anúncios (% do preço)", k.ads], ["Perdas/devoluções (%)", k.perdas], ["Margem alvo (%)", k.alvo], ["Taxas dos marketplaces", "referência nov/2026 cadastrada no Radar (confirmar no painel de cada canal)"], [],
      ["COMO LER"], ["Preço do mesmo item", "OBSERVADO: 1ª página da busca de cada marketplace; o Radar escolhe o anúncio mais vendido cujo nome e números (peças, ml) batem com o do catálogo. Semelhança < 70% = confira."],
      ["Vendidos ML", "OBSERVADO: número arredondado que o ML mostra (total desde a criação do anúncio)."], ["Magalu", "Não mostra vendas: usamos o número de avaliações."], ["Shopee", "Bloqueia leitura automática: só entra o preço que você digitou."],
      ["Sazonalidade", "ESTIMADO: avaliações por mês do anúncio mais vendido do mesmo item no ML (só para os melhores, etapa 2)."], ["Saturação", "Anúncios no ML (>500 = 1 ponto, >2.000 = 2), patrocinados (>20% = 1, >40% = 2), 3+ lojas oficiais (1), guerra de preço (1). 0–1 baixa, 2–3 moderada, 4+ alta."],
      ["Nota", "Margem 35 · demanda 25 · saturação 20 · sazonalidade 10 · certeza do mesmo item 10. Sem dado = fora da conta (ver 'Dados usados')."],
      ["Decisão", "Promissor = nota ≥ 65 com ≥ 60% dos dados. Descartar = margem < 10% no melhor canal, ou saturação alta com margem < 20%. Sem dado nunca descarta: vira 'Analisar' ou 'Conferir na mão'."]];
    const w1 = X.utils.aoa_to_sheet(resumo); w1["!cols"] = [{ wch: 34 }, { wch: 110 }]; X.utils.book_append_sheet(wb, w1, "Resumo");
    const mk = (rows) => { const w = X.utils.aoa_to_sheet([cab, ...rows]); w["!cols"] = cab.map((c, i) => ({ wch: i === 3 ? 45 : /link/i.test(c) ? 30 : /Motivos|Alertas/.test(c) ? 60 : 14 })); w["!autofilter"] = { ref: X.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: rows.length, c: cab.length - 1 } }) }; return w; };
    X.utils.book_append_sheet(wb, mk(dados.filter((d) => d[0] === "Promissor" || d[0] === "Analisar")), "Melhores");
    X.utils.book_append_sheet(wb, mk(dados), "Todos (ranking)");
    X.utils.book_append_sheet(wb, mk(dados.filter((d) => d[0] === "Descartar")), "Descartados");
    X.writeFile(wb, `radar-catalogos-${new Date().toISOString().slice(0, 10)}.xlsx`);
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
    const ordSel = scan.ordem || "catalogo", filtro = scan.filtro || "";
    let ord = an.filter((x) => !filtro || x.a.decisao === filtro);
    if (ordSel === "nota") ord = [...ord].sort((x, y) => (y.a.nota ?? -1) - (x.a.nota ?? -1));
    const LIM = scan.limite || 100, mostra = ord.slice(0, LIM);
    const cont = {}; an.forEach((x) => (cont[x.a.decisao] = (cont[x.a.decisao] || 0) + 1));
    const comparados = itens.filter((it) => (scan.precos || {})[it.i]).length;
    el.innerHTML = `${mapaHTML}
${scan.modoPDF === "catalogo" ? '<p class="mut" style="margin:10px 0 0"><span class="tag e">lido do PDF</span> Catálogo sem tabela: cada preço encontrado virou um produto, com o texto que está logo acima ou ao lado. Confira nome e preço antes de usar.</p>' : ""}
<p style="margin:14px 0 6px"><b>${itens.length} produtos lidos</b> de ${esc(scan.arquivo)}${(scan.arquivos || []).length > 1 ? ` (${esc(scan.arquivos.join(", "))})` : ""}. ${comparados} comparados.</p>
<details class="card" style="margin:8px 0"><summary><b>Custos considerados</b> <span class="mut">· custo real = catálogo + ${k.frete}% frete + ${k.icms}% ICMS (${esc(k.uf)}→MS) · embalagem ${brl(k.emb)} · anúncios ${k.ads}% · perdas ${k.perdas}%</span></summary>
<div class="calc" style="margin-top:8px">${[["uf", "UF do fornecedor", "text"], ["icms", "Diferença de ICMS na entrada (%)"], ["frete", "Frete do fornecedor (% da compra)"], ["emb", "Embalagem por unidade (R$)"], ["ads", "Anúncios (% do preço)"], ["perdas", "Perdas/devoluções (%)"], ["alvo", "Margem alvo (%)"], ["aprofundar", "Quantos aprofundar (sazonalidade)"]].map(([key, t, tp]) => `<div><label class="mut" style="display:block">${t}</label><input data-cus="${key}" ${tp ? "" : 'type="number" step="0.1"'} value="${esc(k[key])}" style="width:100%"></div>`).join("")}</div>
<p class="mut" style="margin:6px 0 0"><span class="tag e">estimado</span> ICMS: MEI de MS comprando de outro estado costuma pagar a diferença entre a alíquota interna de MS e a interestadual na entrada. O ${k.icms}% é referência: confirme o percentual certo com o seu contador e ajuste aqui. Produto com ST já recolhida pode não ter essa diferença.</p></details>
<div class="toolbar"><button id="scVarre">${rodando ? "■ Parar varredura" : "🔎 Varredura completa"}</button><button class="sec" id="scXlsx">📊 Baixar relatório Excel</button><button class="sec" id="scSalvar">Salvar catálogo</button><span class="mut" id="scMsg"></span></div>
<p class="mut" style="margin:4px 0 8px">A varredura busca cada produto no Mercado Livre, Amazon e Magalu (pela extensão, no seu Chrome), acha o mais vendido do <b>mesmo item</b> e depois aprofunda os ${k.aprofundar} melhores (sazonal ou vende todo mês). Leva ~5 s por produto: deixe a aba aberta. ${extOk() ? `<span class="tag c">extensão ${esc(extVersao())} ativa</span>` : `<span class="tag n">extensão ${EXT_MIN} não encontrada</span> atualize em <a href="#extensao">Extensão do Chrome</a> e recarregue esta página.`}</p>
<div class="chips" style="display:flex;gap:6px;flex-wrap:wrap;margin:6px 0">${["", "Promissor", "Analisar", "Conferir na mão", "Descartar", "Não comparado"].map((d) => `<button class="${filtro === d ? "" : "sec"}" data-filtro="${esc(d)}" style="min-height:30px;padding:2px 10px;font-size:13px">${d || "Todos"} (${d ? cont[d] || 0 : itens.length})</button>`).join("")}
<label class="mut" style="margin-left:auto">Ordem <select id="scOrd"><option value="catalogo"${ordSel === "catalogo" ? " selected" : ""}>do catálogo</option><option value="nota"${ordSel === "nota" ? " selected" : ""}>maior nota</option></select></label></div>
<div class="card scroll"><table class="stack"><thead><tr><th>Foto do fornecedor</th><th>Produto</th><th class="n">Custo no fornecedor</th><th class="n">Mínimo</th><th class="n">Seu preço de venda (ML)</th><th>Lucro por canal (já tirando taxas)</th><th>Análise</th><th>Comparar</th><th></th></tr></thead><tbody>${mostra.map(({ it, a }) => `<tr><td>${it.foto ? `<img src="${it.foto}" alt="" style="width:84px;height:84px;object-fit:contain;background:#fff;border:1px solid var(--line,#ddd);border-radius:8px">` : '<span class="mut">sem foto</span>'}</td><td><b>${esc(it.produto)}</b><br><span class="mut">${esc([it.codigo && "cód. " + it.codigo, it.marca, it.modelo, it.ean && "EAN " + it.ean, (scan.arquivos || []).length > 1 && it.fornecedor].filter(Boolean).join(" · "))}</span></td>
<td class="n">${brl(it.preco)}${a.custoReal ? `<br><span class="mut" style="font-size:12px">real ${brl(a.custoReal)}</span>` : ""}</td><td class="n">${it.minimo ?? "—"} ${esc(it.unidade)}</td>
<td class="n"><input data-venda="${it.i}" type="number" step="0.01" style="width:96px" value="${it.venda ?? ""}" placeholder="R$" aria-label="Seu preço de venda no ML"></td>
<td style="min-width:230px">${a.cs.length ? a.cs.filter((c) => c.mp.id !== "ml_premium").slice(0, 3).map((c, j) => `<div style="margin-bottom:3px;font-size:${j ? 13 : 14}px" title="${esc(c.fonte)}"><b style="color:${c.margemPct >= 0.2 ? "var(--ok)" : c.margem >= 0 ? "var(--est)" : "var(--bad)"}">${esc(c.mp.nome.replace(" (Clássico)", ""))}: ${brl(c.margem)} (${pct(c.margemPct)})</b> <span class="mut">a ${brl(c.preco)}${/autom/.test(c.fonte) ? " ≈" : ""}</span></div>`).join("") + `<span class="mut" style="font-size:12px">lucro por unidade · ≈ = preço achado automaticamente · custo máx. ${brl(a.b.pagarMax)}</span>` : `<span class="mut">${it.preco ? "falta preço de venda" : "falta preço de compra"}</span>`}</td>
<td><span class="tag ${a.cls}">${esc(a.decisao)}</span>${a.nota != null ? `<br><b>${a.nota}</b> <span class="mut">(${a.conf}% dos dados)</span>` : ""}${a.sz ? `<br><span class="mut" style="font-size:12px">${esc(a.sz.tipo)}</span>` : ""}${a.sat ? `<br><span class="mut" style="font-size:12px">saturação ${esc(a.sat.nivel)}</span>` : ""}</td>
<td><button data-cmp="${it.i}" style="min-height:32px;padding:4px 10px;font-size:13px">${(scan.precos || {})[it.i] ? ((scan.aberto || {})[it.i] ? "Comparar de novo" : "Ver comparação") : "Comparar preços"}</button></td>
<td><button class="sec" data-funil="${it.i}" style="min-height:32px;padding:4px 10px;font-size:13px">Investigar</button></td></tr>${blocoComparacao(it, a)}`).join("")}</tbody></table>
${ord.length > LIM ? `<p style="text-align:center"><button class="sec" id="scMais">Mostrar mais ${Math.min(100, ord.length - LIM)} de ${ord.length - LIM}</button></p>` : ""}</div>
<p class="mut">Lucro = preço do canal − taxas do canal − anúncios − perdas − embalagem − custo real. O preço de cada canal vem do mesmo item achado automaticamente (confira a semelhança) ou do que você confirmou.</p>`;
    el.querySelectorAll("[data-map]").forEach((s2) => (s2.onchange = () => { const v = s2.value; if (v === "") delete scan.mapa[s2.dataset.map]; else scan.mapa[s2.dataset.map] = +v; desenhaScan(); }));
    el.querySelectorAll("[data-cus]").forEach((inp) => (inp.onchange = () => { const c = custos(); c[inp.dataset.cus] = inp.dataset.cus === "uf" ? inp.value.trim().toUpperCase().slice(0, 2) : numBR(inp.value) ?? CUSTO_PADRAO[inp.dataset.cus]; localStorage.setItem("rck-scan-custos", JSON.stringify(c)); desenhaScan(); }));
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
        $("#scErro").textContent = r.erros.length ? `Pronto, mas ${r.erros.length} arquivo(s) não foram lidos: ${r.erros.join(" · ")}` : "Pronto. Agora clique em Varredura completa.";
        desenhaScan(); $("#scResultado").scrollIntoView({ behavior: "smooth", block: "start" });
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
