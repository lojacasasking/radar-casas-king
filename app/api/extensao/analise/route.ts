import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { idsDe, urlSegura } from "@/lib/produto";
import { achaRelatorio } from "@/lib/extensao";
import { calcNota } from "@/lib/nota";
export const dynamic = "force-dynamic";

// Campos que a análise rápida (coletada pela extensão) pode gravar. Textos feitos por pessoa/IA (persona, fornecedores, subnichos…) são preservados.
const NUMERICOS = ["titulo", "preco", "vendasDiarias", "anuncios", "vendaDia", "historico", "precos", "top10", "ads", "custoMax", "custoMaxBase", "marketplaces", "riscos", "analiseRapida", "anuncio"];

export async function POST(req: Request) {
  const raw = await req.text();
  if (raw.length > 400_000) return NextResponse.json({ erro: "análise grande demais" }, { status: 413 });
  let b: any; try { b = JSON.parse(raw); } catch { return NextResponse.json({ erro: "json inválido" }, { status: 400 }); }
  const u = urlSegura(b?.url);
  if (!u || !b?.dados || typeof b.dados !== "object") return NextResponse.json({ erro: "dados inválidos" }, { status: 400 });
  const ids = idsDe(u.href);
  if (ids.mp !== "ml" || !ids.chave) return NextResponse.json({ erro: "link sem código do anúncio" }, { status: 400 });
  try {
    const d = db();
    const existente = await achaRelatorio(ids);
    const novo: Record<string, unknown> = {};
    for (const k of NUMERICOS) if (b.dados[k] !== undefined) novo[k] = b.dados[k];
    const hoje = new Date().toLocaleDateString("pt-BR", { timeZone: "America/Campo_Grande" });
    const base = (existente?.dados || {}) as Record<string, any>;
    const dados: Record<string, any> = { persona: [], subnichos: [], fornecedores: [], ...base, ...novo, url: base.url || u.href, data: hoje };
    // parecer automático só quando não há um escrito por pessoa/IA
    if (!base.veredito || base.vereditoAutomatico) { dados.veredito = typeof b.dados.veredito === "string" ? b.dados.veredito.slice(0, 1200) : base.veredito ?? null; dados.vereditoAutomatico = true; }
    const n = calcNota(dados); dados.nota = n.nota; dados.notaConfianca = n.confianca;
    delete dados.notaFatores; delete dados.notaPartes; // a nota passa a vir dos dados medidos
    const id = existente?.id || "ml-" + (ids.anuncio || ids.up || ids.produto);
    const { error } = await d.from("relatorios").upsert({ id, data: hoje, dados, atualizado: new Date().toISOString() });
    if (error) throw new Error(error.message);
    if (b.pedido) await d.from("pedidos").update({ status: "pronto" }).eq("id", Number(b.pedido));
    return NextResponse.json({ ok: true, relatorio: id, link: "/#p/" + encodeURIComponent(id), nota: n.nota, confianca: n.confianca });
  } catch (e) {
    return NextResponse.json({ erro: "O banco do Radar não respondeu: " + (e as Error).message }, { status: 502 });
  }
}
