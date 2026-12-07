import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { bearerOk } from "@/lib/auth";

// Porta de entrada dos coletores (Claude no navegador hoje; cron/API do ML depois).
// Authorization: Bearer <INGEST_TOKEN>
// { tipo: "relatorio", id, dados }  |  { tipo: "monitor", dia: "2026-12-06", rotulo, rows }
// { tipo: "pedido", id, status }    |  GET -> pedidos "na fila"
// CORS só para a página do Mercado Livre aberta no navegador do Claude enviar a lista caçada (o token continua obrigatório)
const ORIGEM_ML = "https://www.mercadolivre.com.br";
function cors(req: Request, r: NextResponse) {
  if (req.headers.get("origin") === ORIGEM_ML) { r.headers.set("access-control-allow-origin", ORIGEM_ML); r.headers.set("vary", "origin"); }
  return r;
}
export async function OPTIONS(req: Request) {
  const r = new NextResponse(null, { status: 204 });
  if (req.headers.get("origin") === ORIGEM_ML) { r.headers.set("access-control-allow-origin", ORIGEM_ML); r.headers.set("access-control-allow-methods", "POST"); r.headers.set("access-control-allow-headers", "authorization, content-type"); r.headers.set("access-control-max-age", "600"); }
  return r;
}

export async function POST(req: Request) {
  return cors(req, await postInterno(req));
}
async function postInterno(req: Request) {
  if (!bearerOk(req, process.env.INGEST_TOKEN)) return NextResponse.json({ erro: "token inválido" }, { status: 401 });
  const b = await req.json().catch(() => null);
  if (!b || typeof b !== "object") return NextResponse.json({ erro: "json inválido" }, { status: 400 });
  const d = db();
  let error;
  if (b.tipo === "relatorio" && b.id && b.dados) {
    ({ error } = await d.from("relatorios").upsert({ id: String(b.id), data: b.dados.data ?? null, dados: b.dados, atualizado: new Date().toISOString() }));
  } else if (b.tipo === "monitor" && b.dia && Array.isArray(b.rows)) {
    ({ error } = await d.from("monitor").upsert({ dia: b.dia, rotulo: b.rotulo ?? b.dia, rows: b.rows }));
  } else if (b.tipo === "lista_minerador" && Array.isArray(b.itens)) {
    // lista de mais vendidos caçada no navegador (todas as categorias): vira fonte de produtos novos do Minerador no servidor
    const itens = b.itens.filter((x: any) => x && typeof x.u === "string" && /mercadolivre\.com\.br/.test(x.u)).slice(0, 20000)
      .map((x: any) => ({ t: String(x.t || "").slice(0, 160), c: String(x.c || "").slice(0, 200), p: typeof x.p === "number" ? x.p : null, s: typeof x.s === "number" ? x.s : null, a: typeof x.a === "number" ? x.a : null, n: typeof x.n === "number" ? x.n : null, r: typeof x.r === "number" ? x.r : null, u: x.u }));
    ({ error } = await d.from("config").upsert({ chave: "minerador_lista", valor: { quando: new Date().toISOString(), fonte: String(b.fonte || "caçador"), itens } }));
  } else if (b.tipo === "pedido" && b.id && b.status) {
    ({ error } = await d.from("pedidos").update({ status: String(b.status) }).eq("id", b.id));
  } else {
    return NextResponse.json({ erro: "tipo desconhecido" }, { status: 400 });
  }
  if (error) return NextResponse.json({ erro: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}

export async function GET(req: Request) {
  if (!bearerOk(req, process.env.INGEST_TOKEN)) return NextResponse.json({ erro: "token inválido" }, { status: 401 });
  // teste: o servidor (Vercel) consegue ler páginas públicas do ML e de outros marketplaces?
  if (new URL(req.url).searchParams.get("ver") === "fontes") {
    const UA = { "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36", "accept-language": "pt-BR,pt;q=0.9", accept: "text/html,application/json" };
    const alvos: Record<string, string> = {
      maisVendidos: "https://www.mercadolivre.com.br/mais-vendidos/MLB1613",
      anuncio: "https://produto.mercadolivre.com.br/MLB-4002919471",
      busca: "https://lista.mercadolivre.com.br/capa-colchao",
      avaliacoes: "https://www.mercadolivre.com.br/noindex/catalog/reviews/MLB4002919471/search?objectId=MLB4002919471&siteId=MLB&isItem=true&limit=15&order=dateCreated&offset=0",
      tendenciasML: "https://tendencias.mercadolivre.com.br/",
      shopee: "https://shopee.com.br/api/v4/search/search_items?by=sales&keyword=capa%20colchao&limit=5&newest=0&order=desc",
      magalu: "https://www.magazineluiza.com.br/busca/capa%20colchao/",
      amazon: "https://www.amazon.com.br/s?k=capa+colchao",
      tiktokCreative: "https://ads.tiktok.com/business/creativecenter/inspiration/popular/hashtag/pc/pt",
      googleTrends: "https://trends.google.com/trends/api/dailytrends?hl=pt-BR&geo=BR&ns=15",
    };
    const out: Record<string, unknown> = {};
    await Promise.all(Object.entries(alvos).map(async ([k, url]) => {
      const t = Date.now();
      try {
        const ctl = new AbortController(); const to = setTimeout(() => ctl.abort(), 12000);
        const r = await fetch(url, { headers: UA, redirect: "follow", signal: ctl.signal }); clearTimeout(to);
        const h = await r.text();
        out[k] = { status: r.status, bytes: h.length, ms: Date.now() - t, final: r.url.slice(0, 90), polycards: (h.match(/"unique_id"/g) || []).length, ldjson: h.includes("application/ld+json"), reviews: h.includes('"reviews"'), verif: /captcha|verifica|robot|blocked|account-verification/i.test(h.slice(0, 20000)) };
      } catch (e) { out[k] = { erro: (e as Error).message, ms: Date.now() - t }; }
    }));
    return NextResponse.json({ regiao: process.env.VERCEL_REGION || null, out });
  }
  // diagnóstico do Minerador (para o Claude conferir sem login): config, status e últimos analisados
  if (new URL(req.url).searchParams.get("ver") === "minerador") {
    const d = db();
    const [cfg, st, col, rel] = await Promise.all([
      d.from("config").select("valor").eq("chave", "minerador").maybeSingle(),
      d.from("config").select("valor").eq("chave", "minerador_status").maybeSingle(),
      d.from("coletas").select("resultado,quando").eq("origem", "minerador").order("quando", { ascending: false }).limit(200),
      d.from("relatorios").select("id,dados->titulo,dados->nota,atualizado").not("dados->minerador", "is", null).limit(100),
    ]);
    const srv = await d.from("config").select("valor").eq("chave", "minerador_srv").maybeSingle();
    const todos = await d.from("relatorios").select("id,atualizado,url:dados->url,item:dados->anuncio->itemId").order("atualizado").limit(300);
    return NextResponse.json({ srv: srv.data?.valor ?? null, relatorios: todos.data ?? [], cfg: cfg.data?.valor ?? null, status: st.data?.valor ?? null, analisados: col.data ?? [], ouro: rel.data ?? [], erros: [cfg.error, st.error, col.error, rel.error].filter(Boolean).map((e) => e!.message) });
  }
  // última foto do monitor (para a coleta diária do Claude mesclar sem login)
  if (new URL(req.url).searchParams.get("ver") === "monitor") {
    const { data: m, error: e } = await db().from("monitor").select("dia, rotulo, rows").order("dia", { ascending: false }).limit(1).maybeSingle();
    if (e) return NextResponse.json({ erro: e.message }, { status: 500 });
    return NextResponse.json(m ?? {});
  }
  const { data, error } = await db().from("pedidos").select("id, url, status, criado").eq("status", "na fila").order("criado");
  if (error) return NextResponse.json({ erro: error.message }, { status: 500 });
  return NextResponse.json(data);
}
