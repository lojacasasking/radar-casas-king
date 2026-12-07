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
  async function lerArquivo(file, progresso) {
    const nome = file.name.toLowerCase(); let rows; totalFotos = 0;
    if (nome.endsWith(".pdf")) {
      const pgs = await textoPDF(file, progresso);
      const chars = pgs.reduce((s, p) => s + p.blocos.reduce((a, b) => a + b.t.length, 0), 0);
      if (chars < 30) throw new Error("pdf-imagem");
      const r = rowsDoPDF(pgs);
      if (r.rows.length < 2) throw new Error("pdf-sem-preco");
      rows = r.rows; scan.modoPDF = r.modo;
    }
    else if (nome.endsWith(".csv") || nome.endsWith(".txt")) rows = parseCSV(await file.text());
    else if (/\.xlsx?$/.test(nome)) { const X = await carregaXLSX(); const wb = X.read(await file.arrayBuffer()); const ws = wb.Sheets[wb.SheetNames[0]]; rows = X.utils.sheet_to_json(ws, { header: 1, raw: true, defval: "" }); }
    else throw new Error("formato");
    const hi = achaCabecalho(rows); const cab = rows[hi].map((c) => String(c).trim());
    scan = { cab, mapa: autoMapa(cab), linhas: rows.slice(hi + 1).filter((r) => r.some((c) => String(c).trim())), fornecedor: scan.fornecedor, arquivo: file.name, incluir: {}, modoPDF: scan.modoPDF };
  }
  function itensDoScan() {
    const m = scan.mapa;
    return scan.linhas.map((r, i) => { const g = (k) => (m[k] != null ? r[m[k]] : ""); return { i, foto: r.foto || null, codigo: String(g("codigo")), produto: String(g("produto")).trim(), marca: String(g("marca")), modelo: String(g("modelo")), ean: String(g("ean")), ncm: String(g("ncm")), preco: numBR(g("preco")), minimo: numBR(g("minimo")), unidade: String(g("unidade")), venda: scan.venda?.[i] ?? numBR(g("venda")) }; }).filter((x) => x.produto);
  }
  // canais escolhidos para começar (ML, Shopee, Amazon); cada um com o preço achado na comparação, se houver
  function precosCanalScan(i) {
    const pc = {}, r = (scan.precos || {})[i], man = (scan.manual || {})[i] || {};
    const v = (c) => (man[c] != null ? man[c] : null); // só entra na conta o preço que você confirmou como o mesmo item
    if (v("ml") != null) { pc.ml_classico = v("ml"); pc.ml_premium = v("ml"); }
    if (v("amazon") != null) pc.amazon = v("amazon");
    if (v("shopee") != null) pc.shopee = v("shopee");
    return pc;
  }
  // lucro por canal: ML usa "seu preço de venda"; Shopee e Amazon só entram com o preço que você confirmou nesse canal
  function canaisScan(it) {
    if (!it.preco || !window.RadarMulti) return [];
    const pc = precosCanalScan(it.i), out = [];
    const precoML = pc.ml_classico ?? it.venda;
    const alvo = [["ml_classico", precoML], ["ml_premium", precoML], ["shopee", pc.shopee], ["amazon", pc.amazon]];
    for (const [id, preco] of alvo) {
      if (!preco) continue;
      const mp = window.MARKETPLACES.find((m) => m.id === id); if (!mp) continue;
      const r = window.RadarMulti._calcula(mp, { preco, custo: 0, freteCompra: 0, embalagem: 2, ads: 5, perdas: 2, alvo: 20, precoCanal: {}, freteManual: {} }, "b");
      if (!r) continue;
      const margem = r.margem - it.preco; out.push({ ...r, margem, margemPct: r.preco ? margem / r.preco : null });
    }
    return out.sort((x, y) => y.margem - x.margem);
  }
  const melhorCanal = (it) => canaisScan(it)[0] || null;
  /* ---------- guarda no próprio navegador (IndexedDB): fotos e o catálogo aberto, para não perder ao recarregar ---------- */
  function idb() { return new Promise((ok, err) => { const r = indexedDB.open("rck-scanner", 1); r.onupgradeneeded = () => r.result.createObjectStore("kv"); r.onsuccess = () => ok(r.result); r.onerror = () => err(r.error); }); }
  async function idbPut(k, v) { try { const d = await idb(); await new Promise((ok, err) => { const t = d.transaction("kv", "readwrite"); t.objectStore("kv").put(v, k); t.oncomplete = ok; t.onerror = () => err(t.error); }); } catch (e) {} }
  async function idbGet(k) { try { const d = await idb(); return await new Promise((ok) => { const q = d.transaction("kv").objectStore("kv").get(k); q.onsuccess = () => ok(q.result); q.onerror = () => ok(null); }); } catch (e) { return null; } }
  let tAtual = null;
  function salvaAtual() {
    clearTimeout(tAtual);
    tAtual = setTimeout(() => { if (!scan.cab.length) return; const { linhas, ...resto } = scan; idbPut("atual", { ...resto, linhas: linhas.map((r) => [...r]), fotos: linhas.map((r) => r.foto || null) }); }, 400);
  }
  function restaura(v) {
    const linhas = (v.linhas || []).map((r, k) => { const a = [...r]; if (v.fotos && v.fotos[k]) a.foto = v.fotos[k]; return a; });
    const { fotos, ...resto } = v; scan = { ...resto, linhas };
  }
  /* ---------- comparação de preços (pela extensão, no Chrome do usuário) ---------- */
  const extVersao = () => document.documentElement.dataset.rck || "";
  let seqPedido = 0;
  function pedirPrecos(termo) {
    return new Promise((ok) => {
      const id = "p" + ++seqPedido + "_" + Date.now();
      const fim = (r) => { window.removeEventListener("message", ouvir); clearTimeout(t); ok(r); };
      const ouvir = (e) => { if (e.source === window && e.data && e.data.rck === "resposta" && e.data.id === id) fim(e.data.r || { erro: "sem resposta" }); };
      const t = setTimeout(() => fim({ erro: "A extensão demorou demais (60 s)." }), 60000);
      window.addEventListener("message", ouvir);
      window.postMessage({ rck: "pedido", id, termo }, location.origin);
    });
  }
  function avisoExt(botao) {
    const msg = "A extensão do Chrome 0.5.0 não foi encontrada nesta página. Baixe o zip novo em Sistema › Extensão do Chrome, troque a pasta, clique em recarregar em chrome://extensions e recarregue o Radar (F5).";
    $("#scMsg").textContent = msg;
    if (botao) { const p = document.createElement("div"); p.className = "mut"; p.style.cssText = "font-size:12px;margin-top:4px;color:var(--bad,#b3261e);max-width:220px"; p.innerHTML = 'Extensão 0.5.0 não encontrada. <a href="#extensao">Como atualizar</a>'; if (!botao.nextElementSibling || !botao.nextElementSibling.classList.contains("mut")) botao.after(p); }
  }
  const termoDe = (it) => [it.produto, it.marca, it.modelo].filter(Boolean).join(" ").slice(0, 90);
  async function comparar(i, botao) {
    const it = itensDoScan().find((x) => x.i === i); if (!it) return;
    if (!extVersao()) { avisoExt(botao); return; }
    if (botao) { botao.disabled = true; botao.textContent = "Buscando…"; }
    const r = await pedirPrecos(termoDe(it));
    scan.precos = scan.precos || {}; scan.precos[i] = r;
    desenhaScan();
  }
  function painelCanal(nome, c, i, chave) {
    const man = ((scan.manual || {})[i] || {})[chave];
    const campo = `<div style="margin-top:6px"><label class="mut" style="font-size:12px">Preço que você viu (R$) <input data-man="${i}:${chave}" type="number" step="0.01" style="width:90px" value="${man ?? ""}"></label></div>`;
    if (!c) return "";
    if (!c.ok) return `<div class="cmp-canal"><b>${nome}</b> <span class="tag n">não lido</span><p class="mut" style="margin:4px 0">${esc(c.motivo || "")}</p>${c.link ? `<a href="${esc(c.link)}" target="_blank" rel="noopener">Abrir busca</a>` : ""}${campo}</div>`;
    const mv = c.maisVendido;
    // o mais vendido entra sempre primeiro (mesmo que esteja longe na busca)
    const lista = (c.itens || []).slice(0, 6);
    if (mv && !lista.some((x) => x.url === mv.url)) lista.unshift(mv); else if (mv) lista.sort((a, b) => (b.url === mv.url) - (a.url === mv.url));
    const cards = lista.map((x) => `<div class="cmp-card${mv && x.url === mv.url ? " mv" : ""}">${mv && x.url === mv.url ? '<span class="tag e" style="align-self:flex-start">mais vendido</span>' : ""}<a href="${esc(x.url || c.link)}" target="_blank" rel="noopener" title="${esc(x.titulo)}" style="color:inherit;text-decoration:none;display:flex;flex-direction:column;gap:2px">${x.foto ? `<img src="${esc(x.foto)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : '<span class="sem">sem foto</span>'}<b>${brl(x.preco)}</b><span>${esc(x.vendasTxt || "vendas não exibidas")}</span><small>${esc((x.titulo || "").slice(0, 70))}</small></a>${x.preco != null ? `<button class="sec" data-usar="${i}:${chave}:${x.preco}" style="min-height:28px;padding:2px 6px;font-size:12px;margin-top:4px">É o mesmo: usar</button>` : ""}</div>`).join("");
    return `<div class="cmp-canal"><b>${nome}</b> <span class="tag c">observado</span>
<p style="margin:4px 0">${mv ? `Vendedor que mais vendeu na busca: <b>${brl(mv.preco)}</b> · ${esc(mv.vendasTxt || "")}${mv.vendedor ? " · " + esc(mv.vendedor) : ""}<br><span class="mut">Confira na foto se é o mesmo item (kit, medida, marca). Se não for, clique em “É o mesmo: usar” no anúncio certo.</span>` : "Nenhum anúncio mostra vendas"}<br><span class="mut">Faixa ${brl(c.min)} a ${brl(c.max)} · mediana ${brl(c.mediana)} · busca “${esc(c.termo)}”</span></p>
<div class="cmp-cards">${cards}</div>${campo}</div>`;
  }
  function blocoComparacao(it) {
    const r = (scan.precos || {})[it.i];
    if (!r) return "";
    if (r.erro) return `<tr class="cmp"><td colspan="8" data-l=""><span class="tag n">erro</span> ${esc(r.erro)}</td></tr>`;
    return `<tr class="cmp"><td colspan="8" data-l=""><div class="cmp-grid">${it.foto ? `<div class="cmp-canal" style="flex:0 0 150px"><b>Fornecedor</b><img src="${it.foto}" alt="" style="width:140px;height:140px;object-fit:contain;background:#fff;border-radius:8px;display:block;margin-top:6px"><span class="mut">${brl(it.preco)}</span></div>` : ""}${painelCanal("Mercado Livre", r.ml, it.i, "ml")}${painelCanal("Shopee", r.shopee, it.i, "shopee")}${painelCanal("Amazon", r.amazon, it.i, "amazon")}</div>
<p class="mut" style="margin:6px 0 0">Compare a foto, a marca, a medida e a quantidade do kit antes de usar o preço. Lido em ${new Date(r.quando || Date.now()).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}.</p></td></tr>`;
  }
  function desenhaScan() {
    const el = $("#scResultado"); if (!scan.cab.length) { el.innerHTML = ""; return; }
    salvaAtual();
    const itens = itensDoScan();
    const avancado = document.body.classList.contains("avancado");
    const mapaHTML = `<details class="sec" ${avancado ? "open" : ""}><summary>Colunas reconhecidas (corrija se algo estiver errado)</summary><div><div class="calc">${CAMPOS.map(([k, t]) => `<div><label class="mut" for="mp_${k}">${esc(t)}</label><select id="mp_${k}" data-map="${k}" style="width:100%"><option value="">(não tem)</option>${scan.cab.map((c, i) => `<option value="${i}" ${scan.mapa[k] === i ? "selected" : ""}>${esc(c || "coluna " + (i + 1))}</option>`).join("")}</select></div>`).join("")}</div></div></details>`;
    const comMargem = itens.map((it) => ({ it, b: melhorCanal(it) }));
    const ord = comMargem; // ordem do catálogo (não pula de lugar quando chegam os preços)
    el.innerHTML = `${mapaHTML}
${scan.modoPDF === "catalogo" && /\.pdf$/i.test(scan.arquivo || "") ? '<p class="mut" style="margin:10px 0 0"><span class="tag e">lido do PDF</span> Catálogo sem tabela: cada preço encontrado virou um produto, com o texto que está logo acima ou ao lado. Confira nome e preço antes de usar.</p>' : ""}
<p style="margin:14px 0 6px"><b>${itens.length} produtos lidos</b> de ${esc(scan.arquivo)}. <b>Custo no fornecedor</b> = quanto você paga por unidade (veio do catálogo). <b>Seu preço de venda</b> = por quanto você vai vender no marketplace: clique em Comparar preços e use o do anúncio igual, ou digite. Com os dois, o Radar mostra quanto sobra de lucro.</p>
<div class="toolbar"><button id="scLote">🔎 Comparar preços dos próximos 10</button><button class="sec" id="scSalvar">Salvar catálogo</button><button class="sec" id="scExport">Exportar resultado (CSV)</button><span class="mut" id="scMsg"></span></div>
<p class="mut" style="margin:4px 0 8px">“Comparar preços” busca o mesmo item no Mercado Livre e na Amazon pela extensão do Chrome (no seu navegador) e mostra fotos, preços e o vendedor que mais vendeu. ${extVersao() ? `<span class="tag c">extensão ${esc(extVersao())} ativa</span>` : `<span class="tag n">extensão não encontrada</span> instale ou atualize em <a href="#extensao">Extensão do Chrome</a> (versão 0.5.0 ou mais nova) e recarregue esta página.`}</p>
<div class="card scroll"><table class="stack"><thead><tr><th>Foto do fornecedor</th><th>Produto</th><th class="n">Custo no fornecedor</th><th class="n">Mínimo</th><th class="n">Seu preço de venda</th><th>Lucro por canal (já tirando taxas)</th><th>Comparar</th><th></th></tr></thead><tbody>${ord.map(({ it, b }) => `<tr><td>${it.foto ? `<img src="${it.foto}" alt="" style="width:84px;height:84px;object-fit:contain;background:#fff;border:1px solid var(--line,#ddd);border-radius:8px">` : '<span class="mut">sem foto</span>'}</td><td><b>${esc(it.produto)}</b><br><span class="mut">${esc([it.codigo && "cód. " + it.codigo, it.marca, it.modelo, it.ean && "EAN " + it.ean, it.ncm && "NCM " + it.ncm + " (informado)"].filter(Boolean).join(" · "))}</span></td>
<td class="n">${brl(it.preco)}</td><td class="n">${it.minimo ?? "—"} ${esc(it.unidade)}</td>
<td class="n"><input data-venda="${it.i}" type="number" step="0.01" style="width:96px" value="${it.venda ?? ""}" placeholder="R$" aria-label="Preço de venda esperado"></td>
<td>${(() => { const cs = canaisScan(it); if (!cs.length) return `<span class="mut">${it.preco ? "falta preço de venda" : "falta preço de compra"}</span>`;
  return cs.map((c, k) => `<div style="margin-bottom:4px${k ? ";font-size:13px" : ""}"><b style="color:${c.margemPct >= 0.2 ? "var(--ok)" : c.margem >= 0 ? "var(--est)" : "var(--bad)"}">${esc(c.mp.nome)}: lucro ${brl(c.margem)}/un. (${(c.margemPct * 100).toFixed(1).replace(".", ",")}%)</b><br><span class="mut">vendendo a ${brl(c.preco)}${k ? "" : ` · custo máx. p/ 20%: ${brl(c.pagarMax)}`}</span></div>`).join(""); })()}</td>
<td><button data-cmp="${it.i}" style="min-height:32px;padding:4px 10px;font-size:13px">${(scan.precos || {})[it.i] ? "Comparar de novo" : "Comparar preços"}</button></td>
<td><button class="sec" data-funil="${it.i}" style="min-height:32px;padding:4px 10px;font-size:13px">Investigar</button></td></tr>${blocoComparacao(it)}`).join("")}</tbody></table></div>
<p class="mut">Margem calculada com embalagem R$ 2, publicidade 5% e perdas 2%, no canal com dado de demanda (ML/Shopee) quando houver. Nenhum produto foi associado a anúncio automaticamente: use os links para conferir se é o mesmo item (marca, modelo, quantidade).</p>`;
    el.querySelectorAll("[data-map]").forEach((s) => (s.onchange = () => { const v = s.value; if (v === "") delete scan.mapa[s.dataset.map]; else scan.mapa[s.dataset.map] = +v; desenhaScan(); }));
    el.querySelectorAll("[data-venda]").forEach((inp) => (inp.onchange = () => { scan.venda = scan.venda || {}; scan.venda[inp.dataset.venda] = numBR(inp.value); desenhaScan(); }));
    el.querySelectorAll("[data-cmp]").forEach((b) => (b.onclick = () => comparar(+b.dataset.cmp, b)));
    el.querySelectorAll("[data-usar]").forEach((b) => (b.onclick = () => { const [i, c, v] = b.dataset.usar.split(":"); scan.manual = scan.manual || {}; scan.manual[i] = scan.manual[i] || {}; scan.manual[i][c] = +v;
      if (c === "ml") { scan.venda = scan.venda || {}; scan.venda[i] = +v; } desenhaScan(); }));
    el.querySelectorAll("[data-man]").forEach((inp) => (inp.onchange = () => { const [i, c] = inp.dataset.man.split(":"); scan.manual = scan.manual || {}; scan.manual[i] = scan.manual[i] || {}; const v = numBR(inp.value); if (v == null) delete scan.manual[i][c]; else scan.manual[i][c] = v; desenhaScan(); }));
    $("#scLote").onclick = async () => {
      if (!extVersao()) { avisoExt(null); $("#scMsg").scrollIntoView({ block: "center" }); return; }
      const fila = itensDoScan().filter((x) => !(scan.precos || {})[x.i]).slice(0, 10);
      if (!fila.length) { $("#scMsg").textContent = "Todos já comparados."; return; }
      for (let k = 0; k < fila.length; k++) { $("#scMsg").textContent = `Comparando ${k + 1} de ${fila.length}…`; await comparar(fila[k].i, null); await new Promise((r) => setTimeout(r, 1500)); }
      $("#scMsg").textContent = "Comparação concluída.";
    };
    el.querySelectorAll("[data-funil]").forEach((b) => (b.onclick = async () => { const it = itens.find((x) => x.i === +b.dataset.funil);
      await mudarEstado("c:" + (scan.fornecedor || scan.arquivo) + ":" + (it.codigo || it.produto), { titulo: it.produto, origem: "Catálogo " + (scan.fornecedor || scan.arquivo), custo: it.preco, minimo: it.minimo, ean: it.ean }, "Em investigação", "veio do scanner de catálogos");
      b.textContent = "No funil ✓"; b.disabled = true; }));
    $("#scSalvar").onclick = async () => { try { const c = await ler("catalogos"); c.lista = c.lista || [];
      const id = "cat" + Date.now(), its = itensDoScan();
      c.lista.unshift({ id, fornecedor: scan.fornecedor || "", arquivo: scan.arquivo, data: hoje(), itens: its.map(({ foto, i, ...x }) => ({ ...x, manual: (scan.manual || {})[i] || undefined })) });
      await idbPut("fotos:" + id, its.map((x) => x.foto || null)); // fotos ficam neste navegador (pesadas para o banco)
      c.lista = c.lista.slice(0, 20); await salvar("catalogos", c); $("#scMsg").textContent = "Catálogo salvo."; listaSalvos(); } catch (e) { $("#scMsg").textContent = "Não consegui salvar (arquivo grande demais?)."; } };
    $("#scExport").onclick = () => baixarCSV(`catalogo-${(scan.fornecedor || "fornecedor").replace(/\W+/g, "-")}.csv`, ["Produto", "Código", "Marca", "Modelo", "EAN", "NCM (informado)", "Compra (R$)", "Mínimo", "Venda esperada (R$)", "Melhor canal", "Margem (R$)", "Margem %", "Pagar no máx. (R$)", "ML mais vendido (R$)", "ML vendidos", "Amazon mais vendido (R$)", "Amazon compras/mês"],
      ord.map(({ it, b }) => [it.produto, it.codigo, it.marca, it.modelo, it.ean, it.ncm, it.preco, it.minimo, it.venda, b ? b.mp.nome : "", b ? Math.round(b.margem * 100) / 100 : "", b ? Math.round(b.margemPct * 1000) / 10 : "", b ? Math.round(b.pagarMax * 100) / 100 : "", ...["ml", "amazon"].flatMap((c) => { const r = ((scan.precos || {})[it.i] || {})[c]; const mv = r && r.ok && r.maisVendido; return [mv ? mv.preco : "", mv ? mv.vendasTxt || "" : ""]; })]));
  }
  async function listaSalvos() {
    const c = await ler("catalogos"); const l = c.lista || []; const el = $("#scSalvos"); if (!el) return;
    el.innerHTML = l.length ? `<h3 style="margin-top:20px">Catálogos salvos</h3>${l.map((x) => `<div class="chip" style="margin:4px 6px 0 0;display:inline-flex;gap:6px;align-items:center">${esc(x.fornecedor || x.arquivo)} · ${x.itens.length} itens · ${esc(x.data)} <button class="sec" data-abrir="${esc(x.id)}" style="min-height:26px;padding:0 8px;font-size:12px">abrir</button></div>`).join("")}` : "";
    el.querySelectorAll("[data-abrir]").forEach((b) => (b.onclick = async () => { const x = l.find((y) => y.id === b.dataset.abrir);
      const cab = CAMPOS.map(([, t]) => t); const keys = CAMPOS.map(([k]) => k);
      const fotos = (await idbGet("fotos:" + x.id)) || [];
      const manual = {}; x.itens.forEach((it, k) => { if (it.manual) manual[k] = it.manual; });
      scan = { cab, mapa: Object.fromEntries(keys.map((k, i) => [k, i])), linhas: x.itens.map((it, k) => { const a = keys.map((kk) => it[kk] ?? ""); if (fotos[k]) a.foto = fotos[k]; return a; }), fornecedor: x.fornecedor, arquivo: x.arquivo, manual };
      $("#scForn").value = x.fornecedor || ""; desenhaScan(); }));
  }
  function renderScanner() {
    const el = $("#vScanner"); if (el.dataset.ok) { listaSalvos(); return; } el.dataset.ok = 1;
    el.innerHTML = `<h2>Scanner de catálogos de fornecedores</h2>
<p class="mut">Envie a tabela de preços do fornecedor. O Radar lê os produtos, você revisa, e ele calcula a margem em cada marketplace com o preço de venda que você informar.</p>
<div class="card"><div class="calc"><div style="grid-column:span 2"><label for="scForn">Fornecedor</label><input id="scForn" placeholder="ex.: Importec BH" style="width:100%"></div>
<div style="grid-column:span 2"><label for="scArq">Arquivo (PDF, Excel .xlsx/.xls ou .csv)</label><input id="scArq" type="file" accept=".pdf,.csv,.txt,.xlsx,.xls,application/pdf" style="width:100%"></div></div>
<div class="toolbar" style="margin-top:12px"><button id="scIr" disabled>▶ Começar análise</button><span id="scErro" class="mut" role="status">Escolha o arquivo e clique em Começar análise.</span></div>
<p class="mut" style="margin:8px 0 0">O arquivo é lido só no seu navegador; nada é enviado a terceiros. PDF escaneado (foto da página, sem texto) não dá para ler aqui: mande no chat do projeto.</p></div>
<div id="scResultado"></div><div id="scSalvos"></div>`;
    $("#scForn").oninput = (e) => (scan.fornecedor = e.target.value.trim());
    idbGet("atual").then((v) => { if (v && v.cab && v.cab.length && !scan.cab.length) { restaura(v); $("#scForn").value = scan.fornecedor || ""; $("#scErro").textContent = `Continuando de onde você parou: ${scan.arquivo || "catálogo"}.`; desenhaScan(); } });
    let arquivo = null;
    $("#scArq").onchange = (e) => { arquivo = e.target.files[0] || null; $("#scIr").disabled = !arquivo;
      $("#scErro").textContent = arquivo ? `${arquivo.name} (${(arquivo.size / 1e6).toFixed(1).replace(".", ",")} MB). Clique em Começar análise.` : "Escolha o arquivo e clique em Começar análise."; };
    $("#scIr").onclick = async () => {
      const f = arquivo; if (!f) return;
      if (f.size > 100e6) { $("#scErro").textContent = "Arquivo maior que 100 MB. Divida o PDF ou mande no chat."; return; }
      const bt = $("#scIr"); bt.disabled = true; bt.textContent = "Analisando…"; $("#scErro").textContent = "Lendo o arquivo…";
      try {
        await lerArquivo(f, (n, t) => { $("#scErro").textContent = `Lendo página ${n} de ${t}…`; });
        $("#scErro").textContent = "Pronto."; desenhaScan(); $("#scResultado").scrollIntoView({ behavior: "smooth", block: "start" });
      } catch (err) {
        const m = err.message || "";
        $("#scErro").textContent = /pdf-imagem/.test(m) ? "Esse PDF é imagem (foto/escaneado), sem texto para ler. Mande no chat do projeto que eu extraio."
          : /pdf-sem-preco/.test(m) ? "Li o PDF, mas não achei preços no formato R$ 0,00. Mande no chat do projeto que eu extraio."
          : /formato/.test(m) ? "Formato não aceito. Use PDF, .xlsx, .xls ou .csv."
          : "Não consegui ler o arquivo. Se for uma planilha protegida ou com várias tabelas, mande no chat.";
      } finally { bt.disabled = false; bt.textContent = "▶ Começar análise"; }
    };
    listaSalvos();
  }

  window.RadarDecisao = {
    render(v, reports) { ligarExport(); if (v === "funil") renderFunil(reports || []); else if (v === "scanner") renderScanner(); },
    ficha, cards,
    _parseCSV: parseCSV, _autoMapa: autoMapa, _achaCabecalho: achaCabecalho, _numBR: numBR,
  };
})();
