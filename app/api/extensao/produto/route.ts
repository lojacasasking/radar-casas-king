import { NextResponse } from "next/server";
import { idsDe, urlSegura } from "@/lib/produto";
import { achaPedido, achaRelatorio, historico } from "@/lib/extensao";
export const dynamic = "force-dynamic";

// O que o Radar já sabe sobre um anúncio: relatório, pedido na fila e histórico de preços observado.
export async function GET(req: Request) {
  const u = urlSegura(new URL(req.url).searchParams.get("url"));
  if (!u) return NextResponse.json({ erro: "Link não aceito." }, { status: 400 });
  const ids = idsDe(u.href);
  try {
    const [rel, ped, obs] = await Promise.all([achaRelatorio(ids), achaPedido(ids), historico(ids)]);
    const r = rel?.dados as Record<string, unknown> | undefined;
    return NextResponse.json({
      ids,
      relatorio: rel ? { id: rel.id, titulo: r?.titulo ?? null, data: r?.data ?? null, nota: r?.nota ?? null, notaConfianca: r?.notaConfianca ?? null, analiseRapida: r?.analiseRapida ?? null, vendasDiarias: r?.vendasDiarias ?? null, preco: r?.preco ?? null, top10: r?.top10 ?? null, ads: r?.ads ?? null, anuncios: r?.anuncios ?? null, notaFatores: r?.notaFatores ?? null, notaPartes: r?.notaPartes ?? null,
        veredito: r?.veredito ?? null, custoMax: r?.custoMax ?? null, vendaDia: r?.vendaDia ?? null, riscos: r?.riscos ?? null, historico: r?.historico ?? null,
        precos: r?.precos ?? null, marketplaces: r?.marketplaces ?? null, fornecedores: r?.fornecedores ?? null, link: "/#p/" + encodeURIComponent(rel.id) } : null,
      pedido: ped ? { id: ped.id, status: ped.status, criado: ped.criado } : null,
      observacoes: obs,
      historicoDesde: obs[0]?.quando ?? null,
    });
  } catch (e) {
    return NextResponse.json({ erro: "O banco do Radar não respondeu: " + (e as Error).message }, { status: 502 });
  }
}
