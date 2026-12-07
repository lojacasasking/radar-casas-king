import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { idsDe } from "@/lib/produto";
export const dynamic = "force-dynamic";
// Pedidos do Mercado Livre esperando na fila (a extensão aberta no Chrome processa em minutos).
export async function GET() {
  const { data, error } = await db().from("pedidos").select("id, url, status, criado").eq("status", "na fila").order("criado", { ascending: true }).limit(20);
  if (error) return NextResponse.json({ erro: error.message }, { status: 500 });
  return NextResponse.json((data || []).filter((p) => idsDe(p.url).mp === "ml" && idsDe(p.url).chave));
}
