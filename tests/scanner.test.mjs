// Testes do scanner de catálogos. Rodar: node tests/scanner.test.mjs
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const window = {}; const document = { querySelector: () => null, body: { classList: { contains: () => false } } };
new Function("window", "document", readFileSync(new URL("../public/radar/decisao.js", import.meta.url), "utf8"))(window, document);
const D = window.RadarDecisao;
const csv = 'Tabela de preços Fornecedor X\n\nCód;Descrição do produto;EAN;NCM;Preço unit.;Qtd mín.;Emb\n101;"Pote hermético 1L; tampa azul";7891234567890;39241000;12,50;12;CX\n102;Garrafa inox 1 L;;73239300;"1.234,90";1;UN\n';
const rows = D._parseCSV(csv);
assert.equal(rows.length, 4, "ignora linhas vazias");
const hi = D._achaCabecalho(rows);
assert.equal(hi, 1, "acha a linha de cabeçalho");
const m = D._autoMapa(rows[hi]);
assert.equal(m.codigo, 0); assert.equal(m.produto, 1); assert.equal(m.ean, 2); assert.equal(m.ncm, 3); assert.equal(m.preco, 4); assert.equal(m.minimo, 5); assert.equal(m.unidade, 6);
assert.equal(rows[2][1], "Pote hermético 1L; tampa azul", "respeita aspas com ;");
assert.equal(D._numBR("12,50"), 12.5); assert.equal(D._numBR("1.234,90"), 1234.9); assert.equal(D._numBR("R$ 9.9"), 9.9); assert.equal(D._numBR(""), null);
console.log("ok: todos os testes do scanner passaram");
