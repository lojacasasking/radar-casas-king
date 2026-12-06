import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { bearerOk } from "@/lib/auth";
import { getML, tokenML } from "@/lib/ml";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Roda 1x por dia (plano grátis do Vercel). Também mantém o Supabase grátis acordado.
export async function GET(req: Request) {
  if (!bearerOk(req, process.env.CRON_SECRET)) return NextResponse.json({ erro: "não autorizado" }, { status: 401 });
  const log: Record<string, unknown> = { quando: new Date().toISOString() };
  try {
    const token = await tokenML();
    if (!token) {
      log.ml = "API do ML ainda não conectada; coleta continua pelo navegador";
    } else {
      // Buscas em alta no Brasil (semanal) — primeiro dado que só a API dá.
      const trends = await getML("/trends/MLB", token);
      await db().from("tendencias").upsert({ dia: log.quando!.toString().slice(0, 10), categoria: "MLB", termos: trends });
      log.ml = `tendências: ${Array.isArray(trends) ? trends.length : 0} termos`;
    }
  } catch (e) {
    log.erro = (e as Error).message;
  }
  await db().from("coletas").insert({ origem: "cron-diario", resultado: log });
  return NextResponse.json(log);
}
