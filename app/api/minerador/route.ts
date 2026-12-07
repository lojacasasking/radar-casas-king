import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { idsDe, urlSegura } from "@/lib/produto";
import { montaRelatorio, gravaRelatorio } from "@/lib/salvar";
import { rodarCiclo, estadoServidor, testarFontesAgora, INTERVALO_MIN, chaveAgendador } from "@/lib/ciclo";
import { tokenML } from "@/lib/ml";
export const maxDuration = 60;
export const dynamic = "force-dynamic";

// Minerador: configuração (ligar/desligar, filtros) e status em config; produtos analisados em coletas (origem "minerador");
// os aprovados (nota ≥ mínimo) viram relatório completo com dados.minerador.
type R = Record<string, any>;
const PADRAO: R = { ligado: false, pausado: false, chrome: false, marketplaces: ["ml"], maxPorCiclo: 6, notaMin: 76, confMin: 60, precoMin: 30, precoMax: 350, vendasMin: 500, notaCompradorMin: 4.0, profundidade: 4,
  categorias: ["MLB1574", "MLB263532", "MLB1071", "MLB5672", "MLB1276", "MLB1384", "MLB1500", "MLB1499"], excluir: null, pausaProduto: 3, subnichos: 6 };
const CAMPOS_CFG = Object.keys(PADRAO);

async function lerConfig(chave: string) {
  const { data, error } = await db().from("config").select("valor").eq("chave", chave).maybeSingle();
  if (error) throw new Error(error.message);
  return (data?.valor ?? null) as R | null;
}
async function cfgAtual() { const c = (await lerConfig("minerador")) || {}; const o: R = { ...PADRAO, ...c }; if (o.excluir == null) delete o.excluir; return o; }

export async function GET(req: Request) {
  const parte = new URL(req.url).searchParams.get("parte");
  try {
    const cfg = await cfgAtual();
    if (parte === "cfg") return NextResponse.json({ cfg });
    const status = await lerConfig("minerador_status");
    const { data: rel, error } = await db().from("relatorios").select("id,data,dados,atualizado").not("dados->minerador", "is", null).order("atualizado", { ascending: false }).limit(300);
    if (error) throw new Error(error.message);
    const achados = (rel || []).map((r: R) => {
      const d = r.dados || {};
      return { id: r.id, atualizado: r.atualizado, titulo: d.titulo, url: d.url, preco: d.preco, nota: d.nota, confianca: d.notaConfianca, anuncios: d.anuncios, custoMax: d.custoMax,
        vendaDia: d.vendaDia, riscos: d.riscos, aprovado: d.minerador?.aprovado, minerador: d.minerador };
    }).sort((a: R, b: R) => (b.nota || 0) - (a.nota || 0));
    const { data: col } = await db().from("coletas").select("resultado,quando").eq("origem", "minerador").order("quando", { ascending: false }).limit(150);
    const srv = await estadoServidor();
    let api = false; try { api = !!(await tokenML()); } catch { api = false; }
    const { data: ciclos } = await db().from("coletas").select("resultado,quando").eq("origem", "minerador-ciclo").order("quando", { ascending: false }).limit(10);
    const { data: reav } = await db().from("coletas").select("resultado,quando").eq("origem", "minerador-servidor").order("quando", { ascending: false }).limit(50);
    return NextResponse.json({ cfg, status, achados, analisados: (col || []).map((c: R) => ({ ...c.resultado, quando: c.quando })),
      servidor: { ...srv, intervaloMin: INTERVALO_MIN, apiML: api, ciclos: ciclos || [], reavaliados: (reav || []).map((c: R) => ({ ...c.resultado, quando: c.quando })) } });
  } catch (e) { return NextResponse.json({ erro: (e as Error).message }, { status: 502 }); }
}

