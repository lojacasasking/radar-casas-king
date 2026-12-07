import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { bearerOk } from "@/lib/auth";
import relatorios from "@/seed/relatorios.json";
import monitor from "@/seed/monitor.json";

// Migração única dos dados do artifact (Fase 1). POST com Bearer INGEST_TOKEN.
export async function POST(req: Request) {
  if (!bearerOk(req, process.env.INGEST_TOKEN)) return NextResponse.json({ erro: "token inválido" }, { status: 401 });
  const d = db();
  const agora = Date.now();
  const rel = (relatorios as { id: string; dados: { data?: string } }[]).map((r, i) => ({
    id: r.id, data: r.dados.data ?? null, dados: r.dados, atualizado: new Date(agora + i * 1000).toISOString(),
  }));
  const r1 = await d.from("relatorios").upsert(rel);
  const m = monitor as { data: string; rows: unknown[] };
  const [dd, mm, aa] = m.data.split("/");
  const r2 = await d.from("monitor").upsert({ dia: `${aa}-${mm}-${dd}`, rotulo: m.data, rows: m.rows });
  return NextResponse.json({ relatorios: r1.error?.message ?? rel.length, monitor: r2.error?.message ?? m.rows.length });
}
