import { NextResponse } from "next/server";
import { statusML } from "@/lib/ml";
export const dynamic = "force-dynamic";

// Status real das conexões. ?testar=1 faz uma chamada autenticada para validar.
export async function GET(req: Request) {
  const testar = new URL(req.url).searchParams.get("testar") === "1";
  try {
    return NextResponse.json({ ml: await statusML(testar), verificadoEm: new Date().toISOString() });
  } catch (e) {
    return NextResponse.json({ ml: { estado: "erro", detalhe: "Não consegui consultar o banco: " + (e as Error).message } });
  }
}
