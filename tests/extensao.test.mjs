// node tests/extensao.test.mjs — identificação de anúncios e cálculos da extensão
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
require("../extensao/lib/adapters.js"); require("../extensao/lib/analise.js");
const A = globalThis.RCK_ADAPT, AN = globalThis.RCK_AN;
const id = (u) => A.idsDe(u);
assert.equal(id("https://produto.mercadolivre.com.br/MLB-4279270546-roupa-_JM").chave, "ml:MLB4279270546");
assert.equal(id("https://www.mercadolivre.com.br/kit/up/MLBU3869115439").chave, "ml:MLBU3869115439");
assert.equal(id("https://www.mercadolivre.com.br/x/p/MLB123456?pdp_filters=item_id:MLB998877").anuncio, "MLB998877");
assert.equal(id("https://www.mercadolivre.com.br/x/p/MLB123456").chave, "ml:pMLB123456");
assert.equal(id("https://www.mercadolivre.com.br/ofertas").chave, null);
assert.equal(A.linkSuportado("https://evil.com/MLB-123456"), false);
assert.equal(A.marketplaceDe("https://shopee.com.br/x"), "shopee");
// períodos em Campo Grande: "hoje" começa à meia-noite local (04:00 UTC)
const agora = Date.parse("2026-12-07T02:30:00Z"); // 06/12 22:30 em Campo Grande
assert.equal(new Date(AN.intervalo("hoje", agora).de).toISOString(), "2026-12-06T04:00:00.000Z");
assert.equal(new Date(AN.intervalo("7d", agora).de).toISOString(), "2026-11-30T04:00:00.000Z");
const iv = AN.intervalo("pers", agora, "2026-11-01", "2026-11-30");
assert.equal(new Date(iv.de).toISOString(), "2026-11-01T04:00:00.000Z"); assert.equal(iv.parcial, false);
// preços: estatística e mudanças só entre leituras
const obs = [{ quando: "2026-11-01T23:00:00Z", preco: 40 }, { quando: "2026-11-10T23:00:00Z", preco: 40 }, { quando: "2026-11-20T23:00:00Z", preco: 35, precoOriginal: 40 }, { quando: "2026-12-01T23:00:00Z", preco: 45, precoOriginal: null }];
const st = AN.estatPrecos(obs); assert.equal(st.min, 35); assert.equal(st.max, 45); assert.equal(st.mediana, 40);
const alt = AN.alteracoes(obs); assert.equal(alt.length, 2); assert.equal(alt[0].tipo, "reduzido"); assert.equal(alt[1].tipo, "aumentado");
assert.equal(alt[0].promo, null, "sem precoOriginal conhecido antes, não afirma promoção nova");
assert.equal(alt[1].promo, "promocao_encerrada");
assert.equal(AN.estatPrecos([]), null);
// vendas: sem 2 leituras com 1 dia não estima
assert.equal(AN.estimativaVendas([{ quando: "2026-12-01T00:00:00Z", avaliacoes: 10, vendidos: "+100" }]), null);
const e = AN.estimativaVendas([{ quando: "2026-12-01T00:00:00Z", avaliacoes: 100, vendidos: "+1000" }, { quando: "2026-12-03T00:00:00Z", avaliacoes: 110, vendidos: "+1000" }]);
assert.equal(e.unidades, 91); assert.equal(AN.faixaVendidos("+10 mil vendidos"), 10000);
console.log("ok: todos os testes da extensão passaram");

// coleta: histórico por avaliações, busca e termo
globalThis.window = globalThis; require("../extensao/lib/marketplaces.js"); require("../extensao/lib/coleta.js");
const C = globalThis.RCK_COLETA;
assert.equal(C.termoBusca("Kit 2 Sacos Para Lavar Tênis Na Máquina"), "sacos lavar tenis na");
const lista = []; for (let i = 0; i < 20; i++) lista.push({ d: i < 10 ? "2026-10-05" : "2026-11-10", r: 2 });
const hh = AN.historicoPorAvaliacoes(lista, 1000, 20, Date.parse("2026-12-07T02:00:00Z"));
assert.deepEqual(hh.meses.map((m) => m.v), [500, 500, 0]); assert.equal(hh.meses[2].parcial, true); assert.equal(hh.desde, "out/2026");
assert.equal(AN.historicoPorAvaliacoes([], 1000, 20), null);
const sig = (o) => `"id":"POLYCARD","signal":${JSON.stringify(o)},"type":"title","text":"Produto ${o.item_id}"}`;
const inner = `0:{"x":{"text":"1.223 resultados"},` + [sig({ item_id: "MLB1", prc: 30, sales: 10000, ads: true, ship_fs: true, ship_logistics: "full" }), sig({ item_id: "MLB2", prc: 20, sales: 500 }), sig({ item_id: "MLB3", prc: 40, sales: 10000, ads: true })].join(",");
const html = `<script>_n.ctx.s["nr"].q(${JSON.stringify(inner)})</script>`;
const b = C.lerBuscaHtml(html); assert.equal(b.total, 1223); assert.equal(b.rows.length, 3);
const rs = C.resumoBusca(b, "x", "MLB2"); assert.equal(rs.posicao, 2); assert.equal(rs.ads.pctPatrocinado, 67); assert.equal(rs.precos.maisVende.v, 35); assert.equal(rs.top10[0].url, "https://produto.mercadolivre.com.br/MLB-1");
const rel = C.montar({ titulo: "X", preco: 39.9, vendidosArredondado: 1000, itemId: "MLB2" }, rs, { lista, paginas: 3 }, Date.parse("2026-12-07T02:00:00Z"));
assert.ok(rel.custoMax > 0 && rel.custoMax < 39.9); assert.ok(rel.veredito.startsWith("Resumo automático")); assert.equal(rel.anuncios, 1223);
console.log("ok: coleta da extensão");

// vendas por dia
const agoraT = Date.parse("2026-12-07T02:00:00Z"); // 06/12 22h em Campo Grande
const datas = ["2026-12-06T21:00:00Z", "2026-12-06T10:00:00Z", "2026-12-05T12:00:00Z", "2026-12-03T02:00:00Z", "2026-11-30T15:00:00Z"]; // 03/12 02h UTC = 02/12 22h local
const vd = AN.vendasPorDia(datas, 10000, 5000, agoraT, false);
assert.equal(vd.razao, 2); assert.equal(vd.inicio, "2026-12-01"); assert.equal(vd.contagem["2026-12-06"], 2); assert.equal(vd.contagem["2026-12-02"], 1); assert.equal(vd.contagem["2026-11-30"], undefined);
const sd = AN.serieDiaria(vd, AN.intervalo("7d", agoraT));
assert.equal(sd.cobertos, 6); assert.equal(sd.unidades, 8); assert.equal(sd.foraDaCobertura, true);
assert.equal(AN.serieDiaria(vd, AN.intervalo("hoje", agoraT)).unidades, 4);
assert.equal(AN.vendasPorDia([], 1, 1), null);
console.log("ok: vendas por dia");
