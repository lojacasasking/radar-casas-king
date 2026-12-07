// Mesma conta de public/radar/index.html > calcNota (pesos padrão). O site recalcula com os pesos do usuário.
type R = Record<string, any>;
const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
const lerp = (x: number, x0: number, x1: number) => clamp((x - x0) / (x1 - x0), 0, 1);
const toNum = (v: unknown): number | null => { if (v == null) return null; if (typeof v === "number") return v; const s = String(v).replace(/\./g, "").replace(",", ".").match(/[\d.]+/); return s ? +s[0] : null; };
export const PESOS: Record<string, number> = { margem: 25, demanda: 20, concorrencia: 15, logistica: 15, fornecedores: 10, risco: 10, diferenciacao: 5 };
export function vendasMes(r: R): number | null {
  const ms = (r.historico?.meses || []).filter((x: R) => !x.parcial);
  if (ms.length) return ms[ms.length - 1].v / (r.historico.periodo === "ano" ? 12 : 1);
  const vd = /^\s*~?\s*\d/.test(String(r.vendaDia ?? "")) ? toNum(r.vendaDia) : null;
  return vd ? vd * 30 : null;
}
export function calcNota(r: R) {
  const f: Record<string, number | null> = {};
  const vm = vendasMes(r); const fd = vm == null ? null : lerp(Math.log10(Math.max(vm, 1)), Math.log10(30), Math.log10(3000));
  const ms = (r.historico?.meses || []).filter((x: R) => !x.parcial).map((x: R) => x.v); let fg: number | null = null;
  if (ms.length >= 4) { const k = Math.min(3, Math.floor(ms.length / 2)); const a = ms.slice(-k).reduce((s: number, x: number) => s + x, 0) / k, b = ms.slice(-2 * k, -k).reduce((s: number, x: number) => s + x, 0) / k; fg = lerp(b ? a / b : 1, 0.7, 1.5); }
  f.demanda = fd == null ? null : fg == null ? fd : 0.75 * fd + 0.25 * fg;
  const pc = toNum(r.precoFornecedor);
  f.margem = pc != null && r.custoMax ? lerp(r.custoMax - pc, -2, 6) : r.custoMax && r.preco ? lerp(r.custoMax / r.preco, 0.15, 0.38) : null;
  const an = toNum(r.anuncios), pp = r.ads?.pctPatrocinado;
  f.concorrencia = an == null ? null : (1 - lerp(Math.log10(Math.max(an, 1)), Math.log10(150), Math.log10(5000))) * (pp > 30 ? 0.8 : 1);
  const lg = r.logistica || r.operacao; f.logistica = lg && lg.pontos != null ? clamp(lg.pontos / (r.logistica ? 15 : 10), 0, 1) : null;
  const fo = r.fornecedores || []; const conf = fo.filter((x: R) => x.fonte === "c").length;
  f.fornecedores = pc != null ? 1 : conf ? 0.6 : fo.length ? 0.3 : null;
  f.risco = Array.isArray(r.riscos) ? clamp(1 - 0.2 * r.riscos.length, 0.2, 1) : null;
  const sn = (r.subnichos || []).map((x: R) => +x.indice).filter((x: number) => !isNaN(x)); f.diferenciacao = sn.length ? Math.max(...sn) / 100 : null;
  let soma = 0, peso = 0, total = 0;
  for (const k in PESOS) { total += PESOS[k]; const v = f[k]; if (v != null) { soma += PESOS[k] * v; peso += PESOS[k]; } }
  return { nota: peso ? Math.round((100 * soma) / peso) : 0, confianca: total ? Math.round((100 * peso) / total) : 0 };
}
