import { NextResponse } from "next/server";
import { db } from "@/lib/db";
export const dynamic = "force-dynamic";

// Última foto do monitor diário: { data, rows }
export async function GET() {
  const { data, error } = await db().from("monitor").select("dia, rotulo, rows").order("dia", { ascending: false }).limit(1).maybeSingle();
  if (error) return NextResponse.json({ erro: error.message }, { status: 500 });
  return NextResponse.json(data ? { data: data.rotulo, rows: data.rows } : { data: "", rows: [] });
}
