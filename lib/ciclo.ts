// Ciclo do Minerador no servidor: chamado pelo agendador (Supabase pg_cron, a cada 10 min) ou pelo botão "Minerar agora".
// Cada ciclo trabalha no máximo ~45 s (limite do Vercel grátis), guarda o progresso no banco e solta a trava.
import { db } from "@/lib/db";
import { tokenML, getML } from "@/lib/ml";
import { calcNota } from "@/lib/nota";
import { reavaliar, testarFontes, motorLibs } from "@/lib/motor";
import { idsDe } from "@/lib/produto";

type R = Record<string, any>;
const ORCAMENTO_MS = 45_000;
export const INTERVALO_MIN = 10;
// produtos que exigem registro/autorização (Anvisa, Inmetro, Anatel) ou são perigosos: fora do minerador
const EXCLUIR_REGULADOS = ["cloro", "piscina", "saneante", "inseticida", "veneno", "raticida", "agrotóxico", "herbicida", "álcool 70", "água sanitária", "desinfetante", "detergente", "lava roupas", "sabão", "amaciante", "cosmético", "shampoo", "maquiagem", "protetor solar", "capacete", "cadeirinha", "carregador", "bateria", "fone bluetooth", "lâmpada", "extintor", "gás", "botijão"];

export const CFG_PADRAO: R = { ligado: false, pausado: false, notaMin: 76, confMin: 60, precoMin: 30, precoMax: 350, vendasMin: 500, notaCompradorMin: 4.0, profundidade: 4,
  categorias: ["MLB1574", "MLB263532", "MLB1071", "MLB5672", "MLB1276", "MLB1384", "MLB1500", "MLB1499"], marketplaces: ["ml"], maxPorCiclo: 6, pausaProduto: 3, subnichos: 6 };

async function ler(chave: string) {
  const { data, error } = await db().from("config").select("valor").eq("chave", chave).maybeSingle();
  if (error) throw new Error(error.message);
  return (data?.valor ?? null) as R | null;
}
async function grava(chave: string, valor: R) {
  const { error } = await db().from("config").upsert({ chave, valor });
  if (error) throw new Error(error.message);
}
export async function cfgMinerador() { const c = (await ler("minerador")) || {}; const o: R = { ...CFG_PADRAO, ...c }; if (o.excluir == null) delete o.excluir; return o; }
export async function estadoServidor() { return (await ler("minerador_srv")) || { contadores: {}, erros: {}, log: [] }; }

// Trava atômica: só um ciclo por vez (o UPDATE só pega a linha se a trava anterior já venceu).
async function pegaTrava(id: string, ms: number) {
  const d = db(); const agora = Date.now();
  await d.from("config").upsert({ chave: "minerador_trava", valor: { ate: 1000000000000, id: "inicial" } }, { onConflict: "chave", ignoreDuplicates: true });
  const { data, error } = await d.from("config").update({ valor: { ate: agora + ms, id } }).eq("chave", "minerador_trava").lt("valor->>ate", String(agora)).select("chave");
  if (error) throw new Error(error.message);
  return (data || []).length === 1;
}
async function soltaTrava(id: string) {
  await db().from("config").update({ valor: { ate: 1000000000000, id: "livre" } }).eq("chave", "minerador_trava").eq("valor->>id", id);
}

function anota(st: R, t: string) { st.log = [...(st.log || []), { q: Date.now(), t }].slice(-60); }
const soma = (st: R, k: string, n = 1) => { st.contadores = st.contadores || {}; st.contadores[k] = (st.contadores[k] || 0) + n; };

