import { NextResponse } from "next/server";
export const dynamic = "force-dynamic";
// Só chega aqui quem tem o cookie de login válido (proxy.ts); serve para a extensão saber se está conectada.
export async function GET() {
  return NextResponse.json({ ok: true, site: "RADAR CASAS KING", versaoApi: 1 });
}