export async function POST(req: Request) {
  const raw = await req.text();
  if (raw.length > 500_000) return NextResponse.json({ erro: "grande demais" }, { status: 413 });
  let b: any; try { b = JSON.parse(raw); } catch { return NextResponse.json({ erro: "json inválido" }, { status: 400 }); }
  try {
    if (b?.tipo === "cfg" && b.valor && typeof b.valor === "object") {
      const atual = await cfgAtual(); const novo: R = { ...atual };
      for (const k of CAMPOS_CFG) if (b.valor[k] !== undefined) novo[k] = b.valor[k];
      novo.pausado = !!novo.pausado; novo.ligado = !!novo.ligado; novo.chrome = !!novo.chrome;
      novo.marketplaces = Array.isArray(novo.marketplaces) ? novo.marketplaces.filter((x: unknown) => typeof x === "string").slice(0, 20) : ["ml"];
      novo.maxPorCiclo = Math.max(1, Math.min(20, Number(novo.maxPorCiclo) || 6));
      novo.notaMin = Math.max(50, Math.min(100, Number(novo.notaMin) || 76));
      if (!Array.isArray(novo.categorias)) novo.categorias = PADRAO.categorias;
      novo.categorias = novo.categorias.filter((c: unknown) => typeof c === "string" && /^MLB\d{3,9}$/.test(c)).slice(0, 40);
      if (novo.ligado) await chaveAgendador(true); // prepara a chave do agendador ao ligar
      const { error } = await db().from("config").upsert({ chave: "minerador", valor: novo });
      if (error) throw new Error(error.message);
      return NextResponse.json({ ok: true, cfg: novo });
    }
    if (b?.tipo === "agora") return NextResponse.json(await rodarCiclo("manual"));
    if (b?.tipo === "testar") return NextResponse.json({ ok: true, fontes: await testarFontesAgora() });
    if (b?.tipo === "status" && b.valor && typeof b.valor === "object") {
      const { error } = await db().from("config").upsert({ chave: "minerador_status", valor: { ...b.valor, recebido: new Date().toISOString() } });
      if (error) throw new Error(error.message);
      return NextResponse.json({ ok: true });
    }
    if (b?.tipo === "resultado") {
      const u = urlSegura(b.url);
      if (!u || !b.dados || typeof b.dados !== "object") return NextResponse.json({ erro: "dados inválidos" }, { status: 400 });
      const ids = idsDe(u.href);
      if (ids.mp !== "ml" || !ids.chave) return NextResponse.json({ erro: "link sem código do anúncio" }, { status: 400 });
      const cfg = await cfgAtual();
      const ex = b.extra || {};
      const min = ex.minerador && typeof ex.minerador === "object" ? ex.minerador : null;
      const m = await montaRelatorio(ids, u.href, b.dados, min ? { minerador: min } : undefined);
      const aprovado = !!(ex.final && min && m.nota >= cfg.notaMin && m.confianca >= (cfg.confMin ?? 60));
      if (ex.final) await db().from("coletas").insert({ origem: "minerador", resultado: {
        chave: ids.chave, url: u.href, titulo: b.dados.titulo, preco: b.dados.preco, nota: m.nota, confianca: m.confianca, anuncios: b.dados.anuncios ?? null,
        categoria: String(ex.categoria || "").slice(0, 200), aprovado, relatorio: aprovado ? m.id : null } });
      else await db().from("coletas").insert({ origem: "minerador", resultado: {
        chave: ids.chave, url: u.href, titulo: b.dados.titulo, preco: b.dados.preco, nota: m.nota, confianca: m.confianca, anuncios: b.dados.anuncios ?? null,
        categoria: String(ex.categoria || "").slice(0, 200), aprovado: false, previa: true } });
      if (aprovado) { m.dados.minerador = { ...min, aprovado: true, notaMin: cfg.notaMin }; await gravaRelatorio(m.id, m.hoje, m.dados); }
      return NextResponse.json({ ok: true, nota: m.nota, confianca: m.confianca, aprovado, relatorio: aprovado ? m.id : null });
    }
    return NextResponse.json({ erro: "tipo inválido" }, { status: 400 });
  } catch (e) { return NextResponse.json({ erro: "O banco do Radar não respondeu: " + (e as Error).message }, { status: 502 }); }
}
