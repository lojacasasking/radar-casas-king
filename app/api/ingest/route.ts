import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { bearerOk } from "@/lib/auth";

// Porta de entrada dos coletores (Claude no navegador hoje; cron/API do ML depois).
// Authorization: Bearer <INGEST_TOKEN>
// { tipo: "relatorio", id, dados }  |  { tipo: "monitor", dia: "2026-12-06", rotulo, rows }
// { tipo: "pedido", id, status }    |  GET -> pedidos "na fila"
export async function POST(req: Request) {
  if (!bearerOk(req, process.env.INGEST_TOKEN)) return NextResponse.json({ erro: "token inválido" }, { status: 401 });
  const b = await req.json().catch(() => null);
  if (!b || typeof b !== "object") return NextResponse.json({ erro: "json inválido" }, { status: 400 });
  const d = db();
  let error;
  if (b.tipo === "relatorio" && b.id && b.dados) {
    ({ error } = await d.from("relatorios").upsert({ id: String(b.id), data: b.dados.data ?? null, dados: b.dados, atualizado: new Date().toISOString() }));
  } else if (b.tipo === "monitor" && b.dia && Array.isArray(b.rows)) {
    ({ error } = await d.from("monitor").upsert({ dia: b.dia, rotulo: b.rotulo ?? b.dia, rows: b.rows }));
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
  // diagnóstico do Minerador (para o Claude conferir sem login): config, status e últimos analisados
  if (new URL(req.url).searchParams.get("ver") === "minerador") {
    const d = db();
    const [cfg, st, col, rel] = await Promise.all([
      d.from("config").select("valor").eq("chave", "minerador").maybeSingle(),
      d.from("config").select("valor").eq("chave", "minerador_status").maybeSingle(),
      d.from("coletas").select("resultado,quando").eq("origem", "minerador").order("quando", { ascending: false }).limit(200),
      d.from("relatorios").select("id,dados->titulo,dados->nota,atualizado").not("dados->minerador", "is", null).limit(100),
    ]);
    return NextResponse.json({ cfg: cfg.data?.valor ?? null, status: st.data?.valor ?? null, analisados: col.data ?? [], ouro: rel.data ?? [], erros: [cfg.error, st.error, col.error, rel.error].filter(Boolean).map((e) => e!.message) });
  }
  const { data, error } = await db().from("pedidos").select("id, url, status, criado").eq("status", "na fila").order("criado");
  if (error) return NextResponse.json({ erro: error.message }, { status: 500 });
  return NextResponse.json(data);
}
