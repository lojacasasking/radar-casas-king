// Testes dos cálculos de lucro por marketplace. Rodar: node tests/lucro.test.mjs
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const window = {};
const doc = { querySelector: () => null };
new Function("window", "document", readFileSync(new URL("../public/radar/marketplaces.js", import.meta.url), "utf8"))(window, doc);
new Function("window", "document", readFileSync(new URL("../public/radar/multi.js", import.meta.url), "utf8"))(window, doc);
const { _calcula: calcula } = window.RadarMulti;
const mp = (id) => window.MARKETPLACES.find((m) => m.id === id);
const ent = (o = {}) => ({ preco: 39.9, custo: 12, freteCompra: 0, embalagem: 2, ads: 0, perdas: 0, alvo: 20, precoCanal: {}, freteManual: {}, ...o });
const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 0.011, `${msg}: ${a} != ${b}`);

// ML Clássico base, R$ 39,90: 12% = 4,788; fixa 6,65; frete 0 → margem = 39,9 - 4,788 - 6,65 - 2 - 12 = 14,462
let r = calcula(mp("ml_classico"), ent(), "b");
near(r.margem, 14.462, "ML clássico margem");
near(r.pagarMax, 39.9 - 4.788 - 6.65 - 2 - 0.2 * 39.9, "ML clássico pagar no máx.");
// ML acima de R$ 79: sem taxa fixa, frete pago pelo vendedor 14,45
r = calcula(mp("ml_classico"), ent({ preco: 89.9 }), "b");
near(r.fixa, 0, "ML >= 79 sem fixa"); near(r.frete, 14.45, "ML >= 79 frete");
// Shopee até 79,99: 20% + R$ 4,50 (desde 01/10/2026); conservador +2,5% campanha e preço 8% menor
r = calcula(mp("shopee"), ent(), "b");
near(r.comissao + r.fixa, 39.9 * 0.2 + 4.5, "Shopee base");
r = calcula(mp("shopee"), ent(), "c");
near(r.preco, 36.71, "conservador reduz preço 8%");
near(r.comissao + r.fixa + r.extra.v, 36.71 * 0.2 + 4.5 + 36.71 * 0.025, "Shopee conservador");
// Shopee acima de R$ 100: 14% + R$ 20
r = calcula(mp("shopee"), ent({ preco: 120 }), "b");
near(r.comissao + r.fixa, 120 * 0.14 + 20, "Shopee 100-199");
// TikTok abaixo de R$ 50: 10% + 4 + 6% programa de frete
r = calcula(mp("tiktok"), ent(), "b");
near(r.taxas, 39.9 * 0.1 + 4 + 39.9 * 0.06, "TikTok < 50");
// Amazon: comissão mínima R$ 1
r = calcula(mp("amazon"), ent({ preco: 5, custo: 1 }), "b");
near(r.comissao, 1, "Amazon mínimo R$ 1");
// Preço mínimo atinge a margem alvo
r = calcula(mp("magalu"), ent(), "b");
const rm = calcula(mp("magalu"), ent({ preco: r.precoMin }), "b");
assert.ok(rm.margemPct >= 0.2 - 1e-9, "preço mínimo dá a margem alvo");
// Carrefour sem taxa publicada → sem cálculo (não inventa)
assert.equal(calcula(mp("carrefour"), ent(), "b"), null);
// publicidade e perdas entram como % do preço
r = calcula(mp("ml_classico"), ent({ ads: 5, perdas: 2 }), "b");
near(r.ads + r.perdas, 39.9 * 0.07, "ads + perdas");
console.log("ok: todos os testes de lucro passaram");
