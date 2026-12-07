import { db } from "@/lib/db";
import { idsDe, mesmo, type Ids } from "@/lib/produto";

export type Rel = { id: string; dados: Record<string, unknown> };

export async function achaRelatorio(ids: Ids): Promise<Rel | null> {
  const { data, error } = await db().from("relatorios").select("id, dados").order("atualizado", { ascending: false }).limit(500);
  if (error) throw new Error(error.message);
  for (const r of data || []) {
    const urls = [r.dados?.url, ...(Array.isArray(r.dados?.urls) ? r.dados.urls : [])].filter((u) => typeof u === "string");
    if (urls.some((u: string) => mesmo(ids, idsDe(u)))) return r as Rel;
  }
  return null;
}

export async function achaPedido(ids: Ids) {
  const { data, error } = await db().from("pedidos").select("id, url, status, criado").order("criado", { ascending: false }).limit(300);
  if (error) throw new Error(error.message);
  return (data || []).find((p) => mesmo(ids, idsDe(p.url))) || null;
}

export type Obs = { quando: string; preco: number | null; precoOriginal?: number | null; vendidos?: string | number | null; avaliacoes?: number | null; nota?: number | null; fonte: string; metodo: string; confianca: string };

// Histórico de preço: monitor diário (desde 06/12/2026) + observações enviadas pela extensão. Nada é preenchido entre observações.
export async function historico(ids: Ids): Promise<Obs[]> {
  const out: Obs[] = [];
  const d = db();
  const mon = await d.from("monitor").select("dia, rows").order("dia", { ascending: true });
  for (const m of mon.data || []) {
    const row = (m.rows || []).find((r: { u?: string }) => r.u && mesmo(ids, idsDe(r.u)));
    if (row) out.push({ quando: String(m.dia) + "T23:00:00Z", preco: typeof row.p === "number" ? row.p : null, vendidos: row.s ?? null, avaliacoes: row.a ?? null,
      fonte: "Monitor diário do Radar", metodo: "Leitura da página pública do Mercado Livre", confianca: "observado" });
  }
  if (ids.chave) {
    const col = await d.from("coletas").select("origem, resultado, quando").in("origem", ["extensao", "previa"]).eq("resultado->>chave", ids.chave).order("quando", { ascending: true }).limit(2000);
    for (const c of col.data || []) {
      const o = c.resultado?.obs || {};
      out.push({ quando: c.quando, preco: typeof o.preco === "number" ? o.preco : null, precoOriginal: o.precoOriginal ?? null, vendidos: o.vendidos ?? null,
        avaliacoes: o.avaliacoes ?? null, nota: o.nota ?? null, fonte: c.origem === "previa" ? "Leitura da página pelo Radar" : "Extensão RADAR CASAS KING", metodo: c.origem === "previa" ? "Leitura única da página pública, a pedido" : "Leitura da página aberta por você", confianca: "observado" });
    }
  }
  return out.sort((a, b) => a.quando.localeCompare(b.quando));
}