// Fila: tarefas pequenas e retomáveis. "descobrir" precisa da API oficial do ML; "reavaliar" funciona hoje (avaliações públicas).
async function encheFila(st: R, cfg: R, token: string | null) {
  const fila: R[] = [];
  if (token && cfg.marketplaces.includes("ml")) for (const c of cfg.categorias) fila.push({ t: "descobrir", cat: c, dep: 0 });
  else st.aguardandoAPI = true;
  // reavaliar os produtos já conhecidos mais antigos (máx. 30 por volta)
  const { data } = await db().from("relatorios").select("id, atualizado, anuncio:dados->anuncio, url:dados->url").order("atualizado", { ascending: true }).limit(300);
  const velhos = (data || []).filter((r: R) => (r.anuncio?.itemId || idsDe(String(r.url || "")).anuncio || idsDe(String(r.url || "")).up) && Date.now() - Date.parse(r.atualizado) > 8 * 3600e3).slice(0, 30);
  for (const r of velhos) fila.push({ t: "reavaliar", id: r.id });
  // produtos NOVOS (fora dos analisados): os mais vendidos caçados no Mercado Livre que estão no monitor diário
  const mon = await db().from("monitor").select("dia, rows").order("dia", { ascending: false }).limit(1).maybeSingle();
  const conhecidos = new Set<string>();
  for (const r of (data || []) as R[]) { const i = idsDe(String(r.url || "")); [r.anuncio?.itemId, i.anuncio, i.up].filter(Boolean).forEach((x) => conhecidos.add(x)); }
  st.candVistos = st.candVistos || {};
  const semAc = (x: string) => x.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const excl = String(cfg.excluir ?? motorLibs().MIN.PADRAO.excluir).split(",").concat(EXCLUIR_REGULADOS).map((w) => semAc(w).trim()).filter(Boolean);
  let nCand = 0;
  const lista = await ler("minerador_lista");
  // prioridade: lista ampla do caçador (todas as categorias), depois o monitor; melhor colocação e mais vendas primeiro
  const linhas = [...(((lista?.itens || []) as R[]).slice().sort((a, b) => (a.r || 99) - (b.r || 99) || (b.s || 0) - (a.s || 0))), ...((mon.data?.rows || []) as R[])];
  for (const row of linhas) {
    if (nCand >= 40) break;
    const i = idsDe(String(row.u || "")); const id = i.anuncio || i.up;
    if (!id || conhecidos.has(id) || (st.candVistos[id] && Date.now() - st.candVistos[id] < 7 * 864e5)) continue;
    if (excl.some((w) => w && semAc(String(row.t || "")).includes(w))) continue; // palavras excluídas (registro Anvisa/Inmetro, marcas grandes…)
    if (typeof row.p !== "number" || row.p < cfg.precoMin || row.p > cfg.precoMax || (row.s || 0) < cfg.vendasMin) continue;
    fila.push({ t: "candidato", id, row: { t: row.t, c: row.c, p: row.p, a: row.a, s: row.s, u: row.u } }); nCand++;
  }
  if (!fila.length && Date.now() - (st.ultimaVoltaVazia || 0) < 3600e3) return fila; // nada a fazer: não repete o aviso
  if (!fila.length) st.ultimaVoltaVazia = Date.now();
  st.volta = (st.volta || 0) + 1;
  anota(st, `Volta ${st.volta}: ${nCand} produtos novos (lista do caçador: ${(lista?.itens || []).length} + monitor), ${fila.filter((f) => f.t === "descobrir").length} categorias para descobrir e ${velhos.length} produtos para reavaliar.${token ? "" : " Descoberta de produtos novos aguarda a API oficial do Mercado Livre."}`);
  return fila;
}

