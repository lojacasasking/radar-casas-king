(async function () {
  const $ = (s) => document.querySelector(s), API = self.RCK_API;
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  let info = null;
  if (tab) { try { info = await chrome.tabs.sendMessage(tab.id, { tipo: "ler" }); } catch (e) {} }
  const mp = tab && tab.url ? self.RCK_ADAPT.marketplaceDe(tab.url) : null;
  $("#pAba").innerHTML = info && info.tipo === "produto"
    ? `<div class="peq mut">Mercado Livre · anúncio ${esc(info.ids.anuncio || info.ids.up || info.ids.produto)}</div><b>${esc(info.produto.titulo)}</b><div>${info.produto.preco != null ? info.produto.preco.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }) : ""}</div>`
    : info && info.tipo === "busca" ? `<div class="peq mut">Mercado Livre · busca</div><b>${info.resultados} resultados visíveis</b>`
    : mp ? `<b>${esc(self.RCK_ADAPT.ADAPT[mp].nome)}</b><div class="peq mut">${mp === "ml" ? "Abra um anúncio ou uma busca. Se acabou de instalar, recarregue a página." : "Este marketplace entra nas próximas etapas."}</div>`
    : `<b>Nenhum marketplace nesta aba.</b><div class="peq mut">Abra um anúncio do Mercado Livre.</div>`;
  $("#pAnalisar").onclick = async () => { try { await chrome.sidePanel.open({ windowId: tab.windowId }); window.close(); } catch (e) { $("#pAnalisar").textContent = "Não abriu: " + e.message; } };
  $("#pAbrir").onclick = () => API.abrir("/");
  // sessão
  async function sessao() {
    const s = await API.sessao();
    $("#pSessao").innerHTML = s.ok ? `<b style="color:#1f6f43">● Conectado ao Radar</b><div class="row" style="margin-top:6px"><button class="sec" id="pSair">Sair</button></div>`
      : `<b style="color:#b3261e">● ${s.status === 401 ? "Não conectado" : "Radar fora do ar"}</b><p class="peq">${esc(s.erro)}</p><div class="row"><button id="pEntrar">Entrar no Radar</button><button class="sec" id="pRecheck">Verificar de novo</button></div>`;
    const e = $("#pEntrar"); if (e) e.onclick = () => API.abrir("/login");
    const r = $("#pRecheck"); if (r) r.onclick = sessao;
    const sa = $("#pSair"); if (sa) sa.onclick = async () => { await API.sair(); sessao(); };
  }
  sessao();
  const o = await chrome.storage.local.get(["recentes", "radarBase"]);
  const rec = o.recentes || [];
  const nomes = { pronto: "análise disponível", na_fila: "em processamento", recebido: "recebido" };
  $("#pRecentes").innerHTML = rec.length ? rec.slice(0, 8).map((r, i) => `<div style="padding:4px 0;border-bottom:1px solid #e3ddd0"><a href="#" data-i="${i}">${esc(r.titulo)}</a><div class="mut">${esc(nomes[r.estado] || r.estado)} · ${new Date(r.quando).toLocaleString("pt-BR", { timeZone: "America/Campo_Grande", dateStyle: "short", timeStyle: "short" })}</div></div>`).join("") : `<span class="mut">Nada enviado ainda.</span>`;
  document.querySelectorAll("[data-i]").forEach((a) => (a.onclick = (ev) => { ev.preventDefault(); API.abrir(rec[+a.dataset.i].link || "/"); }));
  $("#pBase").value = o.radarBase || API.PADRAO;
  const fa = await chrome.storage.local.get("filaAuto"); $("#pFila").checked = fa.filaAuto !== false;
  const au = await chrome.storage.local.get("autoAnalise"); $("#pAuto").checked = au.autoAnalise !== false;
  $("#pAuto").onchange = () => chrome.storage.local.set({ autoAnalise: $("#pAuto").checked });
  $("#pFila").onchange = () => chrome.storage.local.set({ filaAuto: $("#pFila").checked });
  $("#pSalvarBase").onclick = async () => {
    const v = $("#pBase").value.trim().replace(/\/+$/, "");
    if (!/^https:\/\/[a-z0-9.-]+(\.[a-z]{2,})$/i.test(v) && !/^http:\/\/localhost(:\d+)?$/.test(v)) { $("#pSalvarBase").textContent = "Endereço inválido"; return; }
    await chrome.storage.local.set({ radarBase: v === API.PADRAO ? null : v }); $("#pSalvarBase").textContent = "Salvo"; sessao();
  };
})();
