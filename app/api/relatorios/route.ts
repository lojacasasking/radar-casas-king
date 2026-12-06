import { NextResponse } from "next/server";
import { db } from "@/lib/db";
export const dynamic = "force-dynamic";

export async function GET() {
  const { data, error } = await db().from("relatorios").select("id, dados").order("atualizado", { ascending: false });
  if (error) return NextResponse.json({ erro: error.message }, { status: 500 });
  return NextResponse.json(data.map((r) => ({ id: r.id, ...r.dados })));
}
