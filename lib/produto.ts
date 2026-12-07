// Identificação de anúncios por URL (mesma regra na extensão: extensao/lib/adapters.js).
export type Ids = { mp: string; anuncio?: string; up?: string; produto?: string; chave: string | null };

const HOSTS: [RegExp, string][] = [
  [/(^|\.)mercadolivre\.com\.br$/i, "ml"],
  [/(^|\.)shopee\.com\.br$/i, "shopee"],
  [/(^|\.)magazineluiza\.com\.br$/i, "magalu"],
];

export function urlSegura(u: unknown): URL | null {
  if (typeof u !== "string" || u.length > 800) return null;
  try {
    const x = new URL(u);
    if (x.protocol !== "https:" || x.username || x.password || x.port) return null;
    return HOSTS.some(([re]) => re.test(x.hostname)) ? x : null;
  } catch { return null; }
}

export function idsDe(u: string): Ids {
  let x: URL;
  try { x = new URL(u); } catch { return { mp: "?", chave: null }; }
  const mp = (HOSTS.find(([re]) => re.test(x.hostname)) || [null, "?"])[1];
  if (mp !== "ml") return { mp, chave: null };
  const s = decodeURIComponent(x.pathname + " " + x.search + " " + x.hash);
  const r: Ids = { mp, chave: null };
  const p = s.match(/\/p\/(MLB\d{5,})/i); if (p) r.produto = p[1].toUpperCase();
  const upm = s.match(/MLBU-?(\d{5,})/i); if (upm) r.up = "MLBU" + upm[1];
  const wid = s.match(/(?:item_id[:=]|wid=)MLB-?(\d{5,})/i);
  const an = wid || x.pathname.replace(/\/p\/MLB\d+/i, "").match(/MLB-?(\d{5,})/i);
  if (an) r.anuncio = "MLB" + an[1];
  r.chave = r.anuncio ? "ml:" + r.anuncio : r.up ? "ml:" + r.up : r.produto ? "ml:p" + r.produto : null;
  return r;
}

// dois links falam do mesmo anúncio/produto?
export function mesmo(a: Ids, b: Ids): boolean {
  if (a.mp !== b.mp || a.mp === "?") return false;
  return (!!a.anuncio && a.anuncio === b.anuncio) || (!!a.up && a.up === b.up) || (!!a.produto && a.produto === b.produto);
}
