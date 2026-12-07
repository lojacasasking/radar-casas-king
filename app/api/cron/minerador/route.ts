import { NextResponse } from "next/server";
import { bearerOk } from "@/lib/auth";
import { rodarCiclo, chaveAgendador } from "@/lib/ciclo";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Chamado pelo agendador do Supabase (pg_cron + pg_net) a cada 10 minutos. Não depende de navegador aberto.
async function h(req: Request) {
  const chave = await chaveAgendador(false).catch(() => null);
  if (!bearerOk(req, process.env.INGEST_TOKEN) && !bearerOk(req, process.env.CRON_SECRET) && !bearerOk(req, chave || undefined)) return NextResponse.json({ erro: "não autorizado" }, { status: 401 });
  const manual = new URL(req.url).searchParams.get("manual") === "1"; // teste com token: roda um ciclo mesmo desligado
  try { return NextResponse.json(await rodarCiclo(manual ? "manual" : "agendador")); }
  catch (e) { return NextResponse.json({ erro: (e as Error).message }, { status: 500 }); }
}
export const GET = h;
export const POST = h;