async function tarefa(f: R, st: R, cfg: R, token: string | null) {
  if (f.t === "reavaliar") {
    const { data } = await db().from("relatorios").select("id, data, dados").eq("id", f.id).maybeSingle();
    if (!data) return;
    const d = data.dados as R;
    const r = await reavaliar(d);
    if (!r.ok) { soma(st, "aguardando"); anota(st, `Sem dados novos para "${String(d.titulo || f.id).slice(0, 50)}": ${r.motivo}`); st.erros.ml_avaliacoes = { quando: Date.now(), msg: r.motivo }; return; }
    // controle de versão: guarda o histórico anterior antes de trocar pela estimativa nova (até 5 versões)
    const versoes = r.novo?.historico && d.historico ? [{ quando: new Date().toISOString(), historico: d.historico, vendasDiarias: d.vendasDiarias ?? null }, ...((d.versoesHistorico || []) as R[])].slice(0, 5) : d.versoesHistorico;
    const novo: R = { ...d, ...r.novo, versoesHistorico: versoes, dores: r.dores, tendencia: r.tendencia, servidor: { reavaliado: new Date().toISOString(), paginas: r.paginas, aviso: r.aviso, metodo: "Reavaliado pelo Minerador no servidor com as avaliações públicas do anúncio (sem Chrome)." } };
    const n = calcNota(novo); novo.nota = n.nota; novo.notaConfianca = n.confianca;
    const { error } = await db().from("relatorios").update({ dados: novo, atualizado: new Date().toISOString() }).eq("id", f.id);
    if (error) throw new Error(error.message);
    soma(st, "analisados");
    if (d.minerador) soma(st, "ouroReavaliado");
    anota(st, `Reavaliado: ${String(d.titulo || f.id).slice(0, 60)} — nota ${n.nota} (confiança ${n.confianca}%), ${r.paginas} páginas de avaliações.`);
    await db().from("coletas").insert({ origem: "minerador-servidor", resultado: { tipo: "reavaliar", relatorio: f.id, titulo: d.titulo, nota: n.nota, confianca: n.confianca } });
    return;
  }
  if (f.t === "candidato") {
    const { AN } = motorLibs();
    const row = f.row as R;
    st.candVistos = st.candVistos || {}; st.candVistos[f.id] = Date.now();
    const base: R = { titulo: row.t, preco: row.p, url: row.u, categoria: row.c, anuncio: { itemId: f.id, avaliacoes: row.a, vendidosArredondado: row.s } };
    const r = await reavaliar(base);
    if (!r.ok) { soma(st, "aguardando"); anota(st, `Sem dados para "${String(row.t).slice(0, 50)}": ${r.motivo}`); return; }
    const lucro = AN.calculaLucro((motorLibs().MARKETPLACES || []).find((m: R) => m.id === "ml_classico"), { preco: row.p, custo: 0, embalagem: 1, ads: 5, perdas: 2, alvo: 25 });
    const custoMax = lucro ? Math.max(0, Math.round(lucro.pagarMax * 100) / 100) : null;
    const riscos: string[] = [];
    if (row.p < 79) riscos.push("Abaixo de R$ 79 a taxa fixa do ML pesa no preço.");
    if (r.tendencia && r.tendencia.direcao === "queda") riscos.push(`Vendas estimadas em queda (${r.tendencia.variacaoMes}% ao mês).`);
    const dados: R = { ...base, ...r.novo, custoMax, custoMaxBase: "ML Clássico, 25% de margem, 5% anúncios, 2% perdas, R$ 1 embalagem", riscos, dores: r.dores, tendencia: r.tendencia, data: new Date().toLocaleDateString("pt-BR", { timeZone: "America/Campo_Grande" }), persona: [], subnichos: [], fornecedores: [] };
    const n = calcNota(dados); dados.nota = n.nota; dados.notaConfianca = n.confianca;
    soma(st, "encontrados"); soma(st, "analisados");
    // sem concorrência medida a nota fica inflada: candidato só com evidência real de venda forte e estável
    const crit = criterioCandidato(n.nota, cfg, r.tendencia, row.p, custoMax);
    const candidato = crit.ok;
    await db().from("coletas").insert({ origem: "minerador", resultado: { chave: "ml:" + f.id, url: row.u, titulo: row.t, preco: row.p, nota: n.nota, confianca: n.confianca, categoria: row.c, aprovado: false, candidato, motivosFora: crit.motivos, forca: crit.forca, fonte: "servidor (caçador do ML)", faltam: ["concorrência (nº de anúncios)"] } });
    if (candidato) {
      const dor = r.dores?.reclamacoes?.[0];
      dados.minerador = { status: "candidato", forca: crit.forca, regra: 2, quando: new Date().toISOString(), categoria: row.c, termo: null, tendencia: r.tendencia, dores: r.dores, subnichos: [], links: motorLibs().MIN.links(String(row.t).split(" ").slice(0, 4).join(" ")),
        porque: `Vende ~${r.tendencia?.base?.toLocaleString("pt-BR") ?? "?"} por mês (estimado); para 25% de margem dá para pagar até R$ ${custoMax?.toFixed(2).replace(".", ",")} ao fornecedor (preço R$ ${row.p.toFixed(2).replace(".", ",")})${dor ? `; principal reclamação: ${dor.nome.toLowerCase()}` : ""}. Falta medir a concorrência para virar ouro validado.`,
        faltam: ["concorrência (nº de anúncios e patrocinados)", "custo do fornecedor"] };
      const id = "ml-" + f.id;
      const { error } = await db().from("relatorios").upsert({ id, data: dados.data, dados, atualizado: new Date().toISOString() });
      if (error) throw new Error(error.message);
      soma(st, "candidatos");
    }
    anota(st, `${candidato ? "CANDIDATO A OURO" : "Analisado"}: ${String(row.t).slice(0, 60)} — nota ${n.nota} (confiança ${n.confianca}%).`);
    return;
  }
  if (f.t === "descobrir") {
    if (!token) { soma(st, "aguardando"); return; }
    // API oficial: os 20 mais vendidos da categoria. Quando a API estiver conectada, os candidatos entram como "analisar".
    const h = await getML(`/highlights/MLB/category/${f.cat}`, token);
    const ids = ((h?.content || []) as R[]).filter((x) => x.type === "ITEM" || x.type === "USER_PRODUCT" || x.type === "PRODUCT").map((x) => ({ id: x.id, tipo: x.type }));
    soma(st, "categorias"); soma(st, "encontrados", ids.length);
    st.descobertos = [...(st.descobertos || []), ...ids.map((x) => ({ ...x, cat: f.cat, quando: Date.now() }))].slice(-300);
    anota(st, `Categoria ${f.cat} (API oficial): ${ids.length} mais vendidos encontrados.`);
    return;
  }
}

