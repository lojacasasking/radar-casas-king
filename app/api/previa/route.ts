import { NextResponse } from "next/server";
import { idsDe, urlSegura } from "@/lib/produto";
import { previa } from "@/lib/previa";
export const dynamic = "force-dynamic";

// Prévia em segundos de um link pedido (dados públicos do anúncio). A análise completa continua na fila.
export async function GET(req: Request) {
  const u = urlSegura(new URL(req.url).searchParams.get("url"));
  if (!u) return NextResponse.json({ erro: "Link não aceito." }, { status: 400 });
  const ids = idsDe(u.href);
  if (ids.mp !== "ml") return NextResponse.json({ previa: null, motivo: "Prévia na hora só para Mercado Livre por enquanto." });
  try {
    const p = await previa(ids, u.href);
    return NextResponse.json(p ? { previa: p } : { previa: null, motivo: "O Mercado Livre não deixou ler a página agora. Com a extensão do Chrome a prévia sai na hora." });
  } catch (e) {
    return NextResponse.json({ erro: "O banco do Radar não respondeu: " + (e as Error).message }, { status: 502 });
  }
}
