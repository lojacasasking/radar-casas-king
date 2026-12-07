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