// Regra de candidato a ouro (sem concorrência medida): nota preliminar alta + vendas reais recentes, sem queda.
export function criterioCandidato(nota: number, cfg: R, t: R | null | undefined, preco: number, custoMax: number | null) {
  const motivos: string[] = [];
  if (nota < cfg.notaMin) motivos.push(`nota ${nota} abaixo de ${cfg.notaMin}`);
  if (!t) motivos.push("sem histórico de vendas para medir");
  else {
    if ((t.base || 0) < 150) motivos.push(`vende pouco (~${t.base}/mês estimado)`);
    if (t.direcao === "queda") motivos.push(`vendas em queda (${t.variacaoMes}% ao mês)`);
    if (t.recente30x30 != null && t.recente30x30 < -15) motivos.push(`últimos 30 dias ${t.recente30x30}% x 30 anteriores`);
  }
  if (custoMax != null && custoMax < 8) motivos.push(`só sobra R$ ${custoMax.toFixed(2)} para pagar o fornecedor`);
  const forca = t && t.base ? Math.round(t.base * preco) : 0; // faturamento estimado/mês do anúncio (ordena os candidatos)
  return { ok: !motivos.length, motivos, forca };
}

// Reclassifica uma vez os candidatos marcados com a regra antiga (só mexe em dados.minerador.status; nada é apagado).
async function reclassifica(st: R, cfg: R) {
  if (st.reclassV === 2) return;
  const { data } = await db().from("relatorios").select("id, dados").eq("dados->minerador->>status", "candidato").limit(500);
  let manteve = 0, saiu = 0;
  for (const r of (data || []) as R[]) {
    const d = r.dados as R;
    const c = criterioCandidato(d.nota || 0, cfg, d.tendencia, d.preco || 0, d.custoMax ?? null);
    d.minerador = { ...d.minerador, status: c.ok ? "candidato" : "analisado", forca: c.forca, motivosFora: c.motivos, regra: 2 };
    await db().from("relatorios").update({ dados: d }).eq("id", r.id);
    if (c.ok) manteve++; else saiu++;
  }
  st.reclassV = 2;
  anota(st, `Regra de candidato mais rígida: ${manteve} continuam candidatos, ${saiu} viraram só "analisado" (nada apagado).`);
}

