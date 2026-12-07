import { db } from "@/lib/db";
import { achaRelatorio } from "@/lib/extensao";
import { calcNota } from "@/lib/nota";
import type { idsDe } from "@/lib/produto";

// Campos que a análise automática (extensão/minerador) pode gravar. Textos feitos por pessoa/IA (persona, fornecedores…) são preservados.
export const NUMERICOS = ["titulo", "preco", "vendasDiarias", "anuncios", "vendaDia", "historico", "precos", "top10", "ads", "custoMax", "custoMaxBase", "marketplaces", "riscos", "analiseRapida", "anuncio"];
type R = Record<string, any>;

// Junta a análise nova com o relatório existente (se houver) e calcula a nota. Não grava.
export async function montaRelatorio(ids: ReturnType<typeof idsDe>, url: string, entrada: R, extra?: R) {
  const existente = await achaRelatorio(ids);
  const novo: R = {};
  for (const k of NUMERICOS) if (entrada[k] !== undefined) novo[k] = entrada[k];
  const hoje = new Date().toLocaleDateString("pt-BR", { timeZone: "America/Campo_Grande" });
  const base = (existente?.dados || {}) as R;
  const dados: R = { persona: [], subnichos: [], fornecedores: [], ...base, ...novo, ...(extra || {}), url: base.url || url, data: hoje };
  // subnichos medidos pelo minerador entram só quando ninguém escreveu os seus
  if (extra?.minerador?.subnichos?.length && !(base.subnichos || []).length) dados.subnichos = extra.minerador.subnichos.map((s: R) => ({ ...s, fonte: "minerador" }));
  if (!base.veredito || base.vereditoAutomatico) { dados.veredito = typeof entrada.veredito === "string" ? entrada.veredito.slice(0, 1200) : base.veredito ?? null; dados.vereditoAutomatico = true; }
  const n = calcNota(dados); dados.nota = n.nota; dados.notaConfianca = n.confianca;
  delete dados.notaFatores; delete dados.notaPartes;
  const id = existente?.id || "ml-" + (ids.anuncio || ids.up || ids.produto);
  return { id, hoje, dados, nota: n.nota, confianca: n.confianca };
}
export async function gravaRelatorio(id: string, hoje: string, dados: R) {
  const { error } = await db().from("relatorios").upsert({ id, data: hoje, dados, atualizado: new Date().toISOString() });
  if (error) throw new Error(error.message);
}
