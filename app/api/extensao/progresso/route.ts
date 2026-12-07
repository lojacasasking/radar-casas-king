import { NextResponse } from "next/server";
import { db } from "@/lib/db";
export const dynamic = "force-dynamic";
// A extensão informa a etapa da análise: "analisando: concorrentes (2/4)" | "erro: motivo".
export async function POST(req: Request) {
  const b = await req.json().catch(() => null);
  const id = Number(b?.pedido), st = typeof b?.status === "string" ? b.status.slice(0, 120) : "";
  if (!id || !/^(analisando|erro|na fila)/.test(st)) return NextResponse.json({ erro: "dados inválidos" }, { status: 400 });
  if (b?.reivindicar) { // só um coletor pega cada pedido
    const { data, error } = await db().from("pedidos").update({ status: st }).eq("id", id).eq("status", "na fila").select("id");
    if (error) return NextResponse.json({ erro: error.message }, { status: 500 });
    return data && data.length ? NextResponse.json({ ok: true }) : NextResponse.json({ erro: "pedido já está com outro coletor" }, { status: 409 });
  }
  const { error } = await db().from("pedidos").update({ status: st }).eq("id", id);
  if (error) return NextResponse.json({ erro: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
