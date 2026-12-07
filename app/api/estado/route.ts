import { NextResponse } from "next/server";
import { db } from "@/lib/db";
export const dynamic = "force-dynamic";

// Estado do usuário guardado na tabela config (sem migração): decisões de compra e catálogos de fornecedores.
const CHAVES = new Set(["decisoes", "catalogos", "marketplaces_extra"]);

export async function GET(req: Request) {
  const chave = new URL(req.url).searchParams.get("chave") || "";
  if (!CHAVES.has(chave)) return NextResponse.json({ erro: "chave inválida" }, { status: 400 });
  const { data, error } = await db().from("config").select("valor").eq("chave", chave).maybeSingle();
  if (error) return NextResponse.json({ erro: error.message }, { status: 500 });
  return NextResponse.json(data?.valor ?? {});
}

export async function POST(req: Request) {
  const b = await req.json().catch(() => null);
  if (!b || !CHAVES.has(b.chave) || typeof b.valor !== "object") return NextResponse.json({ erro: "dados inválidos" }, { status: 400 });
  if (JSON.stringify(b.valor).length > 2_000_000) return NextResponse.json({ erro: "grande demais" }, { status: 413 });
  const { error } = await db().from("config").upsert({ chave: b.chave, valor: b.valor });
  if (error) return NextResponse.json({ erro: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
