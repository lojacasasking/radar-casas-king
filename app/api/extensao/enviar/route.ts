import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { idsDe, urlSegura } from "@/lib/produto";
import { achaPedido, achaRelatorio } from "@/lib/extensao";
export const dynamic = "force-dynamic";

const num = (v: unknown, max = 1e7) => (typeof v === "number" && isFinite(v) && v >= 0 && v <= max ? Math.round(v * 100) / 100 : null);
const txt = (v: unknown, n = 200) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, n) || null : null);

// Só os campos públicos do anúncio que o Radar usa; nada de dados pessoais.
function limpaObs(o: Record<string, unknown> | undefined) {
  if (!o || typeof o !== "object") return {};
  return {
    titulo: txt(o.titulo), preco: num(o.preco), precoOriginal: num(o.precoOriginal), moeda: "BRL",
    vendidos: txt(o.vendidos, 40), avaliacoes: num(o.avaliacoes), nota: num(o.nota, 5), vendedor: txt(o.vendedor, 80),
    categoria: Array.isArray(o.categoria) ? o.categoria.slice(0, 8).map((c) => txt(c, 60)).filter(Boolean) : null,
    imagem: typeof o.imagem === "string" && /^https:\/\/[a-z0-9.-]*mlstatic\.com\//i.test(o.imagem) ? o.imagem.slice(0, 400) : null,
    condicao: txt(o.condicao, 30), freteGratis: typeof o.freteGratis === "boolean" ? o.freteGratis : null,
  };
}

/* Envia um anúncio ao Radar com um clique.
   1) valida o link  2) identifica o anúncio  3) registra a observação de preço  4) reaproveita relatório ou pedido existente
   5) só cria pedido novo se não houver nenhum. Resposta: estado pronto | na_fila | recebido. */
export async function POST(req: Request) {
  const b = await req.json().catch(() => null);
  const u = urlSegura(b?.url);
  if (!u) return NextResponse.json({ erro: "Link não aceito. Use um anúncio do Mercado Livre, Shopee ou Magalu." }, { status: 400 });
  const ids = idsDe(u.href);
  if (ids.mp === "ml" && !ids.chave) return NextResponse.json({ erro: "Não achei o código do anúncio (MLB…) neste link. Abra a página do anúncio e tente de novo." }, { status: 400 });
  const d = db();
  const desde = new Date(Date.now() - 60_000).toISOString();
  const rec = await d.from("coletas").select("id", { count: "exact", head: true }).eq("origem", "extensao").gte("quando", desde);
  if ((rec.count || 0) > 60) return NextResponse.json({ erro: "Muitos envios em um minuto. Espere um pouco e tente de novo." }, { status: 429 });

  try {
    const obs = limpaObs(b?.obs);
    let observacao = "não registrada (sem preço lido)";
    if (ids.chave && obs.preco != null) {
      const ult = await d.from("coletas").select("resultado, quando").eq("origem", "extensao").eq("resultado->>chave", ids.chave).order("quando", { ascending: false }).limit(1);
      const u0 = ult.data?.[0];
      const recente = u0 && Date.now() - new Date(u0.quando).getTime() < 30 * 60_000 && u0.resultado?.obs?.preco === obs.preco;
      if (recente) observacao = "já registrada há menos de 30 min";
      else {
        const { error } = await d.from("coletas").insert({ origem: "extensao", resultado: { chave: ids.chave, ids, url: u.href, obs, execucao: crypto.randomUUID(), metodo: "pagina_aberta" } });
        if (error) throw new Error(error.message);
        observacao = "registrada";
      }
    }
    const rel = await achaRelatorio(ids);
    if (rel) return NextResponse.json({ estado: "pronto", mensagem: "Análise disponível — abrir resultado.", relatorio: rel.id, link: "/#p/" + encodeURIComponent(rel.id), analiseRapida: (rel.dados as { analiseRapida?: { quando?: string } })?.analiseRapida?.quando ?? null, analiseVersao: (rel.dados as { analiseRapida?: { versao?: number } })?.analiseRapida?.versao ?? null, ids, observacao });
    const ped = await achaPedido(ids);
    if (ped && ped.status !== "erro") return NextResponse.json({ estado: "na_fila", mensagem: "Análise recebida — processamento em andamento.", pedido: ped.id, desde: ped.criado, link: "/#ranking", ids, observacao });
    const ins = await d.from("pedidos").insert({ url: u.href, status: "na fila" }).select("id, criado").single();
    if (ins.error) throw new Error(ins.error.message);
    return NextResponse.json({ estado: "recebido", mensagem: "Análise recebida — processamento em andamento.", pedido: ins.data.id, desde: ins.data.criado, link: "/#ranking", ids, observacao });
  } catch (e) {
    return NextResponse.json({ erro: "O banco do Radar não respondeu: " + (e as Error).message }, { status: 502 });
  }
}