export async function rodarCiclo(origem: "agendador" | "manual") {
  const id = Math.random().toString(36).slice(2);
  const inicio = Date.now();
  const st = await estadoServidor();
  st.erros = st.erros || {};
  if (origem === "agendador") st.agendador = { ultimaChamada: inicio };
  const cfg = await cfgMinerador();
  if (origem === "agendador" && (!cfg.ligado || cfg.pausado)) { await grava("minerador_srv", st); return { ok: true, rodou: false, motivo: cfg.ligado ? "pausado" : "desligado" }; }
  if (!(await pegaTrava(id, ORCAMENTO_MS + 20_000))) { await grava("minerador_srv", st); return { ok: true, rodou: false, motivo: "outro ciclo em andamento" }; }
  let feitas = 0;
  try {
    let token: string | null = null;
    try { token = await tokenML(); st.erros.ml_api = null; } catch (e) { st.erros.ml_api = { quando: Date.now(), msg: (e as Error).message }; }
    const fq = (await ler("minerador_fila")) || { itens: [] };
    await reclassifica(st, cfg);
    let fila: R[] = fq.itens || [];
    if (!fila.length) fila = await encheFila(st, cfg, token);
    while (fila.length && feitas < cfg.maxPorCiclo && Date.now() - inicio < ORCAMENTO_MS - 12_000) {
      const f = fila.shift()!;
      try { await tarefa(f, st, cfg, token); feitas++; }
      catch (e) {
        const msg = (e as Error).message; f.tent = (f.tent || 0) + 1;
        st.erros[f.t === "descobrir" ? "ml_api" : "ml_avaliacoes"] = { quando: Date.now(), msg };
        anota(st, `Erro (${f.t}, tentativa ${f.tent}): ${msg.slice(0, 90)}`);
        if (f.tent < 3) fila.push(f); else soma(st, "descartados");
        if (/verifica|403|429/.test(msg)) break; // fonte pediu calma: para este ciclo
      }
    }
    await grava("minerador_fila", { itens: fila, atualizado: Date.now() });
    st.filaTamanho = fila.length;
    st.ultimoCiclo = { inicio, fim: Date.now(), duracaoSeg: Math.round((Date.now() - inicio) / 1000), tarefas: feitas, origem };
    soma(st, "ciclos");
    if (origem === "agendador" && Date.now() - (st.fontesTestadas || 0) > 6 * 3600e3) { st.fontes = await testarFontes(); st.fontesTestadas = Date.now(); }
    await grava("minerador_srv", st);
    await db().from("coletas").insert({ origem: "minerador-ciclo", resultado: { origem, inicio: new Date(inicio).toISOString(), duracaoSeg: st.ultimoCiclo.duracaoSeg, tarefas: feitas, fila: fila.length } });
    return { ok: true, rodou: true, tarefas: feitas, fila: fila.length, duracaoSeg: st.ultimoCiclo.duracaoSeg };
  } finally { await soltaTrava(id); }
}

// Chave própria do agendador: fica só no banco (o comando agendado lê dela), nunca em arquivo ou tela.
export async function chaveAgendador(criar: boolean) {
  const v = await ler("agendador_token");
  if (v?.token || !criar) return (v?.token as string) || null;
  const token = Array.from(crypto.getRandomValues(new Uint8Array(24))).map((b) => b.toString(16).padStart(2, "0")).join("");
  await grava("agendador_token", { token, criado: new Date().toISOString() });
  return token;
}

export async function testarFontesAgora() {
  const st = await estadoServidor();
  st.fontes = await testarFontes(); st.fontesTestadas = Date.now();
  await grava("minerador_srv", st);
  return st.fontes;
}
export { grava as gravaConfig };
