import { NextRequest, NextResponse } from "next/server";
import { statusML, trocarCodigo } from "@/lib/ml";

export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const volta = (r: string) => { const res = NextResponse.redirect(new URL(`/?ml=${r}#marketplaces`, req.url)); res.cookies.delete("ml_state"); return res; };
  if (url.searchParams.get("error")) return volta("negado");
  if (!code || !state || state !== req.cookies.get("ml_state")?.value) return volta("estado_invalido");
  try {
    await trocarCodigo(code, new URL("/api/ml/callback", req.url).toString());
    const st = await statusML(true); // testa a conexão antes de declarar conectado
    return volta(st.estado === "conectado" ? "conectado" : "erro");
  } catch {
    return volta("erro");
  }
}
