// Motor do Minerador no SERVIDOR (não depende do Chrome nem do computador).
// Reaproveita as mesmas contas da extensão (extensao/lib/*.js) carregadas num sandbox, para servidor e extensão darem o mesmo número.
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { idsDe } from "@/lib/produto";

type R = Record<string, any>;
let libs: { AN: R; MIN: R; MARKETPLACES: R[] } | null = null;

export function motorLibs() {
  if (libs) return libs;
  const win: R = {};
  const sb: R = { window: win, console, Date, Math, JSON, Intl, Promise, setTimeout, clearTimeout, URL, encodeURIComponent, decodeURIComponent };
  sb.self = sb; sb.globalThis = sb;
  vm.createContext(sb);
  for (const f of ["adapters.js", "analise.js", "marketplaces.js", "minerador.js"]) {
    const src = fs.readFileSync(path.join(process.cwd(), "extensao", "lib", f), "utf8");
    vm.runInContext(src, sb, { filename: f });
  }
  sb.MARKETPLACES = win.MARKETPLACES; // analise/minerador procuram em g.MARKETPLACES
  libs = { AN: sb.RCK_AN, MIN: sb.RCK_MINER, MARKETPLACES: win.MARKETPLACES };
  return libs;
}

const UA = { "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36", "accept-language": "pt-BR,pt;q=0.9", accept: "application/json" };
const dorme = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function json(url: string, timeout = 12000) {
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), timeout);
  try {
    const r = await fetch(url, { headers: UA, signal: ctl.signal, redirect: "manual" });
    if (r.status >= 300 && r.status < 400) throw new Error("ML pediu verificação (redirecionou)");
    if (!r.ok) throw new Error("ML respondeu " + r.status);
    return await r.json();
  } catch (e) { throw new Error((e as Error).name === "AbortError" ? "ML demorou demais" : (e as Error).message); }
  finally { clearTimeout(t); }
}

// Avaliações públicas por data (mesmo endpoint e mesma lógica da extensão). Sem login, sem contornar nada: se o ML bloquear, para.
export async function avaliacoesServidor(itemId: string, limitePag = 20) {
  const base = `https://www.mercadolivre.com.br/noindex/catalog/reviews/${itemId}/search?objectId=${itemId}&siteId=MLB&isItem=true&limit=15&order=dateCreated`;
  const vistos: Record<string, { d: string; r: number; t: string | null }> = {};
  const recentes: string[] = []; let completo = false, paginas = 0; let erro: string | null = null;
  async function filtro(r: number, maxPag: number) {
    for (let p = 0; p < maxPag; p++) {
      let j: R;
      try { j = await json(base + (r ? "&rating=" + r : "") + "&offset=" + p * 15); } catch (e) { erro = (e as Error).message; break; }
      const rv = j.reviews || []; paginas++;
      for (const x of rv) {
        const e = x?.actions?.[0]?.track?.event_data?.review;
        if (!e) continue;
        const tx = x?.comment?.content?.text;
        vistos[e.review_id] = { d: String(e.created_date).slice(0, 10), r: e.rate, t: tx ? String(tx).slice(0, 400) : null };
        if (!r) recentes.push(e.created_date);
      }
      if (rv.length < 15) { if (!r) completo = true; break; }
      await dorme(300);
    }
  }
  await Promise.all([filtro(0, limitePag), filtro(1, limitePag), filtro(2, limitePag), filtro(3, limitePag)]);
  const todos = Object.values(vistos);
  return {
    lista: todos.map((v) => ({ d: v.d, r: v.r })), recentes, completo, paginas, erro,
    textos: { neg: todos.filter((v) => v.t && v.r <= 3).slice(0, 120).map((v) => ({ t: v.t, r: v.r, d: v.d })), pos: todos.filter((v) => v.t && v.r === 5).slice(0, 80).map((v) => ({ t: v.t, r: v.r, d: v.d })) },
  };
}

// Reavalia um produto já conhecido (relatório): histórico, vendas por dia, dores e tendência a partir das avaliações de hoje.
export async function reavaliar(d: R) {
  const { AN, MIN } = motorLibs();
  const ids = idsDe(String(d.url || ""));
  const itemId = d.anuncio?.itemId || ids.anuncio || ids.up || null; // MLBU também funciona no endpoint de avaliações
  if (!itemId) return { ok: false, motivo: "relatório sem código do anúncio" };
  const total = d.anuncio?.vendidosArredondado || AN.faixaVendidos(d.anuncio?.vendidos) || (typeof d.historico?.vendidos === "number" ? d.historico.vendidos : AN.faixaVendidos(d.historico?.vendidos)) || null;
  const hist = await avaliacoesServidor(itemId);
  if (!hist.paginas || (hist.erro && !hist.lista.length)) return { ok: false, motivo: hist.erro || "sem avaliações" };
  const agora = Date.now();
  const novo: R = {};
  if (total) {
    const h = AN.historicoPorAvaliacoes(hist.lista, total, d.preco, agora);
    if (h) novo.historico = { desde: h.desde, meses: h.meses, metodo: h.metodo, faturamento: h.faturamento };
    if (d.anuncio?.avaliacoes) novo.vendasDiarias = AN.vendasPorDia(hist.recentes, total, d.anuncio.avaliacoes, agora, hist.completo);
  }
  const dores = MIN.dores(hist.textos);
  const tend = MIN.tendencia({ ...d, ...novo });
  return { ok: true, itemId, novo, dores, tendencia: tend, paginas: hist.paginas, aviso: total ? null : "sem total de vendidos: histórico não escalado" };
}

// Teste real das fontes a partir do servidor (para os estados dos conectores).
export async function testarFontes() {
  const H = { ...UA, accept: "text/html,application/json" };
  const alvos: Record<string, string> = {
    ml_paginas: "https://www.mercadolivre.com.br/mais-vendidos/MLB1613",
    ml_avaliacoes: "https://www.mercadolivre.com.br/noindex/catalog/reviews/MLB4002919471/search?objectId=MLB4002919471&siteId=MLB&isItem=true&limit=15&order=dateCreated&offset=0",
    shopee: "https://shopee.com.br/api/v4/search/search_items?by=sales&keyword=capa%20colchao&limit=5&newest=0&order=desc",
    magalu: "https://www.magazineluiza.com.br/busca/capa%20colchao/",
    amazon: "https://www.amazon.com.br/s?k=capa+colchao",
    tiktok: "https://ads.tiktok.com/business/creativecenter/inspiration/popular/hashtag/pc/pt",
  };
  const out: R = {};
  await Promise.all(Object.entries(alvos).map(async ([k, url]) => {
    try {
      const ctl = new AbortController(); const to = setTimeout(() => ctl.abort(), 12000);
      const r = await fetch(url, { headers: H, redirect: "follow", signal: ctl.signal }); clearTimeout(to);
      const h = await r.text();
      const bloq = r.status >= 400 || /account-verification|captcha|robot check/i.test(r.url + h.slice(0, 20000));
      out[k] = { ok: !bloq, status: r.status, quando: new Date().toISOString(), detalhe: bloq ? (r.status >= 400 ? "recusou (" + r.status + ")" : "pediu verificação de robô") : "respondeu" };
    } catch (e) { out[k] = { ok: false, quando: new Date().toISOString(), detalhe: (e as Error).message }; }
  }));
  return out;
}
