import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { idsDe, urlSegura } from "@/lib/produto";
import { montaRelatorio, gravaRelatorio } from "@/lib/salvar";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const raw = await req.text();
  if (raw.length > 400_000) return NextResponse.json({ erro: "análise grande demais" }, { status: 413 });
  let b: any; try { b = JSON.parse(raw); } catch { return NextResponse.json({ erro: "json inválido" }, { status: 400 }); }
  const u = urlSegura(b?.url);
  if (!u || !b?.dados || typeof b.dados !== "object") return NextResponse.json({ erro: "dados inválidos" }, { status: 400 });
  const ids = idsDe(u.href);
  if (ids.mp !== "ml" || !ids.chave) return NextResponse.json({ erro: "link sem código do anúncio" }, { status: 400 });
  try {
    const m = await montaRelatorio(ids, u.href, b.dados);
    await gravaRelatorio(m.id, m.hoje, m.dados);
    if (b.pedido) await db().from("pedidos").update({ status: "pronto" }).eq("id", Number(b.pedido));
    return NextResponse.json({ ok: true, relatorio: m.id, link: "/#p/" + encodeURIComponent(m.id), nota: m.nota, confianca: m.confianca });
  } catch (e) {
    return NextResponse.json({ erro: "O banco do Radar não respondeu: " + (e as Error).message }, { status: 502 });
  }
}
