import { db } from "@/lib/db";
import { idsDe, mesmo, type Ids } from "@/lib/produto";

export type Previa = { titulo: string | null; preco: number | null; precoOriginal: number | null; vendidos: string | null; avaliacoes: number | null; nota: number | null; vendedor: string | null; imagem: string | null };

const n = (s: string | undefined | null) => { if (!s) return null; const m = s.replace(/\s/g, "").match(/(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?/); return m ? parseFloat(m[1].replace(/\./g, "") + "." + (m[2] || "0")) : null; };
const txt = (h: string, cls: string) => { const m = h.match(new RegExp(`class="[^"]*\\b${cls}\\b[^"]*"[^>]*>([^<]{1,200})<`)); return m ? m[1].replace(/&amp;/g, "&").replace(/\s+/g, " ").trim() : null; };

// Lê UMA vez a página pública do anúncio (pedido feito pelo usuário). Se o ML bloquear, devolve null; nada é inventado.
export async function lerPagina(url: string): Promise<Previa | null> {
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 7000);
  try {
    const r = await fetch(url, { signal: ctl.signal, redirect: "follow", headers: { "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36", "accept-language": "pt-BR,pt;q=0.9" } });
    if (!r.ok) return null;
    const h = (await r.text()).slice(0, 3_000_000);
    let ld: { name?: string; image?: string; offers?: { price?: number } | { price?: number }[] } | null = null;
    for (const m of h.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/g)) {
      try { const j = JSON.parse(m[1]); if (j && j.offers && j.name) { ld = j; break; } } catch { /* ignora */ }
    }
    if (!ld) return null; // página de verificação/bloqueio
    const off = Array.isArray(ld.offers) ? ld.offers[0] : ld.offers;
    const sub = txt(h, "ui-pdp-subtitle") || "";
    const vend = sub.match(/\+?\s*[\d.,]+\s*(mil)?\s*vendid[oa]s?/i);
    const av = txt(h, "ui-pdp-review__amount");
    const nota = (txt(h, "ui-pdp-review__rating") || "").match(/(\d)[.,](\d)/);
    const img = typeof ld.image === "string" && /^https:\/\/[a-z0-9.-]*mlstatic\.com\//i.test(ld.image) ? ld.image : null;
    return { titulo: ld.name || null, preco: typeof off?.price === "number" ? off.price : null, precoOriginal: n(txt(h, "ui-pdp-price__original-value")),
      vendidos: vend ? vend[0].replace(/\s+/g, " ").trim() : null, avaliacoes: av ? n(av.replace(/[()]/g, "")) : null, nota: nota ? parseFloat(nota[1] + "." + nota[2]) : null,
      vendedor: txt(h, "ui-pdp-seller__link-trigger"), imagem: img };
  } catch { return null; } finally { clearTimeout(t); }
}

// Prévia: leitura recente (extensão ou prévia anterior, até 7 dias) → monitor diário → leitura da página agora.
export async function previa(ids: Ids, url: string) {
  const d = db();
  if (ids.chave) {
    const c = await d.from("coletas").select("origem, resultado, quando").in("origem", ["extensao", "previa"]).eq("resultado->>chave", ids.chave).order("quando", { ascending: false }).limit(1);
    const u = c.data?.[0];
    if (u && Date.now() - new Date(u.quando).getTime() < 7 * 86400e3 && u.resultado?.obs?.preco != null)
      return { fonte: u.origem === "extensao" ? "Extensão (página aberta por você)" : "Leitura da página pelo Radar", quando: u.quando, obs: u.resultado.obs as Previa };
  }
  const mon = await d.from("monitor").select("dia, rows").order("dia", { ascending: false }).limit(1);
  const row = (mon.data?.[0]?.rows || []).find((r: { u?: string }) => r.u && mesmo(ids, idsDe(r.u)));
  if (row) return { fonte: "Monitor diário do Radar", quando: String(mon.data![0].dia) + "T23:00:00Z", obs: { titulo: row.t ?? null, preco: row.p ?? null, precoOriginal: null, vendidos: row.s != null ? "+" + Number(row.s).toLocaleString("pt-BR") : null, avaliacoes: row.a ?? null, nota: null, vendedor: null, imagem: null } as Previa };
  const lida = await lerPagina(url);
  if (!lida) return null;
  if (ids.chave) await d.from("coletas").insert({ origem: "previa", resultado: { chave: ids.chave, ids, url, obs: lida, execucao: crypto.randomUUID(), metodo: "leitura_servidor" } });
  return { fonte: "Leitura da página pelo Radar", quando: new Date().toISOString(), obs: lida };
}
